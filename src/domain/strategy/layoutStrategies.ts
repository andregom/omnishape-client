import { ILayoutStrategy, LayoutKind } from '../port/ILayoutStrategy';
import { CalendarGridStrategy } from './CalendarGridStrategy';
import { Cloud3DStrategy } from './Cloud3DStrategy';
import { DrawerPerspectiveStrategy } from './DrawerPerspectiveStrategy';
import { GanttTimelineStrategy } from './GanttTimelineStrategy';
import { KanbanBoardStrategy } from './KanbanBoardStrategy';
import { List2DStrategy } from './List2DStrategy';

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
