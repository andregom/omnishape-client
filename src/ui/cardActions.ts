/**
 * Options around the selected card (CardActions.tsx): which ones, and where on the upper
 * semicircle each sits. Pure, so the layout is tested without a browser.
 */
export type CardActionKind = 'open' | 'edit' | 'relations' | 'link' | 'details' | 'remove' | 'disable';

/** Arc of the upper semicircle used by the buttons, in degrees (0 = right, 90 = straight up). */
export const ARC_FROM_DEG = 165;
export const ARC_TO_DEG = 15;

/**
 * Unit offsets for `count` buttons spread evenly over the upper semicircle, left to right.
 * Screen convention: x grows right, y grows DOWN (so "up" is negative y).
 */
export function cardActionArc(count: number): { x: number; y: number }[] {
  if (count <= 0) return [];
  if (count === 1) return [{ x: 0, y: -1 }];
  const step = (ARC_FROM_DEG - ARC_TO_DEG) / (count - 1);
  return Array.from({ length: count }, (_, i) => {
    const rad = ((ARC_FROM_DEG - i * step) * Math.PI) / 180;
    return { x: Math.cos(rad), y: -Math.sin(rad) };
  });
}
