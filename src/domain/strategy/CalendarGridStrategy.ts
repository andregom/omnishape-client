import { GraphNode } from '../model/GraphNode';
import { Vec3 } from '../model/Vec3';
import { ILayoutStrategy, LayoutKind } from '../port/ILayoutStrategy';

const COLUMNS = 7;
const CELL = 2.2;

/** Calendar: 7-column week grid on the XY plane (index-ordered for now). */
export class CalendarGridStrategy implements ILayoutStrategy {
  readonly kind = LayoutKind.CALENDAR_GRID;

  computeTargets(nodes: readonly GraphNode[]): Map<string, Vec3> {
    const targets = new Map<string, Vec3>();
    nodes.forEach((node, i) => {
      targets.set(node.id, {
        x: (i % COLUMNS) * CELL,
        y: -Math.floor(i / COLUMNS) * CELL,
        z: 0,
      });
    });
    return targets;
  }
}
