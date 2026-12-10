import { afterEach, describe, expect, it, vi } from 'vitest';

/** Store modes depend on the build flavor (ui/appMode.ts), so each test imports a fresh module graph. */
async function freshStore(mode: 'demo' | 'app') {
  vi.resetModules();
  vi.stubEnv('VITE_APP_MODE', mode);
  return (await import('../ui/store/graphStore')).useGraphStore;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('graphStore', () => {
  it('demo build: overlapping loads (StrictMode double effect) seed the sample graph ONCE', async () => {
    const store = await freshStore('demo');
    await Promise.all([store.getState().loadWorkspace(), store.getState().loadWorkspace()]);
    expect(store.getState().mode).toBe('demo');
    expect(store.getState().nodes).toHaveLength(8);
  });

  it('real app: starts signed out with an empty graph and refuses to sync', async () => {
    const store = await freshStore('app');
    await store.getState().loadWorkspace();
    expect(store.getState().mode).toBe('signedOut');
    expect(store.getState().nodes).toHaveLength(0);
    await store.getState().syncNow();
    expect(store.getState().error).toBe('loginRequired');
  });

  it('label placement is a view preference: above by default, switchable', async () => {
    const store = await freshStore('demo');
    expect(store.getState().labelPlacement).toBe('above');
    store.getState().setLabelPlacement('below');
    expect(store.getState().labelPlacement).toBe('below');
  });
});
