import { describe, expect, it } from 'vitest';
import { affinityEdgeId, buildPreset, SeedRootSpaces, rootSpaceId } from '../application/usecase/SeedRootSpaces';
import { ManageNode } from '../application/usecase/ManageNode';
import { createNode, GraphNode } from '../domain/model/GraphNode';
import { NodeType } from '../domain/model/NodeType';
import { canChangeType, childCount, childrenOf, descendantsOf, effectivePresets, presetsOf, spacePath, spaceTree } from '../domain/model/Space';
import { CATALOG_VERSION, ROOT_SPACES, SPACE_AFFINITIES } from '../domain/model/spaceCatalog';
import { deterministicUuid } from '../domain/service/deterministicId';
import { HlcClock } from '../domain/service/HlcClock';
import { InMemoryGraphRepository } from '../infra/persistence/InMemoryGraphRepository';
import { InMemoryOutboxStore } from '../infra/persistence/InMemoryOutboxStore';

const W = 'w';
function node(id: string, type: NodeType, parentId: string | null = null, metadata: Record<string, unknown> = {}): GraphNode {
  return createNode({ id, workspaceId: W, ownerId: 'o', type, title: id, parentId, metadata, hlcTimestamp: '1' });
}

const health = node('health', NodeType.SPACE, null, {
  presets: [
    { id: 'appointment', label: 'Appointment', type: 'EVENT' },
    { id: 'shared', label: 'From health', type: 'TASK' },
    { id: 'broken', label: 'Bad type', type: 'NOPE' },
    'garbage',
  ],
});
const exercises = node('exercises', NodeType.SPACE, 'health', {
  presets: [
    { id: 'workout', label: 'Workout', type: 'EVENT', kind: 'class' },
    { id: 'shared', label: 'Overridden here', type: 'NOTE' },
  ],
});
const run = node('run', NodeType.EVENT, 'exercises');
const loose = node('loose', NodeType.NOTE);
const orphan = node('orphan', NodeType.TASK, 'deleted-space');
const all = [health, exercises, run, loose, orphan];

describe('Space model', () => {
  it('content of a space is its direct children; the root also keeps orphans reachable', () => {
    expect(childrenOf(all, 'health').map((n) => n.id)).toEqual(['exercises']);
    expect(childrenOf(all, 'exercises').map((n) => n.id)).toEqual(['run']);
    expect(childrenOf(all, null).map((n) => n.id)).toEqual(['health', 'loose', 'orphan']);
    expect(childCount(all, 'health')).toBe(1);
  });

  it('path runs from the root down, and survives a parent cycle', () => {
    expect(spacePath(all, 'exercises').map((n) => n.id)).toEqual(['health', 'exercises']);
    expect(spacePath(all, null)).toEqual([]);
    const a = node('a', NodeType.SPACE, 'b');
    const b = node('b', NodeType.SPACE, 'a');
    expect(spacePath([a, b], 'a').map((n) => n.id)).toEqual(['b', 'a']);
  });

  it('tree nests spaces at any depth and never loses spaces caught in a cycle', () => {
    const tree = spaceTree(all);
    expect(tree.map((t) => t.node.id)).toEqual(['health']);
    expect(tree[0].children.map((t) => t.node.id)).toEqual(['exercises']);
    const a = node('a', NodeType.SPACE, 'b');
    const b = node('b', NodeType.SPACE, 'a');
    const cyc = spaceTree([a, b]);
    expect(cyc.flatMap((t) => [t.node.id, ...t.children.map((c) => c.node.id)]).sort()).toEqual(['a', 'b']);
  });

  it('presets: malformed entries are skipped; inherited from ancestors, nearest wins', () => {
    expect(presetsOf(health).map((p) => p.id)).toEqual(['appointment', 'shared']);
    const presets = effectivePresets(all, 'exercises');
    expect(presets.map((p) => p.id)).toEqual(['workout', 'shared', 'appointment']);
    expect(presets.find((p) => p.id === 'shared')!.label).toBe('Overridden here');
    expect(effectivePresets(all, null)).toEqual([]);
  });
});

