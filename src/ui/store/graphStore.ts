import { create } from 'zustand';
import { GraphEdge } from '../../domain/model/GraphEdge';
import { GraphNode } from '../../domain/model/GraphNode';
import { NodeType } from '../../domain/model/NodeType';
import { Vec3 } from '../../domain/model/Vec3';
import { RemoteError } from '../../domain/model/RemoteError';
import { LayoutKind } from '../../domain/port/ILayoutStrategy';
import { IS_DEMO } from '../appMode';
import {
  graphRepository,
  isTauri,
  manageNode,
  morphLayout,
  syncWorker,
} from '../wiring';

/** Demo-build identity (contracts/sql/01_init_and_seed.sql). Never sent anywhere. */
const DEMO_WORKSPACE = '00000000-0000-0000-0000-000000000002';
const DEMO_OWNER = '00000000-0000-0000-0000-000000000001';

/**
 * - 'demo': demo build only — seeded in-memory graph, no sync (ui/appMode.ts).
 * - 'signedOut': real app before login / after logout — empty graph, nothing to sync.
 * - 'workspace': real app with the authenticated user's workspace; sync enabled.
 */
export type GraphMode = 'demo' | 'signedOut' | 'workspace';

const IDLE_MODE: GraphMode = IS_DEMO ? 'demo' : 'signedOut';

/**
 * Single-flight per (mode, workspace): overlapping loads (React StrictMode runs effects
 * twice in dev; a logout can land mid-load) would both see an empty demo graph and seed it
 * twice. Callers share the in-flight promise instead.
 */
const inflightLoads = new Map<string, Promise<void>>();

interface GraphState {
  workspaceId: string;
  ownerId: string;
  mode: GraphMode;
  nodes: GraphNode[];
  edges: GraphEdge[];
  layout: LayoutKind;
  targets: Map<string, Vec3>;
  syncing: boolean;
  lastSequence: number;
  /** Error code (RemoteErrorCode or 'loginRequired'); the UI translates it. */
  error: string | null;
  selectedId: string | null;
  category: string | null;
  pinned: Map<string, Vec3>;
  loadWorkspace(): Promise<void>;
  /** Switch to the authenticated user's workspace (no demo seed; sync enabled). */
  enterWorkspace(workspaceId: string, ownerId: string): Promise<void>;
  /** Leave the user's workspace (logout or expired session): back to the idle mode. */
  leaveWorkspace(): Promise<void>;
  morphTo(kind: LayoutKind): void;
  addDemoNode(): Promise<void>;
  syncNow(): Promise<void>;
  selectNode(id: string | null): void;
  selectCategory(id: string | null): void;
  releaseDraggedNode(id: string, pos: Vec3): Promise<void>;
}

export const useGraphStore = create<GraphState>((set, get) => {
  async function loadOnce(): Promise<void> {
    const { workspaceId, ownerId, layout, mode } = get();
    if (mode === 'signedOut') {
      set({ nodes: [], edges: [], targets: new Map(), lastSequence: 0 });
      return;
    }
    let nodes = await graphRepository.listNodes(workspaceId);
    // Seed only the demo build: seeding a real workspace would push fake nodes on sync.
    if (mode === 'demo' && nodes.length === 0 && !isTauri) {
      const seedTypes = [
        NodeType.TASK,
        NodeType.NOTE,
        NodeType.EVENT,
        NodeType.KNOWLEDGE,
        NodeType.TASK,
        NodeType.DOCUMENT,
        NodeType.NOTE,
        NodeType.TASK,
      ];
      const seedPriorities = [5, 1, 4, 2, 3, 1, 2, 5];
      for (const [i, type] of seedTypes.entries()) {
        await manageNode.create({
          workspaceId,
          ownerId,
          type,
          title: `${type} demo`,
          metadata: { priority: seedPriorities[i] },
        });
      }
      nodes = await graphRepository.listNodes(workspaceId);
    }
    const edges = await graphRepository.listEdges(workspaceId);
    set({
      nodes,
      edges,
      targets: morphLayout.execute(layout, nodes),
      lastSequence: await graphRepository.getSyncCursor(workspaceId),
    });
  }

  return {
    workspaceId: DEMO_WORKSPACE,
    ownerId: DEMO_OWNER,
    mode: IDLE_MODE,
    nodes: [],
    edges: [],
    layout: LayoutKind.CLOUD_3D,
    targets: new Map(),
    syncing: false,
    lastSequence: 0,
    error: null,
    selectedId: null,
    category: 'personalDevelopment',
    pinned: new Map(),

    selectNode(id) {
      set({ selectedId: id });
    },
    selectCategory(id) {
      set({ category: id });
    },

    async releaseDraggedNode(id, pos) {
      const targets = new Map(get().targets);
      targets.set(id, pos);
      const pinned = new Map(get().pinned);
      pinned.set(id, pos);
      set({ targets, pinned });
      const node = get().nodes.find((n) => n.id === id);
      if (node) await manageNode.updatePosition(node, pos);
    },

    loadWorkspace() {
      const key = `${get().mode}:${get().workspaceId}`;
      let load = inflightLoads.get(key);
      if (!load) {
        load = loadOnce().finally(() => inflightLoads.delete(key));
        inflightLoads.set(key, load);
      }
      return load;
    },

    async enterWorkspace(workspaceId, ownerId) {
      set({ workspaceId, ownerId, mode: 'workspace', error: null, selectedId: null, pinned: new Map() });
      await get().loadWorkspace();
      await get().syncNow();
    },

    async leaveWorkspace() {
      set({
        workspaceId: DEMO_WORKSPACE,
        ownerId: DEMO_OWNER,
        mode: IDLE_MODE,
        error: null,
        selectedId: null,
        pinned: new Map(),
      });
      await get().loadWorkspace();
    },
    morphTo(kind) {
      const { nodes } = get();
      // layout é autoridade na estrutura: pins manuais são descartados ao morfar
      set({ layout: kind, targets: morphLayout.execute(kind, nodes), pinned: new Map() });
    },

    async addDemoNode() {
      const { workspaceId, ownerId, layout } = get();
      await manageNode.create({
        workspaceId,
        ownerId,
        type: NodeType.TASK,
        title: `Task ${Date.now() % 1000}`,
      });
      const nodes = await graphRepository.listNodes(workspaceId);
      set({ nodes, targets: morphLayout.execute(layout, nodes) });
    },

    async syncNow() {
      const { workspaceId, mode } = get();
      if (mode !== 'workspace') {
        set({ error: 'loginRequired' });
        return;
      }
      set({ syncing: true, error: null });
      try {
        await syncWorker.pushPending(workspaceId);
        const pull = await syncWorker.pullRemote(workspaceId);
        const nodes = await graphRepository.listNodes(workspaceId);
        const edges = await graphRepository.listEdges(workspaceId);
        set({
          nodes,
          edges,
          lastSequence: pull.maxServerSequence,
          targets: morphLayout.execute(get().layout, nodes),
        });
      } catch (e) {
        set({ error: e instanceof RemoteError ? e.code : 'unknown' });
      } finally {
        set({ syncing: false });
      }
    },
  };
});
