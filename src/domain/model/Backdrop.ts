import { GraphNode } from './GraphNode';

/**
 * Animated backdrop of a space (ROADMAP U.11). Open set: new kinds (nebula, starfield…) can be
 * added later without touching callers. `none` = plain background, no intro, no auto-orbit.
 */
export type BackdropKind = 'singularity' | 'none';
export const BACKDROPS: readonly BackdropKind[] = ['singularity', 'none'];

function isBackdrop(value: unknown): value is BackdropKind {
  return typeof value === 'string' && (BACKDROPS as readonly string[]).includes(value);
}

/**
 * Which backdrop to show. A space may choose its own (`metadata.backdrop`, per-space
 * customization: no UI yet, but honoured already); otherwise every space — home included —
 * follows the user's preference (user, 2026-12-12: "the same backdrop in the other spaces").
 */
export function resolveBackdrop(space: GraphNode | undefined, preference: BackdropKind): BackdropKind {
  if (space && isBackdrop(space.metadata.backdrop)) return space.metadata.backdrop;
  return preference;
}
