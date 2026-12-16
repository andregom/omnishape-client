import { memo, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { GraphNode } from '../../domain/model/GraphNode';
import {
  autoFillNow,
  ChecklistItem,
  defaultKind,
  FieldError,
  FieldSpec,
  fieldsFor,
  isKnownKind,
  kindOf,
  NODE_KINDS,
  nowTimeInput,
  parseNodeForm,
  plusMinutes,
  todayInput,
  toFormValues,
} from '../../domain/model/NodeFields';
import { NodeType } from '../../domain/model/NodeType';
import { RelationType } from '../../domain/model/RelationType';
import {
  canCheckItem,
  canComplete,
  parseTaskItems,
  subtaskParent,
  TASK_ITEM_KINDS,
  TaskItem,
  TaskItemKind,
} from '../../domain/model/TaskItems';
import { canChangeType, childCount, descendantsOf, effectivePresets, isDefaultSpace, isSpace, presetsOf, SpacePreset } from '../../domain/model/Space';
import { autoIconOf, ICON_TYPE, iconChoices, NODE_ICON_PATHS, TYPE_COLORS } from '../nodeIcons';
import { CreateDraft, useGraphStore } from '../store/graphStore';
import { NO_SHEET, nextSheetMemory, sheetStateOf } from '../panel/sheetState';
import { CardCarousel, type CarouselItem } from './CardCarousel';
import { HOME_PANEL, panelsFor, type ContentPanelId } from '../panel/contentPanels';
import { PANEL_VIEWS } from './contentPanelViews';

/** Same palette as the 3D icons (GraphCanvas TYPE_COLORS). */
const TYPE_DOT: Record<NodeType, string> = {
  [NodeType.TASK]: 'bg-[#4f8ef7]',
  [NodeType.COMPLETED]: 'bg-[#3fbf6f]',
  [NodeType.EVENT]: 'bg-[#f7b24f]',
  [NodeType.KNOWLEDGE]: 'bg-[#b06ff7]',
  [NodeType.NOTE]: 'bg-[#f7e15d]',
  [NodeType.DOCUMENT]: 'bg-[#6fd7f7]',
  [NodeType.SPACE]: 'bg-[#5eead4]',
};

const INPUT_TYPE: Record<FieldSpec['kind'], string> = {
  text: 'text',
  number: 'number',
  date: 'date',
  time: 'time',
  url: 'url',
  tags: 'text',
  list: 'text',
  items: 'text',
};

const ITEM_MARK: Record<TaskItemKind, string> = { bullet: '•', check: '☐', task: '▣', subtask: '↳' };

/**
 * Optional items of a task (REQUISITOS-2026-12-12 #6): bullets, checks, tasks and subtasks,
 * each checkable one with a "required" toggle. In strict mode a task item cannot be checked
 * before its required subtasks. Items travel as JSON in the string-only form state.
 */
function ItemsEditor({ id, value, onChange }: { id: string; value: string; onChange(value: string): void }) {
  const { t } = useTranslation();
  const mode = useGraphStore((s) => s.completionMode);
  const setMode = useGraphStore((s) => s.setCompletionMode);
  const [draft, setDraft] = useState('');
  const [kind, setKind] = useState<TaskItemKind>('check');
  const items = useMemo<TaskItem[]>(() => {
    try {
      return parseTaskItems(JSON.parse(value || '[]'));
    } catch {
      return [];
    }
  }, [value]);
  const save = (next: TaskItem[]) => onChange(JSON.stringify(next));
  const update = (itemId: string, change: Partial<TaskItem>) =>
    save(items.map((i) => (i.id === itemId ? { ...i, ...change } : i)));
  const parentForSubtask = subtaskParent(items);
  const add = () => {
    const text = draft.trim();
    if (!text || (kind === 'subtask' && !parentForSubtask)) return;
    const item: TaskItem = {
      id: crypto.randomUUID(),
      kind,
      text,
      done: false,
      required: false,
      ...(kind === 'subtask' ? { parentId: parentForSubtask } : {}),
    };
    save([...items, item]);
    setDraft('');
  };
  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center justify-end gap-1.5 text-[11px] text-slate-500">
        {t('items.mode')}
        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as 'strict' | 'simple')}
          className="rounded border border-slate-700 bg-slate-950/70 px-1 py-0.5 text-[11px] text-slate-200"
        >
          <option value="strict">{t('items.strict')}</option>
          <option value="simple">{t('items.simple')}</option>
        </select>
      </label>
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const checkable = item.kind !== 'bullet';
          const blocked = checkable && !item.done && !canCheckItem(items, item, mode);
          return (
            <li key={item.id} className={`flex items-center gap-1.5 ${item.kind === 'subtask' ? 'pl-5' : ''}`}>
              <span aria-hidden className="w-3 shrink-0 text-center text-[11px] text-slate-500">
                {ITEM_MARK[item.kind]}
              </span>
              {checkable && (
                <input
                  type="checkbox"
                  checked={item.done}
                  disabled={blocked}
                  title={blocked ? t('items.subtasksFirst') : undefined}
                  aria-label={item.text}
                  onChange={() => update(item.id, { done: !item.done })}
                  className="h-3.5 w-3.5 shrink-0 accent-sky-500 disabled:opacity-40"
                />
              )}
              <input
                value={item.text}
                aria-label={t('items.text')}
                onChange={(e) => update(item.id, { text: e.target.value })}
                className={`${inputClass} py-1 ${item.done ? 'text-slate-500 line-through' : ''}`}
              />
              {checkable && (
                <button
                  type="button"
                  aria-pressed={item.required}
                  aria-label={t('items.required', { item: item.text })}
                  title={t('items.requiredHint')}
                  onClick={() => update(item.id, { required: !item.required })}
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${
                    item.required ? 'bg-amber-500/20 text-amber-300' : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {t('items.requiredShort')}
                </button>
              )}
              <button
                type="button"
                onClick={() => save(items.filter((i) => i.id !== item.id && i.parentId !== item.id))}
                aria-label={t('items.remove', { item: item.text })}
                className="shrink-0 rounded px-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
              >
                ✕
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center gap-1.5">
        <select
          aria-label={t('items.kind')}
          value={kind}
          onChange={(e) => setKind(e.target.value as TaskItemKind)}
          className={`${inputClass} max-w-[7rem] shrink-0`}
        >
          {TASK_ITEM_KINDS.map((k) => (
            <option key={k} value={k} disabled={k === 'subtask' && !parentForSubtask}>
              {t(`items.kinds.${k}`)}
            </option>
          ))}
        </select>
        <input
          id={id}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          placeholder={t('items.placeholder')}
          className={inputClass}
          autoComplete="off"
        />
        <button
          type="button"
          onClick={add}
          className="shrink-0 rounded px-2 py-1 text-[11px] text-sky-400 hover:bg-sky-500/10 hover:text-sky-300"
        >
          {t('checklist.add')}
        </button>
      </div>
    </div>
  );
}

