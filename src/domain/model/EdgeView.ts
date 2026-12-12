import { GraphEdge } from './GraphEdge';
import { GraphNode } from './GraphNode';
import { NodeType } from './NodeType';
import { RelationType } from './RelationType';

/**
 * Edges as the scene shows them (docs/roadmap/ARESTAS.md): one generic relation specialised in
 * two families. Declared edges are stored and synced; derived ones are computed here, never stored.
 *
 * - `reference` (generic "Relation"), `blocks`, `contains`: declared, both ends visible.
 * - `affinity`: a declared REFERENCE between two default spaces ("related themes", catalog seed).
 * - `shared`: "shared content" — declared edges whose ends sit INSIDE two different visible nodes
 *   (any depth), lifted to those nodes and counted. A node lives in one space only (`parentId`),
 *   so what joins two spaces is the links between their contents.
 */
export type EdgeStyle = 'reference' | 'blocks' | 'contains' | 'affinity' | 'shared';

export interface SceneEdge {
  readonly key: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly style: EdgeStyle;
  /** Declared: 1. Shared: how many declared edges it sums up. */
  readonly count: number;
  /** Declared edge behind it (undefined for shared). */
  readonly edgeId?: string;
}

/** Directed styles draw an arrow at the target end. */
export const DIRECTED: ReadonlySet<EdgeStyle> = new Set(['blocks', 'contains']);

const isDefaultSpace = (n: GraphNode | undefined) =>
  !!n && n.type === NodeType.SPACE && typeof n.metadata.catalogKey === 'string';

export function declaredStyle(edge: GraphEdge, byId: ReadonlyMap<string, GraphNode>): EdgeStyle {
  if (edge.relationType === RelationType.BLOCKS) return 'blocks';
  if (edge.relationType === RelationType.PARENT_CHILD) return 'contains';
  return isDefaultSpace(byId.get(edge.sourceId)) && isDefaultSpace(byId.get(edge.targetId)) ? 'affinity' : 'reference';
}

/**
 * The visible node standing for `id`: itself when visible, else its nearest visible ancestor
 * (through `parentId`); undefined when no ancestor is on screen. Cycle-safe.
 */
export function visibleStandIn(
  id: string,
  visible: ReadonlySet<string>,
  byId: ReadonlyMap<string, GraphNode>,
): string | undefined {
  const seen = new Set<string>();
  let cur: string | null | undefined = id;
  while (cur && !seen.has(cur)) {
    if (visible.has(cur)) return cur;
    seen.add(cur);
    cur = byId.get(cur)?.parentId;
  }
  return undefined;
}

/** Every edge the current view shows, declared and derived. */
export function sceneEdges(
  allNodes: readonly GraphNode[],
  visibleNodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): SceneEdge[] {
  const byId = new Map(allNodes.filter((n) => !n.deleted).map((n) => [n.id, n]));
  const visible = new Set(visibleNodes.map((n) => n.id));
  const out: SceneEdge[] = [];
  const shared = new Map<string, { a: string; b: string; count: number }>();
  for (const e of edges) {
    if (e.deleted || !byId.has(e.sourceId) || !byId.has(e.targetId)) continue;
    if (visible.has(e.sourceId) && visible.has(e.targetId)) {
      out.push({
        key: e.id,
        sourceId: e.sourceId,
        targetId: e.targetId,
        style: declaredStyle(e, byId),
        count: 1,
        edgeId: e.id,
      });
      continue;
    }
    const a = visibleStandIn(e.sourceId, visible, byId);
    const b = visibleStandIn(e.targetId, visible, byId);
    if (!a || !b || a === b) continue; // off screen, or both ends inside the same visible node
    const [lo, hi] = a < b ? [a, b] : [b, a];
    const key = `shared:${lo}:${hi}`;
    const entry = shared.get(key);
    if (entry) entry.count++;
    else shared.set(key, { a: lo, b: hi, count: 1 });
  }
  for (const [key, s] of shared) out.push({ key, sourceId: s.a, targetId: s.b, style: 'shared', count: s.count });
  return out;
}

/** One stop of a node's trail: a node it is related to, and how. */
export interface TrailStop {
  readonly nodeId: string;
  readonly style: EdgeStyle;
  /** true = this node points at the stop (→); false = the stop points here (←). Shared: true. */
  readonly outgoing: boolean;
  /** Shared content: how many links it sums up; declared: 1. */
  readonly count: number;
}

/**
 * The "trail" of a node (docs/roadmap/ARESTAS.md): every node it is related to, wherever it
 * lives — its declared links in ANY space, plus, for a space, the items outside it that its
 * content is linked to ("shared content"). Ordered by relation (blocks, contains, relation,
 * related themes, shared), then title.
 */
export function trailOf(
  id: string,
  allNodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): TrailStop[] {
  const byId = new Map(allNodes.filter((n) => !n.deleted).map((n) => [n.id, n]));
  const stops: TrailStop[] = [];
  const seen = new Set<string>();
  for (const e of edges) {
    if (e.deleted || (e.sourceId !== id && e.targetId !== id) || e.sourceId === e.targetId) continue;
    const other = e.sourceId === id ? e.targetId : e.sourceId;
    const node = byId.get(other);
    if (!node || node.metadata.disabled === true) continue;
    const style = declaredStyle(e, byId);
    const key = `${other}:${style}`;
    if (seen.has(key)) continue;
    seen.add(key);
    stops.push({ nodeId: other, style, outgoing: e.sourceId === id, count: 1 });
  }
  // a SPACE also leads to what its CONTENT is linked to outside it ("shared content"): the trail
  // goes straight to that item (entering its space), not just to the space that holds it
  const self = byId.get(id);
  if (self?.type === NodeType.SPACE) {
    const inside = (nodeId: string) => nodeId !== id && visibleStandIn(nodeId, new Set([id]), byId) === id;
    for (const e of edges) {
      if (e.deleted || !byId.has(e.sourceId) || !byId.has(e.targetId)) continue;
      const fromIn = inside(e.sourceId);
      const toIn = inside(e.targetId);
      if (fromIn === toIn) continue; // both inside (internal) or neither (not about this content)
      const other = fromIn ? e.targetId : e.sourceId;
      if (other === id || byId.get(other)?.metadata.disabled === true) continue;
      const key = `${other}:shared`;
      if (seen.has(key)) continue;
      seen.add(key);
      stops.push({ nodeId: other, style: 'shared', outgoing: true, count: 1 });
    }
  }
  const order: readonly EdgeStyle[] = ['blocks', 'contains', 'reference', 'affinity', 'shared'];
  const title = (s: TrailStop) => byId.get(s.nodeId)?.title ?? '';
  return stops.sort((a, b) => order.indexOf(a.style) - order.indexOf(b.style) || title(a).localeCompare(title(b)));
}

/** Ids of the nodes linked to `id` in the scene (declared or derived). */
export function neighboursOf(id: string, scene: readonly SceneEdge[]): Set<string> {
  const out = new Set<string>();
  for (const e of scene) {
    if (e.sourceId === id) out.add(e.targetId);
    else if (e.targetId === id) out.add(e.sourceId);
  }
  return out;
}
