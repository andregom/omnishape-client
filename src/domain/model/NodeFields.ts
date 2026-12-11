import { NodeType } from './NodeType';
import { parseTaskItems } from './TaskItems';

/**
 * Per-type fields of a node. The contract keeps `type` as a closed enum and `metadata` as
 * free-form JSON (contracts/openapi-sync-v1.yaml, central_nodes.metadata JSONB), so the
 * type-specific shape lives here, in the pure domain: no contract or SQL change needed.
 *
 * Form values are always strings (what inputs hold); `parseNodeForm` turns them into
 * typed metadata and `toFormValues` does the reverse. Unknown metadata keys (written by
 * other clients or future versions) are preserved on save.
 */
export type FieldKind = 'text' | 'number' | 'date' | 'time' | 'url' | 'tags' | 'list' | 'items';

/** One line of a `list` field (a shopping list, the steps to finish a task). */
export interface ChecklistItem {
  readonly id: string;
  readonly text: string;
  readonly done: boolean;
}

export interface FieldSpec {
  readonly key: string;
  readonly kind: FieldKind;
  readonly required?: boolean;
  readonly min?: number;
  readonly max?: number;
  /** Rendered side by side with the next half-width field (date + time pairs). */
  readonly half?: boolean;
  /** Pre-filled with the current date/time when the node is created (start of an event). */
  readonly autoNow?: boolean;
}

const PRIORITY: FieldSpec = { key: 'priority', kind: 'number', min: 1, max: 5 };
const TAGS: FieldSpec = { key: 'tags', kind: 'tags' };
/** Optional bullets/checks/tasks/subtasks (TaskItems.ts); kept when a task becomes completed. */
const ITEMS: FieldSpec = { key: 'items', kind: 'items' };

export const NODE_TYPE_FIELDS: Readonly<Record<NodeType, readonly FieldSpec[]>> = {
  [NodeType.TASK]: [{ key: 'dueDate', kind: 'date' }, PRIORITY, ITEMS],
  [NodeType.COMPLETED]: [{ key: 'completedAt', kind: 'date' }, PRIORITY, ITEMS],
  // Floating wall-clock values (like calendar apps): "10:00" stays 10:00 on every device.
  // Only the start date is required; times are optional; an end time without an end
  // date ends on the start date.
  [NodeType.EVENT]: [
    { key: 'startDate', kind: 'date', required: true, half: true, autoNow: true },
    { key: 'startTime', kind: 'time', half: true, autoNow: true },
    { key: 'endDate', kind: 'date', half: true },
    { key: 'endTime', kind: 'time', half: true },
    { key: 'location', kind: 'text' },
    PRIORITY,
  ],
  [NodeType.NOTE]: [TAGS],
  [NodeType.KNOWLEDGE]: [{ key: 'sourceUrl', kind: 'url' }, TAGS],
  [NodeType.DOCUMENT]: [{ key: 'url', kind: 'url' }, TAGS],
  [NodeType.SPACE]: [],
};

/**
 * Polymorphism, second level (ADR-004 D4): `type` is the node's behaviour (closed, in the
 * contract); `metadata.kind` is an open subtype that adds its own fields on top of the type's.
 * New kinds need no contract change. The first kind of each type is the default (also what a
 * node without `metadata.kind` is). A kind this version does not know (written by a newer
 * client) keeps its value and falls back to the type's fields.
 */
export interface KindSpec {
  readonly kind: string;
  readonly fields: readonly FieldSpec[];
}

const AUTHORS: FieldSpec = { key: 'authors', kind: 'tags' };
const YEAR: FieldSpec = { key: 'year', kind: 'number', min: 1, max: 9999, half: true };
const VENUE: FieldSpec = { key: 'venue', kind: 'text', half: true };
const DOI: FieldSpec = { key: 'doi', kind: 'text' };
const PARTICIPANTS: FieldSpec = { key: 'participants', kind: 'tags' };
const CHECKLIST: FieldSpec = { key: 'checklist', kind: 'list' };

