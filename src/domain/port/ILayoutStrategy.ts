import { GraphNode } from '../model/GraphNode';
import { Vec3 } from '../model/Vec3';

export enum LayoutKind {
  CLOUD_3D = 'CLOUD_3D',
  LIST_2D = 'LIST_2D',
  CALENDAR_GRID = 'CALENDAR_GRID',
  KANBAN_BOARD = 'KANBAN_BOARD',
  GANTT_TIMELINE = 'GANTT_TIMELINE',
  DRAWER_PERSPECTIVE = 'DRAWER_PERSPECTIVE',
}

/**
 * Strategy port: computes the target position of every node for a layout.
 * Pure math — implementations MUST NOT depend on three/react (positions are
 * consumed by the UI layer which owns interpolation/morphing).
 */
export interface ILayoutStrategy {
  readonly kind: LayoutKind;
  computeTargets(nodes: readonly GraphNode[]): Map<string, Vec3>;
}
