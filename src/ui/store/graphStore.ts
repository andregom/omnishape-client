import { create } from 'zustand';
import { GraphEdge } from '../../domain/model/GraphEdge';
import { GraphNode } from '../../domain/model/GraphNode';
import { NodeChanges } from '../../domain/model/NodeFields';
import { NodeType } from '../../domain/model/NodeType';
import { childrenOf, descendantsOf, isDefaultSpace, isSpace, presetsOf, SpacePreset, spacePath } from '../../domain/model/Space';
import { Vec3 } from '../../domain/model/Vec3';
import { RemoteError } from '../../domain/model/RemoteError';
import { LayoutKind } from '../../domain/port/ILayoutStrategy';
import { rootSpaceId, SpaceLabels } from '../../application/usecase/SeedRootSpaces';
import { IS_DEMO } from '../appMode';
import i18n from '../i18n';
import { EdgeAnchor, LabelPlacement } from '../labelPlacement';
import { RelationType } from '../../domain/model/RelationType';
import { CompletionMode } from '../../domain/model/TaskItems';
import { PREFERENCES_SYSTEM, preferencesNodeId, readPreferences } from '../../domain/model/Preferences';
import { BACKDROPS, BackdropKind } from '../../domain/model/Backdrop';
import { CloudArrangement, isCloudArrangement } from '../../domain/model/CloudArrangement';
import {
  graphRepository,
  isTauri,
  manageNode,
  morphLayout,
  onOutboxChange,
  seedRootSpaces,
  syncWorker,
} from '../wiring';

/** Demo-build identity (contracts/sql/01_init_and_seed.sql). Never sent anywhere. */
const DEMO_WORKSPACE = '00000000-0000-0000-0000-000000000002';
const DEMO_OWNER = '00000000-0000-0000-0000-000000000001';

/**
 * - 'demo': demo build only — seeded in-memory graph, no sync (ui/appMode.ts).
 * - 'signedOut': real app before login / after logout — empty graph, nothing to sync.
 * - 'workspace': real app with the authenticated user's workspace; sync enabled.
 */
export type GraphMode = 'demo' | 'signedOut' | 'workspace';

const IDLE_MODE: GraphMode = IS_DEMO ? 'demo' : 'signedOut';

/** Default titles of root spaces in older catalogs (every language): renamed on upgrade. */
const PREVIOUS_TITLES: Readonly<Record<string, readonly string[]>> = {
  homeAndChores: ['Home and Chores', 'Casa e Tarefas Domésticas'],
};

const BACKDROP_KEY = 'omnishape.homeBackdrop';
function storedBackdrop(): BackdropKind {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(BACKDROP_KEY) : null;
  return (BACKDROPS as readonly string[]).includes(saved ?? '') ? (saved as BackdropKind) : 'singularity';
}

const ARRANGEMENT_KEY = 'omnishape.cloudArrangement';
function storedArrangement(): CloudArrangement {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(ARRANGEMENT_KEY) : null;
  return isCloudArrangement(saved) ? saved : 'sphere';
}

/** Default spaces/presets are stored as data in the language active when they are created. */
const spaceLabels: SpaceLabels = {
  space: (key) => i18n.t(`nav.${key}`),
  preset: (id) => i18n.t(`preset.${id}`),
  text: (key) => i18n.t(key),
  previousTitles: (key) => PREVIOUS_TITLES[key] ?? [],
};

/**
 * Single-flight per (mode, workspace): overlapping loads (React StrictMode runs effects
 * twice in dev; a logout can land mid-load) would both see an empty demo graph and seed it
 * twice. Callers share the in-flight promise instead.
 */
const inflightLoads = new Map<string, Promise<void>>();

/** What "+ Node" / a preset pre-fills in the new-node form. */
export interface CreateDraft {
  readonly type: NodeType;
  readonly kind?: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  /** Preset label, shown as the form title ("New Workout"). */
  readonly label?: string;
  /** Title the form starts with. */
  readonly title?: string;
}

/**
 * How a node is deleted (ADR-005). A space with content needs an explicit choice:
 * move its content to its parent first, or delete everything inside it too.
 */
export type DeleteMode = 'single' | 'moveContentUp' | 'cascade';

