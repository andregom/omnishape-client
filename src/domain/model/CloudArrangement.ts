/**
 * How the 3D cloud (LayoutKind.CLOUD_3D) arranges its nodes: a variant of the same layout,
 * not a layout of its own, so everything that belongs to the 3D view (orbit camera, lock on
 * the selected node, fog, backdrop) keeps working unchanged.
 * - `sphere`: Fibonacci sphere (Cloud3DStrategy), the default;
 * - `orbits`: concentric orbits around the centre, one per node type (OrbitRingsStrategy).
 */
export type CloudArrangement = 'sphere' | 'orbits';
export const CLOUD_ARRANGEMENTS: readonly CloudArrangement[] = ['sphere', 'orbits'];

export function isCloudArrangement(value: unknown): value is CloudArrangement {
  return typeof value === 'string' && (CLOUD_ARRANGEMENTS as readonly string[]).includes(value);
}
