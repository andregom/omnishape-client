import { describe, expect, it } from 'vitest';
import { createEdge, GraphEdge } from '../domain/model/GraphEdge';
import { GraphNode } from '../domain/model/GraphNode';
import { NodeType } from '../domain/model/NodeType';
import { RelationType } from '../domain/model/RelationType';
import { neighboursOf, sceneEdges, trailOf, visibleStandIn } from '../domain/model/EdgeView';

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

describe('trailOf (the Trail dropdown under the selected card)', () => {
  it('lists every related node, in any space, ordered by relation then title, with direction', () => {
    const edges = [
      edge('loose', 'plan', RelationType.REFERENCE), // plan lives inside Exercises
      edge('appointment', 'loose', RelationType.BLOCKS),
      edge('loose', 'deep', RelationType.PARENT_CHILD),
    ];
    const trail = trailOf('loose', all, edges);
    expect(trail.map((s) => [s.nodeId, s.style, s.outgoing])).toEqual([
      ['appointment', 'blocks', false],
      ['deep', 'contains', true],
      ['plan', 'reference', true],
    ]);
  });

  it('a space leads straight to the items outside it that its content links to; internal links do not count', () => {
    const edges = [edge('appointment', 'plan'), edge('health', 'loose'), edge('deep', 'plan', RelationType.REFERENCE, 'in')];
    expect(trailOf('health', all, edges)).toEqual([
      { nodeId: 'loose', style: 'reference', outgoing: true, count: 1 },
      { nodeId: 'plan', style: 'shared', outgoing: true, count: 1 },
    ]);
    // from the other side: Exercises' content (plan) is linked to Health's appointment
    expect(trailOf('exercises', all, edges).map((s) => s.nodeId)).toEqual(['appointment']);
  });

  it('disabled and deleted stops are left out', () => {
    const off = node('off', null, NodeType.NOTE, { disabled: true });
    expect(trailOf('loose', [...all, off], [edge('loose', 'off'), edge('loose', 'nowhere')])).toEqual([]);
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
