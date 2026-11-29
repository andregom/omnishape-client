import {
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
} from '../../domain/model/syncContract';
import { ISyncGateway } from '../../domain/port/ISyncGateway';

/**
 * HTTP adapter implementing ISyncGateway against
 * contracts/openapi-sync-v1.yaml (server-java, /api/v1/sync).
 */
export class HttpSyncGateway implements ISyncGateway {
  constructor(
    private readonly baseUrl: string =
      (import.meta.env.VITE_SYNC_API_URL as string | undefined) ??
      'http://localhost:8080',
  ) {}

  async push(request: SyncPushRequest, userId: string): Promise<SyncPushResponse> {
    const response = await fetch(`${this.baseUrl}/api/v1/sync/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': userId,
      },
      body: JSON.stringify(request),
    });
    if (!response.ok) {
      throw new Error(`Sync push failed: HTTP ${response.status}`);
    }
    return (await response.json()) as SyncPushResponse;
  }

  async pull(
    workspaceId: string,
    sinceSequence: number,
    userId: string,
  ): Promise<SyncPullResponse> {
    const params = new URLSearchParams({
      workspace_id: workspaceId,
      since_sequence: String(sinceSequence),
    });
    const response = await fetch(
      `${this.baseUrl}/api/v1/sync/pull?${params.toString()}`,
      { headers: { 'X-User-Id': userId } },
    );
    if (!response.ok) {
      throw new Error(`Sync pull failed: HTTP ${response.status}`);
    }
    return (await response.json()) as SyncPullResponse;
  }
}
