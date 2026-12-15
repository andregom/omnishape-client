import { describe, expect, it } from 'vitest';
import { ManageNode } from '../application/usecase/ManageNode';
import { SyncWorker } from '../application/sync/SyncWorker';
import { toNodePayload } from '../application/mapper/syncMapper';
import { NodeType } from '../domain/model/NodeType';
import { SyncPullResponse, SyncPushRequest, SyncPushResponse } from '../domain/model/syncContract';
import { ISyncGateway } from '../domain/port/ISyncGateway';
import { HlcClock } from '../domain/service/HlcClock';
import { InMemoryGraphRepository } from '../infra/persistence/InMemoryGraphRepository';
import { InMemoryOutboxStore } from '../infra/persistence/InMemoryOutboxStore';
import { ObservableOutboxStore } from '../infra/persistence/ObservableOutboxStore';

const WORKSPACE = 'ws-sync';
const USER = 'user-1';
const OLD_HLC = '0000000001000-0000-srv';
const NEW_HLC = '0000000009000-0000-srv';

class FakeGateway implements ISyncGateway {
  pushed: SyncPushRequest[] = [];
  pullResponse: SyncPullResponse = { nodes: [], edges: [], maxServerSequence: 0 };

  async push(request: SyncPushRequest): Promise<SyncPushResponse> {
    this.pushed.push(request);
    return {
      appliedNodes: request.nodes.length,
      appliedEdges: request.edges.length,
      conflictsResolved: 0,
      currentServerSequence: 10,
    };
  }

  async pull(): Promise<SyncPullResponse> {
    return this.pullResponse;
  }
}

function setup() {
  const repo = new InMemoryGraphRepository();
  const outbox = new InMemoryOutboxStore();
  const gateway = new FakeGateway();
  const clock = new HlcClock('test-node', () => 1_700_000_000_000);
  const worker = new SyncWorker(repo, outbox, gateway);
  const manage = new ManageNode(repo, outbox, clock);
  return { repo, outbox, gateway, worker, manage };
}

describe('SyncWorker.pushPending', () => {
  it('drains the outbox and marks entries synced', async () => {
    const { outbox, gateway, worker, manage } = setup();
    await manage.create({ workspaceId: WORKSPACE, ownerId: USER, type: NodeType.TASK, title: 'a' });
    await manage.create({ workspaceId: WORKSPACE, ownerId: USER, type: NodeType.NOTE, title: 'b' });

    const res = await worker.pushPending(WORKSPACE);

    expect(gateway.pushed).toHaveLength(1);
    expect(gateway.pushed[0].nodes).toHaveLength(2);
    expect(res.appliedNodes).toBe(2);
    expect(await outbox.pending(WORKSPACE, 10)).toHaveLength(0);
  });

  it('does not call the gateway when the outbox is empty', async () => {
    const { gateway, worker } = setup();
    const res = await worker.pushPending(WORKSPACE);

    expect(gateway.pushed).toHaveLength(0);
    expect(res.appliedNodes).toBe(0);
  });
});