export const NODE_KINDS: Readonly<Record<NodeType, readonly KindSpec[]>> = {
  [NodeType.TASK]: [
    { kind: 'todo', fields: [] },
    // what it takes to finish the task, inline (heavier steps are child nodes: ADR-004 D5)
    { kind: 'checklist', fields: [CHECKLIST] },
  ],
  [NodeType.COMPLETED]: [{ kind: 'done', fields: [] }],
  [NodeType.EVENT]: [
    { kind: 'appointment', fields: [] },
    { kind: 'meeting', fields: [PARTICIPANTS] },
    { kind: 'class', fields: [PARTICIPANTS] },
  ],
  [NodeType.KNOWLEDGE]: [
    { kind: 'general', fields: [] },
    { kind: 'book', fields: [AUTHORS, YEAR, { key: 'isbn', kind: 'text', half: true }] },
    { kind: 'article', fields: [AUTHORS, YEAR, VENUE] },
    { kind: 'academic.article', fields: [AUTHORS, YEAR, VENUE, DOI] },
    { kind: 'academic.survey', fields: [AUTHORS, YEAR, { key: 'sampleSize', kind: 'number', min: 1, half: true }, DOI] },
    {
      kind: 'academic.systematicReview',
      fields: [AUTHORS, YEAR, { key: 'studiesIncluded', kind: 'number', min: 0, half: true }, DOI],
    },
    { kind: 'person', fields: [] },
  ],
  [NodeType.NOTE]: [
    { kind: 'text', fields: [] },
    { kind: 'quote', fields: [{ key: 'quoteSource', kind: 'text' }, AUTHORS] },
    { kind: 'handwriting', fields: [] },
    { kind: 'image', fields: [] },
  ],
  [NodeType.DOCUMENT]: [
    { kind: 'link', fields: [] },
    { kind: 'file', fields: [] },
  ],
  [NodeType.SPACE]: [
    { kind: 'area', fields: [] },
    { kind: 'project', fields: [{ key: 'dueDate', kind: 'date' }] },
    // a recurring routine ("Faxina") whose content is its lists and tasks
    { kind: 'program', fields: [] },
  ],
};

export function defaultKind(type: NodeType): string {
  return NODE_KINDS[type][0].kind;
}

/** The node's kind: `metadata.kind` when set (even one this version does not know), else the default. */
export function kindOf(type: NodeType, metadata: Readonly<Record<string, unknown>>): string {
  return typeof metadata.kind === 'string' && metadata.kind ? metadata.kind : defaultKind(type);
}

export function isKnownKind(type: NodeType, kind: string): boolean {
  return NODE_KINDS[type].some((k) => k.kind === kind);
}

/** Fields shown for a type + kind: the type's own, then the kind's (unknown kind: type only). */
export function fieldsFor(type: NodeType, kind?: string): readonly FieldSpec[] {
  const spec = NODE_KINDS[type].find((k) => k.kind === (kind ?? defaultKind(type)));
  if (!spec) return NODE_TYPE_FIELDS[type];
  const own = new Set(NODE_TYPE_FIELDS[type].map((f) => f.key));
  return [...NODE_TYPE_FIELDS[type], ...spec.fields.filter((f) => !own.has(f.key))];
}

/**
 * Every metadata key owned by some type or kind (and `kind` itself): dropped when the node
 * switches to a type/kind without it. Keys nobody owns (e.g. a space's `presets`) are kept.
 */
const SCHEMA_KEYS: ReadonlySet<string> = new Set([
  'kind',
  ...Object.values(NODE_TYPE_FIELDS).flatMap((fields) => fields.map((f) => f.key)),
  ...Object.values(NODE_KINDS).flatMap((kinds) => kinds.flatMap((k) => k.fields.map((f) => f.key))),
]);

/** Done / total of a checklist value (anything malformed counts as empty). */
export function checklistProgress(value: unknown): { done: number; total: number } {
  const items = parseChecklist(value);
  return { done: items.filter((i) => i.done).length, total: items.length };
}

