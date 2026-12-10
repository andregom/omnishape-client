import { NodeType } from './NodeType';

/**
 * Per-type fields of a node. The contract keeps `type` as a closed enum and `metadata` as
 * free-form JSON (contracts/openapi-sync-v1.yaml, central_nodes.metadata JSONB), so the
 * type-specific shape lives here, in the pure domain: no contract or SQL change needed.
 *
 * Form values are always strings (what inputs hold); `parseNodeForm` turns them into
 * typed metadata and `toFormValues` does the reverse. Unknown metadata keys (written by
 * other clients or future versions) are preserved on save.
 */
export type FieldKind = 'text' | 'number' | 'date' | 'time' | 'url' | 'tags';

export interface FieldSpec {
  readonly key: string;
  readonly kind: FieldKind;
  readonly required?: boolean;
  readonly min?: number;
  readonly max?: number;
  /** Rendered side by side with the next half-width field (date + time pairs). */
  readonly half?: boolean;
}

const PRIORITY: FieldSpec = { key: 'priority', kind: 'number', min: 1, max: 5 };
const TAGS: FieldSpec = { key: 'tags', kind: 'tags' };

export const NODE_TYPE_FIELDS: Readonly<Record<NodeType, readonly FieldSpec[]>> = {
  [NodeType.TASK]: [{ key: 'dueDate', kind: 'date' }, PRIORITY],
  [NodeType.COMPLETED]: [{ key: 'completedAt', kind: 'date' }, PRIORITY],
  // Floating wall-clock values (like calendar apps): "10:00" stays 10:00 on every device.
  // Only the start date is required; times are optional; an end time without an end
  // date ends on the start date.
  [NodeType.EVENT]: [
    { key: 'startDate', kind: 'date', required: true, half: true },
    { key: 'startTime', kind: 'time', half: true },
    { key: 'endDate', kind: 'date', half: true },
    { key: 'endTime', kind: 'time', half: true },
    { key: 'location', kind: 'text' },
    PRIORITY,
  ],
  [NodeType.NOTE]: [TAGS],
  [NodeType.KNOWLEDGE]: [{ key: 'sourceUrl', kind: 'url' }, TAGS],
  [NodeType.DOCUMENT]: [{ key: 'url', kind: 'url' }, TAGS],
};

/** Every metadata key owned by some type: dropped when the node switches to a type without it. */
const SCHEMA_KEYS: ReadonlySet<string> = new Set(
  Object.values(NODE_TYPE_FIELDS).flatMap((fields) => fields.map((f) => f.key)),
);

export type FieldError = 'required' | 'outOfRange' | 'notANumber' | 'invalidUrl' | 'invalidDate' | 'invalidTime' | 'endBeforeStart';

export interface NodeFormInput {
  readonly type: NodeType;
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
  return String(value);
}

export function toFormValues(type: NodeType, metadata: Readonly<Record<string, unknown>>): Record<string, string> {
  const values: Record<string, string> = {};
  for (const spec of NODE_TYPE_FIELDS[type]) values[spec.key] = toFormValue(spec, metadata[spec.key]);
  return values;
}

/** Parses one field; `undefined` value = left empty (key omitted from metadata). */
function parseField(spec: FieldSpec, raw: string): { value?: unknown; error?: FieldError } {
  const text = raw.trim();
  if (!text) return spec.required ? { error: 'required' } : {};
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
): ParseResult {
  const errors: Record<string, FieldError> = {};
  const title = input.title.trim();
  if (!title) errors.title = 'required';

  const metadata: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(previous)) {
    if (!SCHEMA_KEYS.has(key)) metadata[key] = value;
  }
  for (const spec of NODE_TYPE_FIELDS[input.type]) {
    const { value, error } = parseField(spec, input.fields[spec.key] ?? '');
    if (error) errors[spec.key] = error;
    else if (value !== undefined) metadata[spec.key] = value;
  }

  const hasEnd = metadata.endDate !== undefined || metadata.endTime !== undefined;
  if (input.type === NodeType.EVENT && hasEnd && Object.keys(errors).length === 0) {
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
