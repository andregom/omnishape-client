import { GraphEdge } from '../../domain/model/GraphEdge';
import { GraphNode } from '../../domain/model/GraphNode';
import {
  EdgeDelta,
  EdgePayload,
  NodeDelta,
  NodePayload,
} from '../../domain/model/syncContract';

/** Maps between domain entities and contract DTOs (openapi-sync-v1.yaml). */

export function toNodePayload(node: GraphNode): NodePayload {
  return {
    id: node.id,
    type: node.type,
    title: node.title,
    contentMarkdown: node.contentMarkdown,
    parentId: node.parentId,
    assigneeId: node.assigneeId,
    posX: node.posX,
    posY: node.posY,
    posZ: node.posZ,
    metadata: node.metadata,
    version: node.version,
    hlcTimestamp: node.hlcTimestamp,
    isDeleted: node.deleted,
  };
}

export function toEdgePayload(edge: GraphEdge): EdgePayload {
  return {
    id: edge.id,
    sourceId: edge.sourceId,
    targetId: edge.targetId,
    relationType: edge.relationType,
    weight: edge.weight,
    hlcTimestamp: edge.hlcTimestamp,
    isDeleted: edge.deleted,
  };
}

export function nodeDeltaToGraphNode(delta: NodeDelta, workspaceId: string): GraphNode {
  return {
    id: delta.id,
    workspaceId,
    ownerId: delta.ownerId,
    assigneeId: delta.assigneeId,
    parentId: delta.parentId,
    type: delta.type,
    title: delta.title,
    contentMarkdown: delta.contentMarkdown,
    posX: delta.posX,
    posY: delta.posY,
    posZ: delta.posZ,
    metadata: delta.metadata ?? {},
    version: delta.version,
    hlcTimestamp: delta.hlcTimestamp,
    deleted: delta.isDeleted,
    serverSequence: delta.serverSequence,
    updatedAt: delta.updatedAt,
  };
}

export function edgeDeltaToGraphEdge(delta: EdgeDelta, workspaceId: string): GraphEdge {
  return {
    id: delta.id,
    workspaceId,
    ownerId: delta.ownerId,
    sourceId: delta.sourceId,
    targetId: delta.targetId,
    relationType: delta.relationType,
    weight: delta.weight,
    hlcTimestamp: delta.hlcTimestamp,
    deleted: delta.isDeleted,
    serverSequence: delta.serverSequence,
  };
}
