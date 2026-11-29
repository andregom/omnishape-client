import { OutboxEntry, OutboxKind } from '../../domain/model/OutboxEntry';
import { EdgePayload, NodePayload } from '../../domain/model/syncContract';
import { IOutboxStore } from '../../domain/port/IOutboxStore';

interface StoredEntry extends OutboxEntry {
  readonly workspaceId: string;
  readonly synced: boolean;
}

/**
 * In-memory outbox adapter for browser dev and unit tests.
 */
export class InMemoryOutboxStore implements IOutboxStore {
  private seq = 0;
  private readonly entries: StoredEntry[] = [];

  async append(
    workspaceId: string,
    kind: OutboxKind,
    payload: NodePayload | EdgePayload,
    hlcTimestamp: string,
  ): Promise<number> {
    const id = ++this.seq;
    this.entries.push({ id, workspaceId, kind, hlcTimestamp, payload, synced: false });
    return id;
  }

  async pending(workspaceId: string, limit: number): Promise<OutboxEntry[]> {
    return this.entries
      .filter((e) => e.workspaceId === workspaceId && !e.synced)
      .slice(0, limit)
      .map(({ id, kind, hlcTimestamp, payload }) => ({ id, kind, hlcTimestamp, payload }));
  }

  async markSynced(ids: readonly number[]): Promise<void> {
    const set = new Set(ids);
    for (const entry of this.entries) {
      if (set.has(entry.id)) {
        (entry as { synced: boolean }).synced = true;
      }
    }
  }
}
