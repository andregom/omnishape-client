import { expect, test } from '@playwright/test';
import { cardPoint, sceneTexts } from './sceneProbe';

/** GitHub Pages flavor (VITE_APP_MODE=demo): seeded, no auth, zero server traffic. */
test('demo build works offline and never calls the server', async ({ page }) => {
  // What must never happen is an API call: that would mean visitor actions leave the browser.
  // (Nothing else leaves localhost either, not even the 3D text font: see the test below.)
  const apiCalls: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/')) apiCalls.push(r.url());
  });

  await page.goto('/');
  await expect(page.getByTestId('demo-notice')).toBeVisible();
  const nodes = page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
  // the root: 8 loose sample nodes + the 7 default spaces (their content stays inside them)
  await expect(nodes).toHaveCount(15);

  // node names: placement chosen in the header (ROADMAP U.4)
  await page.getByLabel('Names').selectOption('below');
  expect(await page.evaluate(async () => (await import('/src/ui/store/graphStore.ts')).useGraphStore.getState().labelPlacement)).toBe('below');
  await page.getByLabel('Names').selectOption('above');
  // the home backdrop is optional (ROADMAP U.11)
  await page.getByRole('combobox', { name: 'Backdrop' }).selectOption('none');
  expect(await page.evaluate(async () => (await import('/src/ui/store/graphStore.ts')).useGraphStore.getState().homeBackdrop)).toBe('none');
  await page.getByRole('combobox', { name: 'Backdrop' }).selectOption('singularity');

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

/**
 * Local-first: with no network at all, the 3D scene and every name still draw. The label font
 * ships with the app (ui/scene/labelFont.ts); it used to come from a CDN, and drei's <Text>
 * suspends the whole scene until its font loads, so offline the 3D view stayed empty.
 */