describe('deterministicUuid', () => {
  it('is stable, distinct per name and a valid v5-shaped UUID', () => {
    const a = deterministicUuid('x');
    expect(deterministicUuid('x')).toBe(a);
    expect(deterministicUuid('y')).not.toBe(a);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('SeedRootSpaces', () => {
  const labels = {
    space: (k: string) => `S:${k}`,
    preset: (id: string) => `P:${id}`,
    text: (key: string) => `T:${key}`,
    previousTitles: (k: string) => (k === 'homeAndChores' ? ['Home and Chores'] : []),
  };
  function setup() {
    const repo = new InMemoryGraphRepository();
    const outbox = new InMemoryOutboxStore();
    return { repo, outbox, seed: new SeedRootSpaces(repo, new ManageNode(repo, outbox, new HlcClock('t'))) };
  }

  it('creates the catalog once, with translated titles/presets, through the outbox', async () => {
    const { repo, outbox, seed } = setup();
    const ids = await seed.execute(W, 'o', labels);
    expect(ids).toHaveLength(ROOT_SPACES.length);
    expect(await seed.execute(W, 'o', labels)).toEqual([]);
    const spaces = (await repo.listNodes(W)).filter((n) => n.type === NodeType.SPACE);
    expect(spaces).toHaveLength(ROOT_SPACES.length);
    const readings = spaces.find((s) => s.id === rootSpaceId(W, 'readings'))!;
    expect(readings.title).toBe('S:readings');
    expect(presetsOf(readings).map((p) => p.label)).toContain('P:book');
    // spaces + the "related themes" edges between them (catalog v4), all synced
    expect((await outbox.pending(W, 100)).length).toBe(ROOT_SPACES.length + SPACE_AFFINITIES.length);
  });

  it('links default spaces as "related themes" once, with the same edge ids on every device', async () => {
    const { repo, seed } = setup();
    await seed.execute(W, 'o', labels);
    const edges = await repo.listEdges(W);
    expect(edges).toHaveLength(SPACE_AFFINITIES.length);
    const [a, b] = SPACE_AFFINITIES[0];
    const first = edges.find((e) => e.id === affinityEdgeId(W, a, b))!;
    expect(first).toMatchObject({ sourceId: rootSpaceId(W, a), targetId: rootSpaceId(W, b), relationType: 'REFERENCE' });
  });

  it('upgrade to catalog v4 adds the related themes once; a removed one does not come back', async () => {
    const { repo, seed } = setup();
    const manage = new ManageNode(repo, new InMemoryOutboxStore(), new HlcClock('t'));
    // a v3 workspace: default spaces, no edges yet
    for (const t of ROOT_SPACES) {
      await manage.create({
        id: rootSpaceId(W, t.key),
        workspaceId: W,
        ownerId: 'o',
        type: NodeType.SPACE,
        title: `S:${t.key}`,
        metadata: { kind: 'area', catalogKey: t.key, catalogVersion: 3 },
      });
    }
    expect(await seed.upgrade(W, labels)).toBe(ROOT_SPACES.length);
    const edges = await repo.listEdges(W);
    expect(edges).toHaveLength(SPACE_AFFINITIES.length);
    // the user removes one; later upgrades (already v4) never bring it back
    await manage.unlink(edges[0]);
    expect(await seed.upgrade(W, labels)).toBe(0);
    expect(await repo.listEdges(W)).toHaveLength(SPACE_AFFINITIES.length - 1);
  });

  it('same ids on every device of a workspace; different per workspace', () => {
    expect(rootSpaceId(W, 'health')).toBe(rootSpaceId(W, 'health'));
    expect(rootSpaceId('other', 'health')).not.toBe(rootSpaceId(W, 'health'));
  });

  it('never re-creates defaults in a workspace that already has any space', async () => {
    const { repo, seed } = setup();
    await repo.upsertNode(node('mine', NodeType.SPACE));
    expect(await seed.execute(W, 'o', labels)).toEqual([]);
  });
});

describe('default presets are useful and editable (ADR-004 D6)', () => {
  const labels = {
    space: (k: string) => `S:${k}`,
    preset: (id: string) => `P:${id}`,
    text: (key: string) => `T:${key}`,
    previousTitles: (k: string) => (k === 'homeAndChores' ? ['Home and Chores'] : []),
  };
  function setup() {
    const repo = new InMemoryGraphRepository();
    const manage = new ManageNode(repo, new InMemoryOutboxStore(), new HlcClock('t'));
    return { repo, manage, seed: new SeedRootSpaces(repo, manage) };
  }

  it('every default space has at least 4 shortcuts; checklists come with items and a title', () => {
    for (const space of ROOT_SPACES) expect(space.presets.length, space.key).toBeGreaterThanOrEqual(4);
    const shopping = ROOT_SPACES.find((s) => s.key === 'homeAndChores')!.presets.find((p) => p.id === 'shoppingList')!;
    const preset = buildPreset(shopping, labels);
    expect(preset.title).toBe('T:presetTitle.shoppingList');
    expect(preset.kind).toBe('checklist');
    const items = preset.defaults!.checklist as { text: string; done: boolean }[];
    expect(items[0]).toEqual({ id: 'item-0', text: 'T:presetItem.shoppingList.rice', done: false });
    expect(items.every((i) => !i.done)).toBe(true);
  });

  it('upgrade: untouched old defaults get the new catalog and the new name; edited ones are kept', async () => {
    const { repo, manage, seed } = setup();
    const old = (key: string, title: string, extra: Record<string, unknown> = {}) =>
      manage.create({
        id: rootSpaceId(W, key),
        workspaceId: W,
        ownerId: 'o',
        type: NodeType.SPACE,
        title,
        metadata: { kind: 'area', catalogKey: key, presets: [{ id: 'old', label: 'Old', type: 'TASK' }], ...extra },
      });
    await old('homeAndChores', 'Home and Chores');
    await old('health', 'My health', { presetsCustomized: true });
    await old('readings', 'Readings', { catalogVersion: CATALOG_VERSION });

    expect(await seed.upgrade(W, labels)).toBe(2);
    const byKey = async (k: string) => (await repo.listNodes(W)).find((n) => n.metadata.catalogKey === k)!;
    const home = await byKey('homeAndChores');
    expect(home.title).toBe('S:homeAndChores');
    expect(presetsOf(home).map((p) => p.id)).toContain('weeklyCleaning');
    const health = await byKey('health');
    expect(health.title).toBe('My health'); // a title the user chose is never touched
    expect(presetsOf(health).map((p) => p.id)).toEqual(['old']); // customized: kept
    expect(health.metadata.catalogVersion).toBe(CATALOG_VERSION);
    expect(presetsOf(await byKey('readings')).map((p) => p.id)).toEqual(['old']); // already current
    expect(await seed.upgrade(W, labels)).toBe(0);
  });
});

describe('node lifecycle rules (ADR-005)', () => {
  it('descendants at every level, never the space itself, cycle-safe', () => {
    const deep = node('deep', NodeType.NOTE, 'run');
    expect(descendantsOf([...all, deep], 'health').map((n) => n.id).sort()).toEqual(['deep', 'exercises', 'run']);
    const a = node('a', NodeType.SPACE, 'b');
    const b = node('b', NodeType.SPACE, 'a');
    expect(descendantsOf([a, b], 'a').map((n) => n.id)).toEqual(['b']);
  });

  it('a space keeps its type when it has content, its own shortcuts, or is a default space', () => {
    expect(canChangeType(all, health)).toBe(false); // content and shortcuts
    const withPresets = node('withPresets', NodeType.SPACE, null, { presets: [{ id: 'p', label: 'P', type: 'TASK' }] });
    expect(canChangeType([...all, withPresets], withPresets)).toBe(false); // empty, but has shortcuts
    const catalog = node('catalog', NodeType.SPACE, null, { catalogKey: 'health' });
    expect(canChangeType([...all, catalog], catalog)).toBe(false); // default space, even emptied
    expect(canChangeType(all, node('emptySpace', NodeType.SPACE))).toBe(true); // plain empty space
    expect(canChangeType(all, run)).toBe(true); // not a space
  });
});
