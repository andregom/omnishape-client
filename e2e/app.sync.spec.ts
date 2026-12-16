import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

/**
 * Real app ↔ real server-java (ROADMAP 2.5): register → login → create → sync on device A,
 * pull on device B (fresh browser context), round-trip back, logout.
 * Precondition: `docker compose up -d` (Postgres + server-java on :8080).
 */
const API = process.env.E2E_API_URL ?? 'http://localhost:8080';
// Two browsers on software WebGL: with the animated home scene (orbit, singularity) both pages
// starved the CPU and stopped answering. Reduced motion keeps the scene still (same app path a
// user with that OS setting gets) and the flow deterministic.
test.use({ reducedMotion: 'reduce' });

const email = `e2e-${Date.now()}@omnishape.test`;
const pass = `e2e-${randomUUID()}`; // per-run throwaway account on the local stack

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ request }) => {
  const health = await request.get(`${API}/actuator/health`).catch(() => null);
  expect(
    health?.ok(),
    `server-java is not reachable at ${API}. Start it with: docker compose up -d`,
  ).toBeTruthy();
});

/** Default root spaces every workspace starts with (domain/model/spaceCatalog.ts). */
const ROOT_SPACES = 7;
const nodes = (page: Page) => page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
const seq = (page: Page) => page.getByTestId('sync-seq');

async function signIn(page: Page, mode: 'login' | 'register', user = email, secret = pass) {
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (mode === 'register') await page.getByRole('button', { name: 'No account? Create one' }).click();
  await page.getByPlaceholder('E-mail').fill(user);
  await page.getByPlaceholder('Password').fill(secret);
  await page.getByRole('button', { name: mode === 'login' ? 'Sign in' : 'Create account' }).last().click();
}

/** "+ Node" opens the side panel; the type is chosen first, then the fields unlock. */
async function createNode(page: Page, title: string) {
  await page.getByRole('button', { name: '+ Node' }).click();
  // opening the panel resizes the canvas: software WebGL re-renders the scene (~1.5 s, more under load)
  await expect(page.getByLabel('Title')).toBeDisabled({ timeout: 20_000 });
  await page.getByText('Note', { exact: true }).click();
  await page.getByLabel('Title').fill(title);
  await page.getByRole('button', { name: 'Create' }).click();
}

/** The Sync button shows only while local changes wait to be sent, and leaves once they are pushed. */
const syncButton = (page: Page) => page.getByRole('button', { name: /^(Sync|Syncing…)$/ });

async function sync(page: Page) {
  const before = await seq(page).textContent();
  await page.getByRole('button', { name: 'Sync', exact: true }).click();
  // push + pull of every default space on a busy machine can exceed the 5 s default
  await expect(syncButton(page)).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  return before;
}

test('signed out: empty graph, no demo seed, nothing to sync (no Sync button)', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('signed-out-notice')).toBeVisible();
  await expect(nodes(page)).toHaveCount(0);
  await expect(syncButton(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '+ Node' })).toBeDisabled();
});

test('wrong credentials show the contract error, not a crash', async ({ page }) => {
  await page.goto('/');
  await signIn(page, 'login', `nobody-${Date.now()}@omnishape.test`, 'not-the-right-one');
  await expect(page.getByRole('alert')).toHaveText('Wrong e-mail or password');
});

