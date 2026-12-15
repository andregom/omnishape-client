import { CloudArrangement } from '../../domain/model/CloudArrangement';
import { GraphNode } from '../../domain/model/GraphNode';
import { Vec3 } from '../../domain/model/Vec3';
import { ILayoutStrategy, LayoutKind } from '../../domain/port/ILayoutStrategy';

/**
 * Use case: resolves the target positions of every node for a layout kind.
 * Position math lives exclusively in domain strategies — never in components.
 * The 3D cloud has arrangements (sphere, orbits): variants of the same layout kind.
 */
export class MorphLayout {
  constructor(
    private readonly strategies: ReadonlyMap<LayoutKind, ILayoutStrategy>,
    private readonly cloudArrangements: ReadonlyMap<CloudArrangement, ILayoutStrategy> = new Map(),
  ) {}

  execute(kind: LayoutKind, nodes: readonly GraphNode[], arrangement: CloudArrangement = 'sphere'): Map<string, Vec3> {
    const variant = kind === LayoutKind.CLOUD_3D ? this.cloudArrangements.get(arrangement) : undefined;
    const strategy = variant ?? this.strategies.get(kind);
    if (!strategy) throw new Error(`No strategy registered for layout ${kind}`);
    return strategy.computeTargets(nodes);
  }
}