describe('SyncWorker.pullRemote', () => {
  it('applies remote deltas only when hlc is strictly newer (LWW)', async () => {
    const { repo, gateway, worker, manage } = setup();
    const local = await manage.create({
      workspaceId: WORKSPACE,
      ownerId: USER,
      type: NodeType.TASK,
      title: 'local newer',
    });
    // local hlc = 1700000000000 → NEWER than remote OLD_HLC and remote NEW_HLC?
    // remote NEW_HLC (9000ms) < local (1.7e12) → remote must NOT overwrite local
    gateway.pullResponse = {
      nodes: [
        { ...toNodePayload(local), title: 'remote stale', hlcTimestamp: OLD_HLC, ownerId: 'srv', serverSequence: 5 },
      ],
      edges: [],
      maxServerSequence: 5,
    };

    await worker.pullRemote(WORKSPACE);

    const stored = await repo.getNode(WORKSPACE, local.id);
    expect(stored!.title).toBe('local newer');
    expect(await repo.getSyncCursor(WORKSPACE)).toBe(5);
  });

  it('applies remote delta when it is newer and updates the cursor', async () => {
    const { repo, gateway, worker, manage } = setup();
    const local = await manage.create({
      workspaceId: WORKSPACE,
      ownerId: USER,
      type: NodeType.TASK,
      title: 'local',
    });
    const remoteHlc = '9999999999999-0000-srv';
    gateway.pullResponse = {
      nodes: [
        { ...toNodePayload(local), title: 'remote wins', hlcTimestamp: remoteHlc, ownerId: 'srv', serverSequence: 42 },
      ],
      edges: [],
      maxServerSequence: 42,
    };

    await worker.pullRemote(WORKSPACE);

    const stored = await repo.getNode(WORKSPACE, local.id);
    expect(stored!.title).toBe('remote wins');
    expect(stored!.serverSequence).toBe(42);
    expect(await repo.getSyncCursor(WORKSPACE)).toBe(42);
  });

  it('inserts nodes that do not exist locally', async () => {
    const { repo, gateway, worker } = setup();
    const remoteId = '11111111-1111-1111-1111-111111111111';
    gateway.pullResponse = {
      nodes: [{
        id: remoteId, type: NodeType.NOTE, title: 'from server', contentMarkdown: '',
        parentId: null, assigneeId: null, posX: 1, posY: 2, posZ: 3, metadata: {},
        version: 3, hlcTimestamp: NEW_HLC, isDeleted: false,
        ownerId: 'srv', serverSequence: 9,
      }],
      edges: [],
      maxServerSequence: 9,
    };

    await worker.pullRemote(WORKSPACE);

    expect(await repo.getNode(WORKSPACE, remoteId)).not.toBeNull();
  });
});

describe('pending changes (the Sync button shows only with something to send)', () => {
  it('hasPending follows the outbox, and the observable outbox tells when it changed', async () => {
    const outbox = new ObservableOutboxStore(new InMemoryOutboxStore());
    const gateway = new FakeGateway();
    const repo = new InMemoryGraphRepository();
    const worker = new SyncWorker(repo, outbox, gateway);
    const manage = new ManageNode(repo, outbox, new HlcClock('test-node', () => 1_700_000_000_000));
    let changes = 0;
    const stop = outbox.subscribe(() => changes++);

    expect(await worker.hasPending(WORKSPACE)).toBe(false);
    await manage.create({ workspaceId: WORKSPACE, ownerId: USER, type: NodeType.NOTE, title: 'local' });
    expect(changes).toBe(1);
    expect(await worker.hasPending(WORKSPACE)).toBe(true);
    expect(await worker.hasPending('another-workspace')).toBe(false);

    await worker.pushPending(WORKSPACE);
    expect(changes).toBe(2); // marked as synced
    expect(await worker.hasPending(WORKSPACE)).toBe(false);

    stop();
    await manage.create({ workspaceId: WORKSPACE, ownerId: USER, type: NodeType.NOTE, title: 'again' });
    expect(changes).toBe(2);
  });
});

describe('one Sync sends the whole outbox', () => {
  it('pushAllPending drains more than one batch', async () => {
    const outbox = new InMemoryOutboxStore();
    const gateway = new FakeGateway();
    const repo = new InMemoryGraphRepository();
    const worker = new SyncWorker(repo, outbox, gateway);
    const manage = new ManageNode(repo, outbox, new HlcClock('test-node', () => 1_700_000_000_000));
    for (let i = 0; i < 205; i++) await manage.create({ workspaceId: WORKSPACE, ownerId: USER, type: NodeType.NOTE, title: `n${i}` });
    await worker.pushAllPending(WORKSPACE);
    expect(gateway.pushed.map((r) => r.nodes.length)).toEqual([200, 5]);
    expect(await worker.hasPending(WORKSPACE)).toBe(false);
  });
});
