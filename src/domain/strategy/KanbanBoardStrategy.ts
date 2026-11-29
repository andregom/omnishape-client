import { GraphNode } from '../model/GraphNode';
import { NodeType } from '../model/NodeType';
import { Vec3 } from '../model/Vec3';
import { ILayoutStrategy, LayoutKind } from '../port/ILayoutStrategy';

const COL_GAP = 3.2;
const ROW_GAP = 1.4;
const COLUMN_ORDER = Object.values(NodeType);

/** Kanban: one column per NodeType, rows stacked per column. */
export class KanbanBoardStrategy implements ILayoutStrategy {
  readonly kind = LayoutKind.KANBAN_BOARD;

  computeTargets(nodes: readonly GraphNode[]): Map<string, Vec3> {
    const targets = new Map<string, Vec3>();
    const rowCursor = new Map<NodeType, number>();
    nodes.forEach((node) => {
      const col = Math.max(COLUMN_ORDER.indexOf(node.type), 0);
      const row = rowCursor.get(node.type) ?? 0;
      rowCursor.set(node.type, row + 1);
      targets.set(node.id, { x: col * COL_GAP, y: -row * ROW_GAP, z: 0 });
    });
    return targets;
  }
}
