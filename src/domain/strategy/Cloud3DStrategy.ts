import { GraphNode } from '../model/GraphNode';
import { Vec3 } from '../model/Vec3';
import { ILayoutStrategy, LayoutKind } from '../port/ILayoutStrategy';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const SPACING = 1.6;

/** 3D cloud: Fibonacci sphere — even distribution, radius grows with count. */
export class Cloud3DStrategy implements ILayoutStrategy {
  readonly kind = LayoutKind.CLOUD_3D;

  computeTargets(nodes: readonly GraphNode[]): Map<string, Vec3> {
    const targets = new Map<string, Vec3>();
    const radius = SPACING * Math.cbrt(Math.max(nodes.length, 1)) * 2;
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
