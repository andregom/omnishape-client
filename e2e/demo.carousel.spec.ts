import { expect, test, type Locator, type Page } from '@playwright/test';
import { cardPoint, press, pressEl, touchApi, type Input } from './sceneProbe';

/**
 * The card carousel of the sheet at the front and the handwriting pad, with the mouse AND with
 * touch (spec visual-language §3.1 and §4.1). Presses and drags land where a person's would.
 * SHOTS=<dir> also saves screenshots of each step (for the visual review).
 */
const INPUTS: readonly Input[] = ['mouse', 'touch'];
const SHOTS = process.env.SHOTS;

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/** A horizontal drag from a point, with the mouse or one finger, in small steps. */
async function drag(page: Page, input: Input, x: number, y: number, dx: number, opts: { hold?: () => Promise<void> } = {}) {
  const steps = 12;
  if (input === 'mouse') {
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) await page.mouse.move(x + (dx * i) / steps, y);
    await opts.hold?.();
    await page.mouse.up();
    return;
  }
  const touch = await touchApi(page);
  await touch('touchStart', [{ x, y, id: 1 }]);
  for (let i = 1; i <= steps; i++) await touch('touchMove', [{ x: x + (dx * i) / steps, y, id: 1 }]);
  await opts.hold?.();
  await touch('touchEnd', []);
}

/** Draws a polyline on an element, points in [0,1] of its box. */
async function draw(page: Page, input: Input, el: Locator, points: readonly [number, number][]) {
  const b = (await el.boundingBox())!;
  const at = ([u, v]: readonly [number, number]) => ({ x: b.x + u * b.width, y: b.y + v * b.height });
  if (input === 'mouse') {
    const p0 = at(points[0]);
    await page.mouse.move(p0.x, p0.y);
    await page.mouse.down();
    for (const p of points.slice(1)) {
      const q = at(p);
      await page.mouse.move(q.x, q.y, { steps: 6 });
    }
    await page.mouse.up();
    return;
  }
  const touch = await touchApi(page);
  await touch('touchStart', [{ ...at(points[0]), id: 1 }]);
  for (let i = 1; i < points.length; i++) {
    const a = at(points[i - 1]);
    const c = at(points[i]);
    for (let k = 1; k <= 6; k++) await touch('touchMove', [{ x: a.x + ((c.x - a.x) * k) / 6, y: a.y + ((c.y - a.y) * k) / 6, id: 1 }]);
  }
  await touch('touchEnd', []);
}

/** Press the part of a side card that shows (it is cut off at the edge of the scene, by design). */
async function pressSideCard(page: Page, input: Input, card: Locator) {
  const b = (await card.boundingBox())!;
  const area = (await page.locator('main').boundingBox())!;
  const x0 = Math.max(b.x, area.x);
  const x1 = Math.min(b.x + b.width, area.x + area.width);
  await press(page, input, (x0 + x1) / 2, b.y + b.height / 2);
}

async function openAtFront(page: Page, input: Input) {
  await page.goto('/');
  const nodes = page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
  await expect(nodes).toHaveCount(15, { timeout: 20_000 });
  await page.waitForTimeout(2500); // cards glide out of the singularity
  await press(page, input, ...(await cardPoint(page)));
  const panel = page.getByRole('complementary', { name: 'Node details' });
  const heading = panel.getByRole('heading', { level: 2 });
  await expect(heading).toBeVisible();
  await page.waitForTimeout(1500);
  const title = (await heading.textContent())!;
  const ring = page.getByRole('toolbar', { name: `Options for ${title}` });
  await pressEl(page, input, ring.getByRole('button', { name: 'Details', exact: true }));
  await expect(panel).toHaveAttribute('data-forward', 'true');
  await page.waitForTimeout(1400); // the flip to the front
  return { panel, heading, title };
}

/**
 * After a turn the sheet is AT REST: no transform of the carousel left on it (flat, facing the
 * view) and centred in the stage. Catches a turn frozen half-way (bug 2026-12-16: the sheet
 * tilted and off screen after the dots' arrows).
 */
async function expectAtRest(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const centre = document.querySelector<HTMLElement>('.carousel-centre')!;
          const sheet = document.querySelector<HTMLElement>('.detail-panel')!.getBoundingClientRect();
          const stage = document.querySelector<HTMLElement>('.card-carousel')!.getBoundingClientRect();
          return { transform: centre.style.transform, off: Math.round(Math.abs(sheet.x + sheet.width / 2 - (stage.x + stage.width / 2))) };
        }),
      { timeout: 4000 },
    )
    .toEqual({ transform: '', off: 0 });
}

