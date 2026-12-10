import { TokenPairResponse, UserProfileResponse } from '../../domain/model/authContract';
import { RemoteError } from '../../domain/model/RemoteError';
import { Session } from '../../domain/model/Session';
import { IAccessTokenProvider } from '../../domain/port/IAccessTokenProvider';
import { IAuthGateway } from '../../domain/port/IAuthGateway';
import { ISessionStore } from '../../domain/port/ISessionStore';

/**
 * Refresh slightly before expiry so a request never leaves with an about-to-expire JWT.
 * Capped at a quarter of the TTL: with a fixed margin, a TTL shorter than the margin would
 * make every request refresh (and rotate) the session.
 */
const MAX_EXPIRY_SKEW_MS = 30_000;

export type SessionListener = (authenticated: boolean) => void;

/**
 * Use case: session lifecycle against /api/v1/auth (ADR-002, ADR-003 D5–D7).
 *
 * Refresh is SINGLE-FLIGHT: the refresh value is one-time use and reusing a rotated
 * value revokes the whole session family server-side, so concurrent 401s must share
 * one refresh call instead of racing.
 */
export class AuthService implements IAccessTokenProvider {
  private inflightRefresh: Promise<Session | null> | null = null;
  private inflightRestore: Promise<UserProfileResponse | null> | null = null;
  private readonly listeners = new Set<SessionListener>();

  constructor(
    private readonly gateway: IAuthGateway,
    private readonly store: ISessionStore,
    private readonly now: () => number = () => Date.now(),
  ) {}

  onSessionChange(listener: SessionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  register(email: string, password: string): Promise<UserProfileResponse> {
    return this.gateway.register({ email, password });
  }

  async login(email: string, password: string): Promise<UserProfileResponse> {
    const pair = await this.gateway.login({ email, password });
    await this.store.save(this.toSession(pair));
    try {
      const profile = await this.gateway.currentUser();
      this.emit(true);
      return profile;
    } catch (e) {
      await this.store.clear();
      throw e;
    }
  }

  currentUser(): Promise<UserProfileResponse> {
    return this.gateway.currentUser();
  }

  /**
   * Resume a stored session at boot (ADR-003 D10; reused by ROADMAP 2.4 with a keychain store).
   * Single-flight: React StrictMode runs the boot effect twice, and both must share ONE
   * /auth/me (which may refresh — and the refresh value is one-time use).
   * - no stored session → null
   * - server rejects it (401, after the automatic refresh attempt) → cleared, null
   * - network failure → rethrown; the session is kept for the next attempt
   */
  restore(): Promise<UserProfileResponse | null> {
    this.inflightRestore ??= this.doRestore().finally(() => {
      this.inflightRestore = null;
    });
    return this.inflightRestore;
  }

  private async doRestore(): Promise<UserProfileResponse | null> {
    if (!(await this.store.load())) return null;
    try {
      const profile = await this.gateway.currentUser();
      this.emit(true);
      return profile;
    } catch (e) {
      if (e instanceof RemoteError && e.status === 401) {
        await this.store.clear();
        return null;
      }
      throw e;
    }
  }

  /**
   * Revoke server-side FIRST — /auth/logout requires the Bearer, so the session must still
   * be in the store — then always clear locally. Revocation is best effort: offline, the
   * access JWT still dies on its own (short TTL).
   */
  async logout(): Promise<void> {
    try {
      // Make sure the access JWT is fresh; this may rotate, so read the refresh value after.
      if (await this.accessToken()) {
        const session = await this.store.load();
        if (session) await this.gateway.logout(session.refreshToken);
      }
    } catch {
      // network/server failure: fall through to the local logout
    } finally {
      await this.store.clear();
      this.emit(false);
    }
  }

  async isAuthenticated(): Promise<boolean> {
    return (await this.store.load()) !== null;
  }

  async accessToken(): Promise<string | null> {
    const session = await this.store.load();
    if (!session) return null;
    if (session.refreshAt > this.now()) return session.accessToken;
    return (await this.refreshSession())?.accessToken ?? null;
  }

  async refreshAccessToken(): Promise<string | null> {
    return (await this.refreshSession())?.accessToken ?? null;
  }

  private refreshSession(): Promise<Session | null> {
    this.inflightRefresh ??= this.doRefresh().finally(() => {
      this.inflightRefresh = null;
    });
    return this.inflightRefresh;
  }

  private async doRefresh(): Promise<Session | null> {
    const current = await this.store.load();
    if (!current) return null;
    try {
      const next = this.toSession(await this.gateway.refresh(current.refreshToken));
      await this.store.save(next);
      return next;
    } catch (e) {
      // Rejected refresh = session is dead (expired, revoked or reuse detected).
      if (e instanceof RemoteError && e.status === 401) {
        await this.store.clear();
        this.emit(false);
        return null;
      }
      throw e; // network trouble: keep the session, let the caller retry later
    }
  }

  private toSession(pair: TokenPairResponse): Session {
    const ttlMs = pair.expiresIn * 1000;
    return {
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
      refreshAt: this.now() + ttlMs - Math.min(MAX_EXPIRY_SKEW_MS, ttlMs / 4),
    };
  }

  private emit(authenticated: boolean): void {
    for (const listener of this.listeners) listener(authenticated);
  }
}
