import { expect, test, type Page } from '@playwright/test';
import { camera, cardPoint, dist, press, pressEl, touchApi, type Input } from './sceneProbe';

/**
 * Interaction matrix: every scenario runs TWICE, with the mouse and with touch (a hybrid laptop
 * and phones use both; spec visual-language §3.1, touch first). Presses land on the element's
 * centre like a person's would, so a layer that swallows or leaks events is caught.
 */
const INPUTS: readonly Input[] = ['mouse', 'touch'];

async function openSpace(page: Page, input: Input, space: string, only: string) {
  await page.goto('/');
  const nodes = page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
  await expect(nodes).toHaveCount(15, { timeout: 20_000 });
  await pressEl(page, input, page.getByRole('navigation', { name: 'Spaces' }).getByRole('button', { name: space, exact: true }));
  await expect(nodes).toHaveText([only], { timeout: 20_000 });
  await page.waitForTimeout(2500); // camera framing of the single card
  return nodes;
}

/** An empty spot on the left of the scene: away from the card, its options and the panel. */
async function emptySpot(page: Page): Promise<[number, number]> {
  const b = (await page.locator('canvas').boundingBox())!;
  return [b.x + b.width * 0.15, b.y + b.height * 0.6];
}

for (const input of INPUTS) {
  test.describe(`${input}`, () => {
    test.use({ viewport: { width: 1100, height: 760 }, hasTouch: input === 'touch' });

    test(`${input}: selecting a card shows panel + options; Edit, Details, Send back, Delete/Undo, Open`, async ({ page }) => {
      test.setTimeout(150_000);
      const nodes = await openSpace(page, input, 'Health', 'Nutritionist appointment');
      await press(page, input, ...(await cardPoint(page)));
      const panel = page.getByRole('complementary', { name: 'Node details' });
      await expect(panel.getByRole('heading', { name: 'Nutritionist appointment' })).toBeVisible();
      await page.waitForTimeout(1500);
      const ring = page.getByRole('toolbar', { name: 'Options for Nutritionist appointment' });
      for (const name of ['Edit', 'Relations', 'Link', 'Details', 'Delete']) {
        await expect(ring.getByRole('button', { name, exact: true })).toBeVisible();
      }

      // Edit: the sheet comes forward with the title ready to type
      await pressEl(page, input, ring.getByRole('button', { name: 'Edit', exact: true }));
      await expect(panel).toHaveAttribute('data-forward', 'true');
      await expect(page.getByLabel('Title')).toBeFocused();
      await page.waitForTimeout(1300);
      // the options step aside while the sheet is at the front; Send back brings them back
      await expect(ring).toHaveCount(0);
      await pressEl(page, input, panel.getByRole('button', { name: 'Send panel back' }));
      await expect(panel).toHaveAttribute('data-forward', 'back');
      await page.waitForTimeout(1300);
      await expect(ring.getByRole('button', { name: 'Details', exact: true })).toBeVisible();

      // Details: forward again (and back)
      await pressEl(page, input, ring.getByRole('button', { name: 'Details', exact: true }));
      await expect(panel).toHaveAttribute('data-forward', 'true');
      await page.waitForTimeout(1300);
      await pressEl(page, input, panel.getByRole('button', { name: 'Send panel back' }));
      await page.waitForTimeout(1300);

      // Delete with Undo
      await pressEl(page, input, ring.getByRole('button', { name: 'Delete', exact: true }));
      await expect(nodes).toHaveCount(0);
      await pressEl(page, input, page.getByRole('button', { name: 'Undo' }));
      await expect(nodes).toHaveText(['Nutritionist appointment']);

      // Open (a space): steps into it
      await openSpace(page, input, 'Household', 'Cleaning');
      await press(page, input, ...(await cardPoint(page)));
      await page.waitForTimeout(1500);
      await pressEl(page, input, page.getByRole('toolbar', { name: 'Options for Cleaning' }).getByRole('button', { name: 'Open', exact: true }));
      await expect(page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem')).toHaveText(['Shopping list'], { timeout: 20_000 });
    });

    test(`${input}: the Trail menu follows a link into another space, and nothing is left stuck`, async ({ page }) => {
      test.setTimeout(120_000);
      await openSpace(page, input, 'Health', 'Nutritionist appointment');
      await press(page, input, ...(await cardPoint(page)));
      const panel = page.getByRole('complementary', { name: 'Node details' });
      await expect(panel.getByRole('heading', { name: 'Nutritionist appointment' })).toBeVisible();
      await page.waitForTimeout(2000);

      // pressing the menu reaches the menu (it never falls through to the scene and deselects)
      const trail = page.getByRole('combobox', { name: 'Trail' });
      await pressEl(page, input, trail);
      await page.waitForTimeout(500);
      await expect(panel.getByRole('heading', { name: 'Nutritionist appointment' })).toBeVisible();
      const stop = await trail.locator('option', { hasText: 'Training plan' }).first().getAttribute('value');
      await trail.selectOption(stop!);
      await expect(page.getByRole('navigation', { name: 'Current space' })).toContainText('Exercises', { timeout: 20_000 });
      await expect(panel.getByRole('heading', { name: 'Training plan' })).toBeVisible();

      // nothing stuck after the trip (reported: touch stopped working right after the menu):
      // the camera still turns, and a press on a card still selects it
      const [mx, my] = await emptySpot(page);
      const turnBefore = await camera(page);
      if (input === 'touch') {
        const touch = await touchApi(page);
        await touch('touchStart', [{ x: mx, y: my }]);
        for (let i = 1; i <= 10; i++) await touch('touchMove', [{ x: mx + 14 * i, y: my }]);
        await touch('touchEnd', []);
      } else {
        await page.mouse.move(mx, my);
        await page.mouse.down();
        await page.mouse.move(mx + 140, my, { steps: 10 });
        await page.mouse.up();
      }
      await page.waitForTimeout(700);
      expect(dist(turnBefore.pos, (await camera(page)).pos), 'the camera still turns after the Trail').toBeGreaterThan(0.05);
      await press(page, input, mx, my); // deselect
      await expect(panel).toBeHidden();
      await page.waitForTimeout(1500);
      await press(page, input, ...(await cardPoint(page)));
      await expect(panel.getByRole('heading', { name: 'Training plan' })).toBeVisible();

      if (input === 'mouse') {
        const [ex, ey] = await emptySpot(page);
        await page.mouse.move(ex, ey);
        await page.mouse.move(ex + 2, ey + 2);
        await expect.poll(() => page.evaluate(() => document.body.style.cursor)).toBe('');
      }
    });

    test(`${input}: Link from the options to a node in another space; ✕ and Esc abort`, async ({ page }) => {
      test.setTimeout(150_000);
      await openSpace(page, input, 'Health', 'Nutritionist appointment');
      const select = async () => {
        await press(page, input, ...(await cardPoint(page)));
        await page.waitForTimeout(1500);
      };
      const panel = page.getByRole('complementary', { name: 'Node details' });
      const ring = page.getByRole('toolbar', { name: 'Options for Nutritionist appointment' });
      const hint = page.getByRole('status').filter({ hasText: 'Linking from “Nutritionist appointment”' });

      // ✕ aborts
      await select();
      await pressEl(page, input, ring.getByRole('button', { name: 'Link', exact: true }));
      await expect(panel).toBeHidden(); // back to the space
      await expect(hint).toBeVisible();
      await pressEl(page, input, hint.getByRole('button', { name: 'Cancel link' }));
      await expect(hint).toBeHidden();

      // Esc aborts
      await select();
      await pressEl(page, input, ring.getByRole('button', { name: 'Link', exact: true }));
      await expect(hint).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(hint).toBeHidden();

      // the other node lives in another space: the pending link survives the trip
      await select();
      await pressEl(page, input, ring.getByRole('button', { name: 'Link', exact: true }));
      await expect(hint).toBeVisible();
      await pressEl(page, input, page.getByRole('navigation', { name: 'Spaces' }).getByRole('button', { name: 'Household', exact: true }));
      await expect(page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem')).toHaveText(['Cleaning'], { timeout: 20_000 });
      await page.waitForTimeout(2500);
      await press(page, input, ...(await cardPoint(page)));
      await expect(hint).toBeHidden();
      // made: Cleaning's panel lists it
      await press(page, input, ...(await cardPoint(page)));
      await expect(page.getByRole('region', { name: 'Links' }).getByRole('listitem').filter({ hasText: 'Nutritionist appointment' })).toHaveCount(1);
    });

    test(`${input}: camera free, locked around a selected card, and free again after deselecting`, async ({ page }) => {
      test.setTimeout(180_000);
      await openSpace(page, input, 'Household', 'Cleaning');
      const [ex, ey] = await emptySpot(page);
      const touch = input === 'touch' ? await touchApi(page) : null;

      const orbit = async (dx: number) => {
        if (touch) {
          await touch('touchStart', [{ x: ex, y: ey }]);
          for (let i = 1; i <= 10; i++) await touch('touchMove', [{ x: ex + (dx * i) / 10, y: ey }]);
          await touch('touchEnd', []);
        } else {
          await page.mouse.move(ex, ey);
          await page.mouse.down();
          await page.mouse.move(ex + dx, ey, { steps: 10 });
          await page.mouse.up();
        }
        await page.waitForTimeout(700);
      };
      const zoom = async (cx = ex, cy = ey, spreadFrom = 260, spreadTo = 80) => {
        if (touch) {
          const at = (s: number) => [
            { x: cx - s / 2, y: cy, id: 0 },
            { x: cx + s / 2, y: cy, id: 1 },
          ];
          await touch('touchStart', at(spreadFrom));
          for (let i = 1; i <= 10; i++) await touch('touchMove', at(spreadFrom + ((spreadTo - spreadFrom) * i) / 10));
          await touch('touchEnd', []);
        } else {
          await page.mouse.move(cx, cy);
          await page.mouse.wheel(0, spreadTo < spreadFrom ? 300 : -300);
        }
        await page.waitForTimeout(700);
      };
      const pan = async (dx: number) => {
        if (touch) {
          const at = (s: number) => [
            { x: ex - 60 + s, y: ey, id: 0 },
            { x: ex + 60 + s, y: ey, id: 1 },
          ];
          await touch('touchStart', at(0));
          for (let i = 1; i <= 10; i++) await touch('touchMove', at((dx * i) / 10));
          await touch('touchEnd', []);
        } else {
          await page.mouse.move(ex, ey);
          await page.mouse.down({ button: 'right' });
          await page.mouse.move(ex + dx, ey, { steps: 10 });
          await page.mouse.up({ button: 'right' });
        }
        await page.waitForTimeout(700);
      };
      const range = (c: { pos: number[]; target: number[] }) => dist(c.pos, c.target);

      // 1) nothing selected: orbit, zoom and pan all work
      let before = await camera(page);
      await orbit(140);
      expect(dist(before.pos, (await camera(page)).pos), 'orbit').toBeGreaterThan(0.2);
      before = await camera(page);
      await zoom();
      expect(Math.abs(range(await camera(page)) - range(before)), 'zoom').toBeGreaterThan(0.1);
      before = await camera(page);
      await pan(120);
      expect(dist(before.target, (await camera(page)).target), 'pan').toBeGreaterThan(0.1);

      // 2) select: locked at the centre; orbit turns around the card, zoom in a short range, no pan
      await press(page, input, ...(await cardPoint(page)));
      await expect(page.getByRole('complementary', { name: 'Node details' })).toBeVisible();
      await page.waitForTimeout(2500);
      before = await camera(page, 'Cleaning');
      await orbit(160);
      let after = await camera(page, 'Cleaning');
      expect(dist(before.pos, after.pos), 'orbit while selected').toBeGreaterThan(0.2);
      expect(Math.hypot(after.card![0] - before.card![0], after.card![1] - before.card![1]), 'the locked card stays put').toBeLessThan(40);
      // limited freedom: even a long drag turns the view only a little around the card (±35°)
      const azimuth = (c: { pos: number[]; target: number[] }) => Math.atan2(c.pos[0] - c.target[0], c.pos[2] - c.target[2]);
      before = await camera(page, 'Cleaning');
      await orbit(700);
      after = await camera(page, 'Cleaning');
      let turn = Math.abs(azimuth(after) - azimuth(before));
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      expect(turn, 'orbit is limited while a card is selected').toBeLessThan(1.25);
      expect(Math.hypot(after.card![0] - before.card![0], after.card![1] - before.card![1]), 'still centred').toBeLessThan(40);
      await orbit(-700); // back toward the middle of the range
      before = after;
      await zoom(ex, ey, 80, 260);
      after = await camera(page, 'Cleaning');
      expect(Math.abs(range(after) - range(before)), 'zoom while selected').toBeGreaterThan(0.1);
      expect(range(after)).toBeGreaterThanOrEqual(3.9);
      expect(range(after)).toBeLessThanOrEqual(11.1);
      if (touch) {
        // regression: a pinch with one finger ON the selected card used to start dragging it and
        // switch the camera off (the pinch did nothing)
        // (the zoom above went in to the minimum: this pinch goes OUT; finger 0 starts on the card)
        before = await camera(page, 'Cleaning');
        await zoom(before.card![0] + 110, before.card![1], 220, 40);
        expect(Math.abs(range(await camera(page, 'Cleaning')) - range(before)), 'pinch starting on the card').toBeGreaterThan(0.1);
      }
      // a gesture that starts ON the selected card moves the camera (never drags the card)
      {
        const [cx, cy] = await cardPoint(page, 'Cleaning');
        const b0 = await camera(page, 'Cleaning');
        // the previous orbit left the camera at one end of its range: drag both ways, so one of
        // them turns away from the limit
        const dragFromCard = async (dx: number) => {
          if (touch) {
            await touch('touchStart', [{ x: cx, y: cy }]);
            for (let i = 1; i <= 10; i++) await touch('touchMove', [{ x: cx + (dx * i) / 10, y: cy }]);
            await touch('touchEnd', []);
          } else {
            await page.mouse.move(cx, cy);
            await page.mouse.down();
            await page.mouse.move(cx + dx, cy, { steps: 10 });
            await page.mouse.up();
          }
          await page.waitForTimeout(700);
        };
        await dragFromCard(120);
        let b1 = await camera(page, 'Cleaning');
        if (dist(b0.pos, b1.pos) <= 0.05) {
          await dragFromCard(-120);
          b1 = await camera(page, 'Cleaning');
        }
        expect(dist(b0.pos, b1.pos), 'a drag on the selected card turns the camera').toBeGreaterThan(0.05);
        expect(Math.hypot(b1.card![0] - b0.card![0], b1.card![1] - b0.card![1]), 'and the card stays at the centre').toBeLessThan(40);
        await expect(page.getByRole('complementary', { name: 'Node details' })).toBeVisible(); // still selected
      }
      before = await camera(page, 'Cleaning');
      await pan(160);
      expect(dist(before.target, (await camera(page, 'Cleaning')).target), 'no pan away from the locked card').toBeLessThan(0.15);

      // 3) deselect on empty space: free again
      await press(page, input, ex, ey);
      await expect(page.getByRole('complementary', { name: 'Node details' })).toBeHidden();
      await page.waitForTimeout(2000);
      before = await camera(page);
      await orbit(-140);
      expect(dist(before.pos, (await camera(page)).pos), 'orbit after deselecting').toBeGreaterThan(0.2);
      before = await camera(page);
      await pan(120);
      expect(dist(before.target, (await camera(page)).target), 'pan after deselecting').toBeGreaterThan(0.1);
    });

    test(`${input}: a selected card in the full cloud stays at the focus distance; the scene behind its options blurs`, async ({ page }) => {
      test.setTimeout(120_000);
      // the slow "Move" orbit off: the camera only moves because of the selection
      await page.addInitScript(() => localStorage.setItem('omnishape.motion', 'off'));
      await page.goto('/');
      await expect(page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem')).toHaveCount(15, { timeout: 20_000 });
      await page.waitForTimeout(4000); // the cards emerge from the singularity
      const veil = page.locator('.focus-veil');
      await expect(veil).toBeHidden();

      await press(page, input, ...(await cardPoint(page, 'NOTE demo')));
      const panel = page.getByRole('complementary', { name: 'Node details' });
      await expect(panel.getByRole('heading', { name: 'NOTE demo' })).toBeVisible();
      await page.waitForTimeout(3000);
      // regression: the lock's far limit, measured from the orbit centre still gliding in from the
      // cloud's centre, pulled the camera to the lock minimum (4) and the card filled the screen
      const cam = await camera(page, 'NOTE demo');
      expect(dist(cam.pos, cam.target), 'the card stays where the focus put it').toBeGreaterThan(5);
      expect(dist(cam.pos, cam.target)).toBeLessThanOrEqual(11.1);

      // the options are open: the scene behind them is veiled, the options stay pressable
      await expect(veil).toBeVisible();
      await expect(veil).toHaveClass(/is-on/);
      const ring = page.getByRole('toolbar', { name: 'Options for NOTE demo' });
      await pressEl(page, input, ring.getByRole('button', { name: 'Details', exact: true }));
      await expect(panel).toHaveAttribute('data-forward', 'true');
      // the sheet at the front is the focus: the options and the veil step aside
      await expect(veil).not.toHaveClass(/is-on/);
      await expect(veil).toBeHidden({ timeout: 2000 });
      await pressEl(page, input, panel.getByRole('button', { name: 'Send panel back' }));
      await expect(veil).toHaveClass(/is-on/);

      // deselect: the veil fades out and leaves nothing behind
      await pressEl(page, input, panel.getByRole('button', { name: 'Close' }));
      await expect(panel).toBeHidden();
      await expect(veil).toBeHidden({ timeout: 2000 });
    });

    test(`${input}: an edited node, saved and selected again later, slides in (no stray flip)`, async ({ page }) => {
      test.setTimeout(120_000);
      await openSpace(page, input, 'Health', 'Nutritionist appointment');
      const panel = page.getByRole('complementary', { name: 'Node details' });
      const ring = page.getByRole('toolbar', { name: 'Options for Nutritionist appointment' });

      // edit and save: the sheet stays at the front (no rebuild, no replay of the flip)
      await press(page, input, ...(await cardPoint(page)));
      await expect(panel.getByRole('heading', { name: 'Nutritionist appointment' })).toBeVisible();
      await page.waitForTimeout(1500);
      await pressEl(page, input, ring.getByRole('button', { name: 'Edit', exact: true }));
      await expect(panel).toHaveAttribute('data-forward', 'true');
      await page.waitForTimeout(1300);
      const sheet = await panel.elementHandle();
      await pressEl(page, input, panel.getByRole('button', { name: 'Today' }).first()); // an event needs its start
      await pressEl(page, input, panel.getByRole('button', { name: 'Save', exact: true }));
      await expect(panel.getByText('Saved', { exact: true })).toBeVisible();
      expect(await sheet!.evaluate((el) => el.isConnected), 'saving does not rebuild the sheet').toBe(true);
      await expect(panel).toHaveAttribute('data-forward', 'true');
      await pressEl(page, input, panel.getByRole('button', { name: 'Send panel back' }));
      await expect(panel).toHaveAttribute('data-forward', 'back'); // the one return flip
      await page.waitForTimeout(1300);

      // deselect, then select it again: it only slides in (the old flip must not replay)
      await press(page, input, ...(await emptySpot(page)));
      await expect(panel).toBeHidden();
      await page.waitForTimeout(1500);
      await press(page, input, ...(await cardPoint(page)));
      await expect(panel.getByRole('heading', { name: 'Nutritionist appointment' })).toBeVisible();
      await expect(panel, 'selecting an edited node again is a plain slide-in').toHaveAttribute('data-forward', 'false');
    });

    test(`${input}: shortcut ✕ removes with Undo; the sidebar collapses to icons and expands`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.goto('/');
      await expect(page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem')).toHaveCount(15, { timeout: 20_000 });
      const spaces = page.getByRole('navigation', { name: 'Spaces' });
      await pressEl(page, input, spaces.getByRole('button', { name: 'Exercises', exact: true }));
      const box = page.getByRole('region', { name: 'Shortcuts · Exercises' });
      // right after loading, the scene's start-up (shader compiles) holds the page for seconds in
      // this software-GL browser, mouse and touch alike: the same 20 s as every other navigation
      await expect(box.getByRole('button', { name: '+ Cardio' })).toBeVisible({ timeout: 20_000 });
      await pressEl(page, input, box.getByRole('button', { name: 'Remove Cardio' }));
      await expect(box.getByRole('button', { name: '+ Cardio' })).toHaveCount(0);
      await expect(page.getByRole('status').filter({ hasText: 'Shortcut “Cardio” removed' })).toBeVisible();
      await pressEl(page, input, page.getByRole('button', { name: 'Undo' }));
      await expect(box.getByRole('button', { name: '+ Cardio' })).toBeVisible();

      // the sidebar: collapse to icons (narrow), navigate from an icon, expand back
      await pressEl(page, input, page.getByRole('button', { name: 'Collapse sidebar' }));
      const width = await spaces.evaluate((el) => (el.parentElement as HTMLElement).getBoundingClientRect().width);
      expect(width, 'collapsed sidebar is narrow').toBeLessThan(80);
      await pressEl(page, input, spaces.getByRole('button', { name: 'Health', exact: true }));
      await expect(page.getByRole('navigation', { name: 'Current space' })).toContainText('Health');
      await pressEl(page, input, page.getByRole('button', { name: 'Expand sidebar' }));
      await expect(spaces.getByRole('button', { name: 'Exercises', exact: true })).toBeVisible();
    });

    test(`${input}: Orbits arranges the cloud and a card on an orbit is pressed; the backdrop chip cycles to the solar system`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.goto('/');
      await expect(page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem')).toHaveCount(15, { timeout: 20_000 });
      // the demo never syncs: no Sync button, whatever the outbox holds
      await expect(page.getByRole('button', { name: 'Sync', exact: true })).toHaveCount(0);

      // Orbits: the 3D cloud in orbits; another layout and back keeps it; Cloud 3D is the sphere again
      const orbits = page.getByRole('button', { name: 'Orbits', exact: true });
      const sphere = page.getByRole('button', { name: 'Cloud 3D', exact: true });
      await pressEl(page, input, orbits);
      await expect(orbits).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
      await expect(sphere).toHaveAttribute('aria-pressed', 'false');
      await page.waitForTimeout(2500); // cards glide onto their orbits, the camera frames them

      // a card on the innermost orbit (spaces) is pressed like anywhere else: the panel opens
      await press(page, input, ...(await cardPoint(page, 'Household')));
      const panel = page.getByRole('complementary', { name: 'Node details' });
      await expect(panel.getByRole('heading', { name: 'Household' })).toBeVisible({ timeout: 20_000 });
      await press(page, input, ...(await emptySpot(page)));
      await expect(panel).toBeHidden();

      await pressEl(page, input, page.getByRole('button', { name: 'Kanban', exact: true }));
      await expect(orbits).toHaveAttribute('aria-pressed', 'false');
      await pressEl(page, input, orbits);
      await expect(orbits).toHaveAttribute('aria-pressed', 'true');
      await pressEl(page, input, sphere);
      await expect(sphere).toHaveAttribute('aria-pressed', 'true');
      await expect(orbits).toHaveAttribute('aria-pressed', 'false');

      // the backdrop chip (top right of the scene) cycles singularity -> solar system -> none -> singularity
      const chip = page.getByRole('button', { name: 'Backdrop', exact: true });
      const select = page.getByRole('combobox', { name: 'Backdrop' });
      for (const next of ['solar', 'none', 'singularity']) {
        await pressEl(page, input, chip);
        await expect(select).toHaveValue(next);
      }
      await select.selectOption('solar');
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      await expect(chip).toHaveAttribute('title', 'Backdrop: Solar system');
      await select.selectOption('singularity');
    });
  });
}
