import { GraphEdge } from '../model/GraphEdge';
import { GraphNode } from '../model/GraphNode';

/**
 * Outbound port: local graph persistence (SQLite via Tauri adapter,
 * in-memory for tests/browser dev).
 */
export interface IGraphRepository {
  getNode(workspaceId: string, id: string): Promise<GraphNode | null>;
  getEdge(workspaceId: string, id: string): Promise<GraphEdge | null>;
  listNodes(workspaceId: string): Promise<GraphNode[]>;
  listEdges(workspaceId: string): Promise<GraphEdge[]>;
  upsertNode(node: GraphNode): Promise<void>;
  upsertEdge(edge: GraphEdge): Promise<void>;
  getSyncCursor(workspaceId: string): Promise<number>;
  setSyncCursor(workspaceId: string, sequence: number): Promise<void>;
}
