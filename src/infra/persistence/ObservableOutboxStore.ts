import { OutboxEntry, OutboxKind } from '../../domain/model/OutboxEntry';
import { EdgePayload, NodePayload } from '../../domain/model/syncContract';
import { IOutboxStore } from '../../domain/port/IOutboxStore';

/**
 * Decorator over any outbox adapter: tells listeners when the queue changed (an entry appended,
 * entries marked as synced). The UI uses it to show the Sync button only while something waits
 * to be sent, without every mutation having to remember to say so.
 */
export class ObservableOutboxStore implements IOutboxStore {
  private readonly listeners = new Set<() => void>();

  constructor(private readonly inner: IOutboxStore) {}

  /** Calls `listener` after every change; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async append(workspaceId: string, kind: OutboxKind, payload: NodePayload | EdgePayload, hlcTimestamp: string): Promise<number> {
    const id = await this.inner.append(workspaceId, kind, payload, hlcTimestamp);
    this.notify();
    return id;
  }

  pending(workspaceId: string, limit: number): Promise<OutboxEntry[]> {
    return this.inner.pending(workspaceId, limit);
  }

  async markSynced(ids: readonly number[]): Promise<void> {
    await this.inner.markSynced(ids);
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}
