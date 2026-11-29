import { SyncPullResponse, SyncPushRequest, SyncPushResponse } from '../model/syncContract';

/**
 * Outbound port: HTTP transport to the central sync server
 * (contracts/openapi-sync-v1.yaml — /api/v1/sync).
 */
export interface ISyncGateway {
  push(request: SyncPushRequest, userId: string): Promise<SyncPushResponse>;
  pull(workspaceId: string, sinceSequence: number, userId: string): Promise<SyncPullResponse>;
}