function parseChecklist(value: unknown): ChecklistItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((i): i is Record<string, unknown> => !!i && typeof i === 'object')
    .map((i, n) => ({
      id: typeof i.id === 'string' && i.id ? i.id : `item-${n}`,
      text: typeof i.text === 'string' ? i.text.trim() : '',
      done: i.done === true,
    }))
    .filter((i) => i.text);
}

export type FieldError = 'required' | 'outOfRange' | 'notANumber' | 'invalidUrl' | 'invalidDate' | 'invalidTime' | 'endBeforeStart';

export interface NodeFormInput {
  readonly type: NodeType;
  /** Subtype (NODE_KINDS); omitted = the type's default kind. */
  readonly kind?: string;
  readonly title: string;
  readonly contentMarkdown: string;
  /** Raw input values keyed by FieldSpec.key. */
  readonly fields: Readonly<Record<string, string>>;
}

export interface NodeChanges {
  readonly type: NodeType;
  readonly title: string;
  readonly contentMarkdown: string;
  readonly metadata: Record<string, unknown>;
}

export type ParseResult =
  | { readonly ok: true; readonly value: NodeChanges }
  | { readonly ok: false; readonly errors: Readonly<Record<string, FieldError>> };

const pad = (n: number) => String(n).padStart(2, '0');

/** Today as `YYYY-MM-DD` in local time (the "Today" button of date fields). */
export function todayInput(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Current time as `HH:mm` in local time (the "Now" button of time fields). */
export function nowTimeInput(now: Date = new Date()): string {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function isValidUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function toFormValue(spec: FieldSpec, value: unknown): string {
  if (value === undefined || value === null) return '';
  if (spec.kind === 'tags') return Array.isArray(value) ? value.join(', ') : String(value);
  // list editors hold their items as JSON in the (string-only) form state
  if (spec.kind === 'list') return JSON.stringify(parseChecklist(value));
  if (spec.kind === 'items') return JSON.stringify(parseTaskItems(value));
  return String(value);
}

export function toFormValues(
  type: NodeType,
  metadata: Readonly<Record<string, unknown>>,
  kind: string = kindOf(type, metadata),
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const spec of fieldsFor(type, kind)) values[spec.key] = toFormValue(spec, metadata[spec.key]);
  return values;
}

/** Parses one field; `undefined` value = left empty (key omitted from metadata). */
function parseField(spec: FieldSpec, raw: string, partial = false): { value?: unknown; error?: FieldError } {
  const text = raw.trim();
  if (!text) return spec.required && !partial ? { error: 'required' } : {};
  switch (spec.kind) {
    case 'number': {
      const n = Number(text);
      if (!Number.isFinite(n)) return { error: 'notANumber' };
      if ((spec.min !== undefined && n < spec.min) || (spec.max !== undefined && n > spec.max)) {
        return { error: 'outOfRange' };
      }
      return { value: n };
    }
    case 'date':
      return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text))
        ? { value: text }
        : { error: 'invalidDate' };
    case 'time':
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? { value: text } : { error: 'invalidTime' };
    case 'url':
      return isValidUrl(text) ? { value: text } : { error: 'invalidUrl' };
    case 'tags': {
      const tags = [...new Set(text.split(',').map((t) => t.trim()).filter(Boolean))];
      return tags.length ? { value: tags } : {};
    }
    case 'items': {
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return {};
      }
      const items = parseTaskItems(raw);
      return items.length ? { value: items } : {};
    }
    case 'list': {
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return {};
      }
      const items = parseChecklist(raw);
      return items.length ? { value: items } : spec.required && !partial ? { error: 'required' } : {};
    }
    default:
      return { value: text };
  }
}

/**
 * Validates the form and builds the node's new type/title/content/metadata.
 * `previous` metadata keeps keys no type owns (forward compatibility).
 */
