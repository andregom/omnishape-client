import { invoke } from '@tauri-apps/api/core';
import { GraphEdge } from '../../domain/model/GraphEdge';
import { GraphNode } from '../../domain/model/GraphNode';
import { IGraphRepository } from '../../domain/port/IGraphRepository';

/**
 * Tauri adapter: delegates to Rust commands backed by SQLite (WAL + SQLCipher).
 * Payloads cross the IPC boundary as canonical JSON (see src-tauri/src/db.rs).
 */
export class TauriGraphRepository implements IGraphRepository {
  getNode(workspaceId: string, id: string): Promise<GraphNode | null> {
    return invoke<GraphNode | null>('node_get', { workspaceId, id });
  }

  getEdge(workspaceId: string, id: string): Promise<GraphEdge | null> {
    return invoke<GraphEdge | null>('edge_get', { workspaceId, id });
  }

  listNodes(workspaceId: string): Promise<GraphNode[]> {
    return invoke<GraphNode[]>('nodes_list', { workspaceId });
  }

  listEdges(workspaceId: string): Promise<GraphEdge[]> {
    return invoke<GraphEdge[]>('edges_list', { workspaceId });
  }

  upsertNode(node: GraphNode): Promise<void> {
    return invoke<void>('node_upsert', { node });
  }

  upsertEdge(edge: GraphEdge): Promise<void> {
    return invoke<void>('edge_upsert', { edge });
  }

  getSyncCursor(workspaceId: string): Promise<number> {
    return invoke<number>('cursor_get', { workspaceId });
  }

  setSyncCursor(workspaceId: string, sequence: number): Promise<void> {
    return invoke<void>('cursor_set', { workspaceId, cursor: sequence });
  }
}
