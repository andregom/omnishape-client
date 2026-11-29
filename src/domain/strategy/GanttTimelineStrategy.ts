import { GraphNode } from '../model/GraphNode';
import { Vec3 } from '../model/Vec3';
import { ILayoutStrategy, LayoutKind } from '../port/ILayoutStrategy';
import { HlcClock } from '../service/HlcClock';

const X_GAP = 2.6;
const ROW_GAP = 1.4;

/** Gantt: x ordered by HLC time (lexicographic), one row per node. */
export class GanttTimelineStrategy implements ILayoutStrategy {
  readonly kind = LayoutKind.GANTT_TIMELINE;

  computeTargets(nodes: readonly GraphNode[]): Map<string, Vec3> {
    const targets = new Map<string, Vec3>();
    const sorted = [...nodes].sort((a, b) =>
      HlcClock.compare(a.hlcTimestamp, b.hlcTimestamp),
    );
    sorted.forEach((node, i) => {
      targets.set(node.id, { x: i * X_GAP, y: -i * ROW_GAP, z: 0 });
    });
    return targets;
  }
}
