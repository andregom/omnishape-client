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

async function openAtFront(page: Page, input: Input) {
  await page.goto('/');
  const nodes = page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
  await expect(nodes).toHaveCount(15, { timeout: 20_000 });
  await page.waitForTimeout(2500); // cards glide out of the singularity
  const titles = await nodes.allTextContents();
  await press(page, input, ...(await cardPoint(page)));
  const panel = page.getByRole('complementary', { name: 'Node details' });
  const heading = panel.getByRole('heading', { level: 2 });
  await expect(heading).toBeVisible();
  await page.waitForTimeout(1500);
  const first = (await heading.textContent())!;
  const ring = page.getByRole('toolbar', { name: `Options for ${first}` });
  await pressEl(page, input, ring.getByRole('button', { name: 'Details', exact: true }));
  await expect(panel).toHaveAttribute('data-forward', 'true');
  await page.waitForTimeout(1400); // the flip to the front
  const at = (title: string, step: number) => titles[(titles.indexOf(title) + step + titles.length) % titles.length];
  return { panel, heading, first, at };
}

for (const input of INPUTS) {
  test.describe(`${input}`, () => {
    test.use({ viewport: { width: 1100, height: 760 }, hasTouch: input === 'touch' });

    test(`${input}: the carousel moves by button, side card, swipe and keys; a drag is never a click`, async ({ page }) => {
      test.setTimeout(150_000);
      const { panel, heading, first, at } = await openAtFront(page, input);
      const nav = page.getByRole('navigation', { name: 'Cards in this space' });
      await expect(nav).toBeVisible();
      await expect(page.getByRole('button', { name: `Next card: ${at(first, 1)}` })).toBeVisible();
      await expect(page.getByRole('button', { name: `Previous card: ${at(first, -1)}` })).toBeVisible();
      await shot(page, `${input}-1-carousel`);

      // the visible twin of the gesture: ›
      await pressEl(page, input, nav.getByRole('button', { name: 'Next card', exact: true }));
      if (input === 'mouse') {
        await page.waitForTimeout(140);
        await shot(page, `${input}-2-turning`);
      }
      await expect(heading).toHaveText(at(first, 1));
      await expect(panel).toHaveAttribute('data-forward', 'true'); // still at the front
      await page.waitForTimeout(900);

      // tap / click the card on the left: back to the first one
      await pressEl(page, input, page.getByRole('button', { name: `Previous card: ${first}` }));
      await expect(heading).toHaveText(first);
      await page.waitForTimeout(900);

      // swipe the sheet to the left: the next card comes in
      const hb = (await heading.boundingBox())!;
      await drag(page, input, hb.x + hb.width / 2, hb.y + hb.height / 2, -260, {
        hold: async () => shot(page, `${input}-3-mid-swipe`),
      });
      await expect(heading).toHaveText(at(first, 1));
      await page.waitForTimeout(900);

      // drag ≠ click: dragging the RIGHT card to the right goes to the PREVIOUS card (it never
      // opens the card under the press)
      const right = page.getByRole('button', { name: `Next card: ${at(first, 2)}` });
      const rb = (await right.boundingBox())!;
      const sx = Math.min(rb.x + rb.width / 2, 1100 - 60);
      await drag(page, input, sx, rb.y + rb.height / 2, 200);
      await expect(heading).toHaveText(first);
      await page.waitForTimeout(900);

      // a press that barely moves is still a click... on the sheet it does nothing
      await drag(page, input, hb.x + hb.width / 2, hb.y + hb.height / 2, 3);
      await page.waitForTimeout(600);
      await expect(heading).toHaveText(first);

      // keys: → and ← (outside text fields)
      await nav.getByRole('button', { name: 'Next card', exact: true }).focus();
      await page.keyboard.press('ArrowRight');
      await expect(heading).toHaveText(at(first, 1));
      await page.keyboard.press('ArrowLeft');
      await expect(heading).toHaveText(first);
      // ...but inside the title field the arrows move the caret
      await panel.getByLabel('Title').focus();
      await page.keyboard.press('ArrowLeft');
      await expect(heading).toHaveText(first);

      // send back: the ring goes away, the sheet returns to the side
      await pressEl(page, input, panel.getByRole('button', { name: 'Send panel back' }));
      await expect(nav).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^Next card: / })).toHaveCount(0);
    });

    test(`${input}: handwriting note — draw, undo, clear, save; its own page shows the ink`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.goto('/');
      const nodes = page.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
      await expect(nodes).toHaveCount(15, { timeout: 20_000 });
      await pressEl(page, input, page.getByRole('button', { name: '+ Node' }));
      const form = page.getByRole('complementary', { name: 'New node' });
      await pressEl(page, input, form.getByText('Note', { exact: true }));
      await pressEl(page, input, form.getByText('Handwriting', { exact: true }));
      await form.getByLabel('Title').fill('Sketch');
      await page.waitForTimeout(1200);
      const pad = form.getByRole('img', { name: /^Drawing area/ });
      await pad.scrollIntoViewIfNeeded();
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
      await shot(page, `${input}-4-drawing`);
      await pressEl(page, input, form.getByRole('button', { name: /Undo/ }));
      await expect(pad).toHaveAccessibleName('Drawing area, 1 strokes');
      await pressEl(page, input, form.getByRole('button', { name: 'Clear' }));
      await expect(pad).toHaveAccessibleName('Drawing area, 0 strokes');
      await pressEl(page, input, form.getByRole('button', { name: /Undo/ }));
      await expect(pad).toHaveAccessibleName('Drawing area, 1 strokes');
      // drawing never scrolled the sheet nor turned anything
      await pressEl(page, input, form.getByRole('button', { name: 'Create' }));
      await expect(nodes).toHaveCount(16);

      // the ink was saved in the node (metadata.ink, ADR-006) and comes back in its sheet
      const saved = await page.evaluate(async () => {
        const { useGraphStore } = await import('/src/ui/store/graphStore.ts');
        const n = useGraphStore.getState().nodes.find((x: { title: string }) => x.title === 'Sketch')!;
        return n.metadata.ink as { v: number; s: { d: string }[] };
      });
      expect(saved.v).toBe(1);
      expect(saved.s).toHaveLength(1);
      expect(saved.s[0].d.split(' ').length).toBeGreaterThan(5);

      await page.evaluate(async () => {
        const { useGraphStore } = await import('/src/ui/store/graphStore.ts');
        const st = useGraphStore.getState();
        st.browseNode(st.nodes.find((x: { title: string }) => x.title === 'Sketch')!.id);
      });
      const panel = page.getByRole('complementary', { name: 'Node details' });
      await expect(panel.getByRole('img', { name: 'Drawing area, 1 strokes' })).toBeVisible();

      // its own page: a route (#/node/<id>) that shows the ink; Back returns to the space
      await pressEl(page, input, panel.getByRole('button', { name: 'Open page' }));
      const nodePage = page.getByRole('region', { name: 'Node page' });
      await expect(nodePage.getByRole('heading', { name: 'Sketch' })).toBeVisible();
      await expect(nodePage.getByRole('img', { name: 'Handwriting of Sketch' })).toBeVisible();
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

// visual review only (SHOTS=<dir>): the carousel on a phone, where the neighbours peek in
test('phone: carousel shots', async ({ page }) => {
  test.skip(!SHOTS, 'screenshots only');
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { at, first } = await openAtFront(page, 'mouse');
  await shot(page, 'phone-1-carousel');
  await page.getByRole('button', { name: 'Next card', exact: true }).click();
  await page.waitForTimeout(160);
  await shot(page, 'phone-2-turning');
  await expect(page.getByRole('complementary', { name: 'Node details' }).getByRole('heading', { level: 2 })).toHaveText(at(first, 1));
});
