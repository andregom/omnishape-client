import { describe, expect, it } from 'vitest';
import { AuthService } from '../application/auth/AuthService';
import {
  LoginRequest,
  RegisterRequest,
  TokenPairResponse,
  UserProfileResponse,
} from '../domain/model/authContract';
import { RemoteError } from '../domain/model/RemoteError';
import { IAuthGateway } from '../domain/port/IAuthGateway';
import { ApiClient } from '../infra/http/ApiClient';
import { HttpAuthGateway } from '../infra/http/HttpAuthGateway';
import { InMemorySessionStore } from '../infra/persistence/InMemorySessionStore';

const NOW = 1_700_000_000_000;
const PROFILE: UserProfileResponse = {
  id: '00000000-0000-0000-0000-0000000000aa',
  email: 'ana@example.com',
  createdAt: '2026-12-01T00:00:00Z',
  workspaces: [],
};

function pair(n: number, expiresIn = 900): TokenPairResponse {
  return {
    tokenType: 'Bearer',
    accessToken: `access-${n}`,
    expiresIn,
    refreshToken: `refresh-${n}`,
    refreshExpiresIn: 2_592_000,
  };
}

class FakeAuthGateway implements IAuthGateway {
  refreshCalls: string[] = [];
  loggedOut: string[] = [];
  // n-th refresh call returns pair n (called after refreshCalls is appended)
  refreshResult: () => Promise<TokenPairResponse> = async () => pair(this.refreshCalls.length);

  async register(request: RegisterRequest): Promise<UserProfileResponse> {
    return { ...PROFILE, email: request.email };
  }
  async login(request: LoginRequest): Promise<TokenPairResponse> {
    if (request.password !== 'correct-horse') {
      throw new RemoteError('invalid-credentials', 401, 'bad login');
    }
    return pair(0);
  }
  async refresh(refreshToken: string): Promise<TokenPairResponse> {
    this.refreshCalls.push(refreshToken);
    return this.refreshResult();
  }
  async logout(refreshToken: string): Promise<void> {
    this.loggedOut.push(refreshToken);
  }
  async currentUser(): Promise<UserProfileResponse> {
    return PROFILE;
  }
}

function setup(clock = { now: NOW }) {
  const gateway = new FakeAuthGateway();
  const store = new InMemorySessionStore();
  const auth = new AuthService(gateway, store, () => clock.now);
  return { gateway, store, auth, clock };
}

describe('AuthService', () => {
  it('login stores the session and returns the profile', async () => {
    const { auth, store } = setup();
    const profile = await auth.login('ana@example.com', 'correct-horse');
    expect(profile.email).toBe('ana@example.com');
    expect(await store.load()).toEqual({
      accessToken: 'access-0', // fixture, not a credential. verify:allow-secret
      refreshToken: 'refresh-0', // fixture, not a credential. verify:allow-secret
      refreshAt: NOW + 900_000 - 30_000,
    });
    expect(await auth.accessToken()).toBe('access-0');
  });

  it('a TTL shorter than the 30 s margin does not refresh on every request', async () => {
    const { auth, gateway, clock } = setup();
    gateway.login = async () => pair(0, 20); // JWT_ACCESS_TTL_SECONDS=20
    await auth.login('ana@example.com', 'correct-horse');
    clock.now = NOW + 10_000; // half-life: still valid (margin = 5 s)
    expect(await auth.accessToken()).toBe('access-0');
    expect(gateway.refreshCalls).toEqual([]);
    clock.now = NOW + 16_000; // inside the last quarter: refresh
    expect(await auth.accessToken()).toBe('access-1');
  });

  it('bad credentials surface the contract error code and keep the user logged out', async () => {
    const { auth } = setup();
    await expect(auth.login('ana@example.com', 'wrong')).rejects.toMatchObject({
      code: 'invalid-credentials',
    });
    expect(await auth.isAuthenticated()).toBe(false);
  });

  it('refreshes proactively when the access JWT is about to expire', async () => {
    const { auth, gateway, clock } = setup();
    await auth.login('ana@example.com', 'correct-horse');
    clock.now = NOW + 890_000; // 10 s left < 30 s skew
    expect(await auth.accessToken()).toBe('access-1');
    expect(gateway.refreshCalls).toEqual(['refresh-0']);
  });

  it('concurrent refreshes share ONE call (one-time refresh value must not be reused)', async () => {
    const { auth, gateway } = setup();
    await auth.login('ana@example.com', 'correct-horse');
    const tokens = await Promise.all([
      auth.refreshAccessToken(),
      auth.refreshAccessToken(),
      auth.refreshAccessToken(),
    ]);
    expect(tokens).toEqual(['access-1', 'access-1', 'access-1']);
    expect(gateway.refreshCalls).toEqual(['refresh-0']);
  });

  it('a rejected refresh (401) ends the session and notifies listeners', async () => {
    const { auth, gateway } = setup();
    await auth.login('ana@example.com', 'correct-horse');
    const events: boolean[] = [];
    auth.onSessionChange((a) => events.push(a));
    gateway.refreshResult = async () => {
      throw new RemoteError('invalid-refresh-token', 401, 'reused');
    };
    expect(await auth.refreshAccessToken()).toBeNull();
    expect(await auth.isAuthenticated()).toBe(false);
    expect(events).toEqual([false]);
  });

  it('a network failure during refresh keeps the session', async () => {
    const { auth, gateway } = setup();
    await auth.login('ana@example.com', 'correct-horse');
    gateway.refreshResult = async () => {
      throw new RemoteError('network', 0, 'offline');
    };
    await expect(auth.refreshAccessToken()).rejects.toMatchObject({ code: 'network' });
    expect(await auth.isAuthenticated()).toBe(true);
  });

  it('logout clears locally and revokes server-side', async () => {
    const { auth, gateway } = setup();
    await auth.login('ana@example.com', 'correct-horse');
    await auth.logout();
    expect(await auth.isAuthenticated()).toBe(false);
    expect(gateway.loggedOut).toEqual(['refresh-0']);
  });

  it('logout revokes while the session is still available to authenticate the call', async () => {
    const { auth, gateway, store } = setup();
    await auth.login('ana@example.com', 'correct-horse');
    let tokenSeenByServer: string | null = null;
    gateway.logout = async () => {
      tokenSeenByServer = await auth.accessToken(); // what the Bearer adapter would attach
    };
    await auth.logout();
    expect(tokenSeenByServer).toBe('access-0');
    expect(await store.load()).toBeNull();
  });

  it('logout with an expired access JWT refreshes first and revokes the NEW refresh value', async () => {
    const { auth, gateway, clock } = setup();
    await auth.login('ana@example.com', 'correct-horse');
    clock.now = NOW + 899_000;
    await auth.logout();
    expect(gateway.refreshCalls).toEqual(['refresh-0']);
    expect(gateway.loggedOut).toEqual(['refresh-1']);
  });

  it('logout still clears locally when the server is unreachable', async () => {
    const { auth, gateway } = setup();
    await auth.login('ana@example.com', 'correct-horse');
    gateway.logout = async () => {
      throw new RemoteError('network', 0, 'offline');
    };
    await auth.logout();
    expect(await auth.isAuthenticated()).toBe(false);
  });
});

