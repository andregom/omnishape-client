import { describe, expect, it } from 'vitest';
import { ManageNode } from '../application/usecase/ManageNode';
import {
  autoFillNow,
  plusMinutes,
  checklistProgress,
  defaultKind,
  fieldsFor,
  kindOf,
  NODE_TYPE_FIELDS,
  nowTimeInput,
  parseNodeForm,
  todayInput,
  toFormValues,
} from '../domain/model/NodeFields';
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

  it('requires only the event start date; times and end are optional', () => {
    const none = parseNodeForm({ ...base, type: NodeType.EVENT, fields: {} });
    expect(none).toEqual({ ok: false, errors: { startDate: 'required' } });
    const dateOnly = parseNodeForm({ ...base, type: NodeType.EVENT, fields: { startDate: '2026-12-10' } });
    expect(dateOnly.ok && dateOnly.value.metadata).toEqual({ startDate: '2026-12-10' });
  });

  it('stores floating date and time strings', () => {
    const r = parseNodeForm({
      ...base,
      type: NodeType.EVENT,
      fields: { startDate: '2026-12-10', startTime: '10:30', endTime: '11:00' },
    });
    expect(r.ok && r.value.metadata).toEqual({ startDate: '2026-12-10', startTime: '10:30', endTime: '11:00' });
    if (r.ok) expect(toFormValues(NodeType.EVENT, r.value.metadata).startTime).toBe('10:30');
  });

  it('rejects an end before the start (same-day time or earlier date)', () => {
    const sameDay = parseNodeForm({
      ...base,
      type: NodeType.EVENT,
      fields: { startDate: '2026-12-10', startTime: '10:00', endTime: '09:00' },
    });
    expect(!sameDay.ok && sameDay.errors).toEqual({ endTime: 'endBeforeStart' });
    const earlier = parseNodeForm({
      ...base,
      type: NodeType.EVENT,
      fields: { startDate: '2026-12-10', endDate: '2026-12-09' },
    });
    expect(!earlier.ok && earlier.errors).toEqual({ endDate: 'endBeforeStart' });
    const allDay = parseNodeForm({
      ...base,
      type: NodeType.EVENT,
      fields: { startDate: '2026-12-10', startTime: '18:00', endDate: '2026-12-10' },
    });
    expect(allDay.ok).toBe(true);
  });

  it('rejects malformed times', () => {
    const r = parseNodeForm({ ...base, type: NodeType.EVENT, fields: { startDate: '2026-12-10', startTime: '25:00' } });
    expect(!r.ok && r.errors.startTime).toBe('invalidTime');
  });

  it('formats Today/Now quick-fill values in local time', () => {
    const d = new Date(2026, 0, 5, 7, 4);
    expect(todayInput(d)).toBe('2026-01-05');
    expect(nowTimeInput(d)).toBe('07:04');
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
      metadata: { startDate: '2026-12-10' },
    });

    expect(updated).toMatchObject({ type: NodeType.EVENT, title: 'b', version: node.version + 1 });
    expect(updated.hlcTimestamp > node.hlcTimestamp).toBe(true);
    expect((await repo.listNodes('ws'))[0].contentMarkdown).toBe('body');
    expect(await outbox.pending('ws', 10)).toHaveLength(2);
  });
});

