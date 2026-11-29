import { NodeType } from './NodeType';

/**
 * Pure domain entity — mirrors contracts/sql/01_init_and_seed.sql (central_nodes)
 * and contracts/openapi-sync-v1.yaml. Composite via parentId; B2B isolation
 * via workspaceId/assigneeId. No framework imports allowed in /domain.
 */
export interface GraphNode {
  readonly id: string;
  readonly workspaceId: string;
  readonly ownerId: string;
  readonly assigneeId: string | null;
  readonly parentId: string | null;
  readonly type: NodeType;
  readonly title: string;
  readonly contentMarkdown: string;
  readonly posX: number;
  readonly posY: number;
  readonly posZ: number;
  readonly metadata: Record<string, unknown>;
  readonly version: number;
  readonly hlcTimestamp: string;
  readonly deleted: boolean;
  readonly serverSequence: number | null;
  readonly updatedAt: string | null;
}

export interface NewGraphNode {
  readonly id?: string;
  readonly workspaceId: string;
  readonly ownerId: string;
  readonly assigneeId?: string | null;
  readonly parentId?: string | null;
  readonly type: NodeType;
  readonly title: string;
  readonly contentMarkdown?: string;
  readonly posX?: number;
  readonly posY?: number;
  readonly posZ?: number;
  readonly metadata?: Record<string, unknown>;
  readonly hlcTimestamp: string;
}

export function createNode(init: NewGraphNode): GraphNode {
  if (!init.title) throw new Error('GraphNode.title is required');
  if (!init.hlcTimestamp) throw new Error('GraphNode.hlcTimestamp is required');
  return {
    id: init.id ?? crypto.randomUUID(),
    workspaceId: init.workspaceId,
    ownerId: init.ownerId,
    assigneeId: init.assigneeId ?? null,
    parentId: init.parentId ?? null,
    type: init.type,
    title: init.title,
    contentMarkdown: init.contentMarkdown ?? '',
    posX: init.posX ?? 0,
    posY: init.posY ?? 0,
    posZ: init.posZ ?? 0,
    metadata: init.metadata ?? {},
    version: 1,
    hlcTimestamp: init.hlcTimestamp,
    deleted: false,
    serverSequence: null,
    updatedAt: null,
  };
}
