import type { components } from './generated/openapi';

/**
 * Sync DTOs of contracts/openapi-sync-v1.yaml. GENERATED source: ./generated/openapi.ts
 * (`pnpm gen:api`; gate [CONTRACT] in verify.ps1). Only aliases live here — never
 * hand-write wire types (ADR-003). Optional contract fields stay optional: mappers must
 * default them.
 */
type Schemas = components['schemas'];

export type NodePayload = Schemas['NodePayload'];
export type EdgePayload = Schemas['EdgePayload'];
export type NodeDelta = Schemas['NodeDelta'];
export type EdgeDelta = Schemas['EdgeDelta'];
export type SyncPushRequest = Schemas['SyncPushRequest'];
export type SyncPushResponse = Schemas['SyncPushResponse'];
export type SyncPullResponse = Schemas['SyncPullResponse'];
