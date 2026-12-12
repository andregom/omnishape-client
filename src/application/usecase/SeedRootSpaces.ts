import { GraphNode } from '../../domain/model/GraphNode';
import { NodeType } from '../../domain/model/NodeType';
import { SpacePreset } from '../../domain/model/Space';
import { RelationType } from '../../domain/model/RelationType';
import { CATALOG_VERSION, PresetTemplate, ROOT_SPACES, SPACE_AFFINITIES } from '../../domain/model/spaceCatalog';
import { IGraphRepository } from '../../domain/port/IGraphRepository';
import { deterministicUuid } from '../../domain/service/deterministicId';
import { ManageNode } from './ManageNode';

export interface SpaceLabels {
  /** Title of a root space by catalog key (already translated). */
  space(key: string): string;
  /** Label of a preset by id (already translated). */
  preset(id: string): string;
  /** Any other catalog text by key: `presetTitle.<id>`, `presetItem.<id>.<item>`. */
  text(key: string): string;
  /** Default titles a root space had in older catalogs (any language): safe to rename. */
  previousTitles(key: string): readonly string[];
}

/** Id of a default root space: the same on every device of the workspace (see deterministicId). */
export function rootSpaceId(workspaceId: string, key: string): string {
  return deterministicUuid(`omnishape:root-space:${workspaceId}:${key}`);
}

/** Id of a "related themes" edge between two default spaces: the same on every device. */
export function affinityEdgeId(workspaceId: string, a: string, b: string): string {
  return deterministicUuid(`omnishape:affinity:${workspaceId}:${a}:${b}`);
}

/** A catalog preset turned into stored data, in the caller's language. */
export function buildPreset(template: PresetTemplate, labels: SpaceLabels): SpacePreset {
  // the node created from a preset shows the preset's icon (the UI ignores keys it has no icon for)
  const defaults: Record<string, unknown> = { ...template.defaults, icon: template.id };
  if (template.items?.length) {
    defaults.checklist = template.items.map((item, n) => ({
      id: `item-${n}`,
      text: labels.text(`presetItem.${template.id}.${item}`),
      done: false,
    }));
  }
  return {
    id: template.id,
    label: labels.preset(template.id),
    type: template.type,
    ...(template.kind ? { kind: template.kind } : {}),
    ...(template.titled ? { title: labels.text(`presetTitle.${template.id}`) } : {}),
    ...(Object.keys(defaults).length ? { defaults } : {}),
  };
}

/**
 * Use case: gives a workspace its default root spaces (ADR-004 D2) once, and keeps their
 * default presets current. Seeding runs only when the workspace has no space at all, so
 * spaces the user renamed, moved or deleted are never recreated; in a synced workspace the
 * caller runs it AFTER pulling, so another device's spaces count. Persisted like any node.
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
      const node = await this.manageNode.create({
        id: rootSpaceId(workspaceId, template.key),
        workspaceId,
        ownerId,
        type: NodeType.SPACE,
        title: labels.space(template.key),
        metadata: {
          kind: 'area',
          catalogKey: template.key,
          catalogVersion: CATALOG_VERSION,
          presets: template.presets.map((p) => buildPreset(p, labels)),
        },
      });
      created.push(node.id);
    }
    await this.linkAffinities(workspaceId, ownerId);
    return created;
  }

  /**
   * Brings default root spaces from an older catalog up to date: presets are replaced only
   * when the user never edited them (`presetsCustomized`), the title only while it is still a
   * former default. Returns how many spaces changed.
   */
  async upgrade(workspaceId: string, labels: SpaceLabels): Promise<number> {
    const nodes = await this.repository.listNodes(workspaceId);
    let changed = 0;
    let linkOwner: string | undefined;
    for (const node of nodes) {
      const template = this.templateOf(node);
      if (!template) continue;
      const version = typeof node.metadata.catalogVersion === 'number' ? node.metadata.catalogVersion : 1;
      if (version >= CATALOG_VERSION) continue;
      if (version < 4) linkOwner = node.ownerId;
      const metadata: Record<string, unknown> = { ...node.metadata, catalogVersion: CATALOG_VERSION };
      if (node.metadata.presetsCustomized !== true) {
        metadata.presets = template.presets.map((p) => buildPreset(p, labels));
      }
      const title = labels.previousTitles(template.key).includes(node.title) ? labels.space(template.key) : node.title;
      await this.manageNode.update(node, {
        type: node.type,
        title,
        contentMarkdown: node.contentMarkdown,
        metadata,
      });
      changed++;
    }
    if (linkOwner) await this.linkAffinities(workspaceId, linkOwner);
    return changed;
  }

  /** "Related themes" between default spaces (catalog v4); skips pairs already linked or missing. */
  private async linkAffinities(workspaceId: string, ownerId: string): Promise<void> {
    const nodes = await this.repository.listNodes(workspaceId);
    const edges = await this.repository.listEdges(workspaceId);
    const live = new Set(nodes.filter((n) => !n.deleted).map((n) => n.id));
    for (const [a, b] of SPACE_AFFINITIES) {
      const id = affinityEdgeId(workspaceId, a, b);
      const sourceId = rootSpaceId(workspaceId, a);
      const targetId = rootSpaceId(workspaceId, b);
      if (!live.has(sourceId) || !live.has(targetId) || edges.some((e) => e.id === id)) continue;
      await this.manageNode.link({ id, workspaceId, ownerId, sourceId, targetId, relationType: RelationType.REFERENCE });
    }
  }

  private templateOf(node: GraphNode) {
    if (node.deleted || node.type !== NodeType.SPACE) return undefined;
    return ROOT_SPACES.find((t) => t.key === node.metadata.catalogKey);
  }
}