/** What the last delete did, so "Undo" can put everything back (ADR-005 L2). */
export interface UndoEntry {
  readonly title: string;
  readonly count: number;
  /** Nodes as they were before being deleted. */
  readonly removed: readonly GraphNode[];
  /** Children moved out of a deleted space, as they were before (their old parent). */
  readonly moved: readonly GraphNode[];
  /** Space shown before the delete, restored on undo. */
  readonly spaceId: string | null;
  /** Changes on every delete: lets the toast restart its timer. */
  readonly id: number;
  /** A removed shortcut: the owner space's shortcut list as it was (undo puts it back). */
  readonly shortcut?: { readonly spaceId: string; readonly presets: readonly SpacePreset[] };
}

interface GraphState {
  workspaceId: string;
  ownerId: string;
  mode: GraphMode;
  /** Every node of the workspace (all spaces). */
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Space being shown (ADR-004 D3); null = root. */
  currentSpaceId: string | null;
  /** Content of the current space: what the canvas lays out and renders. */
  visibleNodes: GraphNode[];
  layout: LayoutKind;
  /** How the 3D cloud arranges its nodes (sphere or orbits): a variant of CLOUD_3D, saved and synced. */
  cloudArrangement: CloudArrangement;
  /** Shows the 3D cloud with an arrangement (the "Cloud 3D" and "Orbits" buttons). */
  arrangeCloud(arrangement: CloudArrangement): void;
  targets: Map<string, Vec3>;
  syncing: boolean;
  /** Local changes wait in the outbox to be sent: the Sync button shows only then. */
  pendingChanges: boolean;
  lastSequence: number;
  /** Error code (RemoteErrorCode or 'loginRequired'); the UI translates it. */
  error: string | null;
  selectedId: string | null;
  /** Node the canvas brings in front of the camera on the next focusRequest. */
  focusId: string | null;
  /**
   * Bumped on every focus request, even of the node already focused: the canvas brings
   * focusId in front of the camera (ui/focusTransform.ts) once per request.
   */
  focusRequest: number;
  /** Side panel is showing the "new node" form (no node persisted yet). */
  creating: boolean;
  createDraft: CreateDraft | null;
  pinned: Map<string, Vec3>;
  /** View preference: where node labels sit relative to the card (ui/labelPlacement.ts). */
  labelPlacement: LabelPlacement;
  setLabelPlacement(placement: LabelPlacement): void;
  /** Home-screen backdrop preference (saved in the browser). Spaces may override it later. */
  homeBackdrop: BackdropKind;
  /** Scene motion (slow camera orbit, spinning disk): the "Move" button, independent of the backdrop. */
  motion: boolean;
  setMotion(on: boolean): void;
  /** Links between nodes visible or hidden (synced preference). */
  showEdges: boolean;
  setShowEdges(on: boolean): void;
  /** Where edges meet a node: just above or just below its name. */
  edgeAnchor: EdgeAnchor;
  /** Required items gate completion ("strict" = convencional) or only warn ("simple"). */
  completionMode: CompletionMode;
  setCompletionMode(mode: CompletionMode): void;
  setEdgeAnchor(anchor: EdgeAnchor): void;
  /** Links two nodes (no self-links, no duplicates of the same relation). */
  linkNodes(sourceId: string, targetId: string, relation: RelationType): Promise<void>;
  unlinkEdge(edgeId: string): Promise<void>;
  /** Changes an existing link's relation (generic Relation ⇄ Blocks ⇄ Contains). */
  setEdgeRelation(edgeId: string, relation: RelationType): Promise<void>;
  /** "Link in the scene": Shift+click a card starts a link from it; null = not linking. */
  linkSourceId: string | null;
  /** Shift+click on a card: first click picks the source, the second links (generic Relation). */
  linkPick(id: string): Promise<void>;
  cancelLink(): void;
  /** An edge picked by clicking its line (scene edge key): lights its group up like a laser. */
  selectedEdgeKey: string | null;
  selectEdge(key: string | null): void;
  /**
   * The details panel floats over the scene: recessed in depth when a node is just selected,
   * brought to the front by Details/Edit/Relations or by touching it (spec visual-language §4).
   */
  panelForward: boolean;
  bringPanelForward(on: boolean): void;
  /** Side navigation retracted to icons only (saved in this browser). */
  sidebarCollapsed: boolean;
  toggleSidebar(): void;
  /** Follows a trail stop: enters the node's space when it is elsewhere, then selects it. */
  followTrail(id: string): void;
  setHomeBackdrop(kind: BackdropKind): void;
  loadWorkspace(): Promise<void>;
  /** Switch to the authenticated user's workspace (no demo seed; sync enabled). */
  enterWorkspace(workspaceId: string, ownerId: string): Promise<void>;
  /** Leave the user's workspace (logout or expired session): back to the idle mode. */
  leaveWorkspace(): Promise<void>;
  morphTo(kind: LayoutKind): void;
  /** Opens the side panel with an empty node form, or one pre-filled from a space preset. */
  openCreate(preset?: SpacePreset): void;
  /** Closes the side panel (selection or creation). */
  closePanel(): void;
  /** Persists a validated new node in the current space (outbox + HLC) and closes the panel. */
  createNode(changes: NodeChanges): Promise<void>;
  updateNode(id: string, changes: NodeChanges): Promise<void>;
  syncNow(): Promise<void>;
  /** Selects a node (opens its panel) and brings it in front of the camera. */
  selectNode(id: string | null): void;
  /** The node's own page (route `#/node/<id>`, ui/route.ts); null = the space. */
  pageNodeId: string | null;
  openNodePage(id: string): void;
  closeNodePage(): void;
  /** Shows a space's content (null = root). Going up focuses the space you came out of. */
  enterSpace(id: string | null): void;
  releaseDraggedNode(id: string, pos: Vec3): Promise<void>;
  /**
   * Replaces a space's own presets (add, rename, remove, reorder). Marks them as the user's,
   * so a newer default catalog never overwrites them (SeedRootSpaces.upgrade).
   */
  setSpacePresets(spaceId: string, presets: readonly SpacePreset[]): Promise<void>;
  /** Removes one shortcut from the space that owns it, undoable from the same toast as deletes. */
  removeShortcut(spaceId: string, presetId: string): Promise<void>;
  /** Last delete, undoable while its toast is shown. */
  undo: UndoEntry | null;
  /** Soft-deletes a node (tombstone, synced). A non-empty space requires 'moveContentUp' or 'cascade'. */
  deleteNode(id: string, mode?: DeleteMode): Promise<void>;
  /** Restores what the last delete removed or moved. */
  undoDelete(): Promise<void>;
  dismissUndo(): void;
  /** Default spaces are disabled, never deleted (hidden, content kept, reversible). */
  setSpaceDisabled(id: string, disabled: boolean): Promise<void>;
}

