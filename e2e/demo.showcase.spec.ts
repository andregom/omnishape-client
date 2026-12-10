import { expect, test } from '@playwright/test';

/** GitHub Pages flavor (VITE_APP_MODE=demo): seeded, no auth, zero server traffic. */
test('demo build works offline and never calls the server', async ({ page }) => {
  // Static assets (e.g. the 3D text font) may come from a CDN; what must never happen is an
  // API call — that would mean visitor actions leave the browser.
  const apiCalls: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/')) apiCalls.push(r.url());
  });

  await page.goto('/');
  await expect(page.getByTestId('demo-notice')).toBeVisible();
  const nodes = page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
  // the root: 8 loose sample nodes + the 7 default spaces (their content stays inside them)
  await expect(nodes).toHaveCount(15);

  // no auth UI and no sync in the showcase
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sync', exact: true })).toHaveCount(0);

  // still interactive: adding a node works locally
  await page.getByRole('button', { name: '+ Node' }).click();
  await page.getByText('Event', { exact: true }).click();
  await page.getByLabel('Title').fill('Demo event');
  await page.getByRole('button', { name: 'Today' }).first().click(); // only the start date is required
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(nodes).toHaveCount(16);
  // creating closes the panel so the next "+ Node" starts a fresh form
  await expect(page.getByRole('complementary', { name: 'New node' })).toBeHidden();
  await page.getByRole('button', { name: '+ Node' }).click();
  await expect(page.getByLabel('Title')).toBeDisabled();
  await expect(page.getByLabel('Title')).toHaveValue('');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Kanban' }).click();

  expect(apiCalls, 'demo must not call the API').toEqual([]);
});

test('spaces: the sidebar opens a space, its preset creates inside it, breadcrumbs go back up', async ({ page }) => {
  await page.goto('/');
  const nodes = page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
  const spaces = page.getByRole('navigation', { name: 'Spaces' });
  const crumbs = page.getByRole('navigation', { name: 'Current space' });
  await expect(nodes).toHaveCount(15);

  // into Readings: only its content is shown, and its presets are offered
  await spaces.getByRole('button', { name: 'Readings', exact: true }).click();
  // first interaction: headless software WebGL is still compiling the scene's shaders and
  // holds the main thread for several seconds before React can commit
  await expect(crumbs).toContainText('Home›Readings', { timeout: 20_000 });
  await expect(nodes).toHaveText(['Clean Architecture']);

  // "+ Book" opens the form already typed and sub-typed, with the book's own fields
  await page.getByRole('button', { name: '+ Book' }).click();
  const panel = page.getByRole('complementary', { name: 'New node' });
  await expect(panel).toContainText('New: Book');
  await expect(panel).toContainText('Will be created in Readings');
  await expect(page.getByRole('radio', { name: 'Book' })).toBeChecked();
  await page.getByLabel('Title').fill('Thinking, Fast and Slow');
  await page.getByLabel('Authors').fill('Daniel Kahneman');
  await page.getByLabel('Year').fill('2011');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(nodes).toHaveCount(2);

  // nested space through the tree: Home and Chores › Cleaning holds the shopping list
  await spaces.getByRole('button', { name: 'Home and Chores', exact: true }).click();
  await spaces.getByRole('button', { name: 'Cleaning' }).click();
  await expect(crumbs).toContainText('Home›Home and Chores›Cleaning');
  await expect(nodes).toHaveText(['Shopping list']);
  // presets are inherited from the ancestors
  await expect(page.getByRole('button', { name: '+ Shopping list' })).toBeVisible();

  // breadcrumbs go back up
  await crumbs.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(nodes).toHaveCount(15);
});