/** Translation key of a kind: dots in kind names ("academic.survey") nest in the locale files. */
const kindLabelKey = (kind: string) => `kind.${kind}`;

/**
 * Editor of a `list` field (shopping list, steps to finish a task). The form keeps every
 * value as a string, so the items travel as JSON (NodeFields parses and validates them).
 */
function ChecklistEditor({ id, value, onChange }: { id: string; value: string; onChange(value: string): void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const items = useMemo<ChecklistItem[]>(() => {
    try {
      const parsed: unknown = JSON.parse(value || '[]');
      return Array.isArray(parsed) ? (parsed as ChecklistItem[]) : [];
    } catch {
      return [];
    }
  }, [value]);
  const save = (next: ChecklistItem[]) => onChange(JSON.stringify(next));
  const add = () => {
    const text = draft.trim();
    if (!text) return;
    save([...items, { id: crypto.randomUUID(), text, done: false }]);
    setDraft('');
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // Enter adds the item instead of submitting the whole form
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  };
  const done = items.filter((i) => i.done).length;

  return (
    <div className="flex flex-col gap-1">
      {items.length > 0 && (
        <span className="text-[11px] text-slate-500">{t('checklist.progress', { done, total: items.length })}</span>
      )}
      <ul className="flex flex-col gap-1">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={item.done}
              aria-label={item.text}
              onChange={() => save(items.map((i) => (i.id === item.id ? { ...i, done: !i.done } : i)))}
              className="h-3.5 w-3.5 shrink-0 accent-sky-500"
            />
            <input
              value={item.text}
              aria-label={t('checklist.itemText')}
              onChange={(e) => save(items.map((i) => (i.id === item.id ? { ...i, text: e.target.value } : i)))}
              className={`${inputClass} py-1 ${item.done ? 'text-slate-500 line-through' : ''}`}
            />
            <button
              type="button"
              onClick={() => save(items.filter((i) => i.id !== item.id))}
              aria-label={t('checklist.remove', { item: item.text })}
              className="shrink-0 rounded px-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-2">
        <input
          id={id}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t('checklist.placeholder')}
          className={inputClass}
          autoComplete="off"
        />
        <button
          type="button"
          onClick={add}
          className="shrink-0 rounded px-2 py-1 text-[11px] text-sky-400 hover:bg-sky-500/10 hover:text-sky-300"
        >
          {t('checklist.add')}
        </button>
      </div>
    </div>
  );
}

const inputClass =
  'w-full rounded-md border border-slate-700 bg-slate-950/70 px-2 py-1.5 text-xs text-slate-100 ' +
  'placeholder:text-slate-600 focus:border-sky-500 focus:outline-none disabled:opacity-40 ' +
  'aria-[invalid=true]:border-red-500/80';

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="shrink-0 text-[11px] uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className={`min-w-0 truncate text-right text-xs text-slate-200 ${mono ? 'font-mono' : ''}`} title={value}>
        {value}
      </dd>
    </div>
  );
}

/** Opens the native calendar/clock on click instead of making users aim at the tiny icon. */
function openPicker(e: MouseEvent<HTMLInputElement>) {
  try {
    e.currentTarget.showPicker?.();
  } catch {
    // unsupported or not a user gesture: the native control still works
  }
}

function Field({
  id,
  label,
  error,
  action,
  className = '',
  children,
}: {
  id: string;
  label: string;
  error?: string;
  /** Optional quick-fill control shown at the right of the label ("Today", "Now"). */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="truncate text-[11px] uppercase tracking-wide text-slate-500">
          {label}
        </label>
        {action}
      </div>
      {children}
      {error && (
        <span id={`${id}-error`} className="text-[11px] text-red-400">
          {error}
        </span>
      )}
    </div>
  );
}

