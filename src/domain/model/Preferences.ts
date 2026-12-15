import { BACKDROPS, BackdropKind } from './Backdrop';
import { CLOUD_ARRANGEMENTS, CloudArrangement } from './CloudArrangement';
import { GraphNode } from './GraphNode';
import { deterministicUuid } from '../service/deterministicId';
import { CompletionMode } from './TaskItems';

/**
 * User preferences synced across devices (REQUISITOS-2026-12-12 #9). Stored in a hidden SYSTEM
 * node of the workspace (`metadata.system = 'preferences'`, deterministic id per user), so they
 * ride the existing node sync (outbox + HLC, LWW) with no contract change — same hybrid path as
 * ADR-001. View-only values are plain strings here (the domain does not know UI types).
 */
export interface UserPreferences {
  readonly homeBackdrop: BackdropKind;
  readonly motion: boolean;
  readonly labelPlacement: 'above' | 'front' | 'below';
  readonly edgeAnchor: 'above' | 'below';
  readonly completionMode: CompletionMode;
  /** Show the links (edges) between nodes. */
  readonly showEdges: boolean;
  /** How the 3D cloud arranges its nodes (sphere or orbits). */
  readonly cloudArrangement: CloudArrangement;
}

export const PREFERENCES_SYSTEM = 'preferences';

/** Id of a user's preferences node in a workspace: the same on every device (no duplicates). */
export function preferencesNodeId(workspaceId: string, ownerId: string): string {
  return deterministicUuid(`omnishape:preferences:${workspaceId}:${ownerId}`);
}

/** A hidden system node (preferences…): never shown in clouds, trees, lists or counts. */
export function isSystemNode(node: GraphNode): boolean {
  return typeof node.metadata.system === 'string';
}

const one = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;

/** Reads the preferences a node carries, keeping only valid values (free JSON from any client). */
export function readPreferences(node: GraphNode | undefined): Partial<UserPreferences> {
  if (!node || node.metadata.system !== PREFERENCES_SYSTEM) return {};
  const m = node.metadata;
  const out: { -readonly [K in keyof UserPreferences]?: UserPreferences[K] } = {};
  const backdrop = one(m.homeBackdrop, BACKDROPS);
  if (backdrop) out.homeBackdrop = backdrop;
  if (typeof m.motion === 'boolean') out.motion = m.motion;
  if (typeof m.showEdges === 'boolean') out.showEdges = m.showEdges;
  const label = one(m.labelPlacement, ['above', 'front', 'below'] as const);
  if (label) out.labelPlacement = label;
  const anchor = one(m.edgeAnchor, ['above', 'below'] as const);
  if (anchor) out.edgeAnchor = anchor;
  const completion = one(m.completionMode, ['strict', 'simple'] as const);
  if (completion) out.completionMode = completion;
  const arrangement = one(m.cloudArrangement, CLOUD_ARRANGEMENTS);
  if (arrangement) out.cloudArrangement = arrangement;
  return out;
}