export function parseNodeForm(
  input: NodeFormInput,
  previous: Readonly<Record<string, unknown>> = {},
  /**
   * Partial = a template (a space preset): required fields may stay empty, to be filled when
   * the preset is used; what IS filled must still be valid.
   */
  options: { partial?: boolean } = {},
): ParseResult {
  const partial = options.partial === true;
  const errors: Record<string, FieldError> = {};
  const title = input.title.trim();
  if (!title && !partial) errors.title = 'required';

  const metadata: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(previous)) {
    if (!SCHEMA_KEYS.has(key)) metadata[key] = value;
  }
  const kind = input.kind ?? defaultKind(input.type);
  // the default kind is implicit: nodes created before kinds existed look the same
  if (kind !== defaultKind(input.type)) metadata.kind = kind;
  for (const spec of fieldsFor(input.type, kind)) {
    const { value, error } = parseField(spec, input.fields[spec.key] ?? '', partial);
    if (error) errors[spec.key] = error;
    else if (value !== undefined) metadata[spec.key] = value;
  }

  const hasEnd = metadata.endDate !== undefined || metadata.endTime !== undefined;
  if (input.type === NodeType.EVENT && hasEnd && metadata.startDate !== undefined && Object.keys(errors).length === 0) {
    const startDate = metadata.startDate as string;
    const endDate = (metadata.endDate as string | undefined) ?? startDate;
    // ISO-shaped strings compare chronologically; a missing start time is the start of the
    // day and a missing end time the end of it, so date-only events never conflict.
    const start = `${startDate}T${(metadata.startTime as string | undefined) ?? '00:00'}`;
    const end = `${endDate}T${(metadata.endTime as string | undefined) ?? '23:59'}`;
    if (end < start) errors[endDate === startDate ? 'endTime' : 'endDate'] = 'endBeforeStart';
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { type: input.type, title, contentMarkdown: input.contentMarkdown.trim(), metadata },
  };
}

/**
 * Fills the empty date/time fields of a type/kind with the current date/time (a new node
 * starts "now" unless the user says otherwise). Returns the new values and which keys were
 * filled, so the UI can highlight them; fields the user already typed are never touched.
 */
export function autoFillNow(
  type: NodeType,
  kind: string | undefined,
  values: Readonly<Record<string, string>>,
  now: Date = new Date(),
): { values: Record<string, string>; filled: string[] } {
  const next = { ...values };
  const filled: string[] = [];
  for (const spec of fieldsFor(type, kind)) {
    // every date/time field starts at the moment of creation (user request 2026-12-11)
    if ((spec.kind !== 'date' && spec.kind !== 'time') || (next[spec.key] ?? '').trim()) continue;
    if (spec.kind === 'date') next[spec.key] = todayInput(now);
    else if (spec.kind === 'time') next[spec.key] = nowTimeInput(now);
    else continue;
    filled.push(spec.key);
  }
  return { values: next, filled };
}

/**
 * "+15 min" on a time field: adds `minutes` to it (empty = now), rolling its paired date
 * (`startTime` -> `startDate`) over midnight when the type has that date field.
 */
export function plusMinutes(
  type: NodeType,
  kind: string | undefined,
  values: Readonly<Record<string, string>>,
  timeKey: string,
  minutes: number,
  now: Date = new Date(),
): Record<string, string> {
  const dateKey = timeKey.replace(/Time$/, 'Date');
  const hasDate = dateKey !== timeKey && fieldsFor(type, kind).some((f) => f.key === dateKey);
  const date = (hasDate && values[dateKey]?.trim()) || todayInput(now);
  const time = values[timeKey]?.trim() || nowTimeInput(now);
  const at = new Date(`${date}T${time}:00`);
  if (Number.isNaN(at.getTime())) return { ...values };
  at.setMinutes(at.getMinutes() + minutes);
  const next = { ...values, [timeKey]: nowTimeInput(at) };
  if (hasDate) next[dateKey] = todayInput(at);
  return next;
}
