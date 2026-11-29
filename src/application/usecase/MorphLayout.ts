import { GraphNode } from '../../domain/model/GraphNode';
import { Vec3 } from '../../domain/model/Vec3';
import { ILayoutStrategy, LayoutKind } from '../../domain/port/ILayoutStrategy';

/**
 * Use case: resolves the target positions of every node for a layout kind.
 * Position math lives exclusively in domain strategies — never in components.
 */
export class MorphLayout {
  constructor(private readonly strategies: ReadonlyMap<LayoutKind, ILayoutStrategy>) {}

  execute(kind: LayoutKind, nodes: readonly GraphNode[]): Map<string, Vec3> {
    const strategy = this.strategies.get(kind);
    if (!strategy) throw new Error(`No strategy registered for layout ${kind}`);
    return strategy.computeTargets(nodes);
  }
}
