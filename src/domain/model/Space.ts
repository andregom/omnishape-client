import { GraphNode } from './GraphNode';
import { NodeType } from './NodeType';

/**
 * Spaces (ADR-004 D2/D3): a SPACE node is a container; its content is the nodes whose
 * `parentId` is its id, nested spaces included, with no depth limit. `null` is the root.
 * Pure functions over the node list: no store, no framework.
 */

/** Quick-create template offered by a space ("+ Workout", "+ Appointment"): ADR-004 D6. */
export interface SpacePreset {
  readonly id: string;
  readonly label: string;
  readonly type: NodeType;
  /** Subtype (NodeFields NODE_KINDS); omitted = the type's default kind. */
  readonly kind?: string;
  /** Title the new node starts with ("Shopping list"); empty = the user types it. */
  readonly title?: string;
  /** Metadata the new node starts with (priority, checklist items…). */
  readonly defaults?: Readonly<Record<string, unknown>>;
}

/** A preset offered in a space, with the space that owns it (where an edit must be saved). */
export interface PresetEntry {
  readonly preset: SpacePreset;
  readonly spaceId: string;
}

const NODE_TYPES: ReadonlySet<string> = new Set(Object.values(NodeType));

export function isSpace(node: GraphNode): boolean {
  return node.type === NodeType.SPACE;
}

/** A space's own presets, read defensively: metadata is free JSON written by any client. */
export function presetsOf(space: GraphNode): SpacePreset[] {
  const raw = space.metadata.presets;
  if (!Array.isArray(raw)) return [];
  const presets: SpacePreset[] = [];
  for (const p of raw) {
    if (!p || typeof p !== 'object') continue;
    const r = p as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.label !== 'string' || !NODE_TYPES.has(r.type as string)) continue;
    presets.push({
      id: r.id,
      label: r.label,
      type: r.type as NodeType,
      kind: typeof r.kind === 'string' ? r.kind : undefined,
      title: typeof r.title === 'string' && r.title ? r.title : undefined,
      defaults:
        r.defaults && typeof r.defaults === 'object' && !Array.isArray(r.defaults)
          ? (r.defaults as Record<string, unknown>)
          : undefined,
    });
  }
  return presets;
}

/**
 * Content of a space. At the root this also includes orphans (parent deleted or not synced
 * yet), so nothing ever becomes unreachable.
 */
export function childrenOf(nodes: readonly GraphNode[], spaceId: string | null): GraphNode[] {
  if (spaceId !== null) return nodes.filter((n) => !n.deleted && !isDisabled(n) && n.parentId === spaceId);
  const ids = new Set(nodes.filter((n) => !n.deleted).map((n) => n.id));
  // system nodes (synced preferences…) live at the root but are never shown
  return nodes.filter(
    (n) => !n.deleted && !isDisabled(n) && typeof n.metadata.system !== 'string' && (n.parentId === null || !ids.has(n.parentId)),
  );
}

/** A default space from the catalog (home screen): it can be disabled, never deleted. */
export function isDefaultSpace(node: GraphNode): boolean {
  return isSpace(node) && typeof node.metadata.catalogKey === 'string';
}

/** Disabled (hidden from the cloud and the tree, content kept, reversible). */
export function isDisabled(node: GraphNode): boolean {
  return node.metadata.disabled === true;
}

/** Spaces from the root down to `spaceId` (breadcrumbs). Empty at the root or for an unknown id. */
export function spacePath(nodes: readonly GraphNode[], spaceId: string | null): GraphNode[] {
  const byId = new Map(nodes.filter((n) => !n.deleted).map((n) => [n.id, n]));
  const path: GraphNode[] = [];
  const seen = new Set<string>();
  let id = spaceId;
  // the seen-set stops a parent cycle (two clients each moving a space into the other)
  while (id !== null && !seen.has(id)) {
    seen.add(id);
    const node = byId.get(id);
    if (!node || !isSpace(node)) break;
    path.unshift(node);
    id = node.parentId;
  }
  return path;
}