test('offline (nothing leaves localhost): the 3D scene and every name draw', async ({ page, context }) => {
  const left: string[] = [];
  await context.route(
    (url) => /^https?:$/.test(url.protocol) && url.hostname !== 'localhost',
    (route) => {
      left.push(route.request().url());
      return route.abort('internetdisconnected');
    },
  );
  await page.goto('/');
  await expect(page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem')).toHaveCount(15);
  // all 15 cards, and every name and relation label laid out (troika synced)
  await expect
    .poll(async () => {
      const s = await sceneTexts(page);
      return s.faces === 15 && s.texts > 0 && s.synced === s.texts;
    }, { timeout: 30_000 })
    .toBe(true);
  expect(left, 'nothing may need the network').toEqual([]);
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
  await expect(page.getByRole('radio', { name: 'Book', exact: true })).toBeChecked(); // not "Icon book"
  await page.getByLabel('Title').fill('Thinking, Fast and Slow');
  await page.getByLabel('Authors').fill('Daniel Kahneman');
  await page.getByLabel('Year').fill('2011');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(nodes).toHaveCount(2);

  // nested space through the tree: Home and Chores › Cleaning holds the shopping list
  await spaces.getByRole('button', { name: 'Household', exact: true }).click();
  await spaces.getByRole('button', { name: 'Cleaning', exact: true }).click();
  await expect(crumbs).toContainText('Home›Household›Cleaning');
  await expect(nodes).toHaveText(['Shopping list']);
  // presets are inherited from the ancestors
  await expect(page.getByRole('button', { name: '+ Shopping list' })).toBeVisible();

  // breadcrumbs go back up
  await crumbs.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(nodes).toHaveCount(15);
});

test('shortcuts: under the selected space, fill the form, and are editable in place', async ({ page }) => {
  await page.goto('/');
  const spaces = page.getByRole('navigation', { name: 'Spaces' });
  const crumbs = page.getByRole('navigation', { name: 'Current space' });
  await spaces.getByRole('button', { name: 'Exercises', exact: true }).click();
  await expect(crumbs).toContainText('Home›Exercises', { timeout: 20_000 });

  // the selected space shows its shortcuts in a compact box right under it
  const here = page.getByRole('region', { name: 'Shortcuts · Exercises' });
  await expect(here.getByRole('button', { name: '+ Cardio' })).toBeVisible();

  // a shortcut fills title and items
  await here.getByRole('button', { name: '+ Strength workout' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Strength workout');
  await expect(page.getByRole('checkbox', { name: 'Squats · 3×12' })).toBeVisible();
  await page.getByRole('button', { name: 'Create' }).click();
  // Exercises already holds the demo's training plan (linked to Health: "shared content")
  await expect(
    page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem').filter({ hasText: 'Strength workout' }),
  ).toHaveCount(1);

  // edit in place: rename and remove, saved in the space
  await here.getByRole('button', { name: 'Edit' }).click();
  const cardio = here.getByRole('textbox', { name: 'Rename Cardio' });
  await cardio.fill('Run');
  await cardio.press('Enter'); // saved on Enter/blur
  await here.getByRole('button', { name: 'Remove Stretching' }).click();
  await here.getByRole('button', { name: 'Done' }).click();
  await expect(here.getByRole('button', { name: '+ Run' })).toBeVisible();
  await expect(here.getByRole('button', { name: '+ Stretching' })).toHaveCount(0);

  // "save as shortcut": the form as it is becomes a new shortcut of this space
  await page.getByRole('button', { name: '+ Node' }).click();
  await page.getByText('Event', { exact: true }).click();
  await page.getByLabel('Title').fill('Swimming');
  await page.getByRole('button', { name: 'Save as shortcut in Exercises' }).click();
  await page.getByRole('textbox', { name: 'Shortcut name' }).fill('Swim');
  await page.getByRole('textbox', { name: 'Shortcut name' }).press('Enter');
  await expect(here.getByRole('button', { name: '+ Swim' })).toBeVisible();

  // what was created here is removed here: ✕ on the row (no "Edit" needed), with Undo
  await here.getByRole('button', { name: 'Remove Swim' }).click();
  await expect(here.getByRole('button', { name: '+ Swim' })).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Shortcut “Swim” removed' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(here.getByRole('button', { name: '+ Swim' })).toBeVisible();
  await here.getByRole('button', { name: 'Remove Swim' }).click();
  await expect(here.getByRole('button', { name: '+ Swim' })).toHaveCount(0);
});

test('lifecycle: an event starts now; delete with undo; a space with content needs a choice', async ({ page }) => {
  test.setTimeout(120_000); // long flow (form, +15, panel, delete, undo) on software WebGL
  await page.goto('/');
  const nodes = page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
  await expect(nodes).toHaveCount(15, { timeout: 20_000 });

  // choosing Event pre-fills its start with today (and now)
  await page.getByRole('button', { name: '+ Node' }).click();
  await page.getByText('Event', { exact: true }).click();
  const today = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  await expect(page.getByLabel('Start date', { exact: true })).toHaveValue(today);
  await expect(page.getByLabel('Start time', { exact: true })).not.toHaveValue('');
  // every date/time field starts now (end too), and "+15" adds a quarter hour
  await expect(page.getByLabel('End date', { exact: true })).toHaveValue(today);
  await page.getByLabel('Start time', { exact: true }).fill('10:00');
  await page.getByRole('button', { name: 'Add 15 minutes to Start time' }).click();
  await expect(page.getByLabel('Start time', { exact: true })).toHaveValue('10:15');
  // the end starts "now" too: before 10:15 (e.g. a run after midnight) it would end before it starts
  await page.getByLabel('End time', { exact: true }).fill('11:00');
  await page.getByLabel('Title').fill('Dentist');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(nodes).toHaveCount(16);

  // Household holds one card: the Cleaning program, a space with a list inside
  await page.getByRole('navigation', { name: 'Spaces' }).getByRole('button', { name: 'Household', exact: true }).click();
  await expect(nodes).toHaveText(['Cleaning'], { timeout: 20_000 });
  await page.waitForTimeout(1500); // camera framing of the single card
  await page.mouse.click(...(await cardPoint(page)));
  const panel = page.getByRole('complementary', { name: 'Node details' });
  await expect(panel.getByRole('heading', { name: 'Cleaning' })).toBeVisible();

  // a space with content: no one-click delete, no type change
  await expect(panel.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
  await expect(panel.getByRole('radio', { name: 'Task' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Delete space…' }).click();
  // deleting everything needs the name typed in
  const deleteAll = panel.getByRole('button', { name: /Delete all/ });
  await expect(deleteAll).toBeDisabled();
  await panel.getByRole('textbox', { name: /type “Cleaning”/ }).fill('Cleaning');
  await expect(deleteAll).toBeEnabled();

  // the safe default instead: its content moves up to Household, then the space goes
  await panel.getByRole('button', { name: /Move its 1 item to “Household”/ }).click();
  await expect(nodes).toHaveText(['Shopping list']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(nodes).toHaveText(['Cleaning']);
});

test('an empty space draws no card at all (stray card bug, 2026-12-11)', async ({ page }) => {
  await page.goto('/');
  const nodes = page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
  await expect(nodes).toHaveCount(15, { timeout: 20_000 });
  // Day to Day Life stays empty in the demo (Health and Exercises hold the shared-content sample)
  await page.getByRole('navigation', { name: 'Spaces' }).getByRole('button', { name: 'Day to Day Life', exact: true }).click();
  await expect(page.getByText('“Day to Day Life” is empty')).toBeVisible({ timeout: 20_000 });
  await expect(nodes).toHaveCount(0);
  await page.waitForTimeout(1500);
  // count card instances actually in the scene: the empty hint must not sit over a stray card
  const drawn = await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('@react-three_fiber.js'))!;
    const fiber = await import(url);
    const scene = fiber._roots.get(document.querySelector('canvas')).store.getState().scene;
    let count = 0;
    scene.traverse((o: { isInstancedMesh?: boolean; count?: number }) => {
      if (o.isInstancedMesh) count += o.count ?? 0;
    });
    return count;
  });
  expect(drawn, 'card instances drawn in an empty space').toBe(0);
});

test('links: a node is linked to another from its panel, and the link can be removed', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  const nodes = page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
  await expect(nodes).toHaveCount(15, { timeout: 20_000 });
  // Household holds a single card (Cleaning): the centre of the canvas opens its panel
  await page.getByRole('navigation', { name: 'Spaces' }).getByRole('button', { name: 'Household', exact: true }).click();
  await expect(nodes).toHaveText(['Cleaning'], { timeout: 20_000 });
  await page.waitForTimeout(1500);
  await page.mouse.click(...(await cardPoint(page)));
  const links = page.getByRole('region', { name: 'Links' });
  await links.getByLabel('Link to').selectOption({ label: 'Health' });
  await links.getByLabel('Relation', { exact: true }).selectOption('BLOCKS');
  await links.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(links.getByRole('listitem')).toHaveCount(1);
  await expect(links.getByRole('listitem')).toContainText('→ Health');
  // each link shows its relation, and can be generalised back to a plain Relation in place
  const kind = links.getByRole('combobox', { name: 'Relation with Health' });
  await expect(kind).toHaveValue('BLOCKS');
  await kind.selectOption('REFERENCE');
  await expect(kind).toHaveValue('REFERENCE');
  await links.getByRole('button', { name: 'Remove link with Health' }).click();
  await expect(links.getByRole('listitem')).toHaveCount(0);
});

test('selecting a card opens its panel AND options around it; the icon is chosen per type', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  const nodes = page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
  await expect(nodes).toHaveCount(15, { timeout: 20_000 });
  await page.getByRole('navigation', { name: 'Spaces' }).getByRole('button', { name: 'Household', exact: true }).click();
  await expect(nodes).toHaveText(['Cleaning'], { timeout: 20_000 });
  await page.waitForTimeout(1500);
  await page.mouse.click(...(await cardPoint(page)));

  // both at once: the details in the side panel and the options in the upper semicircle
  const panel = page.getByRole('complementary', { name: 'Node details' });
  await expect(panel.getByRole('heading', { name: 'Cleaning' })).toBeVisible();
  const ring = page.getByRole('toolbar', { name: 'Options for Cleaning' });
  for (const name of ['Open', 'Edit', 'Relations', 'Link', 'Details', 'Delete']) {
    await expect(ring.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await ring.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Title')).toBeFocused();

  // Details: the sheet comes to the front with a double turn (a real rotation, not a slide)
  await panel.getByRole('button', { name: 'Send panel back' }).click();
  // the way back flips once too (mirrored), while the sheet returns to the side
  await expect(panel).toHaveAttribute('data-forward', 'back');
  const back = await panel.evaluate((el) =>
    el.getAnimations().map((a) => (a as CSSAnimation).animationName),
  );
  expect(back).toContain('detail-panel-return');
  await ring.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(panel).toHaveAttribute('data-forward', 'true');
  const spin = await panel.evaluate((el) =>
    el.getAnimations().map((a) => (a as CSSAnimation).animationName),
  );
  expect(spin).toContain('detail-panel-spin');
  // let the sheet settle in the middle of the screen before using it
  // (a finished animation that holds its end state is still listed: wait for "finished", not for none)
  await expect
    .poll(() => panel.evaluate((el) => el.getAnimations().every((a) => a.playState === 'finished')), { timeout: 5_000 })
    .toBe(true);

  // icon: "Auto" by default; only the type's own icons are offered (a space: no task icons)
  await expect(panel.getByRole('radio', { name: 'Auto' })).toBeChecked();
  await expect(panel.getByRole('radio', { name: 'Icon briefcase' })).toBeVisible();
  await expect(panel.getByRole('radio', { name: 'Icon flag' })).toHaveCount(0);
  await panel.getByRole('radio', { name: 'Icon briefcase' }).check({ force: true });
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel.getByRole('radio', { name: 'Icon briefcase' })).toBeChecked();

  // while the sheet is at the front it is the focus: the options around the card step aside
  await expect(ring).toHaveCount(0);
  await panel.getByRole('button', { name: 'Send panel back' }).click();
  // "Open" steps into the space
  await ring.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(nodes).toHaveText(['Shopping list'], { timeout: 20_000 });
});

test('task items: a required item blocks completion (conventional) or warns (simplified)', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  const nodes = page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
  await expect(nodes).toHaveCount(15, { timeout: 20_000 });
  const spaces = page.getByRole('navigation', { name: 'Spaces' });
  await spaces.getByRole('button', { name: 'Household', exact: true }).click();
  await spaces.getByRole('button', { name: 'Cleaning', exact: true }).click();
  await expect(nodes).toHaveText(['Shopping list'], { timeout: 20_000 });
  await page.waitForTimeout(1500);
  await page.mouse.click(...(await cardPoint(page)));
  const panel = page.getByRole('complementary', { name: 'Node details' });
  await expect(panel.getByRole('heading', { name: 'Shopping list' })).toBeVisible();

  // a required check item
  await panel.getByLabel('Item type').selectOption('check');
  await panel.getByPlaceholder('Add a bullet, check, task…').fill('Pay the cleaner');
  await panel.getByPlaceholder('Add a bullet, check, task…').press('Enter');
  await panel.getByRole('button', { name: 'Required: Pay the cleaner' }).click();

  // conventional: completing is blocked and the pending item is listed
  await panel.getByText('Completed', { exact: true }).click();
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText('required items not done yet');
  await expect(panel.getByRole('alert')).toContainText('Pay the cleaner');

  // simplified: it warns, and "Complete anyway" goes through
  await panel.getByLabel('Completion').selectOption('simple');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText('Some items are not done yet');
  await panel.getByRole('button', { name: 'Complete anyway' }).click();
  await expect(panel.getByRole('status')).toContainText('Saved');
});
