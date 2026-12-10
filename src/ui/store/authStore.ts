import { create } from 'zustand';
import { UserProfileResponse } from '../../domain/model/authContract';
import { RemoteError } from '../../domain/model/RemoteError';
import { authService } from '../wiring';
import { useGraphStore } from './graphStore';

type AuthStatus = 'anonymous' | 'pending' | 'authenticated';

interface AuthState {
  status: AuthStatus;
  user: UserProfileResponse | null;
  /** Error code (RemoteErrorCode or 'noWorkspace'); the UI translates it. */
  error: string | null;
  /** Boot: resume a stored session (dev: survives HMR/F5). Safe to call repeatedly. */
  restoreSession(): Promise<void>;
  login(email: string, password: string): Promise<boolean>;
  /** register (201, no tokens) → login, per contract session flow. */
  register(email: string, password: string): Promise<boolean>;
  logout(): Promise<void>;
  clearError(): void;
}

function errorCode(e: unknown): string {
  return e instanceof RemoteError ? e.code : 'unknown';
}

/** Shared across StrictMode's double boot effect and HMR re-renders (see restoreSession). */
let inflightRestore: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set, get) => {
  async function enterUserWorkspace(user: UserProfileResponse): Promise<boolean> {
    const workspace = user.workspaces[0];
    if (!workspace) {
      await authService.logout();
      set({ status: 'anonymous', error: 'noWorkspace' });
      return false;
    }
    set({ status: 'authenticated', user, error: null });
    await useGraphStore.getState().enterWorkspace(workspace.id, user.id);
    return true;
  }

  async function openSession(email: string, password: string): Promise<boolean> {
    return enterUserWorkspace(await authService.login(email, password));
  }

  // Session died outside a user action (refresh rejected): leave the workspace.
  authService.onSessionChange((authenticated) => {
    if (!authenticated && get().status === 'authenticated') {
      set({ status: 'anonymous', user: null, error: 'unauthorized' });
      void useGraphStore.getState().leaveWorkspace();
    }
  });

  return {
    status: 'anonymous',
    user: null,
    error: null,

    restoreSession() {
      if (get().status !== 'anonymous') return Promise.resolve();
      inflightRestore ??= (async () => {
        set({ status: 'pending' });
        try {
          const user = await authService.restore();
          if (user) await enterUserWorkspace(user);
          else set({ status: 'anonymous' });
        } catch {
          // server unreachable: stay signed out quietly; the stored session is kept
          set({ status: 'anonymous' });
        }
      })().finally(() => {
        inflightRestore = null;
      });
      return inflightRestore;
    },

    async login(email, password) {
      set({ status: 'pending', error: null });
      try {
        return await openSession(email, password);
      } catch (e) {
        set({ status: 'anonymous', error: errorCode(e) });
        return false;
      }
    },

    async register(email, password) {
      set({ status: 'pending', error: null });
      try {
        await authService.register(email, password);
        return await openSession(email, password);
      } catch (e) {
        set({ status: 'anonymous', error: errorCode(e) });
        return false;
      }
    },

    async logout() {
      set({ status: 'anonymous', user: null, error: null });
      await authService.logout();
      await useGraphStore.getState().leaveWorkspace();
    },

    clearError() {
      set({ error: null });
    },
  };
});
