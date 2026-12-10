import { create } from 'zustand';
import { GraphEdge } from '../../domain/model/GraphEdge';
import { GraphNode } from '../../domain/model/GraphNode';
import { NodeType } from '../../domain/model/NodeType';
import { Vec3 } from '../../domain/model/Vec3';
import { RemoteError } from '../../domain/model/RemoteError';
import { LayoutKind } from '../../domain/port/ILayoutStrategy';
import {
  graphRepository,
  isTauri,
  manageNode,
  morphLayout,
  syncWorker,
} from '../wiring';

/** Offline demo identity (contracts/sql/01_init_and_seed.sql). Used only while logged out. */
const DEMO_WORKSPACE = '00000000-0000-0000-0000-000000000002';
const DEMO_OWNER = '00000000-0000-0000-0000-000000000001';

interface GraphState {
  workspaceId: string;
  ownerId: string;
  /** Logged out: in-memory demo with seeded nodes; sync disabled (ADR-003 D8). */
  demo: boolean;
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
  /** Back to the offline demo (logout or expired session). */
  enterDemo(): Promise<void>;
  morphTo(kind: LayoutKind): void;
  addDemoNode(): Promise<void>;
  syncNow(): Promise<void>;
  selectNode(id: string | null): void;
  selectCategory(id: string | null): void;
  releaseDraggedNode(id: string, pos: Vec3): Promise<void>;
}

export const useGraphStore = create<GraphState>((set, get) => ({
  workspaceId: DEMO_WORKSPACE,
  ownerId: DEMO_OWNER,
  demo: true,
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

  async loadWorkspace() {
    const { workspaceId, ownerId, layout, demo } = get();
    let nodes = await graphRepository.listNodes(workspaceId);
    // Seed only the offline demo: seeding a real workspace would push fake nodes on sync.
    if (demo && nodes.length === 0 && !isTauri) {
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
  },

  async enterWorkspace(workspaceId, ownerId) {
    set({ workspaceId, ownerId, demo: false, error: null, selectedId: null, pinned: new Map() });
    await get().loadWorkspace();
    await get().syncNow();
  },

  async enterDemo() {
    set({
      workspaceId: DEMO_WORKSPACE,
      ownerId: DEMO_OWNER,
      demo: true,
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
    const { workspaceId, demo } = get();
    if (demo) {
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
}));
