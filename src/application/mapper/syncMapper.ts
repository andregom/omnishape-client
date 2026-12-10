import { GraphEdge } from '../../domain/model/GraphEdge';
import { GraphNode } from '../../domain/model/GraphNode';
import { NodeType } from '../../domain/model/NodeType';
import { RelationType } from '../../domain/model/RelationType';
import {
  EdgeDelta,
  EdgePayload,
  NodeDelta,
  NodePayload,
} from '../../domain/model/syncContract';

/** Maps between domain entities and contract DTOs (openapi-sync-v1.yaml, ADR-003). */

/**
 * Compile-time guard: domain enums must have exactly the contract's enum values.
 * Adding/removing a value in the YAML (then `pnpm gen:api`) breaks the build here,
 * which is what makes the casts below safe.
 */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const NODE_TYPES_MATCH_CONTRACT: Same<`${NodeType}`, NodePayload['type']> = true;
const RELATION_TYPES_MATCH_CONTRACT: Same<`${RelationType}`, EdgePayload['relationType']> = true;
void NODE_TYPES_MATCH_CONTRACT;
void RELATION_TYPES_MATCH_CONTRACT;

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

/** Optional contract fields may be omitted by the server: default them here, never in callers. */
export function nodeDeltaToGraphNode(delta: NodeDelta, workspaceId: string): GraphNode {
  return {
    id: delta.id,
    workspaceId,
    ownerId: delta.ownerId,
    assigneeId: delta.assigneeId ?? null,
    parentId: delta.parentId ?? null,
    type: delta.type as NodeType,
    title: delta.title,
    contentMarkdown: delta.contentMarkdown ?? '',
    posX: delta.posX,
    posY: delta.posY,
    posZ: delta.posZ,
    metadata: { ...(delta.metadata ?? {}) },
    version: delta.version,
    hlcTimestamp: delta.hlcTimestamp,
    deleted: delta.isDeleted,
    serverSequence: delta.serverSequence,
    updatedAt: delta.updatedAt ?? null,
  };
}

export function edgeDeltaToGraphEdge(delta: EdgeDelta, workspaceId: string): GraphEdge {
  return {
    id: delta.id,
    workspaceId,
    ownerId: delta.ownerId,
    sourceId: delta.sourceId,
    targetId: delta.targetId,
    relationType: delta.relationType as RelationType,
    weight: delta.weight,
    hlcTimestamp: delta.hlcTimestamp,
    deleted: delta.isDeleted,
    serverSequence: delta.serverSequence,
  };
}
