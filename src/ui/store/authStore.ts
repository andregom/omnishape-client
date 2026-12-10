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
  login(email: string, password: string): Promise<boolean>;
  /** register (201, no tokens) → login, per contract session flow. */
  register(email: string, password: string): Promise<boolean>;
  logout(): Promise<void>;
  clearError(): void;
}

function errorCode(e: unknown): string {
  return e instanceof RemoteError ? e.code : 'unknown';
}

export const useAuthStore = create<AuthState>((set, get) => {
  async function openSession(email: string, password: string): Promise<boolean> {
    const user = await authService.login(email, password);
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
