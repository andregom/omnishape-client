import { GraphEdge } from '../../domain/model/GraphEdge';
import { GraphNode } from '../../domain/model/GraphNode';
import { IGraphRepository } from '../../domain/port/IGraphRepository';

/**
 * In-memory adapter for browser dev and unit tests (no Tauri runtime needed).
 */
export class InMemoryGraphRepository implements IGraphRepository {
  private readonly nodes = new Map<string, GraphNode>();
  private readonly edges = new Map<string, GraphEdge>();
  private readonly cursors = new Map<string, number>();

  private key(workspaceId: string, id: string): string {
    return `${workspaceId}:${id}`;
  }

  async getNode(workspaceId: string, id: string): Promise<GraphNode | null> {
    return this.nodes.get(this.key(workspaceId, id)) ?? null;
  }

  async getEdge(workspaceId: string, id: string): Promise<GraphEdge | null> {
    return this.edges.get(this.key(workspaceId, id)) ?? null;
  }

  async listNodes(workspaceId: string): Promise<GraphNode[]> {
    return [...this.nodes.values()].filter(
      (n) => n.workspaceId === workspaceId && !n.deleted,
    );
  }

  async listEdges(workspaceId: string): Promise<GraphEdge[]> {
    return [...this.edges.values()].filter(
      (e) => e.workspaceId === workspaceId && !e.deleted,
    );
  }

  async upsertNode(node: GraphNode): Promise<void> {
    this.nodes.set(this.key(node.workspaceId, node.id), node);
  }

  async upsertEdge(edge: GraphEdge): Promise<void> {
    this.edges.set(this.key(edge.workspaceId, edge.id), edge);
  }

  async getSyncCursor(workspaceId: string): Promise<number> {
    return this.cursors.get(workspaceId) ?? 0;
  }

  async setSyncCursor(workspaceId: string, sequence: number): Promise<void> {
    this.cursors.set(workspaceId, sequence);
  }
}