/** Scripted fetch: each call consumes the next response and records the request. */
function scriptedFetch(responses: Response[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    const next = responses.shift();
    if (!next) throw new Error('unexpected request');
    return next;
  };
  return { fn: fn as typeof fetch, calls };
}

const json = (status: number, body: unknown, type = 'application/json') =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': type } });

describe('ApiClient', () => {
  function client(responses: Response[], initialJwt = 'access-0') {
    const fetch = scriptedFetch(responses);
    const refreshed: string[] = [];
    const api = new ApiClient('http://srv', {
      accessToken: async () => initialJwt,
      refreshAccessToken: async () => {
        refreshed.push('x');
        return 'access-1';
      },
    }, fetch.fn);
    return { api, calls: fetch.calls, refreshed };
  }

  it('attaches the Bearer JWT and never the legacy X-User-Id header', async () => {
    const { api, calls } = client([json(200, { nodes: [], edges: [], maxServerSequence: 0 })]);
    await api.get('/api/v1/sync/pull', { query: { workspace_id: 'w', since_sequence: 3 } });
    const headers = calls[0].init.headers as Record<string, string>;
    expect(calls[0].url).toBe('http://srv/api/v1/sync/pull?workspace_id=w&since_sequence=3');
    expect(headers.Authorization).toBe('Bearer access-0');
    expect(headers['X-User-Id']).toBeUndefined();
  });

  it('on 401 refreshes once and retries with the new JWT', async () => {
    const { api, calls, refreshed } = client([
      json(401, { code: 'unauthorized', status: 401, title: 'Unauthorized', type: 'x' }),
      json(200, PROFILE),
    ]);
    const profile = await api.get<UserProfileResponse>('/api/v1/auth/me');
    expect(profile.email).toBe(PROFILE.email);
    expect(refreshed).toHaveLength(1);
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe('Bearer access-1');
  });

  it('maps RFC 7807 bodies to RemoteError by stable code', async () => {
    const { api } = client([
      json(403, {
        type: 'urn:omnishape:problem:workspace-access-denied',
        title: 'Forbidden',
        status: 403,
        code: 'workspace-access-denied',
        detail: 'Access to this workspace is denied',
      }, 'application/problem+json'),
    ]);
    await expect(api.post('/api/v1/sync/push', { body: {} })).rejects.toMatchObject({
      code: 'workspace-access-denied',
      status: 403,
    });
  });

  it('unauthenticated calls (login) send no Authorization header', async () => {
    const { api, calls } = client([json(200, pair(0))]);
    await new HttpAuthGateway(api).login({ email: 'a@b.c', password: 'x' });
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('network failures become RemoteError(network)', async () => {
    const api = new ApiClient('http://srv', {
      accessToken: async () => null,
      refreshAccessToken: async () => null,
    }, (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch);
    await expect(api.get('/api/v1/auth/me')).rejects.toMatchObject({ code: 'network', status: 0 });
  });
});