export const useGraphStore = create<GraphState>((set, get) => {
  /** Recomputes what the canvas shows: content of the current space, laid out, pins kept. */
  function view(nodes: GraphNode[], spaceId: string | null, keepPins: boolean) {
    // a space deleted elsewhere (sync) or gone with a logout: fall back to the root
    const space = spaceId !== null ? nodes.find((n) => n.id === spaceId && !n.deleted && isSpace(n)) : undefined;
    const currentSpaceId = space ? space.id : null;
    const visibleNodes = childrenOf(nodes, currentSpaceId);
    const targets = morphLayout.execute(get().layout, visibleNodes, get().cloudArrangement);
    const pinned = keepPins && currentSpaceId === get().currentSpaceId ? get().pinned : new Map<string, Vec3>();
    for (const [pid, pos] of pinned) if (targets.has(pid)) targets.set(pid, pos);
    return { nodes, currentSpaceId, visibleNodes, targets, pinned };
  }

  /** Demo build only: sample graph spread over the default spaces, so nesting is visible. */
  async function seedDemo(workspaceId: string, ownerId: string): Promise<void> {
    const seedTypes = [
      NodeType.TASK,
      NodeType.NOTE,
      NodeType.EVENT,
      NodeType.KNOWLEDGE,
      NodeType.TASK,
      NodeType.DOCUMENT,
      NodeType.NOTE,
      NodeType.TASK,
    ];
    const seedPriorities = [5, 1, 4, 2, 3, 1, 2, 5];
    for (const [i, type] of seedTypes.entries()) {
      await manageNode.create({
        workspaceId,
        ownerId,
        type,
        title: `${type} demo`,
        metadata: { priority: seedPriorities[i] },
      });
    }
    await seedRootSpaces.execute(workspaceId, ownerId, spaceLabels);
    // sample links so the demo shows edges (between loose samples and a few root spaces)
    const sample = (await graphRepository.listNodes(workspaceId)).filter((n) => n.parentId === null);
    const byTitle = (t: string) => sample.filter((n) => n.title === t);
    const [task1, task2] = byTitle(`${NodeType.TASK} demo`);
    const pairs: [string | undefined, string | undefined, RelationType][] = [
      [task1?.id, task2?.id, RelationType.BLOCKS],
      [byTitle(`${NodeType.NOTE} demo`)[0]?.id, byTitle(`${NodeType.KNOWLEDGE} demo`)[0]?.id, RelationType.REFERENCE],
      [byTitle(`${NodeType.EVENT} demo`)[0]?.id, rootSpaceId(workspaceId, 'health'), RelationType.REFERENCE],
      [byTitle(`${NodeType.DOCUMENT} demo`)[0]?.id, rootSpaceId(workspaceId, 'professionalDashboard'), RelationType.REFERENCE],
    ];
    for (const [sourceId, targetId, relationType] of pairs) {
      if (sourceId && targetId) await manageNode.link({ workspaceId, ownerId, sourceId, targetId, relationType });
    }
    const readings = rootSpaceId(workspaceId, 'readings');
    const home = rootSpaceId(workspaceId, 'homeAndChores');
    await manageNode.create({
      workspaceId,
      ownerId,
      parentId: readings,
      type: NodeType.KNOWLEDGE,
      title: i18n.t('demo.book'),
      metadata: { kind: 'book', authors: ['Robert C. Martin'], year: 2017 },
    });
    const program = await manageNode.create({
      workspaceId,
      ownerId,
      parentId: home,
      type: NodeType.SPACE,
      title: i18n.t('demo.program'),
      metadata: { kind: 'program' },
    });
    await manageNode.create({
      workspaceId,
      ownerId,
      parentId: program.id,
      type: NodeType.TASK,
      title: i18n.t('demo.shoppingList'),
      metadata: {
        kind: 'checklist',
        priority: 3,
        checklist: ['detergent', 'sponges', 'trashBags'].map((item, n) => ({
          id: `item-${n}`,
          text: i18n.t(`demo.items.${item}`),
          done: n === 0,
        })),
      },
    });
    // "shared content" (ARESTAS.md): linked items inside two spaces join the spaces at the home
    const nutritionist = await manageNode.create({
      workspaceId,
      ownerId,
      parentId: rootSpaceId(workspaceId, 'health'),
      type: NodeType.EVENT,
      title: i18n.t('demo.nutritionist'),
      metadata: { kind: 'appointment', icon: 'appointment', priority: 4 },
    });
    const trainingPlan = await manageNode.create({
      workspaceId,
      ownerId,
      parentId: rootSpaceId(workspaceId, 'exercises'),
      type: NodeType.TASK,
      title: i18n.t('demo.trainingPlan'),
      metadata: { kind: 'checklist', icon: 'strength', priority: 3 },
    });
    await manageNode.link({
      workspaceId,
      ownerId,
      sourceId: nutritionist.id,
      targetId: trainingPlan.id,
      relationType: RelationType.REFERENCE,
    });
  }

  /** Preferences from the synced system node override the device's (REQUISITOS #9). */
  function preferencesFrom(nodes: GraphNode[]) {
    const { workspaceId, ownerId } = get();
    return readPreferences(nodes.find((n) => n.id === preferencesNodeId(workspaceId, ownerId)));
  }

  /**
   * Saves the current preferences into the system node (signed-in app only: that is what syncs).
   * Serialized: two quick changes must not both "create" the node (it would be duplicated).
   */
  let preferenceSaves: Promise<void> = Promise.resolve();
  function savePreferences(): Promise<void> {
    preferenceSaves = preferenceSaves.then(writePreferences, writePreferences);
    return preferenceSaves;
  }
  async function writePreferences(): Promise<void> {
    const { mode, workspaceId, ownerId, nodes, homeBackdrop, motion, showEdges, labelPlacement, edgeAnchor, completionMode } =
      get();
    if (mode !== 'workspace') return;
    const id = preferencesNodeId(workspaceId, ownerId);
    const metadata = {
      system: PREFERENCES_SYSTEM,
      homeBackdrop,
      motion,
      showEdges,
      labelPlacement,
      edgeAnchor,
      completionMode,
      cloudArrangement: get().cloudArrangement,
    };
    const existing = nodes.find((n) => n.id === id);
    const saved = existing
      ? await manageNode.update(existing, { type: existing.type, title: existing.title, contentMarkdown: '', metadata })
      : await manageNode.create({ id, workspaceId, ownerId, type: NodeType.NOTE, title: 'Preferences', metadata });
    set({ nodes: [...get().nodes.filter((n) => n.id !== id), saved] });
  }

  /**
   * Applies the synced preferences. A different cloud arrangement re-lays the cloud (pins kept
   * out: the arrangement is authority on the structure, like a morph).
   */
  function applyPreferences(nodes: GraphNode[]) {
    const prefs = preferencesFrom(nodes);
    const relay = prefs.cloudArrangement !== undefined && prefs.cloudArrangement !== get().cloudArrangement;
    set(prefs);
    if (relay) {
      if (typeof localStorage !== 'undefined') localStorage.setItem(ARRANGEMENT_KEY, get().cloudArrangement);
      set({ targets: morphLayout.execute(get().layout, get().visibleNodes, get().cloudArrangement), pinned: new Map() });
    }
  }

  /** Re-reads whether the outbox holds changes to send (demo and signed out: never). */
  let pendingChecks = 0;
  async function refreshPending(): Promise<void> {
    const { mode, workspaceId } = get();
    const check = ++pendingChecks;
    const pending = mode === 'workspace' ? await syncWorker.hasPending(workspaceId) : false;
    // a later check (another mutation) wins over this one; a sign-out meanwhile leaves nothing to send
    const same = get().mode === mode && get().workspaceId === workspaceId;
    if (check === pendingChecks) set({ pendingChanges: same && pending });
  }
  onOutboxChange(() => void refreshPending());

  async function loadOnce(): Promise<void> {
    const { workspaceId, ownerId, mode } = get();
    if (mode === 'signedOut') {
      set({ edges: [], lastSequence: 0, ...view([], null, false) });
      void refreshPending(); // nothing to send while signed out
      return;
    }
    let nodes = await graphRepository.listNodes(workspaceId);
    // Seed only the demo build: seeding a real workspace would push fake nodes on sync.
    // (Real workspaces get their default spaces after the first pull: enterWorkspace.)
    if (mode === 'demo' && nodes.length === 0 && !isTauri) {
      await seedDemo(workspaceId, ownerId);
      nodes = await graphRepository.listNodes(workspaceId);
    }
    const edges = await graphRepository.listEdges(workspaceId);
    const lastSequence = await graphRepository.getSyncCursor(workspaceId);
    // view() reads the current space: compute it only after the last await, or a space the
    // user entered while this load was in flight would be overwritten by a stale one
    set({ edges, lastSequence, ...view(nodes, get().currentSpaceId, false) });
    applyPreferences(nodes);
    void refreshPending();
  }

  return {
    workspaceId: DEMO_WORKSPACE,
    ownerId: DEMO_OWNER,
    mode: IDLE_MODE,
    nodes: [],
    edges: [],
    currentSpaceId: null,
    visibleNodes: [],
    layout: LayoutKind.CLOUD_3D,
    cloudArrangement: storedArrangement(),
    targets: new Map(),
    syncing: false,
    pendingChanges: false,
    lastSequence: 0,
    error: null,
    selectedId: null,
    focusId: null,
    focusRequest: 0,
    creating: false,
    createDraft: null,
    pinned: new Map(),
    labelPlacement: 'above',
    undo: null,
    homeBackdrop: storedBackdrop(),
    motion: typeof localStorage === 'undefined' || localStorage.getItem('omnishape.motion') !== 'off',
    showEdges: typeof localStorage === 'undefined' || localStorage.getItem('omnishape.showEdges') !== 'off',
    edgeAnchor: 'above',
    completionMode:
      typeof localStorage !== 'undefined' && localStorage.getItem('omnishape.completionMode') === 'simple'
        ? 'simple'
        : 'strict',

    setLabelPlacement(placement) {
      set({ labelPlacement: placement });
      void savePreferences();
    },
    setCompletionMode(mode) {
      if (typeof localStorage !== 'undefined') localStorage.setItem('omnishape.completionMode', mode);
      set({ completionMode: mode });
      void savePreferences();
    },
    setEdgeAnchor(anchor) {
      set({ edgeAnchor: anchor });
      void savePreferences();
    },
    async linkNodes(sourceId, targetId, relation) {
      const { workspaceId, ownerId, edges } = get();
      if (sourceId === targetId) return;
      const exists = edges.some(
        (e) => !e.deleted && e.relationType === relation && e.sourceId === sourceId && e.targetId === targetId,
      );
      if (exists) return;
      await manageNode.link({ workspaceId, ownerId, sourceId, targetId, relationType: relation });
      set({ edges: await graphRepository.listEdges(workspaceId) });
    },
    async unlinkEdge(edgeId) {
      const { workspaceId, edges } = get();
      const edge = edges.find((e) => e.id === edgeId);
      if (!edge) return;
      await manageNode.unlink(edge);
      set({ edges: await graphRepository.listEdges(workspaceId) });
    },
    async setEdgeRelation(edgeId, relation) {
      const { workspaceId, edges } = get();
      const edge = edges.find((e) => e.id === edgeId);
      if (!edge || edge.relationType === relation) return;
      await manageNode.retype(edge, relation);
      set({ edges: await graphRepository.listEdges(workspaceId) });
    },
    linkSourceId: null,
    async linkPick(id) {
      const source = get().linkSourceId;
      if (source === null || source === id) {
        set({ linkSourceId: source === id ? null : id });
        return;
      }
      set({ linkSourceId: null });
      await get().linkNodes(source, id, RelationType.REFERENCE);
    },
    cancelLink() {
      set({ linkSourceId: null });
    },
    // a saved choice wins; with none, narrow screens start retracted (responsive groundwork, U.15)
    sidebarCollapsed:
      typeof localStorage !== 'undefined' && localStorage.getItem('omnishape.sidebar') !== null
        ? localStorage.getItem('omnishape.sidebar') === 'collapsed'
        : typeof window !== 'undefined' && window.innerWidth < 768,
    toggleSidebar() {
      const next = !get().sidebarCollapsed;
      if (typeof localStorage !== 'undefined') localStorage.setItem('omnishape.sidebar', next ? 'collapsed' : 'expanded');
      set({ sidebarCollapsed: next });
    },
    panelForward: false,
    bringPanelForward(on) {
      if (get().panelForward !== on) set({ panelForward: on });
    },
    selectedEdgeKey: null,
    selectEdge(key) {
      // an edge and a node are never selected together: picking a line closes the node panel
      set({ selectedEdgeKey: key, ...(key ? { selectedId: null, creating: false, createDraft: null } : {}) });
    },
    followTrail(id) {
      const { nodes, visibleNodes } = get();
      const node = nodes.find((n) => n.id === id && !n.deleted);
      if (!node) return;
      if (!visibleNodes.some((n) => n.id === id)) get().enterSpace(node.parentId ?? null);
      get().selectNode(id);
    },
    setShowEdges(on) {
      if (typeof localStorage !== 'undefined') localStorage.setItem('omnishape.showEdges', on ? 'on' : 'off');
      set({ showEdges: on });
      void savePreferences();
    },
    setMotion(on) {
      if (typeof localStorage !== 'undefined') localStorage.setItem('omnishape.motion', on ? 'on' : 'off');
      set({ motion: on });
      void savePreferences();
    },
    setHomeBackdrop(kind) {
      if (typeof localStorage !== 'undefined') localStorage.setItem(BACKDROP_KEY, kind);
      set({ homeBackdrop: kind });
      void savePreferences();
    },
    pageNodeId: null,
    openNodePage(id) {
      if (get().pageNodeId !== id) set({ pageNodeId: id });
    },
    closeNodePage() {
      if (get().pageNodeId !== null) set({ pageNodeId: null });
    },
    selectNode(id) {
      set((s) => ({
        selectedId: id,
        selectedEdgeKey: null,
        // a new selection arrives recessed; reselecting the same node keeps the panel where it is
        panelForward: id !== null && id === s.selectedId ? s.panelForward : false,
        creating: false,
        createDraft: null,
        focusId: id ?? s.focusId,
        focusRequest: id === null ? s.focusRequest : s.focusRequest + 1,
      }));
    },
    enterSpace(id) {
      const { nodes, currentSpaceId: from } = get();
      const next = view(nodes, id, false);
      if (next.currentSpaceId === from) return;
      // going up: focus the space we came out of, so the user sees where they were
      // (the child of the destination on the path we were on; nothing when going down/sideways)
      const fromPath = spacePath(nodes, from);
      const at = next.currentSpaceId === null ? -1 : fromPath.findIndex((s) => s.id === next.currentSpaceId);
      const cameFrom = next.currentSpaceId === null || at >= 0 ? fromPath[at + 1] : undefined;
      set((s) => ({
        ...next,
        selectedId: null,
        selectedEdgeKey: null,
        creating: false,
        createDraft: null,
        focusId: cameFrom?.id ?? null,
        focusRequest: cameFrom ? s.focusRequest + 1 : s.focusRequest,
      }));
    },
    openCreate(preset) {
      set({
        selectedId: null,
        creating: true,
        panelForward: true, // a form to fill comes straight to the front
        createDraft: preset
          ? {
              type: preset.type,
              kind: preset.kind,
              metadata: structuredClone({ ...preset.defaults }),
              label: preset.label,
              title: preset.title,
            }
          : null,
      });
    },
    closePanel() {
      set({ selectedId: null, creating: false, createDraft: null, panelForward: false });
    },

    async releaseDraggedNode(id, pos) {
      const targets = new Map(get().targets);
      targets.set(id, pos);
      const pinned = new Map(get().pinned);
      pinned.set(id, pos);
      set({ targets, pinned });
      const node = get().nodes.find((n) => n.id === id);
      if (node) await manageNode.updatePosition(node, pos);
    },

    loadWorkspace() {
      const key = `${get().mode}:${get().workspaceId}`;
      let load = inflightLoads.get(key);
      if (!load) {
        load = loadOnce().finally(() => inflightLoads.delete(key));
        inflightLoads.set(key, load);
      }
      return load;
    },

    async enterWorkspace(workspaceId, ownerId) {
      set({
        workspaceId,
        ownerId,
        mode: 'workspace',
        error: null,
        selectedId: null,
        creating: false,
        createDraft: null,
        currentSpaceId: null,
        pinned: new Map(),
      });
      await get().loadWorkspace();
      await get().syncNow();
      // default spaces only after a successful pull: another device may have created them
      // (same deterministic ids) or the user may have reorganised them already
      if (get().error === null && get().mode === 'workspace') {
        const created = await seedRootSpaces.execute(workspaceId, ownerId, spaceLabels);
        // spaces seeded by an older version get the current default presets (unless edited)
        const upgraded = created.length ? 0 : await seedRootSpaces.upgrade(workspaceId, spaceLabels);
        if (created.length || upgraded) {
          set(view(await graphRepository.listNodes(workspaceId), get().currentSpaceId, true));
        }
      }
    },

    async leaveWorkspace() {
      set({
        workspaceId: DEMO_WORKSPACE,
        ownerId: DEMO_OWNER,
        mode: IDLE_MODE,
        error: null,
        selectedId: null,
        creating: false,
        createDraft: null,
        currentSpaceId: null,
        pinned: new Map(),
      });
      await get().loadWorkspace();
    },
    morphTo(kind) {
      const { visibleNodes, cloudArrangement } = get();
      // layout é autoridade na estrutura: pins manuais são descartados ao morfar
      set({ layout: kind, targets: morphLayout.execute(kind, visibleNodes, cloudArrangement), pinned: new Map() });
    },
    arrangeCloud(arrangement) {
      if (typeof localStorage !== 'undefined') localStorage.setItem(ARRANGEMENT_KEY, arrangement);
      const changed = arrangement !== get().cloudArrangement;
      set({ cloudArrangement: arrangement });
      get().morphTo(LayoutKind.CLOUD_3D);
      if (changed) void savePreferences();
    },

    async createNode(changes) {
      const { workspaceId, ownerId, currentSpaceId } = get();
      // new nodes land in the space being shown
      await manageNode.create({ workspaceId, ownerId, parentId: currentSpaceId, ...changes });
      const nodes = await graphRepository.listNodes(workspaceId);
      // close the panel: "+ Node" again starts a fresh form (no accidental edit of the new node)
      set({ ...view(nodes, currentSpaceId, true), creating: false, createDraft: null, selectedId: null });
    },

    async updateNode(id, changes) {
      const node = get().nodes.find((n) => n.id === id);
      if (!node) return;
      const updated = await manageNode.update(node, changes);
      // keep a manual pin: a type change re-lays the node only on the next morph
      const nodes = get().nodes.map((n) => (n.id === id ? updated : n));
      set(view(nodes, get().currentSpaceId, true));
    },

    async deleteNode(id, mode = 'single') {
      const { nodes, workspaceId, currentSpaceId } = get();
      const node = nodes.find((n) => n.id === id && !n.deleted);
      if (!node) return;
      // default spaces are never deleted, only disabled (user rule, 2026-12-12)
      if (isDefaultSpace(node)) throw new Error('Default spaces can only be disabled');
      const children = nodes.filter((n) => !n.deleted && n.parentId === id);
      // guard in the store too, not only in the UI: one click never empties a space (ADR-005 L3)
      if (children.length && mode === 'single') throw new Error('A space with content needs moveContentUp or cascade');

      const moved: GraphNode[] = [];
      if (mode === 'moveContentUp') {
        for (const child of children) {
          await manageNode.move(child, node.parentId);
          moved.push(child);
        }
      }
      const inside = mode === 'cascade' ? descendantsOf(nodes, id) : [];
      const removed = [...inside, node];
      for (const n of removed) await manageNode.softDelete(n);

      // the space being shown went away (it or an ancestor): show where its content now lives
      const gone = new Set(removed.map((n) => n.id));
      const shown = currentSpaceId !== null && gone.has(currentSpaceId) ? node.parentId : currentSpaceId;
      const fresh = await graphRepository.listNodes(workspaceId);
      set((s) => ({
        ...view(fresh, shown, true),
        selectedId: null,
        creating: false,
        createDraft: null,
        undo: {
          title: node.title,
          count: removed.length,
          removed,
          moved,
          spaceId: currentSpaceId,
          id: (s.undo?.id ?? 0) + 1,
        },
      }));
    },

    async undoDelete() {
      const entry = get().undo;
      if (!entry) return;
      set({ undo: null });
      if (entry.shortcut) {
        await get().setSpacePresets(entry.shortcut.spaceId, entry.shortcut.presets);
        return;
      }
      const { workspaceId } = get();
      // newer HLCs than the delete: the restore wins on every device (LWW)
      for (const n of entry.removed) {
        const current = await graphRepository.getNode(workspaceId, n.id);
        if (current) await manageNode.restore(current);
      }
      for (const n of entry.moved) {
        const current = await graphRepository.getNode(workspaceId, n.id);
        if (current) await manageNode.move(current, n.parentId);
      }
      set(view(await graphRepository.listNodes(workspaceId), entry.spaceId, true));
    },

    async setSpaceDisabled(id, disabled) {
      const space = get().nodes.find((n) => n.id === id && isSpace(n));
      if (!space) return;
      const metadata = { ...space.metadata };
      if (disabled) metadata.disabled = true;
      else delete metadata.disabled;
      const updated = await manageNode.update(space, {
        type: space.type,
        title: space.title,
        contentMarkdown: space.contentMarkdown,
        metadata,
      });
      const nodes = get().nodes.map((n) => (n.id === id ? updated : n));
      // the shown space (or an ancestor) got disabled: go back to where it lives
      const hidden = disabled && spacePath(nodes, get().currentSpaceId).some((s) => s.id === id);
      set({ ...view(nodes, hidden ? space.parentId : get().currentSpaceId, true), selectedId: null });
    },

    dismissUndo() {
      set({ undo: null });
    },

    async removeShortcut(spaceId, presetId) {
      const space = get().nodes.find((n) => n.id === spaceId && isSpace(n));
      if (!space) return;
      const before = presetsOf(space);
      const preset = before.find((p) => p.id === presetId);
      if (!preset) return;
      await get().setSpacePresets(
        spaceId,
        before.filter((p) => p.id !== presetId),
      );
      set((st) => ({
        undo: {
          title: preset.label,
          count: 1,
          removed: [],
          moved: [],
          spaceId: st.currentSpaceId,
          id: (st.undo?.id ?? 0) + 1,
          shortcut: { spaceId, presets: before },
        },
      }));
    },
    async setSpacePresets(spaceId, presets) {
      const space = get().nodes.find((n) => n.id === spaceId && isSpace(n));
      if (!space) return;
      const updated = await manageNode.update(space, {
        type: space.type,
        title: space.title,
        contentMarkdown: space.contentMarkdown,
        metadata: { ...space.metadata, presets: [...presets], presetsCustomized: true },
      });
      const nodes = get().nodes.map((n) => (n.id === spaceId ? updated : n));
      set(view(nodes, get().currentSpaceId, true));
    },

    async syncNow() {
      const { workspaceId, mode } = get();
      if (mode !== 'workspace') {
        set({ error: 'loginRequired' });
        return;
      }
      set({ syncing: true, error: null });
      try {
        await syncWorker.pushAllPending(workspaceId);
        const pull = await syncWorker.pullRemote(workspaceId);
        const nodes = await graphRepository.listNodes(workspaceId);
        const edges = await graphRepository.listEdges(workspaceId);
        set({ edges, lastSequence: pull.maxServerSequence, ...view(nodes, get().currentSpaceId, true) });
        applyPreferences(nodes);
      } catch (e) {
        set({ error: e instanceof RemoteError ? e.code : 'unknown' });
      } finally {
        set({ syncing: false });
        void refreshPending();
      }
    },
  };
});
