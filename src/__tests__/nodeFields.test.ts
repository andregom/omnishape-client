import { describe, expect, it } from 'vitest';
import { ManageNode } from '../application/usecase/ManageNode';
import { NODE_TYPE_FIELDS, parseNodeForm, toFormValues } from '../domain/model/NodeFields';
import { NodeType } from '../domain/model/NodeType';
import { HlcClock } from '../domain/service/HlcClock';
import { InMemoryGraphRepository } from '../infra/persistence/InMemoryGraphRepository';
import { InMemoryOutboxStore } from '../infra/persistence/InMemoryOutboxStore';

const base = { title: 'Plan', contentMarkdown: '' };

describe('NodeFields', () => {
  it('declares fields for every NodeType', () => {
    for (const type of Object.values(NodeType)) expect(NODE_TYPE_FIELDS[type]).toBeDefined();
  });

  it('requires a title', () => {
    const r = parseNodeForm({ ...base, title: '  ', type: NodeType.NOTE, fields: {} });
    expect(r).toEqual({ ok: false, errors: { title: 'required' } });
  });

  it('parses task priority and due date, omitting empty fields', () => {
    const r = parseNodeForm({ ...base, type: NodeType.TASK, fields: { priority: '4', dueDate: '' } });
    expect(r.ok && r.value.metadata).toEqual({ priority: 4 });
  });

  it('rejects out-of-range priority and non-http urls', () => {
    const task = parseNodeForm({ ...base, type: NodeType.TASK, fields: { priority: '9' } });
    expect(!task.ok && task.errors.priority).toBe('outOfRange');
    const doc = parseNodeForm({ ...base, type: NodeType.DOCUMENT, fields: { url: 'javascript:alert(1)' } });
    expect(!doc.ok && doc.errors.url).toBe('invalidUrl');
  });

  it('requires an event start and an end not before it', () => {
    const noStart = parseNodeForm({ ...base, type: NodeType.EVENT, fields: {} });
    expect(!noStart.ok && noStart.errors.startAt).toBe('required');
    const backwards = parseNodeForm({
      ...base,
      type: NodeType.EVENT,
      fields: { startAt: '2026-12-10T10:00', endAt: '2026-12-10T09:00' },
    });
    expect(!backwards.ok && backwards.errors.endAt).toBe('endBeforeStart');
  });

  it('stores event times as ISO instants and round-trips them to the input format', () => {
    const r = parseNodeForm({ ...base, type: NodeType.EVENT, fields: { startAt: '2026-12-10T10:30' } });
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.metadata.startAt).toMatch(/Z$/);
    expect(toFormValues(NodeType.EVENT, r.value.metadata).startAt).toBe('2026-12-10T10:30');
  });

  it('dedupes tags', () => {
    const r = parseNodeForm({ ...base, type: NodeType.NOTE, fields: { tags: 'a, b,a , ' } });
    expect(r.ok && r.value.metadata.tags).toEqual(['a', 'b']);
  });

  it('drops keys of the old type but keeps unknown keys on type change', () => {
    const r = parseNodeForm(
      { ...base, type: NodeType.NOTE, fields: {} },
      { priority: 3, dueDate: '2026-12-31', custom: 'kept' },
    );
    expect(r.ok && r.value.metadata).toEqual({ custom: 'kept' });
  });
});

describe('ManageNode.update', () => {
  it('applies type/title/metadata, bumps version and enqueues the mutation', async () => {
    const repo = new InMemoryGraphRepository();
    const outbox = new InMemoryOutboxStore();
    const manageNode = new ManageNode(repo, outbox, new HlcClock('t', () => 1_700_000_000_000));
    const node = await manageNode.create({ workspaceId: 'ws', ownerId: 'u', type: NodeType.TASK, title: 'a' });

    const updated = await manageNode.update(node, {
      type: NodeType.EVENT,
      title: 'b',
      contentMarkdown: 'body',
      metadata: { startAt: '2026-12-10T10:00:00.000Z' },
    });

    expect(updated).toMatchObject({ type: NodeType.EVENT, title: 'b', version: node.version + 1 });
    expect(updated.hlcTimestamp > node.hlcTimestamp).toBe(true);
    expect((await repo.listNodes('ws'))[0].contentMarkdown).toBe('body');
    expect(await outbox.pending('ws', 10)).toHaveLength(2);
  });
});