test('two devices stay in sync through server-java', async ({ browser }) => {
  test.setTimeout(120_000); // two browsers + several syncs: was already at 44–53 s of a 60 s budget
  const deviceA = await (await browser.newContext()).newPage();
  const deviceB = await (await browser.newContext()).newPage();
  const legacyHeader: string[] = [];
  for (const p of [deviceA, deviceB]) {
    p.on('request', (r) => {
      if (r.headers()['x-user-id'] !== undefined) legacyHeader.push(r.url());
    });
  }

  // Device A: register (201) → login → new workspace gets its 7 default spaces (ADR-004)
  await deviceA.goto('/');
  await signIn(deviceA, 'register');
  await expect(deviceA.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(deviceA.getByTestId('signed-out-notice')).toBeHidden();
  await expect(nodes(deviceA)).toHaveCount(ROOT_SPACES);

  // A creates two nodes offline-first, then pushes: the Sync button shows while they wait
  // (the default spaces, seeded after the first pull, wait too)
  await createNode(deviceA, 'A one');
  await expect(deviceA.getByRole('button', { name: 'Sync', exact: true })).toBeVisible();
  await createNode(deviceA, 'A two');
  await expect(nodes(deviceA)).toHaveCount(ROOT_SPACES + 2);
  await sync(deviceA);
  await expect(seq(deviceA)).not.toHaveText('seq: 0');
  await expect(deviceA.getByRole('alert')).toHaveCount(0);
  const titlesA = await nodes(deviceA).allTextContents();

  // Device B: login pulls A's nodes, spaces included; it must not seed a second set
  await deviceB.goto('/');
  await signIn(deviceB, 'login');
  await expect(nodes(deviceB)).toHaveCount(ROOT_SPACES + 2);
  expect((await nodes(deviceB).allTextContents()).sort()).toEqual([...titlesA].sort());
  await expect(seq(deviceB)).toHaveText((await seq(deviceA).textContent()) ?? '');

  // Round trip: B creates one, A pulls it. A has nothing of its own to send, so it shows no Sync
  // button: it gets B's change when it starts (the boot pulls) or from the 10-minute reminder
  await createNode(deviceB, 'From B');
  await sync(deviceB);
  await expect(syncButton(deviceA)).toHaveCount(0);
  await deviceA.reload();
  await expect(deviceA.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
  await expect(nodes(deviceA)).toHaveCount(ROOT_SPACES + 3, { timeout: 20_000 });

  // Logout returns to the signed-out state and clears the graph
  await deviceA.getByRole('button', { name: 'Sign out' }).click();
  await expect(deviceA.getByTestId('signed-out-notice')).toBeVisible();
  await expect(nodes(deviceA)).toHaveCount(0);
  await expect(syncButton(deviceA)).toHaveCount(0); // nothing to send while signed out

  expect(legacyHeader, 'client must never send X-User-Id (contract 2.0.0)').toEqual([]);
});

test('dev: a reload keeps the session and the synced graph (ADR-003 D10)', async ({ page }) => {
  // register + first Sync (now the whole outbox, every default space) + reload + pull: ~50 s on a
  // busy machine, too close to the 60 s default
  test.setTimeout(120_000);
  // Self-contained account. The E2E serves the client with `vite` (dev), so the session
  // store is DevSessionStore (sessionStorage) — production builds keep it in memory only.
  const user = `e2e-reload-${Date.now()}@omnishape.test`;
  await page.goto('/');
  await signIn(page, 'register', user);
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
  await createNode(page, 'Survives reload');
  await sync(page);
  const before = await nodes(page).count();
  expect(before).toBeGreaterThan(0);

  await page.reload();
  // After a reload the dev server re-serves every module and the boot does /auth/me + pull;
  // late in the serial suite (after the WebGL demo specs) that exceeded the 5 s default.
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('signed-out-notice')).toBeHidden();
  // the boot pulls the workspace and seeds root spaces before the list is complete
  await expect(nodes(page)).toHaveCount(before, { timeout: 20_000 });
  await expect(nodes(page)).toContainText(['Survives reload']);

  // Logout must also wipe the stored session: the next reload starts signed out.
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.reload();
  await expect(page.getByTestId('signed-out-notice')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('settings follow the user to another device after a sync (REQUISITOS #9)', async ({ browser }) => {
  test.setTimeout(120_000);
  const user = `e2e-prefs-${Date.now()}@omnishape.test`;
  const deviceA = await (await browser.newContext()).newPage();
  const deviceB = await (await browser.newContext()).newPage();

  await deviceA.goto('/');
  await signIn(deviceA, 'register', user);
  await expect(deviceA.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(nodes(deviceA)).toHaveCount(ROOT_SPACES, { timeout: 20_000 });
  // A turns the backdrop off and syncs
  await deviceA.getByRole('combobox', { name: 'Backdrop' }).selectOption('none');
  await sync(deviceA);
  await expect(deviceA.getByRole('alert')).toHaveCount(0);
  // the preferences node stays hidden: the graph still shows only the spaces
  await expect(nodes(deviceA)).toHaveCount(ROOT_SPACES);

  // B signs in and gets the same setting
  await deviceB.goto('/');
  await signIn(deviceB, 'login', user);
  await expect(deviceB.getByRole('combobox', { name: 'Backdrop' })).toHaveValue('none', { timeout: 20_000 });
});
