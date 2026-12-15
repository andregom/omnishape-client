import { GraphNode } from './GraphNode';

/**
 * Animated backdrop of a space (ROADMAP U.11). Open set: new kinds (nebula, starfield…) can be
 * added later without touching callers. `singularity` = black hole (with the home intro),
 * `solar` = a discreet sun and far planets, `none` = plain background.
 */
export type BackdropKind = 'singularity' | 'solar' | 'none';
export const BACKDROPS: readonly BackdropKind[] = ['singularity', 'solar', 'none'];

/** The backdrop after this one, in BACKDROPS order (the settings chip cycles through them). */
export function nextBackdrop(kind: BackdropKind): BackdropKind {
  return BACKDROPS[(BACKDROPS.indexOf(kind) + 1) % BACKDROPS.length];
}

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
