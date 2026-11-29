import { GraphNode } from '../model/GraphNode';
import { Vec3 } from '../model/Vec3';
import { ILayoutStrategy, LayoutKind } from '../port/ILayoutStrategy';

const ROW_GAP = 1.4;

/** 2D list: single vertical column on the XY plane. */
export class List2DStrategy implements ILayoutStrategy {
  readonly kind = LayoutKind.LIST_2D;

  computeTargets(nodes: readonly GraphNode[]): Map<string, Vec3> {
    const targets = new Map<string, Vec3>();
    nodes.forEach((node, i) => {
      targets.set(node.id, { x: 0, y: -i * ROW_GAP, z: 0 });
    });
    return targets;
  }
}
