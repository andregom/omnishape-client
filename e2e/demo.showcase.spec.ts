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
  await expect(nodes).toHaveCount(8);

  // no auth UI and no sync in the showcase
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sync', exact: true })).toHaveCount(0);

  // still interactive: adding a node works locally
  await page.getByRole('button', { name: '+ Node' }).click();
  await page.getByText('Event', { exact: true }).click();
  await page.getByLabel('Title').fill('Demo event');
  await page.getByRole('button', { name: 'Today' }).first().click(); // only the start date is required
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(nodes).toHaveCount(9);
  // creating closes the panel so the next "+ Node" starts a fresh form
  await expect(page.getByRole('complementary', { name: 'New node' })).toBeHidden();
  await page.getByRole('button', { name: '+ Node' }).click();
  await expect(page.getByLabel('Title')).toBeDisabled();
  await expect(page.getByLabel('Title')).toHaveValue('');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Kanban' }).click();

  expect(apiCalls, 'demo must not call the API').toEqual([]);
});