/** Read-only internals: the old metadata proof of concept, kept for developers. */
function DeveloperDetails({ node }: { node: GraphNode }) {
  const { t, i18n } = useTranslation();
  const metadataJson = useMemo(() => JSON.stringify(node.metadata, null, 2), [node.metadata]);
  return (
    <details className="mt-4 rounded-md border border-slate-800/80 px-2 py-1">
      <summary className="cursor-pointer select-none text-[11px] uppercase tracking-wide text-slate-500">
        {t('detail.developer')}
      </summary>
      <dl className="mt-1 divide-y divide-slate-800/60">
        <Row label={t('detail.id')} value={node.id} mono />
        <Row
          label={t('detail.position')}
          value={`${node.posX.toFixed(2)}, ${node.posY.toFixed(2)}, ${node.posZ.toFixed(2)}`}
          mono
        />
        <Row label={t('detail.version')} value={String(node.version)} mono />
        {node.updatedAt && (
          <Row label={t('detail.updatedAt')} value={new Date(node.updatedAt).toLocaleString(i18n.language)} />
        )}
      </dl>
      <h3 className="mb-1 mt-2 text-[11px] uppercase tracking-wide text-slate-500">{t('detail.metadata')}</h3>
      <pre className="mb-1 max-h-60 overflow-auto rounded-md border border-slate-800 bg-slate-950/70 p-2 text-[11px] leading-relaxed text-slate-300">
        {metadataJson}
      </pre>
    </details>
  );
}

/**
 * Create/edit form. Mounted with `key` = node id (or "new"/preset), so switching selection
 * resets local state without effects. Field values are kept per key across type and kind
 * switches: going TASK → EVENT → TASK does not lose what was typed.
 */
/**
 * Icon of the node (customisable, but seamless): "Auto" first, showing what the scope would pick
 * (preset, subtype); then the suggestions of the space that holds it; then every other icon of
 * the type. Only the type's own icons, so the card colour never changes.
 */
