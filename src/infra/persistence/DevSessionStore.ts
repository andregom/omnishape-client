import { Session } from '../../domain/model/Session';
import { ISessionStore } from '../../domain/port/ISessionStore';

const KEY = 'omnishape.dev.session';

/**
 * DEVELOPMENT ONLY (ADR-003 D10): keeps the session in `sessionStorage` so HMR and F5 do
 * not force a new login. Per tab, gone when the tab closes. wiring.ts selects it only when
 * `import.meta.env.DEV`, so production builds drop it and D7 (memory-only) still holds.
 * Storage can throw (privacy mode, quota) or hold junk: every access is guarded.
 */
export class DevSessionStore implements ISessionStore {
  /** `null` = no storage available (the store then behaves as empty). */
  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null =
      typeof sessionStorage === 'undefined' ? null : sessionStorage,
  ) {}

  async load(): Promise<Session | null> {
    try {
      const raw = this.storage?.getItem(KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as Partial<Session>;
      return typeof s.accessToken === 'string' &&
        typeof s.refreshToken === 'string' &&
        typeof s.refreshAt === 'number'
        ? { accessToken: s.accessToken, refreshToken: s.refreshToken, refreshAt: s.refreshAt }
        : null;
    } catch {
      return null;
    }
  }

  async save(session: Session): Promise<void> {
    try {
      this.storage?.setItem(KEY, JSON.stringify(session));
    } catch {
      // storage unavailable: the session still works for this page load
    }
  }

  async clear(): Promise<void> {
    try {
      this.storage?.removeItem(KEY);
    } catch {
      // nothing to clear
    }
  }
}
