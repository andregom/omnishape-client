import { createLayoutStrategies } from '../domain/strategy/layoutStrategies';
import { HlcClock } from '../domain/service/HlcClock';
import { IGraphRepository } from '../domain/port/IGraphRepository';
import { IOutboxStore } from '../domain/port/IOutboxStore';
import { MorphLayout } from '../application/usecase/MorphLayout';
import { ManageNode } from '../application/usecase/ManageNode';
import { SyncWorker } from '../application/sync/SyncWorker';
import { HttpSyncGateway } from '../infra/http/HttpSyncGateway';
import { InMemoryGraphRepository } from '../infra/persistence/InMemoryGraphRepository';
import { InMemoryOutboxStore } from '../infra/persistence/InMemoryOutboxStore';
import { TauriGraphRepository } from '../infra/persistence/TauriGraphRepository';
import { TauriOutboxStore } from '../infra/persistence/TauriOutboxStore';

/** Composition root (UI layer): picks adapters per runtime environment. */

const isTauriRuntime =
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const repository: IGraphRepository = isTauriRuntime
  ? new TauriGraphRepository()
  : new InMemoryGraphRepository();
const outbox: IOutboxStore = isTauriRuntime
  ? new TauriOutboxStore()
  : new InMemoryOutboxStore();

const hlc = new HlcClock('desktop-1');

export const morphLayout = new MorphLayout(createLayoutStrategies());
export const manageNode = new ManageNode(repository, outbox, hlc);
export const graphRepository = repository;
export const syncWorker = new SyncWorker(
  repository,
  outbox,
  new HttpSyncGateway(),
  // dev seed user — see contracts/sql/01_init_and_seed.sql
  '00000000-0000-0000-0000-000000000001',
);
export const isTauri = isTauriRuntime;
