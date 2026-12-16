import { CloudArrangement } from '../model/CloudArrangement';
import { ILayoutStrategy, LayoutKind } from '../port/ILayoutStrategy';
import { CalendarGridStrategy } from './CalendarGridStrategy';
import { Cloud3DStrategy } from './Cloud3DStrategy';
import { DrawerPerspectiveStrategy } from './DrawerPerspectiveStrategy';
import { GanttTimelineStrategy } from './GanttTimelineStrategy';
import { KanbanBoardStrategy } from './KanbanBoardStrategy';
import { List2DStrategy } from './List2DStrategy';
import { OrbitRingsStrategy } from './OrbitRingsStrategy';

/** Registry of all layout strategies (Strategy pattern). */
export function createLayoutStrategies(): Map<LayoutKind, ILayoutStrategy> {
  const strategies: ILayoutStrategy[] = [
    new Cloud3DStrategy(),
    new List2DStrategy(),
    new CalendarGridStrategy(),
    new KanbanBoardStrategy(),
    new GanttTimelineStrategy(),
    new DrawerPerspectiveStrategy(),
  ];
  return new Map(strategies.map((s) => [s.kind, s]));
}

/** Arrangements of the 3D cloud (variants of CLOUD_3D, CloudArrangement). */
export function createCloudArrangements(): Map<CloudArrangement, ILayoutStrategy> {
  return new Map<CloudArrangement, ILayoutStrategy>([
    ['sphere', new Cloud3DStrategy()],
    ['orbits', new OrbitRingsStrategy()],
  ]);
}
