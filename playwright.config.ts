import { defineConfig, devices } from '@playwright/test';

/**
 * E2E (ROADMAP 2.5). Two flavors of the same client (ui/appMode.ts):
 * - project `app`  → real app against server-java (docker compose up -d).
 * - project `demo` → GitHub Pages build flavor, must never call the API.
 * Run: pnpm e2e  (or ./verify.ps1 -E2E from the repo root).
 *
 * Ports are overridable so a second checkout/worktree can run E2E while another dev server
 * holds the defaults. Reusing an already-running server is OPT-IN (E2E_REUSE_SERVER=1):
 * silently reusing someone else's dev server would test the wrong code.
 * The server's CORS_ALLOWED_ORIGINS must include http://localhost:<E2E_APP_PORT>.
 */
const API = process.env.E2E_API_URL ?? 'http://localhost:8080';
const APP_PORT = Number(process.env.E2E_APP_PORT ?? 1420);
const DEMO_PORT = Number(process.env.E2E_DEMO_PORT ?? 1421);
const reuse = process.env.E2E_REUSE_SERVER === '1';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  // Serial on purpose: the WebGL/touch demo specs running beside the real-server sync spec
  // starved it of CPU (register → "Sign out" missed its 5 s expect). ~1 min, but deterministic.
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  use: {
    ...devices['Desktop Chrome'],
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'app', testMatch: 'app.*.spec.ts', use: { baseURL: `http://localhost:${APP_PORT}` } },
    { name: 'demo', testMatch: 'demo.*.spec.ts', use: { baseURL: `http://localhost:${DEMO_PORT}` } },
  ],
  webServer: [
    {
      command: `pnpm exec vite --port ${APP_PORT} --strictPort`,
      url: `http://localhost:${APP_PORT}`,
      reuseExistingServer: reuse,
      env: { VITE_APP_MODE: 'app', VITE_SYNC_API_URL: API },
    },
    {
      // Same flavor switch the Pages workflow uses (pnpm build:demo → --mode demo).
      command: `pnpm exec vite --mode demo --port ${DEMO_PORT} --strictPort`,
      url: `http://localhost:${DEMO_PORT}`,
      reuseExistingServer: reuse,
    },
  ],
});
