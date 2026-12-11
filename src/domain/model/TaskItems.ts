/**
 * Optional items of a node (REQUISITOS-2026-12-12 #6), stored in `metadata.items`:
 * bullets (plain text), checks, tasks and subtasks (a subtask belongs to the task above it).
 * Checkable items can be marked REQUIRED; required items gate completion:
 *  - strict ("convencional"): the parent cannot be completed while a required item is pending,
 *    and a task item cannot be checked while its required subtasks are pending;
 *  - simple ("simplificado"): completion goes through, but the pending items are listed so the
 *    UI can warn about them.
 * Pure domain: no framework, no I/O.
 */
export type TaskItemKind = 'bullet' | 'check' | 'task' | 'subtask';
export const TASK_ITEM_KINDS: readonly TaskItemKind[] = ['bullet', 'check', 'task', 'subtask'];

export interface TaskItem {
  readonly id: string;
  readonly kind: TaskItemKind;
  readonly text: string;
  readonly done: boolean;
  readonly required: boolean;
  /** Subtasks only: the task item they belong to. */
  readonly parentId?: string;
}

export type CompletionMode = 'strict' | 'simple';

const isKind = (v: unknown): v is TaskItemKind => TASK_ITEM_KINDS.includes(v as TaskItemKind);

/** Reads items defensively (free JSON from any client); blank items are dropped. */
export function parseTaskItems(value: unknown): TaskItem[] {
  if (!Array.isArray(value)) return [];
  const items: TaskItem[] = [];
  for (const [n, raw] of value.entries()) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const text = typeof r.text === 'string' ? r.text.trim() : '';
    if (!text) continue;
    const kind = isKind(r.kind) ? r.kind : 'check';
    const checkable = kind !== 'bullet';
    items.push({
      id: typeof r.id === 'string' && r.id ? r.id : `item-${n}`,
      kind,
      text,
      done: checkable && r.done === true,
      required: checkable && r.required === true,
      ...(kind === 'subtask' && typeof r.parentId === 'string' ? { parentId: r.parentId } : {}),
    });
  }
  return items;
}

/** Required items not done yet (bullets never count). */
export function pendingRequired(items: readonly TaskItem[]): TaskItem[] {
  return items.filter((i) => i.kind !== 'bullet' && i.required && !i.done);
}

/** Whether the node holding these items may be completed, and what is still pending. */
export function canComplete(
  items: readonly TaskItem[],
  mode: CompletionMode,
): { readonly ok: boolean; readonly pending: TaskItem[] } {
  const pending = pendingRequired(items);
  return { ok: mode === 'simple' || pending.length === 0, pending };
}

/** Whether a task item may be checked: in strict mode, not before its required subtasks. */
export function canCheckItem(items: readonly TaskItem[], item: TaskItem, mode: CompletionMode): boolean {
  if (item.kind === 'bullet') return false;
  if (item.kind !== 'task' || mode === 'simple') return true;
  return !items.some((i) => i.kind === 'subtask' && i.parentId === item.id && i.required && !i.done);
}

/** The task a new subtask belongs to: the nearest task item above it (none = cannot add). */
export function subtaskParent(items: readonly TaskItem[]): string | undefined {
  for (let i = items.length - 1; i >= 0; i--) if (items[i].kind === 'task') return items[i].id;
  return undefined;
}
