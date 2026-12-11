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
 * customization: no UI yet, but honoured already); the home screen uses the user's preference;
 * other spaces default to none.
 */
export function resolveBackdrop(space: GraphNode | undefined, homePreference: BackdropKind): BackdropKind {
  if (space) return isBackdrop(space.metadata.backdrop) ? space.metadata.backdrop : 'none';
  return homePreference;
}
