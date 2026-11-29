import { NodeType } from './NodeType';
import { RelationType } from './RelationType';

/**
 * TypeScript mirror of contracts/openapi-sync-v1.yaml — single source of truth
 * shared with Java records and future C# DTOs. Pure types, no runtime deps.
 */

export interface NodePayload {
  readonly id: string;
  readonly type: NodeType;
  readonly title: string;
  readonly contentMarkdown: string;
  readonly parentId: string | null;
  readonly assigneeId: string | null;
  readonly posX: number;
  readonly posY: number;
  readonly posZ: number;
  readonly metadata: Record<string, unknown>;
  readonly version: number;
  readonly hlcTimestamp: string;
  readonly isDeleted: boolean;
}

export interface EdgePayload {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly relationType: RelationType;
  readonly weight: number;
  readonly hlcTimestamp: string;
  readonly isDeleted: boolean;
}

export interface NodeDelta extends NodePayload {
  readonly ownerId: string;
  readonly serverSequence: number;
  readonly updatedAt: string | null;
}

export interface EdgeDelta extends EdgePayload {
  readonly ownerId: string;
  readonly serverSequence: number;
}

export interface SyncPushRequest {
  readonly workspaceId: string;
  readonly nodes: NodePayload[];
  readonly edges: EdgePayload[];
}

export interface SyncPushResponse {
  readonly appliedNodes: number;
  readonly appliedEdges: number;
  readonly conflictsResolved: number;
  readonly currentServerSequence: number;
}

export interface SyncPullResponse {
  readonly nodes: NodeDelta[];
  readonly edges: EdgeDelta[];
  readonly maxServerSequence: number;
}
