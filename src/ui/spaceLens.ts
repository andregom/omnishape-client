/**
 * Space lens (ROADMAP U.13): the space bends around the cursor or touch point, like light around
 * a mass. Pure maths here; SpaceLens.tsx draws it.
 *
 * Only the BACK SPACE bends (stars, grid: what cannot be interacted with), never the cards,
 * names, edges or controls. The scene is drawn in two passes: the back space (layer
 * BACK_SPACE_LAYER) → the lens → everything else on top. Only a square around the pointer is
 * copied and redrawn, so every other pixel stays exactly as rendered.
 *
 * The space TWISTS around the pointer like a vortex (it does not magnify): each point turns about
 * the pointer by an angle that is huge right at the centre (a steep core) and falls to zero at
 * the rim, so the edge of the lens is seamless and there is no outline.
 */

/** Render layer of the back space (non-interactive scenery the lens bends). */
export const BACK_SPACE_LAYER = 1;

/** Lens radius in CSS pixels. */
export const LENS_RADIUS_CSS = 120;
/** How strongly the centre is magnified (0 = none). */
/** Twist of the steep core right at the pointer, and of the wider swirl, in radians. */
export const VORTEX_CORE_TWIST = 5.5;
export const VORTEX_SWIRL = 1.2;
/** Width of the steep core, in lens radii. */
export const VORTEX_CORE_WIDTH = 0.28;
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
 * How far (radians) a point of the back space turns about the pointer, `d` = its distance to the
 * pointer in lens radii (0..1). Huge at the pointer, a gentle swirl farther out, exactly 0 from
 * the rim on (seamless with the untouched frame, no outline).
 */
export function vortexAngle(
  d: number,
  core = VORTEX_CORE_TWIST,
  swirl = VORTEX_SWIRL,
  coreWidth = VORTEX_CORE_WIDTH,
): number {
  if (d >= 1) return 0;
  const rim = (1 - d * d) * (1 - d * d);
  return (core * Math.exp(-((d / coreWidth) ** 2)) + swirl * (1 - d) * (1 - d)) * rim;
}

/** Eased fade toward the target (0 or 1) after `dt` seconds. */
export function fadeToward(current: number, target: number, dt: number, fadeS = LENS_FADE_S): number {
  const step = fadeS <= 0 ? 1 : dt / fadeS;
  return target > current ? Math.min(target, current + step) : Math.max(target, current - step);
}
