import { EdgePayload, NodePayload, SyncPullResponse, SyncPushResponse } from '../../domain/model/syncContract';
import { IGraphRepository } from '../../domain/port/IGraphRepository';
import { IOutboxStore } from '../../domain/port/IOutboxStore';
import { ISyncGateway } from '../../domain/port/ISyncGateway';
import { HlcClock } from '../../domain/service/HlcClock';
import { edgeDeltaToGraphEdge, nodeDeltaToGraphNode } from '../mapper/syncMapper';

const PUSH_BATCH_LIMIT = 200;

/**
 * Use case: bidirectional delta sync per docs/arch/03-sync-hlc-sequence.puml.
 * Push drains the local outbox; pull applies remote deltas using HLC LWW
 * (an incoming delta wins only when its hlcTimestamp is strictly newer).
 */
export class SyncWorker {
  constructor(
    private readonly repository: IGraphRepository,
    private readonly outbox: IOutboxStore,
    private readonly gateway: ISyncGateway,
  ) {}

  /** Whether local changes wait in the outbox to be pushed. */
  async hasPending(workspaceId: string): Promise<boolean> {
    return (await this.outbox.pending(workspaceId, 1)).length > 0;
  }

  /**
   * Pushes the whole outbox, one batch (PUSH_BATCH_LIMIT) at a time, so one Sync sends everything
   * (a new workspace seeds its default spaces: more than one batch). Bounded: a store that never
   * empties cannot loop forever.
   */
  async pushAllPending(workspaceId: string, maxBatches = 50): Promise<void> {
    for (let i = 0; i < maxBatches && (await this.hasPending(workspaceId)); i++) await this.pushPending(workspaceId);
  }

  async pushPending(workspaceId: string): Promise<SyncPushResponse> {
    const pending = await this.outbox.pending(workspaceId, PUSH_BATCH_LIMIT);
    if (pending.length === 0) {
      return {
        appliedNodes: 0,
        appliedEdges: 0,
        conflictsResolved: 0,
        currentServerSequence: await this.repository.getSyncCursor(workspaceId),
      };
    }

    const nodes = pending
      .filter((e) => e.kind === 'NODE')
      .map((e) => e.payload as NodePayload);
    const edges = pending
      .filter((e) => e.kind === 'EDGE')
      .map((e) => e.payload as EdgePayload);

    const response = await this.gateway.push({ workspaceId, nodes, edges });
    await this.outbox.markSynced(pending.map((e) => e.id));
    return response;
  }

  async pullRemote(workspaceId: string): Promise<SyncPullResponse> {
    const since = await this.repository.getSyncCursor(workspaceId);
    const response = await this.gateway.pull(workspaceId, since);

    for (const delta of response.nodes) {
      const current = await this.repository.getNode(workspaceId, delta.id);
      if (!current || HlcClock.compare(delta.hlcTimestamp, current.hlcTimestamp) > 0) {
        await this.repository.upsertNode(nodeDeltaToGraphNode(delta, workspaceId));
      }
    }
    for (const delta of response.edges) {
      const current = await this.repository.getEdge(workspaceId, delta.id);
      if (!current || HlcClock.compare(delta.hlcTimestamp, current.hlcTimestamp) > 0) {
        await this.repository.upsertEdge(edgeDeltaToGraphEdge(delta, workspaceId));
      }
    }

    await this.repository.setSyncCursor(workspaceId, response.maxServerSequence);
    return response;
  }
}