describe('node kinds (ADR-004 D4)', () => {
  it('a kind adds its fields on top of the type fields; the default kind stays implicit', () => {
    expect(fieldsFor(NodeType.KNOWLEDGE, 'book').map((f) => f.key)).toEqual(['sourceUrl', 'tags', 'authors', 'year', 'isbn']);
    expect(defaultKind(NodeType.TASK)).toBe('todo');
    const plain = parseNodeForm({ type: NodeType.TASK, kind: 'todo', title: 'x', contentMarkdown: '', fields: {} });
    expect(plain.ok && plain.value.metadata).toEqual({});
  });

  it('book: authors become a list, year a number, kind is stored', () => {
    const r = parseNodeForm({
      type: NodeType.KNOWLEDGE,
      kind: 'book',
      title: 'Clean Architecture',
      contentMarkdown: '',
      fields: { authors: 'Robert C. Martin', year: '2017' },
    });
    expect(r.ok && r.value.metadata).toEqual({ kind: 'book', authors: ['Robert C. Martin'], year: 2017 });
  });

  it('switching kind drops the old kind fields but keeps keys nobody owns', () => {
    const previous = { kind: 'book', isbn: '123', presets: [{ id: 'p' }] };
    const r = parseNodeForm({ type: NodeType.KNOWLEDGE, kind: 'person', title: 'Ana', contentMarkdown: '', fields: {} }, previous);
    expect(r.ok && r.value.metadata).toEqual({ kind: 'person', presets: [{ id: 'p' }] });
  });

  it('an unknown kind from a newer client is preserved and falls back to the type fields', () => {
    expect(kindOf(NodeType.NOTE, { kind: 'voiceMemo' })).toBe('voiceMemo');
    expect(fieldsFor(NodeType.NOTE, 'voiceMemo')).toEqual(fieldsFor(NodeType.NOTE));
    const r = parseNodeForm({ type: NodeType.NOTE, kind: 'voiceMemo', title: 'x', contentMarkdown: '', fields: {} });
    expect(r.ok && r.value.metadata.kind).toBe('voiceMemo');
  });

  it('checklist: blank items dropped, round-trips through the form, progress counted', () => {
    const items = [
      { id: 'a', text: 'Detergent', done: true },
      { id: 'b', text: '  ', done: false },
      { id: 'c', text: 'Sponges', done: false },
    ];
    const r = parseNodeForm({
      type: NodeType.TASK,
      kind: 'checklist',
      title: 'Shopping',
      contentMarkdown: '',
      fields: { checklist: JSON.stringify(items) },
    });
    expect(r.ok).toBe(true);
    const metadata = r.ok ? r.value.metadata : {};
    expect(metadata.checklist).toEqual([items[0], items[2]]);
    expect(checklistProgress(metadata.checklist)).toEqual({ done: 1, total: 2 });
    expect(JSON.parse(toFormValues(NodeType.TASK, metadata).checklist)).toEqual([items[0], items[2]]);
    expect(checklistProgress('nonsense')).toEqual({ done: 0, total: 0 });
  });
});

describe('partial parse (space presets are templates)', () => {
  it('required fields and title may stay empty; filled fields must still be valid', () => {
    const empty = parseNodeForm({ type: NodeType.EVENT, title: '', contentMarkdown: '', fields: {} }, {}, { partial: true });
    expect(empty.ok).toBe(true);
    const bad = parseNodeForm(
      { type: NodeType.EVENT, title: '', contentMarkdown: '', fields: { priority: '9' } },
      {},
      { partial: true },
    );
    expect(bad.ok ? null : bad.errors).toEqual({ priority: 'outOfRange' });
    // a real node still requires them
    expect(parseNodeForm({ type: NodeType.EVENT, title: '', contentMarkdown: '', fields: {} }).ok).toBe(false);
  });
});

describe('autoFillNow', () => {
  const now = new Date(2026, 11, 11, 9, 5);
  it('an event starts now: start date and time filled, and reported for the highlight', () => {
    const r = autoFillNow(NodeType.EVENT, undefined, {}, now);
    expect(r.values).toMatchObject({ startDate: '2026-12-11', startTime: '09:05', endDate: '2026-12-11', endTime: '09:05' });
    expect(r.filled).toEqual(['startDate', 'startTime', 'endDate', 'endTime']);
  });
  it('never overwrites what the user typed; types without a start are untouched', () => {
    const r = autoFillNow(NodeType.EVENT, 'meeting', { startDate: '2027-01-02' }, now);
    expect(r.values.startDate).toBe('2027-01-02');
    expect(r.filled).toEqual(['startTime', 'endDate', 'endTime']);
    expect(autoFillNow(NodeType.TASK, undefined, {}, now).values.dueDate).toBe('2026-12-11');
  });
});

describe('plusMinutes (+15 min button)', () => {
  it('adds 15 minutes and rolls the paired date over midnight', () => {
    const r = plusMinutes(NodeType.EVENT, undefined, { startDate: '2026-12-11', startTime: '23:50' }, 'startTime', 15);
    expect(r).toMatchObject({ startDate: '2026-12-12', startTime: '00:05' });
  });
  it('an empty time starts from now', () => {
    const now = new Date(2026, 11, 11, 9, 5);
    expect(plusMinutes(NodeType.EVENT, undefined, {}, 'endTime', 15, now)).toMatchObject({ endDate: '2026-12-11', endTime: '09:20' });
  });
});
