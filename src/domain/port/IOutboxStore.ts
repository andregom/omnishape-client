import { OutboxEntry, OutboxKind } from '../model/OutboxEntry';
import { EdgePayload, NodePayload } from '../model/syncContract';

/**
 * Outbound port: local outbox queue (Local-First — mutations are committed
 * locally first, then pushed by SyncWorker when online).
 */
export interface IOutboxStore {
  append(
    workspaceId: string,
    kind: OutboxKind,
    payload: NodePayload | EdgePayload,
    hlcTimestamp: string,
  ): Promise<number>;
  pending(workspaceId: string, limit: number): Promise<OutboxEntry[]>;
  markSynced(ids: readonly number[]): Promise<void>;
}
