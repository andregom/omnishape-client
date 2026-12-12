import { expect, test, type Page } from '@playwright/test';

/**
 * Regression: touching the canvas first (tap, or a drag the browser cancels) used to leave
 * the cards dead for the mouse — no hover, no click, no drag. Two causes:
 *  - a touch drag ending off the card / pointercancel never reached the mesh handler, so the
 *    drag stayed "active" (cursor stuck on grabbing, controls disabled);
 *  - InstancedMesh.boundingSphere was computed once on an early raycast and never refreshed,
 *    so cards that moved outside it could not be raycast at all.
 * List 2D gives a deterministic layout: one centred column of cards.
 */
test.use({ viewport: { width: 900, height: 700 }, hasTouch: true });

const cursor = (page: Page) => page.evaluate(() => document.body.style.cursor);

/** Walks down the card column with the mouse until a card reports hover; returns its y. */
async function findHoverableCard(page: Page, x: number, fromY: number, toY: number) {
  await page.mouse.move(300, 650);
  for (let y = fromY; y <= toY; y += 6) {
    await page.mouse.move(x, y);
    await page.mouse.move(x + 1, y);
    if ((await cursor(page)) === 'pointer') return y;
  }
  return null;
}

test('cards stay interactive for the mouse after touch input', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, points: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points } as never);

  await page.goto('/');
  await page.getByRole('button', { name: 'List 2D' }).tap();
  await page.waitForTimeout(400); // mid-morph: the early raycast that used to freeze the bounds

  // touch: a tap on the first card, then a drag the browser cancels
  await page.touchscreen.tap(562, 163);
  await touch('touchStart', [{ x: 562, y: 163 }]);
  await touch('touchMove', [{ x: 575, y: 175 }]);
  await touch('touchCancel', []);
  await page.waitForTimeout(1500);
  const close = page.getByRole('button', { name: 'Close' });
  if (await close.isVisible()) await close.click();

  // mouse: a card further down the column must hover and open its details
  const y = await findHoverableCard(page, 562, 240, 620);
  expect(y, 'a card below the first one reacts to mouse hover').not.toBeNull();
  await expect.poll(() => cursor(page)).toBe('pointer');
  await page.mouse.click(562, y!);
  await expect(page.getByRole('complementary', { name: 'Node details' })).toBeVisible();
});

test('dragging a card moves it without opening its details; a click still opens them', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'List 2D' }).click();
  await page.waitForTimeout(2500);
  const details = page.getByRole('complementary', { name: 'Node details' });

  const y = await findHoverableCard(page, 562, 240, 620);
  expect(y).not.toBeNull();

  // mouse drag: press on the card, move well past the threshold, release
  await page.mouse.down();
  await page.mouse.move(700, y! + 40, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  await expect(details).toBeHidden();

  // the card followed the pointer: it is hoverable where it was dropped
  await page.mouse.move(701, y! + 41);
  await expect.poll(() => cursor(page)).toBe('pointer');

  // a plain click on it opens the details
  await page.mouse.click(700, y! + 40);
  await expect(details).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  // touch drag behaves the same way
  await page.touchscreen.tap(10, 10); // no-op tap outside the canvas, warms up touch
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, points: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points } as never);
  await touch('touchStart', [{ x: 700, y: y! + 40 }]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: 700 - i * 10, y: y! + 40 }]);
  await touch('touchEnd', []);
  await page.waitForTimeout(400);
  await expect(details).toBeHidden();
});

test('clicking a card brings it to the centre of the view; the cloud moves, not the camera', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'List 2D' }).click();
  await page.waitForTimeout(2500);
  const details = page.getByRole('complementary', { name: 'Node details' });
  const canvas = page.locator('canvas');

  // a card low in the column, well away from the centre of the view
  const y = await findHoverableCard(page, 562, 520, 660);
  expect(y, 'a card near the bottom of the column').not.toBeNull();
  await page.mouse.click(562, y!);
  await expect(details).toBeVisible();
  const title = await page.locator('#node-title').inputValue();
  await page.waitForTimeout(2500); // the glide to the focus position

  // the same card now sits at the centre of the area the floating panel leaves free (the view
  // glides left by half the panel's layout width, PanelViewOffset.tsx)
  const box = (await canvas.boundingBox())!;
  const panelSpace = await details.evaluate(
    (el) => (el as HTMLElement).offsetWidth + (parseFloat(getComputedStyle(el).right) || 0),
  );
  const cx = box.x + box.width / 2 - panelSpace / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.move(cx + 1, cy);
  await expect.poll(() => cursor(page)).toBe('pointer');
  await page.mouse.click(cx + 1, cy);
  await expect(page.locator('#node-title')).toHaveValue(title);
});
