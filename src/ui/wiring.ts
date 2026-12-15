import { createCloudArrangements, createLayoutStrategies } from '../domain/strategy/layoutStrategies';
import { HlcClock } from '../domain/service/HlcClock';
import { IGraphRepository } from '../domain/port/IGraphRepository';
import { AuthService } from '../application/auth/AuthService';
import { MorphLayout } from '../application/usecase/MorphLayout';
import { ManageNode } from '../application/usecase/ManageNode';
import { SeedRootSpaces } from '../application/usecase/SeedRootSpaces';
import { SyncWorker } from '../application/sync/SyncWorker';
import { ApiClient } from '../infra/http/ApiClient';
import { HttpAuthGateway } from '../infra/http/HttpAuthGateway';
import { HttpSyncGateway } from '../infra/http/HttpSyncGateway';
import { InMemoryGraphRepository } from '../infra/persistence/InMemoryGraphRepository';
import { InMemoryOutboxStore } from '../infra/persistence/InMemoryOutboxStore';
import { ObservableOutboxStore } from '../infra/persistence/ObservableOutboxStore';
import { DevSessionStore } from '../infra/persistence/DevSessionStore';
import { InMemorySessionStore } from '../infra/persistence/InMemorySessionStore';
import { IS_DEMO } from './appMode';
import { TauriGraphRepository } from '../infra/persistence/TauriGraphRepository';
import { TauriOutboxStore } from '../infra/persistence/TauriOutboxStore';

/** Composition root (UI layer): picks adapters per runtime environment. */

const isTauriRuntime =
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const repository: IGraphRepository = isTauriRuntime
  ? new TauriGraphRepository()
  : new InMemoryGraphRepository();
const outbox = new ObservableOutboxStore(
  isTauriRuntime ? new TauriOutboxStore() : new InMemoryOutboxStore(),
);

const hlc = new HlcClock('desktop-1');

const apiBaseUrl =
  (import.meta.env.VITE_SYNC_API_URL as string | undefined) || 'http://localhost:8080';

// ApiClient needs a token provider and AuthService needs a gateway built on ApiClient:
// the provider delegates lazily to break the cycle without a mutable global.
// eslint-disable-next-line prefer-const -- assigned right below, read only at request time
let auth: AuthService;
const api = new ApiClient(apiBaseUrl, {
  accessToken: () => auth.accessToken(),
  refreshAccessToken: () => auth.refreshAccessToken(),
});
// D7: memory-only in production. D10: in `vite` dev, survive HMR/F5 via sessionStorage.
// `import.meta.env.DEV` is a build-time constant, so production bundles drop DevSessionStore.
const sessionStore =
  import.meta.env.DEV && !IS_DEMO ? new DevSessionStore() : new InMemorySessionStore();
auth = new AuthService(new HttpAuthGateway(api), sessionStore);

export const authService = auth;
export const morphLayout = new MorphLayout(createLayoutStrategies(), createCloudArrangements());
export const manageNode = new ManageNode(repository, outbox, hlc);
export const graphRepository = repository;
export const seedRootSpaces = new SeedRootSpaces(repository, manageNode);
export const syncWorker = new SyncWorker(repository, outbox, new HttpSyncGateway(api));
export const isTauri = isTauriRuntime;
/** Called after every change of the local outbox (the Sync button shows only with changes to send). */
export const onOutboxChange = (listener: () => void): (() => void) => outbox.subscribe(listener);
