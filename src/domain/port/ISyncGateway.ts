import { SyncPullResponse, SyncPushRequest, SyncPushResponse } from '../model/syncContract';

/**
 * Outbound port: transport to the central sync server
 * (contracts/openapi-sync-v1.yaml — /api/v1/sync). The caller identity is carried by
 * the adapter's authenticated transport, never by an argument.
 */
export interface ISyncGateway {
  push(request: SyncPushRequest): Promise<SyncPushResponse>;
  pull(workspaceId: string, sinceSequence: number): Promise<SyncPullResponse>;
}
