import { describe, expect, it } from 'vitest';
import { canCheckItem, canComplete, parseTaskItems, pendingRequired, subtaskParent } from '../domain/model/TaskItems';

const items = parseTaskItems([
  { id: 'b', kind: 'bullet', text: 'Note to self', required: true, done: true },
  { id: 'c', kind: 'check', text: 'Buy soap', required: true, done: false },
  { id: 't', kind: 'task', text: 'Clean kitchen', required: true, done: false },
  { id: 's1', kind: 'subtask', text: 'Dishes', required: true, done: false, parentId: 't' },
  { id: 's2', kind: 'subtask', text: 'Floor', required: false, done: false, parentId: 't' },
  { id: 'x', kind: 'check', text: '   ' },
  'garbage',
]);

describe('task items (REQUISITOS-2026-12-12 #6)', () => {
  it('parses defensively: blanks dropped, bullets never done nor required', () => {
    expect(items.map((i) => i.id)).toEqual(['b', 'c', 't', 's1', 's2']);
    expect(items[0]).toMatchObject({ kind: 'bullet', done: false, required: false });
    expect(items[3].parentId).toBe('t');
  });

  it('strict mode blocks completion while a required item is pending; simple warns only', () => {
    expect(pendingRequired(items).map((i) => i.id)).toEqual(['c', 't', 's1']);
    expect(canComplete(items, 'strict')).toMatchObject({ ok: false });
    const simple = canComplete(items, 'simple');
    expect(simple.ok).toBe(true);
    expect(simple.pending.map((i) => i.text)).toEqual(['Buy soap', 'Clean kitchen', 'Dishes']);
    const allDone = items.map((i) => (i.required ? { ...i, done: true } : i));
    expect(canComplete(allDone, 'strict').ok).toBe(true);
  });

  it('a task item cannot be checked before its required subtasks (strict); optional ones do not block', () => {
    const task = items.find((i) => i.id === 't')!;
    expect(canCheckItem(items, task, 'strict')).toBe(false);
    expect(canCheckItem(items, task, 'simple')).toBe(true);
    const subtaskDone = items.map((i) => (i.id === 's1' ? { ...i, done: true } : i));
    expect(canCheckItem(subtaskDone, task, 'strict')).toBe(true);
  });

  it('a new subtask belongs to the nearest task above it', () => {
    expect(subtaskParent(items)).toBe('t');
    expect(subtaskParent(items.filter((i) => i.kind !== 'task'))).toBeUndefined();
  });
});
