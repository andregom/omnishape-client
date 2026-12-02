import { describe, expect, it } from 'vitest';
import { ManageNode } from '../application/usecase/ManageNode';
import { NodeType } from '../domain/model/NodeType';
import { HlcClock } from '../domain/service/HlcClock';
import { InMemoryGraphRepository } from '../infra/persistence/InMemoryGraphRepository';
import { InMemoryOutboxStore } from '../infra/persistence/InMemoryOutboxStore';

const WORKSPACE = 'ws-mgmt';

function setup() {
  const repo = new InMemoryGraphRepository();
  const outbox = new InMemoryOutboxStore();
  const clock = new HlcClock('test-node', () => 1_700_000_000_000);
  const manageNode = new ManageNode(repo, outbox, clock);
  return { repo, outbox, manageNode };
}

describe('ManageNode.updatePosition', () => {
  it('persists new position, bumps version and enqueues outbox entry', async () => {
    const { repo, outbox, manageNode } = setup();
    const node = await manageNode.create({
      workspaceId: WORKSPACE,
      ownerId: 'u1',
      type: NodeType.TASK,
      title: 'draggable',
    });

    const updated = await manageNode.updatePosition(node, { x: 3, y: 1, z: -2 });

    expect(updated.posX).toBe(3);
    expect(updated.posY).toBe(1);
    expect(updated.posZ).toBe(-2);
    expect(updated.version).toBe(node.version + 1);

    const stored = (await repo.listNodes(WORKSPACE)).find((n) => n.id === node.id);
    expect(stored!.posX).toBe(3);

    const pending = await outbox.pending(WORKSPACE, 10);
    expect(pending.length).toBe(2); // create + updatePosition
  });
});
