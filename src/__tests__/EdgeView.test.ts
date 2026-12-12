import { describe, expect, it } from 'vitest';
import { createEdge, GraphEdge } from '../domain/model/GraphEdge';
import { GraphNode } from '../domain/model/GraphNode';
import { NodeType } from '../domain/model/NodeType';
import { RelationType } from '../domain/model/RelationType';
import { neighboursOf, sceneEdges, visibleStandIn } from '../domain/model/EdgeView';

const node = (id: string, parentId: string | null, type = NodeType.NOTE, metadata: Record<string, unknown> = {}) =>
  ({ id, parentId, type, title: id, metadata, deleted: false }) as unknown as GraphNode;
const edge = (sourceId: string, targetId: string, relationType = RelationType.REFERENCE, id = `${sourceId}-${targetId}`) =>
  createEdge({ id, workspaceId: 'w', ownerId: 'o', sourceId, targetId, relationType, hlcTimestamp: '1' });

// home shows two default spaces and a loose note; each space holds one item
const health = node('health', null, NodeType.SPACE, { catalogKey: 'health' });
const exercises = node('exercises', null, NodeType.SPACE, { catalogKey: 'exercises' });
const loose = node('loose', null);
const appointment = node('appointment', 'health', NodeType.EVENT);
const plan = node('plan', 'exercises', NodeType.TASK);
const deep = node('deep', 'plan');
const all = [health, exercises, loose, appointment, plan, deep];
const home = [health, exercises, loose];

describe('sceneEdges (ARESTAS.md)', () => {
  it('declared edges keep their relation as the style', () => {
    const s = sceneEdges(all, home, [
      edge('loose', 'health', RelationType.BLOCKS),
      edge('health', 'loose', RelationType.PARENT_CHILD),
      edge('loose', 'exercises'),
    ]);
    expect(s.map((e) => e.style)).toEqual(['blocks', 'contains', 'reference']);
  });

  it('a REFERENCE between two default spaces is a "related themes" edge', () => {
    expect(sceneEdges(all, home, [edge('health', 'exercises')])[0].style).toBe('affinity');
  });

  it('links between contents of two spaces become one "shared content" edge between the spaces, counted', () => {
    const s = sceneEdges(all, home, [edge('appointment', 'plan'), edge('deep', 'appointment', RelationType.BLOCKS, 'x')]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ style: 'shared', count: 2, sourceId: 'exercises', targetId: 'health' });
    expect(s[0].edgeId).toBeUndefined();
  });

  it('a link from a visible node into a space lifts only the hidden end', () => {
    const s = sceneEdges(all, home, [edge('loose', 'deep')]);
    expect(s[0]).toMatchObject({ style: 'shared', sourceId: 'exercises', targetId: 'loose', count: 1 });
  });

  it('links inside the same visible node, off screen, or to deleted nodes are not drawn', () => {
    expect(sceneEdges(all, [exercises], [edge('plan', 'deep')])).toEqual([]);
    expect(sceneEdges(all, [plan], [edge('appointment', 'health')])).toEqual([]);
    const gone = { ...loose, deleted: true } as GraphNode;
    expect(sceneEdges([health, gone], [health], [edge('loose', 'health')])).toEqual([]);
  });

  it('deleted edges are ignored', () => {
    const removed: GraphEdge = { ...edge('loose', 'health'), deleted: true };
    expect(sceneEdges(all, home, [removed])).toEqual([]);
  });
});

describe('visibleStandIn / neighboursOf', () => {
  it('walks parents to the nearest visible ancestor and survives cycles', () => {
    const byId = new Map(all.map((n) => [n.id, n]));
    const visible = new Set(home.map((n) => n.id));
    expect(visibleStandIn('deep', visible, byId)).toBe('exercises');
    const a = node('a', 'b');
    const b = node('b', 'a');
    expect(visibleStandIn('a', visible, new Map([['a', a], ['b', b]]))).toBeUndefined();
  });

  it('neighbours include declared and derived links', () => {
    const s = sceneEdges(all, home, [edge('appointment', 'plan'), edge('loose', 'health')]);
    expect([...neighboursOf('health', s)].sort()).toEqual(['exercises', 'loose']);
  });
});
