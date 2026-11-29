import { EdgePayload, NodePayload } from './syncContract';

export type OutboxKind = 'NODE' | 'EDGE';

/**
 * Local-First Outbox entry — one pending mutation to be pushed upstream.
 */
export interface OutboxEntry {
  readonly id: number;
  readonly kind: OutboxKind;
  readonly hlcTimestamp: string;
  readonly payload: NodePayload | EdgePayload;
}
