import { describe, expect, it } from 'vitest';
import { SeedRootSpaces, rootSpaceId } from '../application/usecase/SeedRootSpaces';
import { ManageNode } from '../application/usecase/ManageNode';
import { createNode, GraphNode } from '../domain/model/GraphNode';
import { NodeType } from '../domain/model/NodeType';
import { childCount, childrenOf, effectivePresets, presetsOf, spacePath, spaceTree } from '../domain/model/Space';
import { ROOT_SPACES } from '../domain/model/spaceCatalog';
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
  const labels = { space: (k: string) => `S:${k}`, preset: (id: string) => `P:${id}` };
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
    expect((await outbox.pending(W, 100)).length).toBe(ROOT_SPACES.length);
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
