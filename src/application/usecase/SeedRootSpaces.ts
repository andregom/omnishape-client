import { NodeType } from '../../domain/model/NodeType';
import { SpacePreset } from '../../domain/model/Space';
import { ROOT_SPACES } from '../../domain/model/spaceCatalog';
import { IGraphRepository } from '../../domain/port/IGraphRepository';
import { deterministicUuid } from '../../domain/service/deterministicId';
import { ManageNode } from './ManageNode';

export interface SpaceLabels {
  /** Title of a root space by catalog key (already translated). */
  space(key: string): string;
  /** Label of a preset by id (already translated). */
  preset(id: string): string;
}

/** Id of a default root space: the same on every device of the workspace (see deterministicId). */
export function rootSpaceId(workspaceId: string, key: string): string {
  return deterministicUuid(`omnishape:root-space:${workspaceId}:${key}`);
}

/**
 * Use case: gives a workspace its default root spaces (ADR-004 D2) once. Runs only when the
 * workspace has no space at all, so spaces the user renamed, moved or deleted are never
 * recreated; in a synced workspace the caller runs it AFTER pulling, so another device's
 * spaces count. Persisted like any node (outbox + HLC).
 */
export class SeedRootSpaces {
  constructor(
    private readonly repository: IGraphRepository,
    private readonly manageNode: ManageNode,
  ) {}

  /** Returns the ids of the spaces created (empty when the workspace already had spaces). */
  async execute(workspaceId: string, ownerId: string, labels: SpaceLabels): Promise<string[]> {
    const nodes = await this.repository.listNodes(workspaceId);
    if (nodes.some((n) => n.type === NodeType.SPACE)) return [];
    const created: string[] = [];
    for (const template of ROOT_SPACES) {
      const presets: SpacePreset[] = template.presets.map((p) => ({ ...p, label: labels.preset(p.id) }));
      const node = await this.manageNode.create({
        id: rootSpaceId(workspaceId, template.key),
        workspaceId,
        ownerId,
        type: NodeType.SPACE,
        title: labels.space(template.key),
        metadata: { kind: 'area', catalogKey: template.key, presets },
      });
      created.push(node.id);
    }
    return created;
  }
}
