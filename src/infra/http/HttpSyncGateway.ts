import {
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
} from '../../domain/model/syncContract';
import { ISyncGateway } from '../../domain/port/ISyncGateway';
import { ApiClient } from './ApiClient';

/**
 * HTTP adapter implementing ISyncGateway against contracts/openapi-sync-v1.yaml
 * (tag `sync`). Identity comes from the Bearer JWT attached by ApiClient — the
 * legacy X-User-Id header no longer exists (contract 2.0.0).
 */
export class HttpSyncGateway implements ISyncGateway {
  constructor(private readonly api: ApiClient) {}

  push(request: SyncPushRequest): Promise<SyncPushResponse> {
    return this.api.post('/api/v1/sync/push', { body: request });
  }

  pull(workspaceId: string, sinceSequence: number): Promise<SyncPullResponse> {
    return this.api.get('/api/v1/sync/pull', {
      query: { workspace_id: workspaceId, since_sequence: sinceSequence },
    });
  }
}
