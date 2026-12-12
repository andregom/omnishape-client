import { createNode, GraphNode, NewGraphNode } from '../../domain/model/GraphNode';
import { NodeChanges } from '../../domain/model/NodeFields';
import { Vec3 } from '../../domain/model/Vec3';
import { IGraphRepository } from '../../domain/port/IGraphRepository';
import { IOutboxStore } from '../../domain/port/IOutboxStore';
import { HlcClock } from '../../domain/service/HlcClock';
import { toEdgePayload, toNodePayload } from '../mapper/syncMapper';
import { createEdge, GraphEdge, NewGraphEdge } from '../../domain/model/GraphEdge';

/**
 * Use case: create/update a node locally (Local-First — <16ms local commit)
 * and enqueue the mutation in the outbox for the next push.
 */
export class ManageNode {
  constructor(
    private readonly repository: IGraphRepository,
    private readonly outbox: IOutboxStore,
    private readonly clock: HlcClock,
  ) {}

  async create(init: Omit<NewGraphNode, 'hlcTimestamp'>): Promise<GraphNode> {
    const node = createNode({ ...init, hlcTimestamp: this.clock.tick() });
    await this.repository.upsertNode(node);
    await this.outbox.append(
      node.workspaceId,
      'NODE',
      toNodePayload(node),
      node.hlcTimestamp,
    );
    return node;
  }

  async updatePosition(node: GraphNode, pos: Vec3): Promise<GraphNode> {
    const updated: GraphNode = {
      ...node,
      posX: pos.x,
      posY: pos.y,
      posZ: pos.z,
      version: node.version + 1,
      hlcTimestamp: this.clock.tick(),
    };
    await this.repository.upsertNode(updated);
    await this.outbox.append(
      updated.workspaceId,
      'NODE',
      toNodePayload(updated),
      updated.hlcTimestamp,
    );
    return updated;
  }

  async updateTitle(node: GraphNode, title: string): Promise<GraphNode> {
    const updated: GraphNode = {
      ...node,
      title,
      version: node.version + 1,
      hlcTimestamp: this.clock.tick(),
    };
    await this.repository.upsertNode(updated);
    await this.outbox.append(
      updated.workspaceId,
      'NODE',
      toNodePayload(updated),
      updated.hlcTimestamp,
    );
    return updated;
  }

  /** Applies validated form changes (see domain/model/NodeFields#parseNodeForm). */
  async update(node: GraphNode, changes: NodeChanges): Promise<GraphNode> {
    if (!changes.title) throw new Error('GraphNode.title is required');
    const updated: GraphNode = {
      ...node,
      type: changes.type,
      title: changes.title,
      contentMarkdown: changes.contentMarkdown,
      metadata: changes.metadata,
      version: node.version + 1,
      hlcTimestamp: this.clock.tick(),
    };
    await this.repository.upsertNode(updated);
    await this.outbox.append(
      updated.workspaceId,
      'NODE',
      toNodePayload(updated),
      updated.hlcTimestamp,
    );
    return updated;
  }

  /** Puts a node into another space (null = root). ADR-005 L3/L5. */
  async move(node: GraphNode, parentId: string | null): Promise<GraphNode> {
    return this.save({ ...node, parentId });
  }

  /** Undoes a soft delete: a newer HLC makes the node alive again on every device (LWW). */
  async restore(node: GraphNode): Promise<GraphNode> {
    return this.save({ ...node, deleted: false });
  }

  private async save(node: GraphNode): Promise<GraphNode> {
    const updated: GraphNode = { ...node, version: node.version + 1, hlcTimestamp: this.clock.tick() };
    await this.repository.upsertNode(updated);
    await this.outbox.append(updated.workspaceId, 'NODE', toNodePayload(updated), updated.hlcTimestamp);
    return updated;
  }

  /** Links two nodes (REQUISITOS-2026-12-12 #5): edge persisted locally + outbox, like nodes. */
  async link(init: Omit<NewGraphEdge, 'hlcTimestamp'>): Promise<GraphEdge> {
    const edge = createEdge({ ...init, hlcTimestamp: this.clock.tick() });
    await this.repository.upsertEdge(edge);
    await this.outbox.append(edge.workspaceId, 'EDGE', toEdgePayload(edge), edge.hlcTimestamp);
    return edge;
  }

  /** Specialises (or generalises) a link: same edge, new relation, synced like any change. */
  async retype(edge: GraphEdge, relationType: GraphEdge['relationType']): Promise<GraphEdge> {
    const updated: GraphEdge = { ...edge, relationType, hlcTimestamp: this.clock.tick() };
    await this.repository.upsertEdge(updated);
    await this.outbox.append(updated.workspaceId, 'EDGE', toEdgePayload(updated), updated.hlcTimestamp);
    return updated;
  }

  /** Removes a link (tombstone, synced). */
  async unlink(edge: GraphEdge): Promise<void> {
    const removed: GraphEdge = { ...edge, deleted: true, hlcTimestamp: this.clock.tick() };
    await this.repository.upsertEdge(removed);
    await this.outbox.append(removed.workspaceId, 'EDGE', toEdgePayload(removed), removed.hlcTimestamp);
  }

  async softDelete(node: GraphNode): Promise<GraphNode> {
    const updated: GraphNode = {
      ...node,
      deleted: true,
      version: node.version + 1,
      hlcTimestamp: this.clock.tick(),
    };
    await this.repository.upsertNode(updated);
    await this.outbox.append(
      updated.workspaceId,
      'NODE',
      toNodePayload(updated),
      updated.hlcTimestamp,
    );
    return updated;
  }
}
