import { invoke } from '@tauri-apps/api/core';
import { OutboxEntry, OutboxKind } from '../../domain/model/OutboxEntry';
import { EdgePayload, NodePayload } from '../../domain/model/syncContract';
import { IOutboxStore } from '../../domain/port/IOutboxStore';

/**
 * Tauri adapter for the local outbox queue (src-tauri outbox_entries table).
 */
export class TauriOutboxStore implements IOutboxStore {
  append(
    workspaceId: string,
    kind: OutboxKind,
    payload: NodePayload | EdgePayload,
    hlcTimestamp: string,
  ): Promise<number> {
    return invoke<number>('outbox_append', {
      workspaceId,
      kind,
      hlcTimestamp,
      payload,
    });
  }

  pending(workspaceId: string, limit: number): Promise<OutboxEntry[]> {
    return invoke<OutboxEntry[]>('outbox_pending', { workspaceId, limit });
  }

  markSynced(ids: readonly number[]): Promise<void> {
    return invoke<void>('outbox_mark_synced', { ids: [...ids] });
  }
}
