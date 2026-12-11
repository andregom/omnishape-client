import { GraphNode } from '../model/GraphNode';
import { Vec3 } from '../model/Vec3';
import { ILayoutStrategy, LayoutKind } from '../port/ILayoutStrategy';
import { ROOT_SPACES } from '../model/spaceCatalog';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const SPACING = 1.6;
/**
 * Tilt of the home ring (and of the singularity's accretion disk, which uses this same value):
 * a near-horizontal plane, so the ring reads as an orbit around the centre.
 */
export const HOME_RING_TILT = -Math.PI / 2.35;
/** Gap between the ring and the cloud of the other nodes around it. */
const RING_GAP = 2.5;

/**
 * 3D cloud: Fibonacci sphere — even distribution, radius grows with count. The default root
 * spaces (catalog, ROOT_SPACES order) go on a symmetric ring around the centre instead, in the
 * plane of the home singularity's disk (ROADMAP U.11); the other nodes keep the sphere, just
 * outside the ring.
 */
export class Cloud3DStrategy implements ILayoutStrategy {
  readonly kind = LayoutKind.CLOUD_3D;

  computeTargets(all: readonly GraphNode[]): Map<string, Vec3> {
    const targets = new Map<string, Vec3>();
    const order = (n: GraphNode) => ROOT_SPACES.findIndex((r) => r.key === n.metadata.catalogKey);
    const ring = all.filter((n) => order(n) >= 0).sort((a, b) => order(a) - order(b));
    const nodes = all.filter((n) => order(n) < 0);
    const ringRadius = ring.length ? Math.max(3.6, ring.length * 0.75) : 0;
    const cos = Math.cos(HOME_RING_TILT);
    const sin = Math.sin(HOME_RING_TILT);
    ring.forEach((node, i) => {
      const a = (2 * Math.PI * i) / ring.length;
      const x = Math.cos(a) * ringRadius;
      const y = Math.sin(a) * ringRadius;
      // the circle (x, y, 0) turned about X by the tilt: same plane as the disk
      targets.set(node.id, { x, y: y * cos, z: y * sin });
    });
    const sphere = SPACING * Math.cbrt(Math.max(nodes.length, 1)) * 2;
    const radius = ring.length ? Math.max(sphere, ringRadius + RING_GAP) : sphere;
    nodes.forEach((node, i) => {
      const y = 1 - (i / Math.max(nodes.length - 1, 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = GOLDEN_ANGLE * i;
      targets.set(node.id, {
        x: Math.cos(theta) * r * radius,
        y: y * radius,
        z: Math.sin(theta) * r * radius,
      });
    });
    return targets;
  }
}
