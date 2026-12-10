/**
 * Build flavor, fixed at build time (VITE_APP_MODE):
 * - 'app'  (default): the real product. Starts signed out with an empty graph; the user's
 *          workspace comes from the server after login. Used by `pnpm dev`, Tauri and E2E.
 * - 'demo': public showcase (GitHub Pages). No auth, no network; in-memory graph seeded
 *          with sample nodes. Nothing a visitor does leaves the browser.
 */
export type AppMode = 'app' | 'demo';

// `vite --mode demo` (pnpm dev:demo / build:demo) or VITE_APP_MODE=demo selects the demo.
export const APP_MODE: AppMode =
  import.meta.env.MODE === 'demo' || import.meta.env.VITE_APP_MODE === 'demo' ? 'demo' : 'app';
export const IS_DEMO = APP_MODE === 'demo';
