import { describe, expect, it } from 'vitest';
import { createNode } from '../domain/model/GraphNode';
import { NodeType } from '../domain/model/NodeType';
import { LayoutKind } from '../domain/port/ILayoutStrategy';
import { createLayoutStrategies } from '../domain/strategy/layoutStrategies';

const WORKSPACE = 'ws-1';

function node(type: NodeType, hlc: string) {
  return createNode({ workspaceId: WORKSPACE, ownerId: 'u1', type, title: 't', hlcTimestamp: hlc });
}

const NODES = [
  node(NodeType.TASK, '0000000002000-0000-a'),
  node(NodeType.NOTE, '0000000001000-0000-b'),
  node(NodeType.TASK, '0000000003000-0000-c'),
  node(NodeType.EVENT, '0000000004000-0000-d'),
];

const strategies = createLayoutStrategies();

describe('layout strategies', () => {
  it('registers all six layout kinds', () => {
    expect(strategies.size).toBe(6);
    for (const kind of Object.values(LayoutKind)) {
      expect(strategies.has(kind)).toBe(true);
    }
  });

  it('every strategy computes a target for every node', () => {
    for (const strategy of strategies.values()) {
      const targets = strategy.computeTargets(NODES);
      expect(targets.size).toBe(NODES.length);
      for (const n of NODES) {
        const t = targets.get(n.id);
        expect(t).toBeDefined();
        expect(Number.isFinite(t!.x)).toBe(true);
        expect(Number.isFinite(t!.y)).toBe(true);
        expect(Number.isFinite(t!.z)).toBe(true);
      }
    }
  });

  it('kanban groups nodes of the same type in the same column', () => {
    const targets = strategies.get(LayoutKind.KANBAN_BOARD)!.computeTargets(NODES);
    const taskXs = NODES.filter((n) => n.type === NodeType.TASK).map((n) => targets.get(n.id)!.x);
    const noteX = targets.get(NODES[1].id)!.x;

    expect(new Set(taskXs).size).toBe(1);
    expect(taskXs[0]).not.toBe(noteX);
  });

  it('gantt orders x by hlc timestamp ascending', () => {
    const targets = strategies.get(LayoutKind.GANTT_TIMELINE)!.computeTargets(NODES);
    const xs = NODES.map((n) => targets.get(n.id)!.x);

    // NODES[1] has the oldest hlc → smallest x; NODES[3] newest → largest x
    expect(targets.get(NODES[1].id)!.x).toBe(Math.min(...xs));
    expect(targets.get(NODES[3].id)!.x).toBe(Math.max(...xs));
  });

  it('drawer places highest priority at the front (z closest to camera)', () => {
    const urgent = createNode({
      workspaceId: WORKSPACE,
      ownerId: 'u1',
      type: NodeType.TASK,
      title: 'urgent',
      hlcTimestamp: '0000000005000-0000-e',
      metadata: { priority: 5 },
    });
    const nodes = [...NODES, urgent];
    const targets = strategies.get(LayoutKind.DRAWER_PERSPECTIVE)!.computeTargets(nodes);

    const urgentZ = targets.get(urgent.id)!.z;
    for (const n of nodes) {
      expect(targets.get(n.id)!.z).toBeLessThanOrEqual(urgentZ);
    }
    expect(urgentZ).toBe(0);
  });
});

describe('Cloud3D home ring (ROADMAP U.11)', () => {
  it('default spaces sit on a symmetric ring, evenly spaced, in the disk plane; others stay outside', async () => {
    const { Cloud3DStrategy, HOME_RING_TILT } = await import('../domain/strategy/Cloud3DStrategy');
    const { ROOT_SPACES } = await import('../domain/model/spaceCatalog');
    const { createNode } = await import('../domain/model/GraphNode');
    const { NodeType } = await import('../domain/model/NodeType');
    const spaces = ROOT_SPACES.map((r, i) =>
      createNode({ id: `s${i}`, workspaceId: 'w', ownerId: 'o', type: NodeType.SPACE, title: r.key, metadata: { catalogKey: r.key }, hlcTimestamp: '1' }),
    );
    const loose = [0, 1, 2].map((i) => createNode({ id: `n${i}`, workspaceId: 'w', ownerId: 'o', type: NodeType.NOTE, title: 'n', hlcTimestamp: '1' }));
    const t = new Cloud3DStrategy().computeTargets([...loose, ...[...spaces].reverse()]);
    const r = spaces.map((s) => Math.hypot(t.get(s.id)!.x, t.get(s.id)!.y, t.get(s.id)!.z));
    for (const d of r) expect(d).toBeCloseTo(r[0]); // same distance from the centre
    // consecutive (catalog order) neighbours are equally far apart
    const step = (i: number) => {
      const a = t.get(spaces[i].id)!, b = t.get(spaces[(i + 1) % spaces.length].id)!;
      return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    };
    for (let i = 1; i < spaces.length; i++) expect(step(i)).toBeCloseTo(step(0));
    // in the disk plane: perpendicular to the tilted normal (0, -sin, cos)
    for (const s of spaces) {
      const p = t.get(s.id)!;
      expect(-p.y * Math.sin(HOME_RING_TILT) + p.z * Math.cos(HOME_RING_TILT)).toBeCloseTo(0);
    }
    for (const n of loose) expect(Math.hypot(t.get(n.id)!.x, t.get(n.id)!.y, t.get(n.id)!.z)).toBeGreaterThan(r[0]);
  });
});
