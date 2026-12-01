import { GraphNode } from '../model/GraphNode';
import { NodeType } from '../model/NodeType';
import { Vec3 } from '../model/Vec3';
import { ILayoutStrategy, LayoutKind } from '../port/ILayoutStrategy';

const FILE_GAP_Z = 1.25;
const FILE_DROP_Y = 0.28;

/**
 * Contract-safe priority extension point: reads `metadata.priority`
 * (numeric 1..5 or 'high'|'medium'|'low'). Falls back to a type weight —
 * operational items outweigh passive content.
 */
export function priorityOf(node: GraphNode): number {
  const raw = node.metadata?.priority;
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.min(5, Math.max(1, raw));
  if (raw === 'high') return 5;
  if (raw === 'medium') return 3;
  if (raw === 'low') return 1;
  switch (node.type) {
    case NodeType.TASK:
    case NodeType.EVENT:
      return 3;
    case NodeType.DOCUMENT:
    case NodeType.KNOWLEDGE:
      return 2;
    default:
      return 1;
  }
}

/**
 * Drawer perspective: files lined up receding into depth, highest priority
 * in front. Each file drops slightly in Y so the line reads as a staircase
 * of index cards in a filing drawer.
 */
export class DrawerPerspectiveStrategy implements ILayoutStrategy {
  readonly kind = LayoutKind.DRAWER_PERSPECTIVE;

  computeTargets(nodes: readonly GraphNode[]): Map<string, Vec3> {
    const sorted = [...nodes].sort((a, b) => {
      const dp = priorityOf(b) - priorityOf(a);
      if (dp !== 0) return dp;
      const dh = a.hlcTimestamp.localeCompare(b.hlcTimestamp);
      if (dh !== 0) return dh;
      return a.id.localeCompare(b.id);
    });
    const targets = new Map<string, Vec3>();
    sorted.forEach((node, i) => {
      targets.set(node.id, {
        x: 0,
        y: i === 0 ? 0 : -i * FILE_DROP_Y,
        z: i === 0 ? 0 : -i * FILE_GAP_Z,
      });
    });
    return targets;
  }
}
