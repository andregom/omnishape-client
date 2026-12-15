import { describe, expect, it } from 'vitest';
import { MorphLayout } from '../application/usecase/MorphLayout';
import { createNode } from '../domain/model/GraphNode';
import { NodeType } from '../domain/model/NodeType';
import { LayoutKind } from '../domain/port/ILayoutStrategy';
import { createCloudArrangements, createLayoutStrategies } from '../domain/strategy/layoutStrategies';
import {
  FIRST_ORBIT_RADIUS,
  ORBIT_GAP,
  orbitCapacity,
  orbitPoint,
  orbitRings,
  OrbitRingsStrategy,
} from '../domain/strategy/OrbitRingsStrategy';

let seq = 0;
function node(type: NodeType, priority?: number) {
  seq++;
  return createNode({
    id: `n${String(seq).padStart(3, '0')}`,
    workspaceId: 'w',
    ownerId: 'o',
    type,
    title: `${type} ${seq}`,
    metadata: priority === undefined ? {} : { priority },
    hlcTimestamp: `00000000${String(seq).padStart(5, '0')}-0000-a`,
  });
}

/** Distance from the centre: every card of an orbit sits on the same circle. */
const radiusOf = (p: { x: number; y: number; z: number }) => Math.hypot(p.x, p.y, p.z);

describe('orbits (CloudArrangement "orbits", a variant of CLOUD_3D)', () => {
  const nodes = [
    node(NodeType.NOTE),
    node(NodeType.TASK, 2),
    node(NodeType.SPACE),
    node(NodeType.COMPLETED),
    node(NodeType.EVENT),
    node(NodeType.TASK, 5),
    node(NodeType.KNOWLEDGE),
    node(NodeType.SPACE),
  ];

  it('places every node on an orbit around the centre, the groups from the inside out', () => {
    const targets = new OrbitRingsStrategy().computeTargets(nodes);
    expect(targets.size).toBe(nodes.length);
    const r = (type: NodeType) => nodes.filter((n) => n.type === type).map((n) => radiusOf(targets.get(n.id)!));
    // spaces → to do (tasks, events) → reference (knowledge, notes) → done
    expect(new Set(r(NodeType.SPACE).map((x) => x.toFixed(6))).size).toBe(1);
    expect(r(NodeType.SPACE)[0]).toBeCloseTo(FIRST_ORBIT_RADIUS);
    for (const x of [...r(NodeType.TASK), ...r(NodeType.EVENT)]) expect(x).toBeCloseTo(FIRST_ORBIT_RADIUS + ORBIT_GAP);
    for (const x of [...r(NodeType.KNOWLEDGE), ...r(NodeType.NOTE)]) expect(x).toBeCloseTo(FIRST_ORBIT_RADIUS + 2 * ORBIT_GAP);
    expect(r(NodeType.COMPLETED)[0]).toBeCloseTo(FIRST_ORBIT_RADIUS + 3 * ORBIT_GAP);
  });

  it('within an orbit: same types together, the most important first; deterministic', () => {
    const rings = orbitRings(nodes);
    expect(rings).toHaveLength(4);
    const todo = rings[1].ids.map((id) => nodes.find((n) => n.id === id)!);
    expect(todo.map((n) => n.type)).toEqual([NodeType.TASK, NodeType.TASK, NodeType.EVENT]);
    expect(todo[0].metadata.priority).toBe(5);
    expect(orbitRings([...nodes].reverse())).toEqual(rings);
  });

  it('a group too large for its orbit continues on the next one; empty groups take no orbit', () => {
    const many = Array.from({ length: orbitCapacity(FIRST_ORBIT_RADIUS) + 2 }, () => node(NodeType.TASK));
    const rings = orbitRings(many);
    expect(rings.map((ring) => ring.ids.length)).toEqual([orbitCapacity(FIRST_ORBIT_RADIUS), 2]);
    expect(rings[1].radius).toBeCloseTo(FIRST_ORBIT_RADIUS + ORBIT_GAP);
    expect(orbitRings([])).toEqual([]);
  });

  it('cards on an orbit are evenly spaced and at least the arc spacing apart', () => {
    const ring = orbitRings(nodes)[1];
    const targets = new OrbitRingsStrategy().computeTargets(nodes);
    const pts = ring.ids.map((id) => targets.get(id)!);
    const d = (a: (typeof pts)[0], b: (typeof pts)[0]) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    expect(d(pts[0], pts[1])).toBeCloseTo(d(pts[1], pts[2]));
    // orbitPoint is the circle: every point at the orbit's radius
    for (let t = 0; t < 6; t++) expect(radiusOf(orbitPoint(ring, t))).toBeCloseTo(ring.radius);
  });

  it('MorphLayout: the arrangement picks the variant for CLOUD_3D only', () => {
    const morph = new MorphLayout(createLayoutStrategies(), createCloudArrangements());
    const orbits = morph.execute(LayoutKind.CLOUD_3D, nodes, 'orbits');
    const sphere = morph.execute(LayoutKind.CLOUD_3D, nodes, 'sphere');
    expect(orbits).toEqual(new OrbitRingsStrategy().computeTargets(nodes));
    expect(sphere).toEqual(morph.execute(LayoutKind.CLOUD_3D, nodes));
    expect(orbits).not.toEqual(sphere);
    // other layouts ignore the arrangement
    expect(morph.execute(LayoutKind.KANBAN_BOARD, nodes, 'orbits')).toEqual(morph.execute(LayoutKind.KANBAN_BOARD, nodes));
  });
});
