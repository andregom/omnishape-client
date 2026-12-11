/**
 * Where node labels sit relative to their card. A view preference (UI layer, not domain):
 * flip it with `useGraphStore.getState().setLabelPlacement(...)`; a toggle can call that later.
 *
 * - 'above': over the card's top edge (default)
 * - 'front': on the card, over the lower part of the face
 * - 'below': under the card's bottom edge
 *
 * Offsets are in screen-up units (camera up vector), so "above" stays above while orbiting.
 * Labels are drawn on top of everything (no depth test), so placement never hides them.
 */
export type LabelPlacement = 'above' | 'front' | 'below';

export const LABEL_PLACEMENTS: readonly LabelPlacement[] = ['above', 'front', 'below'];

/** Gap between the card edge and the label, in world units. */
const LABEL_GAP = 0.08;

/**
 * Distance along the camera up vector from the card centre (world units).
 * `cardHalf` = half the card's height in world units (scale already applied).
 * Returns a plain number: it runs per label per frame, so no allocation.
 */
export function labelUpOffset(placement: LabelPlacement, cardHalf: number): number {
  switch (placement) {
    case 'front':
      return -cardHalf * 0.55;
    case 'below':
      return -(cardHalf + LABEL_GAP);
    case 'above':
    default:
      return cardHalf + LABEL_GAP;
  }
}

/** Text anchor matching the side the label grows from. */
export function labelAnchorY(placement: LabelPlacement): 'bottom' | 'middle' | 'top' {
  if (placement === 'front') return 'middle';
  return placement === 'below' ? 'top' : 'bottom';
}

/** Where an edge attaches to a node: just above or just below its name (REQUISITOS-2026-12-12 #5). */
export type EdgeAnchor = 'above' | 'below';

/** Height of a name (font size) and the gap kept between it and an edge's end. */
const LABEL_HEIGHT = 0.24;
const EDGE_GAP = 0.1;

/**
 * Distance along the camera up vector from the card centre to an edge's end, so the line
 * meets the node just above or just below its name instead of the middle of the card.
 * Pure and allocation-free (runs per node per frame).
 */
export function edgeAnchorOffset(placement: LabelPlacement, cardHalf: number, side: EdgeAnchor): number {
  const at = labelUpOffset(placement, cardHalf);
  // vertical span of the name, from how its text is anchored
  const anchor = labelAnchorY(placement);
  const top = anchor === 'bottom' ? at + LABEL_HEIGHT : anchor === 'top' ? at : at + LABEL_HEIGHT / 2;
  const bottom = top - LABEL_HEIGHT;
  return side === 'above' ? top + EDGE_GAP : bottom - EDGE_GAP;
}