function IconPicker({
  type,
  value,
  auto,
  scopeId,
  onChange,
}: {
  type: NodeType;
  value: string | null;
  auto: string | undefined;
  scopeId: string | null;
  onChange(icon: string | null): void;
}) {
  const { t } = useTranslation();
  const nodes = useGraphStore((s) => s.nodes);
  const choices = useMemo(() => {
    const suggested = effectivePresets(nodes, scopeId)
      .filter((p) => p.type === type)
      .map((p) => (typeof p.defaults?.icon === 'string' ? p.defaults.icon : p.id));
    return iconChoices(type, suggested);
  }, [nodes, scopeId, type]);
  const colour = TYPE_COLORS[type] ?? '#c7d2e5';
  const chip = (selected: boolean) =>
    `flex h-8 min-w-8 items-center justify-center rounded-lg border transition-colors has-[:focus-visible]:ring-1 has-[:focus-visible]:ring-sky-500 ${
      selected ? 'border-sky-500/80 bg-sky-500/15' : 'border-slate-800 hover:border-slate-600'
    }`;
  return (
    <fieldset>
      <legend className="mb-1.5 text-[11px] uppercase tracking-wide text-slate-500">{t('detail.icon')}</legend>
      <div className="flex flex-wrap gap-1">
        <label className={`${chip(value === null)} cursor-pointer gap-1 px-1.5`}>
          <input
            type="radio"
            name="node-icon"
            checked={value === null}
            onChange={() => onChange(null)}
            aria-label={t('detail.iconAuto')}
            className="sr-only"
          />
          <span className="text-[10px] text-slate-400">{t('detail.iconAuto')}</span>
          {auto && <NodeIconSvg path={NODE_ICON_PATHS[auto]} colour={colour} dim />}
        </label>
        {choices.map((key) => (
          <label key={key} className={`${chip(value === key)} cursor-pointer`} title={key}>
            <input
              type="radio"
              name="node-icon"
              value={key}
              checked={value === key}
              onChange={() => onChange(key)}
              aria-label={t('detail.iconNamed', { icon: key })}
              className="sr-only"
            />
            <NodeIconSvg path={NODE_ICON_PATHS[key]} colour={colour} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function NodeIconSvg({ path, colour, dim }: { path: string | undefined; colour: string; dim?: boolean }) {
  if (!path) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke={colour}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={dim ? 0.6 : 1}
      aria-hidden
    >
      <path d={path} />
    </svg>
  );
}

function NodeForm({ node, draft }: { node: GraphNode | null; draft: CreateDraft | null }) {
  const { t } = useTranslation();
  const createNode = useGraphStore((s) => s.createNode);
  const updateNode = useGraphStore((s) => s.updateNode);
  const closePanel = useGraphStore((s) => s.closePanel);

  const [type, setType] = useState<NodeType | null>(node?.type ?? draft?.type ?? null);
  const [kind, setKind] = useState<string | null>(() =>
    node ? kindOf(node.type, node.metadata) : draft ? (draft.kind ?? defaultKind(draft.type)) : null,
  );
  const [title, setTitle] = useState(node?.title ?? draft?.title ?? '');
  /** Icon chosen by the user; null = automatic (from the preset / subtype / scope). */
  const [icon, setIcon] = useState<string | null>(() => {
    const own = node?.metadata.icon;
    return node && typeof own === 'string' && ICON_TYPE[own] === node.type ? own : null;
  });
  const [content, setContent] = useState(node?.contentMarkdown ?? '');
  // a new node from a preset starts "now" too (event start), highlighted like a type pick
  const [initial] = useState(() => {
    if (node) return { values: toFormValues(node.type, node.metadata), filled: [] as string[] };
    if (!draft) return { values: {}, filled: [] as string[] };
    const kindOfDraft = draft.kind ?? defaultKind(draft.type);
    return autoFillNow(draft.type, kindOfDraft, toFormValues(draft.type, draft.metadata, kindOfDraft));
  });
  const [fields, setFields] = useState<Record<string, string>>(initial.values);
  /** Fields the app just filled for the user: they glow for 0.75 s (index.css .autofill-flash). */
  const [flash, setFlash] = useState<ReadonlySet<string>>(() => new Set(initial.filled));
  useEffect(() => {
    if (!flash.size) return;
    const timer = setTimeout(() => setFlash(new Set()), 750);
    return () => clearTimeout(timer);
  }, [flash]);
  const nodes = useGraphStore((s) => s.nodes);
  const currentSpaceId = useGraphStore((s) => s.currentSpaceId);
  // a space with content keeps its type (ADR-005 L4): its children would be orphaned
  const typeLocked = node ? !canChangeType(nodes, node) : false;
  // kinds offered for the chosen type, plus an unknown kind written by a newer client (kept as is)
  const kinds = useMemo(() => {
    if (!type) return [];
    const known = NODE_KINDS[type].map((k) => k.kind);
    return kind && !isKnownKind(type, kind) ? [...known, kind] : known;
  }, [type, kind]);
  const [errors, setErrors] = useState<Readonly<Record<string, FieldError>>>({});
  const completionMode = useGraphStore((s) => s.completionMode);
  /** Completing with required items pending: blocked (strict) or a warning to confirm (simple). */
  const [completionIssue, setCompletionIssue] = useState<{ blocked: boolean; pending: string[] } | null>(null);
  // a ref, not state: "Complete anyway" sets it and submits in the same click
  const confirmedPending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const errorText = (key: string) => (errors[key] ? t(`fieldError.${errors[key]}`) : undefined);
  const touch = () => setSaved(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!type || saving) return;
    // completing a task: required items gate it (strict) or are listed in a warning (simple)
    if (node && node.type !== NodeType.COMPLETED && type === NodeType.COMPLETED) {
      let raw: unknown = [];
      try {
        raw = JSON.parse(fields.items || '[]');
      } catch {
        raw = [];
      }
      const { ok, pending } = canComplete(parseTaskItems(raw), completionMode);
      if (!ok) {
        setCompletionIssue({ blocked: true, pending: pending.map((i) => i.text) });
        return;
      }
      if (pending.length && !confirmedPending.current) {
        setCompletionIssue({ blocked: false, pending: pending.map((i) => i.text) });
        return;
      }
    }
    const base = node?.metadata ?? draft?.metadata;
    const result = parseNodeForm({ type, kind: kind ?? undefined, title, contentMarkdown: content, fields }, base);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    const metadata: Record<string, unknown> = { ...result.value.metadata };
    if (icon) metadata.icon = icon;
    else if (node) delete metadata.icon; // "Auto" on an existing node: the scope decides again

    const changes = { ...result.value, metadata };
    setSaving(true);
    try {
      if (node) {
        await updateNode(node.id, changes);
        setSaved(true);
      } else {
        await createNode(changes);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-3">
      <fieldset>
        <legend className="mb-1.5 text-[11px] uppercase tracking-wide text-slate-500">
          {t('detail.chooseType')}
        </legend>
        <div className="grid grid-cols-2 gap-1.5">
          {Object.values(NodeType).map((nt) => (
            <label
              key={nt}
              className={`flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-xs transition-colors has-[:focus-visible]:ring-1 has-[:focus-visible]:ring-sky-500 ${
                type === nt
                  ? 'border-sky-500/70 bg-sky-500/10 text-slate-100'
                  : 'border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200'
              } has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-40`}
            >
              <input
                type="radio"
                name="node-type"
                value={nt}
                checked={type === nt}
                disabled={typeLocked && nt !== type}
                onChange={() => {
                  setType(nt);
                  setKind(defaultKind(nt));
                  setIcon(null); // icons belong to a type: back to automatic
                  setErrors({});
                  touch();
                  // creating: an event starts now unless the user changes it
                  if (!node) {
                    const filled = autoFillNow(nt, defaultKind(nt), fields);
                    setFields(filled.values);
                    if (filled.filled.length) setFlash(new Set(filled.filled));
                  }
                }}
                className="sr-only"
              />
              <span className={`h-2 w-2 shrink-0 rounded-full ${TYPE_DOT[nt]}`} aria-hidden />
              {t(`nodeType.${nt}`)}
            </label>
          ))}
        </div>
        {typeLocked && <p className="mt-1.5 text-[11px] text-slate-500">{t('lifecycle.typeLocked')}</p>}
      </fieldset>

      {/* a disabled fieldset disables every control inside until a type is chosen */}
      <fieldset disabled={!type} className="flex flex-col gap-3">
        {!type && <p className="text-[11px] text-slate-500">{t('detail.chooseTypeHint')}</p>}

        {type && kinds.length > 1 && (
          <fieldset>
            <legend className="mb-1.5 text-[11px] uppercase tracking-wide text-slate-500">{t('detail.kind')}</legend>
            <div className="flex flex-wrap gap-1.5">
              {kinds.map((k) => (
                <label
                  key={k}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] transition-colors has-[:focus-visible]:ring-1 has-[:focus-visible]:ring-sky-500 ${
                    kind === k
                      ? 'border-sky-500/70 bg-sky-500/10 text-slate-100'
                      : 'border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                  }`}
                >
                  <input
                    type="radio"
                    name="node-kind"
                    value={k}
                    checked={kind === k}
                    onChange={() => {
                      setKind(k);
                      setErrors({});
                      touch();
                    }}
                    className="sr-only"
                  />
                  {t(kindLabelKey(k), { defaultValue: k })}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {type && (
          <IconPicker
            type={type}
            value={icon}
            // "Auto" = what the scope gives: the preset's icon when creating from one, else the subtype's
            auto={autoIconOf(type, { kind: kind ?? undefined, icon: node ? undefined : draft?.metadata?.icon })}
            scopeId={node ? node.parentId : currentSpaceId}
            onChange={(next) => {
              setIcon(next);
              touch();
            }}
          />
        )}

        <Field id="node-title" label={t('detail.titleLabel')} error={errorText('title')}>
          <input
            id="node-title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              touch();
            }}
            aria-invalid={!!errors.title}
            aria-describedby={errors.title ? 'node-title-error' : undefined}
            className={inputClass}
            autoComplete="off"
          />
        </Field>

        {type && (
          <div className="grid grid-cols-2 gap-x-2 gap-y-3">
            {fieldsFor(type, kind ?? undefined).map((spec) => {
              const id = `node-field-${spec.key}`;
              const setValue = (value: string) => {
                setFields((prev) => ({ ...prev, [spec.key]: value }));
                touch();
              };
              if (spec.kind === 'items') {
                return (
                  <Field key={spec.key} id={id} label={t(`field.${spec.key}`)} className="col-span-2">
                    <ItemsEditor id={id} value={fields[spec.key] ?? ''} onChange={setValue} />
                  </Field>
                );
              }
              if (spec.kind === 'list') {
                return (
                  <Field key={spec.key} id={id} label={t(`field.${spec.key}`)} error={errorText(spec.key)} className="col-span-2">
                    <ChecklistEditor id={id} value={fields[spec.key] ?? ''} onChange={setValue} />
                  </Field>
                );
              }
              const isPicker = spec.kind === 'date' || spec.kind === 'time';
              const quickFill = isPicker && (
                <span className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setValue(spec.kind === 'date' ? todayInput() : nowTimeInput())}
                    className="rounded px-1 text-[11px] text-sky-400 hover:bg-sky-500/10 hover:text-sky-300"
                  >
                    {spec.kind === 'date' ? t('detail.today') : t('detail.now')}
                  </button>
                  {spec.kind === 'time' && (
                    <button
                      type="button"
                      aria-label={t('detail.plus15', { field: t(`field.${spec.key}`) })}
                      onClick={() => {
                        // +15 min, rolling the paired date over midnight; changed fields glow
                        const next = plusMinutes(type, kind ?? undefined, fields, spec.key, 15);
                        setFields(next);
                        touch();
                        setFlash(new Set(Object.keys(next).filter((k) => next[k] !== fields[k])));
                      }}
                      className="rounded px-1 text-[11px] font-medium text-sky-400 hover:bg-sky-500/10 hover:text-sky-300"
                    >
                      +15
                    </button>
                  )}
                </span>
              );
              return (
                <Field
                  key={spec.key}
                  id={id}
                  label={t(`field.${spec.key}`)}
                  error={errorText(spec.key)}
                  action={quickFill}
                  className={spec.half ? 'col-span-1' : 'col-span-2'}
                >
                  <input
                    id={id}
                    type={INPUT_TYPE[spec.kind]}
                    min={spec.min}
                    max={spec.max}
                    step={spec.kind === 'number' ? 1 : undefined}
                    required={spec.required}
                    placeholder={
                      spec.kind === 'tags' ? t('detail.tagsHint') : spec.kind === 'url' ? 'https://' : undefined
                    }
                    value={fields[spec.key] ?? ''}
                    onChange={(e) => setValue(e.target.value)}
                    onClick={isPicker ? openPicker : undefined}
                    aria-invalid={!!errors[spec.key]}
                    aria-describedby={errors[spec.key] ? `${id}-error` : undefined}
                    className={`${inputClass} [color-scheme:dark] ${isPicker ? 'cursor-pointer' : ''} ${
                      flash.has(spec.key) ? 'autofill-flash' : ''
                    }`}
                  />
                </Field>
              );
            })}
          </div>
        )}

        <Field id="node-content" label={t('detail.content')}>
          <textarea
            id="node-content"
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              touch();
            }}
            rows={4}
            className={`${inputClass} resize-y`}
          />
        </Field>
      </fieldset>

      {type && (
        <SaveAsPreset
          build={(label) => {
            // a preset is the form as it is now; the title is optional in a preset
            const result = parseNodeForm(
              { type, kind: kind ?? undefined, title, contentMarkdown: content, fields },
              {},
              { partial: true },
            );
            if (!result.ok) {
              setErrors(result.errors);
              return null;
            }
            const { kind: k, ...defaults } = result.value.metadata;
            return {
              id: crypto.randomUUID(),
              label,
              type,
              ...(typeof k === 'string' ? { kind: k } : {}),
              ...(title.trim() ? { title: title.trim() } : {}),
              ...(Object.keys(defaults).length ? { defaults } : {}),
            };
          }}
          suggestedLabel={title.trim() || t(`nodeType.${type}`)}
        />
      )}

      {completionIssue && (
        <div
          role="alert"
          className={`rounded-md border p-2 text-[11px] ${
            completionIssue.blocked ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-amber-500/40 bg-amber-500/10 text-amber-100'
          }`}
        >
          <p>{completionIssue.blocked ? t('items.blocked') : t('items.warning')}</p>
          <ul className="mt-1 list-disc pl-4">
            {completionIssue.pending.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          {!completionIssue.blocked && (
            <button
              type="submit"
              onClick={() => {
                confirmedPending.current = true;
              }}
              className="mt-1.5 rounded bg-amber-600/80 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-amber-500"
            >
              {t('items.completeAnyway')}
            </button>
          )}
        </div>
      )}

      {/* outside the disabled fieldset: Cancel must work before a type is chosen */}
      <div className="flex items-center justify-end gap-2">
        {saved && (
          <span role="status" className="mr-auto text-[11px] text-emerald-400">
            {t('detail.saved')}
          </span>
        )}
        <button
          type="button"
          onClick={closePanel}
          className="rounded px-2.5 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          {t('detail.cancel')}
        </button>
        <button
          type="submit"
          disabled={saving || !type}
          className="rounded bg-sky-600/90 px-3 py-1 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
        >
          {node ? t('detail.save') : t('detail.create')}
        </button>
      </div>
    </form>
  );
}

/**
 * "Save as shortcut": turns what is in the form into a preset of the space being shown, so
 * the next one is a click away. Presets are edited where they are used (ADR-004 D6).
 */
function SaveAsPreset({ build, suggestedLabel }: { build(label: string): SpacePreset | null; suggestedLabel: string }) {
  const { t } = useTranslation();
  const nodes = useGraphStore((s) => s.nodes);
  const currentSpaceId = useGraphStore((s) => s.currentSpaceId);
  const setSpacePresets = useGraphStore((s) => s.setSpacePresets);
  const [label, setLabel] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const space = nodes.find((n) => n.id === currentSpaceId);
  // presets belong to a space: at the root there is nowhere to keep one
  if (!space) return null;

  const save = async () => {
    const name = label?.trim();
    if (!name) return;
    const preset = build(name);
    if (!preset) return;
    await setSpacePresets(space.id, [...presetsOf(space), preset]);
    setLabel(null);
    setSaved(true);
  };

  if (label === null) {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setLabel(suggestedLabel);
            setSaved(false);
          }}
          className="rounded px-2 py-1 text-[11px] text-sky-400 hover:bg-sky-500/10 hover:text-sky-300"
        >
          {t('shortcut.saveAs', { space: space.title })}
        </button>
        {saved && (
          <span role="status" className="text-[11px] text-emerald-400">
            {t('shortcut.saved')}
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 rounded-md border border-slate-800 p-2">
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void save();
          }
          if (e.key === 'Escape') setLabel(null);
        }}
        aria-label={t('shortcut.name')}
        className={inputClass}
        autoFocus
      />
      <button
        type="button"
        onClick={() => void save()}
        className="shrink-0 rounded bg-sky-600/90 px-2 py-1 text-[11px] font-medium text-white hover:bg-sky-500"
      >
        {t('shortcut.save')}
      </button>
      <button
        type="button"
        onClick={() => setLabel(null)}
        className="shrink-0 rounded px-2 py-1 text-[11px] text-slate-400 hover:bg-slate-800"
      >
        {t('detail.cancel')}
      </button>
    </div>
  );
}

/**
 * Delete (ADR-005). A plain node goes at once, with "Undo" in a toast. A space with content
 * asks what to do with it: move it up (default) or delete everything, which needs the
 * space's name typed in.
 */
function DeleteNode({ node }: { node: GraphNode }) {
  const { t } = useTranslation();
  const setSpaceDisabled = useGraphStore((s) => s.setSpaceDisabled);
  const nodes = useGraphStore((s) => s.nodes);
  const deleteNode = useGraphStore((s) => s.deleteNode);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const inside = useMemo(() => (isSpace(node) ? descendantsOf(nodes, node.id).length : 0), [nodes, node]);
  const direct = useMemo(() => childCount(nodes, node.id), [nodes, node.id]);
  const parentTitle = nodes.find((n) => n.id === node.parentId)?.title ?? t('nav.root');
  const danger =
    'rounded px-2.5 py-1 text-xs font-medium text-red-200 bg-red-600/70 hover:bg-red-500 disabled:opacity-40 disabled:hover:bg-red-600/70';

  // default spaces of the home screen: disabled, never deleted (content kept, reversible)
  if (isDefaultSpace(node)) {
    return (
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
        <span className="text-[11px] text-slate-500">{t('lifecycle.defaultSpaceHint')}</span>
        <button
          type="button"
          onClick={() => void setSpaceDisabled(node.id, true)}
          className="shrink-0 rounded bg-slate-700 px-2.5 py-1 text-xs text-slate-100 hover:bg-slate-600"
        >
          {t('lifecycle.disable')}
        </button>
      </div>
    );
  }
  if (!direct) {
    return (
      <div className="mt-4 border-t border-slate-800 pt-3">
        <button type="button" onClick={() => void deleteNode(node.id)} className="text-xs text-red-300/80 hover:text-red-200">
          {t('lifecycle.delete')}
        </button>
      </div>
    );
  }
  return (
    <div id="node-delete" className="mt-4 border-t border-slate-800 pt-3">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="text-xs text-red-300/80 hover:text-red-200">
          {t('lifecycle.deleteSpace')}
        </button>
      ) : (
        <div role="group" aria-label={t('lifecycle.deleteSpace')} className="flex flex-col gap-2 rounded-md border border-red-500/30 bg-red-500/5 p-3">
          <p className="text-xs text-slate-300">{t('lifecycle.spaceHasContent', { count: inside })}</p>
          <button
            type="button"
            onClick={() => void deleteNode(node.id, 'moveContentUp')}
            className="rounded bg-slate-700 px-2.5 py-1 text-left text-xs text-slate-100 hover:bg-slate-600"
          >
            {t('lifecycle.moveUpAndDelete', { count: direct, parent: parentTitle })}
          </button>
          <label className="mt-1 flex flex-col gap-1 text-[11px] text-slate-400">
            {t('lifecycle.typeToConfirm', { name: node.title })}
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className={inputClass}
              autoComplete="off"
            />
          </label>
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => setOpen(false)} className="text-xs text-slate-400 hover:text-slate-200">
              {t('detail.cancel')}
            </button>
            <button
              type="button"
              disabled={typed.trim() !== node.title.trim()}
              onClick={() => void deleteNode(node.id, 'cascade')}
              className={danger}
            >
              {t('lifecycle.deleteAll', { count: inside + 1 })}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Links (REQUISITOS-2026-12-12 #5): this node's edges, each removable, and "Link to…" another
 * node with a relation from the contract. In the scene an edge meets each node just above or
 * below its name.
 */
function NodeLinks({ node }: { node: GraphNode }) {
  const { t } = useTranslation();
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const linkNodes = useGraphStore((s) => s.linkNodes);
  const unlinkEdge = useGraphStore((s) => s.unlinkEdge);
  const setEdgeRelation = useGraphStore((s) => s.setEdgeRelation);
  const [target, setTarget] = useState('');
  const [relation, setRelation] = useState<RelationType>(RelationType.REFERENCE);
  const titleOf = (id: string) => nodes.find((n) => n.id === id)?.title ?? '?';
  const mine = edges.filter((e) => !e.deleted && (e.sourceId === node.id || e.targetId === node.id));
  const candidates = useMemo(
    () =>
      nodes
        .filter((n) => !n.deleted && n.id !== node.id && n.metadata.disabled !== true)
        .sort((a, b) => a.title.localeCompare(b.title)),
    [nodes, node.id],
  );
  return (
    <section id="node-links" aria-label={t('links.title')} className="mt-4 scroll-mt-3 border-t border-slate-800 pt-3">
      <h3 className="mb-1.5 text-[11px] uppercase tracking-wide text-slate-500">{t('links.title')}</h3>
      {mine.length > 0 && (
        <ul className="mb-2 flex flex-col gap-1">
          {mine.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 text-xs text-slate-300">
              <span className="min-w-0 truncate">
                {e.sourceId === node.id ? '→' : '←'} {titleOf(e.sourceId === node.id ? e.targetId : e.sourceId)}
              </span>
              {/* the generic Relation can be specialised (and back) without relinking */}
              <select
                aria-label={t('links.relationOf', { node: titleOf(e.sourceId === node.id ? e.targetId : e.sourceId) })}
                value={e.relationType}
                onChange={(ev) => void setEdgeRelation(e.id, ev.target.value as RelationType)}
                className="ml-auto w-24 shrink-0 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-[11px] text-slate-400"
              >
                {Object.values(RelationType).map((r) => (
                  <option key={r} value={r}>
                    {t(`links.relation.${r}`)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void unlinkEdge(e.id)}
                aria-label={t('links.remove', { node: titleOf(e.sourceId === node.id ? e.targetId : e.sourceId) })}
                className="shrink-0 rounded px-1 text-slate-500 hover:bg-slate-800 hover:text-red-300"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <select
          aria-label={t('links.target')}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          className={`${inputClass} min-w-0 flex-1`}
        >
          <option value="" disabled>
            {t('links.chooseNode')}
          </option>
          {candidates.map((n) => (
            <option key={n.id} value={n.id}>
              {n.title}
            </option>
          ))}
        </select>
        <select
          aria-label={t('links.relationLabel')}
          value={relation}
          onChange={(e) => setRelation(e.target.value as RelationType)}
          className={`${inputClass} max-w-[7rem] shrink-0`}
        >
          {Object.values(RelationType).map((r) => (
            <option key={r} value={r}>
              {t(`links.relation.${r}`)}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!target}
          onClick={() => {
            void linkNodes(node.id, target, relation);
            setTarget('');
          }}
          className="shrink-0 rounded bg-slate-700 px-3 py-1.5 text-xs text-slate-100 hover:bg-slate-600 disabled:opacity-40"
        >
          {t('links.link')}
        </button>
      </div>
      <p className="mt-1.5 text-[11px] text-slate-500">{t('links.sceneHint')}</p>
    </section>
  );
}

/** A space's entry point from its panel (the discoverable twin of double-clicking its card). */
function SpaceActions({ node }: { node: GraphNode }) {
  const { t } = useTranslation();
  const nodes = useGraphStore((s) => s.nodes);
  const enterSpace = useGraphStore((s) => s.enterSpace);
  const count = useMemo(() => childCount(nodes, node.id), [nodes, node.id]);
  return (
    <div className="mb-3 flex items-center justify-between gap-2 rounded-md border border-teal-500/30 bg-teal-500/5 px-3 py-2">
      <span className="text-[11px] text-slate-400">{t('detail.spaceItems', { count })}</span>
      <button
        type="button"
        onClick={() => enterSpace(node.id)}
        className="rounded bg-teal-600/80 px-3 py-1 text-xs font-medium text-white hover:bg-teal-500"
      >
        {t('detail.openSpace')}
      </button>
    </div>
  );
}

export const NodeDetailPanel = memo(function NodeDetailPanel() {
  const { t } = useTranslation();
  const selectedId = useGraphStore((s) => s.selectedId);
  const creating = useGraphStore((s) => s.creating);
  const createDraft = useGraphStore((s) => s.createDraft);
  const nodes = useGraphStore((s) => s.nodes);
  const currentSpaceId = useGraphStore((s) => s.currentSpaceId);
  const closePanel = useGraphStore((s) => s.closePanel);
  const forward = useGraphStore((s) => s.panelForward);
  const bringPanelForward = useGraphStore((s) => s.bringPanelForward);
  const openNodePage = useGraphStore((s) => s.openNodePage);
  /** The content panel shown in the sheet (ui/panel/contentPanels.ts), per node: a new node opens on the first. */
  const [shown, setShown] = useState<{ nodeId: string | null; panel: ContentPanelId }>({ nodeId: null, panel: HOME_PANEL });

  const node = useMemo(() => nodes.find((n) => n.id === selectedId) ?? null, [nodes, selectedId]);
  // side / front / back-after-front, remembered for this showing only (ui/panel/sheetState.ts)
  const [sheet, setSheet] = useState(NO_SHEET);
  const nextSheet = nextSheetMemory(sheet, node?.id ?? (creating ? 'new' : null), forward);
  if (nextSheet !== sheet) setSheet(nextSheet);
  const sheetState = sheetStateOf(nextSheet, forward);
  const spaceName = useMemo(
    () => nodes.find((n) => n.id === currentSpaceId)?.title ?? t('nav.root'),
    [nodes, currentSpaceId, t],
  );

  const panelIds = useMemo(() => (node ? panelsFor(node) : [HOME_PANEL]), [node]);
  const items = useMemo<CarouselItem[]>(
    () =>
      node
        ? panelIds.map((id) => {
            const { Preview } = PANEL_VIEWS[id];
            return { id, label: t(`panel.${id}.title`), preview: <Preview node={node} /> };
          })
        : [],
    [node, panelIds, t],
  );

  if (!node && !creating) return null;
  // at the side the sheet shows the information; the other panels are reached at the front
  const panel: ContentPanelId =
    forward && node && shown.nodeId === node.id && panelIds.includes(shown.panel) ? shown.panel : HOME_PANEL;
  const PanelFull = panel === HOME_PANEL ? undefined : PANEL_VIEWS[panel].Full;
  const heading = node
    ? node.title
    : createDraft?.label
      ? t('detail.newFromPreset', { label: createDraft.label })
      : t('detail.newTitle');

  return (
    // at the front, the sheet is the centre of a carousel of the node's content panels (spec §4)
    <CardCarousel
      items={items}
      currentId={panel}
      active={forward && !!node}
      onSelect={(id) => setShown({ nodeId: node?.id ?? null, panel: id as ContentPanelId })}
    >
    {/* a fixed section of the screen, floating over the scene: recessed in depth when a node is just
        selected, coming to the front for Details/Edit or as soon as it is touched (spec §4) */}
    <aside
      id="node-details"
      key={node?.id ?? 'new' /* a new node slides in again */}
      tabIndex={-1}
      data-forward={sheetState}
      data-panel={panel}
      onPointerDownCapture={() => bringPanelForward(true)}
      onFocusCapture={() => bringPanelForward(true)}
      style={{ ['--tint' as string]: TYPE_COLORS[node?.type ?? ''] ?? '#38bdf8' }}
      className="detail-panel absolute z-30 flex flex-col overflow-y-auto"
      aria-label={node ? t('detail.title') : t('detail.newTitle')}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-slate-100" title={heading}>
            {heading}
          </h2>
          {!node && <p className="truncate text-[11px] text-slate-500">{t('detail.createIn', { space: spaceName })}</p>}
        </div>
        {node && (
          // the node's own page (route #/node/<id>, ui/route.ts)
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openNodePage(node.id);
            }}
            aria-label={t('page.open')}
            title={t('page.open')}
            className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <span aria-hidden>⤢</span>
            {forward && <span>{t('page.openShort')}</span>}
          </button>
        )}
        {forward && node && (
          // the way back from the front: the sheet returns to its place at the side
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              bringPanelForward(false);
            }}
            onPointerDownCapture={(e) => e.stopPropagation()}
            aria-label={t('detail.sendBack')}
            title={t('detail.sendBack')}
            className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            ⇲
          </button>
        )}
        <button
          type="button"
          onClick={closePanel}
          aria-label={t('detail.close')}
          className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          ✕
        </button>
      </div>

      {node && PanelFull && <PanelFull node={node} />}
      {/* the information panel stays mounted while another panel is shown: edits not yet saved survive */}
      <div className={PanelFull ? 'hidden' : 'contents'}>
        {node && isSpace(node) && <SpaceActions node={node} />}
        <NodeForm key={node?.id ?? `new:${createDraft?.label ?? ''}:${createDraft?.type ?? ''}`} node={node} draft={node ? null : createDraft} />
        {node && <NodeLinks node={node} />}
        {node && <DeleteNode node={node} />}
        {node && <DeveloperDetails node={node} />}
      </div>
    </aside>
    </CardCarousel>
  );
});
