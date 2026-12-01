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
