/**
 * The card carousel of the details sheet (spec visual-language §4.1): the selected node in the
 * middle, its neighbours cut off at the screen edges, turned a little in perspective.
 *
 * ORDER: the content of the current space, in the order the scene and its accessible list use
 * (`visibleNodes`). Chosen over "related nodes" because the space is what the person is looking
 * at: every card in the carousel is a card on the screen behind it, the ring is never empty
 * when there are two cards, and walking it walks the scene (the camera follows each selection).
 * Relations are often few or none; they stay one tap away in the sheet's Relations section.
 *
 * Pure: no DOM, no React. The carousel component feeds it ids, positions and pointer travel.
 */

/** One card in the ring: its node and its slot (0 = centre, −1 left, +1 right, ±2 entering). */
export interface CarouselSlot {
  readonly id: string;
  readonly slot: number;
}

/**
 * The cards to draw around `selectedId`, up to `radius` slots each side. A node appears once,
 * at its nearest slot (right wins a tie): with two cards the other one sits only on the right.
 * Empty when the selection is not in the ring; a ring of one is just the centre.
 */
export function carouselWindow(ids: readonly string[], selectedId: string, radius = 2): CarouselSlot[] {
  const n = ids.length;
  const at = ids.indexOf(selectedId);
  if (at < 0) return [];
  const seen = new Set<string>();
  const out: CarouselSlot[] = [];
  const order = [0];
  for (let s = 1; s <= radius; s++) order.push(s, -s);
  for (const slot of order) {
    const id = ids[(((at + slot) % n) + n) % n];
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, slot });
  }
  return out;
}

/** The node `step` places away in the ring (wraps around), or null when there is nowhere to go. */
export function carouselStep(ids: readonly string[], selectedId: string, step: number): string | null {
  const n = ids.length;
  const at = ids.indexOf(selectedId);
  if (at < 0 || n < 2 || step === 0) return null;
  return ids[(((at + step) % n) + n) % n];
}

/** Tuning of the ring (named here, never loose in the component; AGENTS.md §3). */
export const CAROUSEL = {
  /** Distance between slot centres, in sheet widths, when there is room (see carouselPitch). */
  pitch: 1.06,
  /** Gap kept between the sheet and a side card (CSS px). */
  gapPx: 14,
  /** How much of a side card should show past the sheet, in sheet widths (the reference look). */
  peek: 0.3,
  /** ...and never less than this (CSS px), on a phone. */
  minPeekPx: 34,
  /** Turn of a side card about its vertical axis: the outer edge recedes (deg). */
  turnDeg: 34,
  /** How far a side card sits behind the centre one (CSS px, along the view). */
  depthPx: 220,
  /** Size of a side card relative to the centre one. */
  sideScale: 0.9,
  /** Side cards are a little veiled: the centre one is the focus. */
  sideOpacity: 0.82,
  /** A released drag past this share of a slot moves to the next card... */
  commitShare: 0.28,
  /** ...and so does a quick flick past this speed (px per ms). */
  flickSpeed: 0.45,
  /** One slot of travel takes this long (ms); a drag release takes what is left of it. */
  turnMs: 520,
} as const;

export interface SlotPose {
  /** Horizontal offset, in sheet widths. */
  readonly x: number;
  /** Depth, CSS px (negative = away from the viewer). */
  readonly z: number;
  /** Turn about the vertical axis (deg). */
  readonly turn: number;
  readonly scale: number;
  readonly opacity: number;
}

/**
 * Where a card stands at a continuous position `p` (slot + drag share): the centre is flat and
 * near, the sides turn their outer edge away and step back. Continuous so a drag moves every
 * card smoothly between two slots. `flat` (reduced motion): no turn and no depth.
 */
export function slotPose(p: number, flat = false, pitch: number = CAROUSEL.pitch): SlotPose {
  const a = Math.min(Math.abs(p), 2.2);
  const near = Math.min(a, 1); // 0 at the centre, 1 from the first side slot on
  const sign = Math.sign(p);
  return {
    x: p * pitch,
    z: flat ? 0 : -CAROUSEL.depthPx * a,
    // CSS rotateY(+) sends the right edge away: the right card turns +, the left one −
    turn: flat ? 0 : sign * CAROUSEL.turnDeg * near,
    scale: 1 - (1 - CAROUSEL.sideScale) * near,
    // the cards beyond the first side slot fade out (they only enter or leave)
    opacity: a <= 1 ? 1 - (1 - CAROUSEL.sideOpacity) * a : Math.max(0, CAROUSEL.sideOpacity * (2 - a)),
  };
}

/**
 * Distance between slot centres (in sheet widths) for a stage `stageW` px wide and a sheet `cardW`
 * px wide: the side cards come in until a good share of them shows at the screen edge (cut off,
 * as in the reference), but never overlap the sheet. On a phone the sheet is nearly as wide as
 * the screen, so they sit right beside it and only their inner edge peeks in.
 */
export function carouselPitch(stageW: number, cardW: number): number {
  if (cardW <= 0 || stageW <= 0) return CAROUSEL.pitch;
  const half = (CAROUSEL.sideScale * cardW) / 2; // half a side card
  const minPitch = (cardW / 2 + CAROUSEL.gapPx + half) / cardW; // touching the sheet, plus the gap
  const peek = Math.max(CAROUSEL.minPeekPx, CAROUSEL.peek * cardW);
  // the inner edge of a side card at (stage edge − peek)
  const wanted = (stageW / 2 - peek + half) / cardW;
  return Math.min(CAROUSEL.pitch, Math.max(minPitch, wanted));
}

/** The transform of a pose for a sheet `width` px wide: one list of functions in every state. */
export function poseTransform(pose: SlotPose, width: number): string {
  return `perspective(1400px) translateX(${(pose.x * width).toFixed(1)}px) translateZ(${pose.z.toFixed(1)}px) rotateY(${pose.turn.toFixed(2)}deg) scale(${pose.scale.toFixed(3)})`;
}

/**
 * Where a released drag goes: −1 (previous card), +1 (next) or 0 (back to this one).
 * `share` is the travel in slots (negative = dragged left, which brings the NEXT card in);
 * `speed` px/ms, same sign as the travel.
 */
export function releaseStep(share: number, speed: number): -1 | 0 | 1 {
  if (share <= -CAROUSEL.commitShare || speed <= -CAROUSEL.flickSpeed) return 1;
  if (share >= CAROUSEL.commitShare || speed >= CAROUSEL.flickSpeed) return -1;
  return 0;
}

/** Ease-out used by the turn (decelerates into place like the sheet's flip). */
export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/**
 * Pagination dots: all of them up to `max`, otherwise a window of `max` around the current one.
 * Returns the indices to draw; the component marks `current`.
 */
export function dotWindow(total: number, current: number, max = 9): number[] {
  if (total <= max) return Array.from({ length: total }, (_, i) => i);
  const half = Math.floor(max / 2);
  const start = Math.max(0, Math.min(total - max, current - half));
  return Array.from({ length: max }, (_, i) => start + i);
}
