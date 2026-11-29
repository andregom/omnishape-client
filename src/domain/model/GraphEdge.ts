import { RelationType } from './RelationType';

/**
 * Pure domain entity — mirrors central_edges + EdgePayload/EdgeDelta.
 */
export interface GraphEdge {
  readonly id: string;
  readonly workspaceId: string;
  readonly ownerId: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly relationType: RelationType;
  readonly weight: number;
  readonly hlcTimestamp: string;
  readonly deleted: boolean;
  readonly serverSequence: number | null;
}

export interface NewGraphEdge {
  readonly id?: string;
  readonly workspaceId: string;
  readonly ownerId: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly relationType?: RelationType;
  readonly weight?: number;
  readonly hlcTimestamp: string;
}

export function createEdge(init: NewGraphEdge): GraphEdge {
  if (!init.hlcTimestamp) throw new Error('GraphEdge.hlcTimestamp is required');
  return {
    id: init.id ?? crypto.randomUUID(),
    workspaceId: init.workspaceId,
    ownerId: init.ownerId,
    sourceId: init.sourceId,
    targetId: init.targetId,
    relationType: init.relationType ?? RelationType.REFERENCE,
    weight: init.weight ?? 1.0,
    hlcTimestamp: init.hlcTimestamp,
    deleted: false,
    serverSequence: null,
  };
}