export interface SpaceTreeItem {
  readonly node: GraphNode;
  readonly children: readonly SpaceTreeItem[];
}

/** Every space as a tree, ordered by title (navigation sidebar). Cycles are cut, never looped. */
export function spaceTree(nodes: readonly GraphNode[]): SpaceTreeItem[] {
  const spaces = nodes.filter((n) => !n.deleted && !isDisabled(n) && isSpace(n));
  const byParent = new Map<string | null, GraphNode[]>();
  const ids = new Set(spaces.map((s) => s.id));
  for (const s of spaces) {
    const parent = s.parentId !== null && ids.has(s.parentId) ? s.parentId : null;
    byParent.set(parent, [...(byParent.get(parent) ?? []), s]);
  }
  const visited = new Set<string>();
  const item = (node: GraphNode): SpaceTreeItem => {
    visited.add(node.id);
    return { node, children: build(node.id) };
  };
  const build = (parent: string | null): SpaceTreeItem[] =>
    (byParent.get(parent) ?? [])
      .filter((s) => !visited.has(s.id))
      .sort((a, b) => a.title.localeCompare(b.title))
      .map(item);
  const tree = build(null);
  // spaces only reachable through a cycle have no root: show them at the top instead of hiding them
  for (const s of spaces) {
    if (!visited.has(s.id)) tree.push(item(s));
  }
  return tree;
}

/**
 * Presets offered in a space: its own first, then inherited from each ancestor; a nearer
 * space overrides an ancestor's preset with the same id (ADR-004 D6).
 */
export function effectivePresets(nodes: readonly GraphNode[], spaceId: string | null): SpacePreset[] {
  return presetEntries(nodes, spaceId).map((e) => e.preset);
}

/** Same as effectivePresets, keeping which space owns each preset. */
export function presetEntries(nodes: readonly GraphNode[], spaceId: string | null): PresetEntry[] {
  const path = spacePath(nodes, spaceId);
  const seen = new Set<string>();
  const result: PresetEntry[] = [];
  for (let i = path.length - 1; i >= 0; i--) {
    for (const preset of presetsOf(path[i])) {
      if (seen.has(preset.id)) continue;
      seen.add(preset.id);
      result.push({ preset, spaceId: path[i].id });
    }
  }
  return result;
}

/** Number of nodes directly inside a space (shown on its card/panel). */
export function childCount(nodes: readonly GraphNode[], spaceId: string): number {
  return nodes.reduce((n, node) => n + (!node.deleted && node.parentId === spaceId ? 1 : 0), 0);
}

/** Every node inside a space, at any depth (cycle-safe). Used by cascade delete (ADR-005 L3). */
export function descendantsOf(nodes: readonly GraphNode[], spaceId: string): GraphNode[] {
  const byParent = new Map<string, GraphNode[]>();
  for (const n of nodes) {
    if (n.deleted || n.parentId === null) continue;
    byParent.set(n.parentId, [...(byParent.get(n.parentId) ?? []), n]);
  }
  const result: GraphNode[] = [];
  const seen = new Set<string>([spaceId]);
  const queue = [spaceId];
  while (queue.length) {
    for (const child of byParent.get(queue.shift()!) ?? []) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      result.push(child);
      queue.push(child.id);
    }
  }
  return result;
}

/**
 * A space keeps its type (ADR-005 L4) when it has content (its children would be orphaned
 * and pop up at the root), its own shortcuts (presets would be lost), or is a default space
 * from the catalog. Changing its kind (area/project/program) stays free.
 */
export function canChangeType(nodes: readonly GraphNode[], node: GraphNode): boolean {
  if (!isSpace(node)) return true;
  if (typeof node.metadata.catalogKey === 'string') return false;
  if (presetsOf(node).length > 0) return false;
  return childCount(nodes, node.id) === 0;
}
