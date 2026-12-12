/**
 * Space lens (ROADMAP U.13): the space bends around the cursor or touch point, like light around
 * a mass. Pure maths here; SpaceLens.tsx draws it.
 *
 * Only a square region around the pointer is copied from the finished frame and redrawn
 * distorted, so every pixel outside the lens stays exactly as rendered (colours, tone mapping and
 * the cards' approved look are untouched) and the cost is one small copy per frame.
 */

/** Lens radius in CSS pixels. */
export const LENS_RADIUS_CSS = 120;
/** How strongly the centre is magnified (0 = none). */
export const LENS_STRENGTH = 0.32;
/** Seconds to fade the lens in/out when the pointer enters/leaves. */
export const LENS_FADE_S = 0.25;

export interface LensRegion {
  /** Bottom-left corner of the copied square, in drawing-buffer pixels (WebGL origin). */
  readonly x: number;
  readonly y: number;
  /** Side of the square, in drawing-buffer pixels. */
  readonly size: number;
  /** Lens centre inside the square, 0..1 (it moves off-centre when clamped at a screen edge). */
  readonly cx: number;
  readonly cy: number;
}

/**
 * The square to copy for a pointer at (`px`, `py`) in drawing-buffer pixels measured from the TOP
 * left (DOM convention). The square keeps its size and is clamped inside the buffer, so the copy
 * is always valid; the lens centre shifts inside it instead.
 */
export function lensRegion(px: number, py: number, size: number, bufferW: number, bufferH: number): LensRegion {
  const side = Math.max(1, Math.min(size, bufferW, bufferH));
  const glY = bufferH - py; // WebGL rows grow upward
  const x = Math.round(Math.min(Math.max(px - side / 2, 0), bufferW - side));
  const y = Math.round(Math.min(Math.max(glY - side / 2, 0), bufferH - side));
  return { x, y, size: side, cx: (px - x) / side, cy: (glY - y) / side };
}

/**
 * Where a lens pixel samples from, as a fraction of its distance to the centre: < 1 near the
 * centre (magnified, pushed outward), exactly 1 at the rim (seamless with the untouched frame).
 * `d` is the distance to the centre in lens radii (0..1).
 */
export function lensSampleScale(d: number, strength: number): number {
  if (d >= 1) return 1;
  const falloff = (1 - d * d) * (1 - d * d);
  return 1 - strength * falloff;
}

/** Eased fade toward the target (0 or 1) after `dt` seconds. */
export function fadeToward(current: number, target: number, dt: number, fadeS = LENS_FADE_S): number {
  const step = fadeS <= 0 ? 1 : dt / fadeS;
  return target > current ? Math.min(target, current + step) : Math.max(target, current - step);
}
