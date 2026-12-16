import { afterEach, describe, expect, it, vi } from 'vitest';
import { NodeType } from '../domain/model/NodeType';
import { RelationType } from '../domain/model/RelationType';
import { LayoutKind } from '../domain/port/ILayoutStrategy';
import { presetsOf } from '../domain/model/Space';

/** Store modes depend on the build flavor (ui/appMode.ts), so each test imports a fresh module graph. */
async function freshStore(mode: 'demo' | 'app') {
  vi.resetModules();
  vi.stubEnv('VITE_APP_MODE', mode);
  return (await import('../ui/store/graphStore')).useGraphStore;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('graphStore', () => {
  it('demo build: overlapping loads (StrictMode double effect) seed the sample graph ONCE', async () => {
    const store = await freshStore('demo');
    await Promise.all([store.getState().loadWorkspace(), store.getState().loadWorkspace()]);
    expect(store.getState().mode).toBe('demo');
    // 8 sample nodes + 7 default root spaces + a book, a program and its list inside them
    // + an appointment (Health) linked to a training plan (Exercises): "shared content"
    expect(store.getState().nodes).toHaveLength(20);
    expect(store.getState().nodes.filter((n) => n.type === 'SPACE')).toHaveLength(8);
    // the root shows the loose samples and the root spaces, not what is inside them
    expect(store.getState().visibleNodes).toHaveLength(15);
  });

  it('links in the scene: Shift+click picks a source, the next card links (generic Relation), may cross spaces', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    const a = store.getState().visibleNodes.find((n) => n.type === 'NOTE')!;
    const before = store.getState().edges.length;
    await store.getState().linkPick(a.id);
    expect(store.getState().linkSourceId).toBe(a.id);
    await store.getState().linkPick(a.id); // same card again: cancels
    expect(store.getState().linkSourceId).toBeNull();
    await store.getState().linkPick(a.id);
    const health = store.getState().visibleNodes.find((n) => n.metadata.catalogKey === 'health')!;
    store.getState().enterSpace(health.id); // the pending source survives entering a space
    expect(store.getState().linkSourceId).toBe(a.id);
    const inside = store.getState().visibleNodes[0];
    await store.getState().linkPick(inside.id);
    expect(store.getState().linkSourceId).toBeNull();
    const made = store.getState().edges.find((e) => e.sourceId === a.id && e.targetId === inside.id)!;
    expect(made.relationType).toBe(RelationType.REFERENCE);
    expect(store.getState().edges.length).toBe(before + 1);
    // specialise it without relinking
    await store.getState().setEdgeRelation(made.id, RelationType.BLOCKS);
    expect(store.getState().edges.find((e) => e.id === made.id)!.relationType).toBe(RelationType.BLOCKS);

    // a clicked line and a node are never selected together (laser group = one or the other)
    store.getState().selectNode(a.id);
    store.getState().selectEdge('some-edge');
    expect(store.getState().selectedId).toBeNull();
    expect(store.getState().selectedEdgeKey).toBe('some-edge');
    store.getState().selectNode(a.id);
    expect(store.getState().selectedEdgeKey).toBeNull();
    store.getState().selectNode(null);

    // the Trail walks back: from inside Health to the note at the root, then into the space again
    store.getState().enterSpace(null);
    store.getState().followTrail(inside.id);
    expect(store.getState().currentSpaceId).toBe(health.id);
    expect(store.getState().selectedId).toBe(inside.id);
    store.getState().followTrail(a.id);
    expect(store.getState().currentSpaceId).toBeNull();
    expect(store.getState().selectedId).toBe(a.id);
  });

  it('spaces: entering shows the content, creating lands inside, going up focuses where you were', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    const home = store.getState().nodes.find((n) => n.metadata.catalogKey === 'homeAndChores')!;
    store.getState().enterSpace(home.id);
    expect(store.getState().currentSpaceId).toBe(home.id);
    const program = store.getState().visibleNodes.find((n) => n.type === 'SPACE')!;
    expect(program.metadata.kind).toBe('program');

    // nested space: its list is its only content
    store.getState().enterSpace(program.id);
    expect(store.getState().visibleNodes.map((n) => n.metadata.kind)).toEqual(['checklist']);
    await store.getState().createNode({ type: NodeType.TASK, title: 'Mop', contentMarkdown: '', metadata: {} });
    const mop = store.getState().nodes.find((n) => n.title === 'Mop')!;
    expect(mop.parentId).toBe(program.id);
    expect(store.getState().visibleNodes).toHaveLength(2);

    // up to the root in one step: the root space we came from is brought into focus, panel closed
    const before = store.getState().focusRequest;
    store.getState().enterSpace(null);
    expect(store.getState().currentSpaceId).toBeNull();
    expect(store.getState().focusId).toBe(home.id);
    expect(store.getState().focusRequest).toBe(before + 1);
    expect(store.getState().selectedId).toBeNull();

    // going down focuses nothing
    store.getState().enterSpace(home.id);
    expect(store.getState().focusRequest).toBe(before + 1);
  });

  it('presets pre-fill the new-node form; plain "+ Node" starts empty', async () => {
    const store = await freshStore('demo');
    store.getState().openCreate({ id: 'workout', label: 'Workout', type: NodeType.EVENT, kind: 'class', defaults: { priority: 4 } });
    expect(store.getState().createDraft).toEqual({ type: 'EVENT', kind: 'class', metadata: { priority: 4 }, label: 'Workout' });
    store.getState().openCreate();
    expect(store.getState().createDraft).toBeNull();
  });

  it('shortcuts: a preset brings its title and items; editing a space shortcuts marks them as customized', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    const home = store.getState().nodes.find((n) => n.metadata.catalogKey === 'homeAndChores')!;
    const shopping = presetsOf(home).find((p) => p.id === 'shoppingList')!;
    store.getState().openCreate(shopping);
    const draft = store.getState().createDraft!;
    expect(draft.title).toBeTruthy();
    expect((draft.metadata.checklist as unknown[]).length).toBeGreaterThan(3);
    // the draft is a copy: ticking an item in the form never edits the stored preset
    expect(draft.metadata.checklist).not.toBe(shopping.defaults!.checklist);

    const renamed = presetsOf(home).map((p) => (p.id === 'shoppingList' ? { ...p, label: 'Groceries' } : p));
    await store.getState().setSpacePresets(home.id, renamed.filter((p) => p.id !== 'repair'));
    const saved = store.getState().nodes.find((n) => n.id === home.id)!;
    expect(saved.metadata.presetsCustomized).toBe(true);
    expect(presetsOf(saved).map((p) => p.label)).toContain('Groceries');
    expect(presetsOf(saved).map((p) => p.id)).not.toContain('repair');
    expect(saved.title).toBe(home.title);
  });

  it('real app: starts signed out with an empty graph and refuses to sync', async () => {
    const store = await freshStore('app');
    await store.getState().loadWorkspace();
    expect(store.getState().mode).toBe('signedOut');
    expect(store.getState().nodes).toHaveLength(0);
    await store.getState().syncNow();
    expect(store.getState().error).toBe('loginRequired');
  });

  it('label placement is a view preference: above by default, switchable', async () => {
    const store = await freshStore('demo');
    expect(store.getState().labelPlacement).toBe('above');
    store.getState().setLabelPlacement('below');
    expect(store.getState().labelPlacement).toBe('below');
  });

  it('delete: a plain node goes at once and Undo brings it back', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    const note = store.getState().visibleNodes.find((n) => n.type === 'NOTE')!;
    await store.getState().deleteNode(note.id);
    expect(store.getState().nodes.some((n) => n.id === note.id)).toBe(false);
    expect(store.getState().undo).toMatchObject({ title: note.title, count: 1 });
    await store.getState().undoDelete();
    expect(store.getState().nodes.some((n) => n.id === note.id)).toBe(true);
    expect(store.getState().undo).toBeNull();
  });

  it('delete: a space with content is never emptied by a plain delete', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    const home = store.getState().nodes.find((n) => n.metadata.catalogKey === 'homeAndChores')!;
    await expect(store.getState().deleteNode(home.id)).rejects.toThrow();
    expect(store.getState().nodes.some((n) => n.id === home.id)).toBe(true);
  });

  it('delete: "move content up" keeps the content in the parent; undo puts it back inside', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    const home = store.getState().nodes.find((n) => n.metadata.catalogKey === 'homeAndChores')!;
    const program = store.getState().nodes.find((n) => n.parentId === home.id)!; // a regular space
    const list = store.getState().nodes.find((n) => n.parentId === program.id)!;
    store.getState().enterSpace(program.id);
    await store.getState().deleteNode(program.id, 'moveContentUp');
    expect(store.getState().currentSpaceId).toBe(home.id); // the shown space went away: its parent
    expect(store.getState().nodes.find((n) => n.id === list.id)!.parentId).toBe(home.id);
    await store.getState().undoDelete();
    expect(store.getState().nodes.find((n) => n.id === list.id)!.parentId).toBe(program.id);
    expect(store.getState().currentSpaceId).toBe(program.id);
  });

  it('delete: cascade removes every level inside, and undo restores all of it', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    const before = store.getState().nodes.length;
    const home = store.getState().nodes.find((n) => n.metadata.catalogKey === 'homeAndChores')!;
    const program = store.getState().nodes.find((n) => n.parentId === home.id)!;
    await store.getState().deleteNode(program.id, 'cascade');
    // the program and the shopping list inside it
    expect(store.getState().nodes.length).toBe(before - 2);
    expect(store.getState().undo!.count).toBe(2);
    await store.getState().undoDelete();
    expect(store.getState().nodes.length).toBe(before);
  });

  it('default spaces: never deleted, only disabled (hidden, content kept) and enabled again', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    const health = store.getState().nodes.find((n) => n.metadata.catalogKey === 'health')!;
    await expect(store.getState().deleteNode(health.id)).rejects.toThrow('only be disabled');
    store.getState().enterSpace(health.id);
    await store.getState().setSpaceDisabled(health.id, true);
    expect(store.getState().currentSpaceId).toBeNull(); // shown space disabled: back to its parent
    expect(store.getState().visibleNodes.some((n) => n.id === health.id)).toBe(false);
    expect(store.getState().nodes.find((n) => n.id === health.id)!.deleted).toBe(false);
    await store.getState().setSpaceDisabled(health.id, false);
    expect(store.getState().visibleNodes.some((n) => n.id === health.id)).toBe(true);
  });

  it('links: two nodes are linked once (no self-link, no duplicate) and unlinked again', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    // two nodes the demo does not link already (the last root spaces)
    const [a, b] = store.getState().visibleNodes.slice(-2);
    await store.getState().linkNodes(a.id, b.id, RelationType.REFERENCE);
    await store.getState().linkNodes(a.id, b.id, RelationType.REFERENCE);
    await store.getState().linkNodes(a.id, a.id, RelationType.REFERENCE);
    // the demo seeds its own sample links: look only at this pair
    const live = () => store.getState().edges.filter((e) => !e.deleted && e.sourceId === a.id && e.targetId === b.id);
    expect(live()).toHaveLength(1);
    expect(live()[0]).toMatchObject({ sourceId: a.id, targetId: b.id, relationType: 'REFERENCE' });
    await store.getState().unlinkEdge(live()[0].id);
    expect(live()).toHaveLength(0);
  });

  it('preferences: saved in a hidden system node that syncs, and applied again on load (#9)', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    store.setState({ mode: 'workspace' }); // preferences only persist where sync exists
    store.getState().setMotion(false);
    store.getState().setHomeBackdrop('none');
    await new Promise((r) => setTimeout(r, 50));
    const prefs = store.getState().nodes.filter((n) => n.metadata.system === 'preferences');
    expect(prefs).toHaveLength(1); // one node, updated in place
    expect(prefs[0].metadata).toMatchObject({ motion: false, homeBackdrop: 'none' });
    expect(store.getState().visibleNodes.some((n) => n.id === prefs[0].id)).toBe(false); // hidden
    // "another device": local view reset, then the workspace (as pulled) is loaded again
    store.setState({ motion: true, homeBackdrop: 'singularity' });
    await store.getState().loadWorkspace();
    expect(store.getState()).toMatchObject({ motion: false, homeBackdrop: 'none' });
  });

  it('pending changes: never in the demo; in a workspace, a local change shows the Sync button', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    await new Promise((r) => setTimeout(r, 20));
    // the demo seed sits in the outbox, but the demo never syncs: no button
    expect(store.getState().pendingChanges).toBe(false);
    store.setState({ mode: 'workspace' });
    await store.getState().createNode({ type: NodeType.NOTE, title: 'local change', contentMarkdown: '', metadata: {} });
    await new Promise((r) => setTimeout(r, 20));
    expect(store.getState().pendingChanges).toBe(true);
  });

  it('cloud arrangement: orbits or sphere, a variant of the 3D cloud, saved and synced', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    expect(store.getState().cloudArrangement).toBe('sphere');
    const sphere = store.getState().targets;
    store.getState().morphTo(LayoutKind.KANBAN_BOARD);
    store.setState({ mode: 'workspace' });
    store.getState().arrangeCloud('orbits');
    // choosing an arrangement shows the 3D cloud
    expect(store.getState().layout).toBe(LayoutKind.CLOUD_3D);
    expect(store.getState().cloudArrangement).toBe('orbits');
    expect(store.getState().targets).not.toEqual(sphere);
    await new Promise((r) => setTimeout(r, 50));
    const prefs = store.getState().nodes.find((n) => n.metadata.system === 'preferences');
    expect(prefs?.metadata.cloudArrangement).toBe('orbits');
    // another device: the synced arrangement re-lays the cloud on load
    store.setState({ cloudArrangement: 'sphere' });
    await store.getState().loadWorkspace();
    expect(store.getState().cloudArrangement).toBe('orbits');
    // and back
    store.getState().arrangeCloud('sphere');
    expect(store.getState().targets).toEqual(sphere);
  });

  it('edges: the demo seeds sample links, and they can be hidden (synced preference)', async () => {
    const store = await freshStore('demo');
    await store.getState().loadWorkspace();
    expect(store.getState().edges.filter((e) => !e.deleted).length).toBeGreaterThanOrEqual(3);
    expect(store.getState().showEdges).toBe(true);
    store.getState().setShowEdges(false);
    expect(store.getState().showEdges).toBe(false);
  });
});

