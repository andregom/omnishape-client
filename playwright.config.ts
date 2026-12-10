import { defineConfig, devices } from '@playwright/test';

/**
 * E2E (ROADMAP 2.5). Two flavors of the same client (ui/appMode.ts):
 * - project `app`  → real app on :1420 against server-java on :8080 (docker compose up -d).
 * - project `demo` → GitHub Pages build flavor on :1421, must never touch the network.
 * Run: pnpm e2e  (or ./verify.ps1 -E2E from the repo root).
 */
const API = process.env.E2E_API_URL ?? 'http://localhost:8080';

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
    { name: 'app', testMatch: 'app.*.spec.ts', use: { baseURL: 'http://localhost:1420' } },
    { name: 'demo', testMatch: 'demo.*.spec.ts', use: { baseURL: 'http://localhost:1421' } },
  ],
  webServer: [
    {
      command: 'pnpm exec vite --port 1420 --strictPort',
      url: 'http://localhost:1420',
      reuseExistingServer: true,
      env: { VITE_APP_MODE: 'app', VITE_SYNC_API_URL: API },
    },
    {
      // Same flavor switch the Pages workflow uses (pnpm build:demo → --mode demo).
      command: 'pnpm exec vite --mode demo --port 1421 --strictPort',
      url: 'http://localhost:1421',
      reuseExistingServer: false,
    },
  ],
});
