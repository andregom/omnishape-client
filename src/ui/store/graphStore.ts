import { create } from 'zustand';
import { GraphEdge } from '../../domain/model/GraphEdge';
import { GraphNode } from '../../domain/model/GraphNode';
import { NodeType } from '../../domain/model/NodeType';
import { Vec3 } from '../../domain/model/Vec3';
import { LayoutKind } from '../../domain/port/ILayoutStrategy';
import {
  graphRepository,
  isTauri,
  manageNode,
  morphLayout,
  syncWorker,
} from '../wiring';

const SEED_WORKSPACE = '00000000-0000-0000-0000-000000000002';

interface GraphState {
  workspaceId: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  layout: LayoutKind;
  targets: Map<string, Vec3>;
  syncing: boolean;
  lastSequence: number;
  error: string | null;
  selectedId: string | null;
  category: string | null;
  pinned: Map<string, Vec3>;
  loadWorkspace(): Promise<void>;
  morphTo(kind: LayoutKind): void;
  addDemoNode(): Promise<void>;
  syncNow(): Promise<void>;
  selectNode(id: string | null): void;
  selectCategory(id: string | null): void;
  releaseDraggedNode(id: string, pos: Vec3): Promise<void>;
}

export const useGraphStore = create<GraphState>((set, get) => ({
  workspaceId: SEED_WORKSPACE,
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
    const { workspaceId, layout } = get();
    let nodes = await graphRepository.listNodes(workspaceId);
    if (nodes.length === 0 && !isTauri) {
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
          ownerId: '00000000-0000-0000-0000-000000000001',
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

  morphTo(kind) {
    const { nodes } = get();
    // layout é autoridade na estrutura: pins manuais são descartados ao morfar
    set({ layout: kind, targets: morphLayout.execute(kind, nodes), pinned: new Map() });
  },

  async addDemoNode() {
    const { workspaceId, layout } = get();
    await manageNode.create({
      workspaceId,
      ownerId: '00000000-0000-0000-0000-000000000001',
      type: NodeType.TASK,
      title: `Task ${Date.now() % 1000}`,
    });
    const nodes = await graphRepository.listNodes(workspaceId);
    set({ nodes, targets: morphLayout.execute(layout, nodes) });
  },

  async syncNow() {
    const { workspaceId } = get();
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
      set({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      set({ syncing: false });
    }
  },
}));