for (const input of INPUTS) {
  test.describe(`${input}`, () => {
    test.use({ viewport: { width: 1100, height: 760 }, hasTouch: input === 'touch' });

    test(`${input}: the node's panels turn by button, side card, dot, swipe and keys; a drag is never a click`, async ({ page }) => {
      test.setTimeout(150_000);
      const { panel, heading, title } = await openAtFront(page, input);
      const nav = page.getByRole('navigation', { name: 'Panels of this node' });
      await expect(nav).toBeVisible();
      await expect(panel).toHaveAttribute('data-panel', 'details');
      const handCard = page.getByRole('button', { name: 'Show Handwritten notes' });
      await expect(handCard).toBeVisible();
      await shot(page, `${input}-1-carousel`);

      // an edit not saved yet survives a trip to another panel
      const titleField = panel.getByLabel('Title');
      await titleField.fill(`${title} (draft)`);

      // the visible twin of the gesture: ›
      await pressEl(page, input, nav.getByRole('button', { name: 'Next panel' }));
      if (input === 'mouse') {
        await page.waitForTimeout(140);
        await shot(page, `${input}-2-turning`);
      }
      await expect(panel).toHaveAttribute('data-panel', 'handwriting');
      await expect(panel.getByRole('img', { name: /^Drawing area/ })).toBeVisible();
      await expect(heading).toHaveText(title); // the same node: only its panel changed
      await expectAtRest(page);
      await shot(page, `${input}-2b-handwriting-panel`);

      // the side card on the left: back to the information, the draft still there
      await pressSideCard(page, input, page.getByRole('button', { name: 'Show Information' }));
      await expect(panel).toHaveAttribute('data-panel', 'details');
      await expectAtRest(page);
      await expect(titleField).toHaveValue(`${title} (draft)`);
      await titleField.fill(title);

      // the named dot of a panel
      await pressEl(page, input, nav.getByRole('button', { name: 'Handwritten notes' }));
      await expect(panel).toHaveAttribute('data-panel', 'handwriting');
      await expectAtRest(page);
      await pressEl(page, input, nav.getByRole('button', { name: 'Information' }));
      await expectAtRest(page);

      // swipe the sheet to the left: the next panel comes in
      const hb = (await heading.boundingBox())!;
      await drag(page, input, hb.x + hb.width / 2, hb.y + hb.height / 2, -260, {
        hold: async () => shot(page, `${input}-3-mid-swipe`),
      });
      await expect(panel).toHaveAttribute('data-panel', 'handwriting');
      await expectAtRest(page);
      await drag(page, input, hb.x + hb.width / 2, hb.y + hb.height / 2, 260);
      await expect(panel).toHaveAttribute('data-panel', 'details');
      await expectAtRest(page);

      // drag ≠ click: dragging the side card away (past the end) springs back, and never opens it
      const rb = (await handCard.boundingBox())!;
      await drag(page, input, Math.min(rb.x + 60, 1100 - 60), rb.y + rb.height / 2, 200);
      await expectAtRest(page);
      await expect(panel).toHaveAttribute('data-panel', 'details');

      // a press that barely moves is a click: on the sheet it does nothing
      await drag(page, input, hb.x + hb.width / 2, hb.y + hb.height / 2, 3);
      await page.waitForTimeout(500);
      await expect(panel).toHaveAttribute('data-panel', 'details');

      // keys: → and ← (outside text fields), stopping at the ends
      await nav.getByRole('button', { name: 'Next panel' }).focus();
      await page.keyboard.press('ArrowRight');
      await expect(panel).toHaveAttribute('data-panel', 'handwriting');
      await page.keyboard.press('ArrowRight'); // the last panel: nowhere further
      await expectAtRest(page);
      await expect(panel).toHaveAttribute('data-panel', 'handwriting');
      await page.keyboard.press('ArrowLeft');
      await expect(panel).toHaveAttribute('data-panel', 'details');
      // ...but inside the title field the arrows move the caret
      await titleField.focus();
      await page.keyboard.press('ArrowRight');
      await expect(panel).toHaveAttribute('data-panel', 'details');

      // send back: the row goes away, the sheet returns to the side showing the information
      await pressEl(page, input, nav.getByRole('button', { name: 'Next panel' }));
      await expect(panel).toHaveAttribute('data-panel', 'handwriting');
      await pressEl(page, input, panel.getByRole('button', { name: 'Send panel back' }));
      await expect(nav).toHaveCount(0);
      await expect(panel).toHaveAttribute('data-panel', 'details');
    });

    test(`${input}: handwritten notes — draw, undo, clear, saved by themselves; the node page shows the ink`, async ({ page }) => {
      test.setTimeout(150_000);
      const { panel, title } = await openAtFront(page, input);
      await pressEl(page, input, page.getByRole('navigation', { name: 'Panels of this node' }).getByRole('button', { name: 'Next panel' }));
      await expectAtRest(page);
      const pad = panel.getByRole('img', { name: /^Drawing area/ });
      await expect(pad).toHaveAccessibleName('Drawing area, 0 strokes');

      // an "S" and a line; Undo takes the line back; Clear and Undo bring both back
      await draw(page, input, pad, [
        [0.7, 0.2],
        [0.3, 0.25],
        [0.35, 0.5],
        [0.65, 0.55],
        [0.6, 0.8],
        [0.25, 0.82],
      ]);
      await draw(page, input, pad, [
        [0.15, 0.9],
        [0.85, 0.9],
      ]);
      await expect(pad).toHaveAccessibleName('Drawing area, 2 strokes');
      await expectAtRest(page); // drawing never turned the carousel
      await shot(page, `${input}-4-drawing`);
      await pressEl(page, input, panel.getByRole('button', { name: /Undo/ }));
      await expect(pad).toHaveAccessibleName('Drawing area, 1 strokes');
      await pressEl(page, input, panel.getByRole('button', { name: 'Clear' }));
      await expect(pad).toHaveAccessibleName('Drawing area, 0 strokes');
      await pressEl(page, input, panel.getByRole('button', { name: /Undo/ }));
      await expect(pad).toHaveAccessibleName('Drawing area, 1 strokes');
      await expect(panel.getByText('Saved')).toBeVisible(); // no Save button: saved as you draw

      // saved in the node (metadata.ink, ADR-006)
      // (by the selected node, not by title: the demo has two "TASK demo")
      const saved = await page.evaluate(async () => {
        const { useGraphStore } = await import('/src/ui/store/graphStore.ts');
        const st = useGraphStore.getState();
        const n = st.nodes.find((x: { id: string }) => x.id === st.selectedId)!;
        return n.metadata.ink as { v: number; s: { d: string }[] };
      });
      expect(saved.v).toBe(1);
      expect(saved.s).toHaveLength(1);
      expect(saved.s[0].d.split(' ').length).toBeGreaterThan(5);

      // back on the information, the side card shows the ink
      await pressSideCard(page, input, page.getByRole('button', { name: 'Show Information' }));
      await expect(page.getByRole('button', { name: 'Show Handwritten notes' }).getByRole('img', { name: `Handwriting of ${title}` })).toBeVisible();
      await expectAtRest(page);
      await shot(page, `${input}-4b-ink-side-card`);

      // its own page: a route (#/node/<id>) that shows the ink; Back returns to the space
      await pressEl(page, input, panel.getByRole('button', { name: 'Open page' }));
      const nodePage = page.getByRole('region', { name: 'Node page' });
      await expect(nodePage.getByRole('heading', { name: title })).toBeVisible();
      await expect(nodePage.getByRole('img', { name: `Handwriting of ${title}` })).toBeVisible();
      expect(new URL(page.url()).hash).toMatch(/^#\/node\//);
      await page.waitForTimeout(500);
      await shot(page, `${input}-5-node-page`);
      await pressEl(page, input, nodePage.getByRole('button', { name: /Back to the space/ }));
      await expect(nodePage).toHaveCount(0);
      expect(new URL(page.url()).hash).toBe('');
      // the browser's Back closes it too
      await pressEl(page, input, panel.getByRole('button', { name: 'Open page' }));
      await expect(nodePage).toBeVisible();
      await page.goBack();
      await expect(nodePage).toHaveCount(0);
      await expect(panel).toBeVisible(); // the space is as it was left
    });
  });
}

// visual review only (SHOTS=<dir>): the carousel on a phone, where the side cards peek in
test('phone: carousel shots', async ({ page }) => {
  test.skip(!SHOTS, 'screenshots only');
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await openAtFront(page, 'mouse');
  await shot(page, 'phone-1-carousel');
  await page.getByRole('button', { name: 'Next panel' }).click();
  await page.waitForTimeout(160);
  await shot(page, 'phone-2-turning');
  await expectAtRest(page);
  await shot(page, 'phone-3-handwriting');
});
