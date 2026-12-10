import { memo, useMemo, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { GraphNode } from '../../domain/model/GraphNode';
import {
  FieldError,
  FieldSpec,
  NODE_TYPE_FIELDS,
  nowTimeInput,
  parseNodeForm,
  todayInput,
  toFormValues,
} from '../../domain/model/NodeFields';
import { NodeType } from '../../domain/model/NodeType';
import { useGraphStore } from '../store/graphStore';

/** Same palette as the 3D icons (GraphCanvas TYPE_COLORS). */
const TYPE_DOT: Record<NodeType, string> = {
  [NodeType.TASK]: 'bg-[#4f8ef7]',
  [NodeType.COMPLETED]: 'bg-[#3fbf6f]',
  [NodeType.EVENT]: 'bg-[#f7b24f]',
  [NodeType.KNOWLEDGE]: 'bg-[#b06ff7]',
  [NodeType.NOTE]: 'bg-[#f7e15d]',
  [NodeType.DOCUMENT]: 'bg-[#6fd7f7]',
};

const INPUT_TYPE: Record<FieldSpec['kind'], string> = {
  text: 'text',
  number: 'number',
  date: 'date',
  time: 'time',
  url: 'url',
  tags: 'text',
};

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
 * Create/edit form. Mounted with `key` = node id (or "new"), so switching selection
 * resets local state without effects. Field values are kept per key across type
 * switches: going TASK → EVENT → TASK does not lose what was typed.
 */
function NodeForm({ node }: { node: GraphNode | null }) {
  const { t } = useTranslation();
  const createNode = useGraphStore((s) => s.createNode);
  const updateNode = useGraphStore((s) => s.updateNode);
  const closePanel = useGraphStore((s) => s.closePanel);

  const [type, setType] = useState<NodeType | null>(node?.type ?? null);
  const [title, setTitle] = useState(node?.title ?? '');
  const [content, setContent] = useState(node?.contentMarkdown ?? '');
  const [fields, setFields] = useState<Record<string, string>>(() =>
    node ? toFormValues(node.type, node.metadata) : {},
  );
  const [errors, setErrors] = useState<Readonly<Record<string, FieldError>>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const errorText = (key: string) => (errors[key] ? t(`fieldError.${errors[key]}`) : undefined);
  const touch = () => setSaved(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!type || saving) return;
    const result = parseNodeForm({ type, title, contentMarkdown: content, fields }, node?.metadata);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      if (node) {
        await updateNode(node.id, result.value);
        setSaved(true);
      } else {
        await createNode(result.value);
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
              }`}
            >
              <input
                type="radio"
                name="node-type"
                value={nt}
                checked={type === nt}
                onChange={() => {
                  setType(nt);
                  setErrors({});
                  touch();
                }}
                className="sr-only"
              />
              <span className={`h-2 w-2 shrink-0 rounded-full ${TYPE_DOT[nt]}`} aria-hidden />
              {t(`nodeType.${nt}`)}
            </label>
          ))}
        </div>
      </fieldset>

      {/* a disabled fieldset disables every control inside until a type is chosen */}
      <fieldset disabled={!type} className="flex flex-col gap-3">
        {!type && <p className="text-[11px] text-slate-500">{t('detail.chooseTypeHint')}</p>}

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
            {NODE_TYPE_FIELDS[type].map((spec) => {
              const id = `node-field-${spec.key}`;
              const setValue = (value: string) => {
                setFields((prev) => ({ ...prev, [spec.key]: value }));
                touch();
              };
              const isPicker = spec.kind === 'date' || spec.kind === 'time';
              const quickFill = isPicker && (
                <button
                  type="button"
                  onClick={() => setValue(spec.kind === 'date' ? todayInput() : nowTimeInput())}
                  className="shrink-0 rounded px-1 text-[11px] text-sky-400 hover:bg-sky-500/10 hover:text-sky-300"
                >
                  {spec.kind === 'date' ? t('detail.today') : t('detail.now')}
                </button>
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
                    className={`${inputClass} [color-scheme:dark] ${isPicker ? 'cursor-pointer' : ''}`}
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

export const NodeDetailPanel = memo(function NodeDetailPanel() {
  const { t } = useTranslation();
  const selectedId = useGraphStore((s) => s.selectedId);
  const creating = useGraphStore((s) => s.creating);
  const nodes = useGraphStore((s) => s.nodes);
  const closePanel = useGraphStore((s) => s.closePanel);

  const node = useMemo(() => nodes.find((n) => n.id === selectedId) ?? null, [nodes, selectedId]);

  if (!node && !creating) return null;

  return (
    <aside
      className="flex w-80 shrink-0 flex-col overflow-y-auto border-l border-slate-800 bg-slate-900/60 px-4 py-3 lg:w-96"
      aria-label={node ? t('detail.title') : t('detail.newTitle')}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <h2 className="min-w-0 truncate text-sm font-semibold text-slate-100" title={node?.title}>
          {node ? node.title : t('detail.newTitle')}
        </h2>
        <button
          type="button"
          onClick={closePanel}
          aria-label={t('detail.close')}
          className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          ✕
        </button>
      </div>

      <NodeForm key={node?.id ?? 'new'} node={node} />
      {node && <DeveloperDetails node={node} />}
    </aside>
  );
});
