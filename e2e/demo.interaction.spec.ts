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
