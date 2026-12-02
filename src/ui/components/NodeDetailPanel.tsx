import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useGraphStore } from '../store/graphStore';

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

export const NodeDetailPanel = memo(function NodeDetailPanel() {
  const { t, i18n } = useTranslation();
  const selectedId = useGraphStore((s) => s.selectedId);
  const nodes = useGraphStore((s) => s.nodes);
  const selectNode = useGraphStore((s) => s.selectNode);

  const node = useMemo(() => nodes.find((n) => n.id === selectedId) ?? null, [nodes, selectedId]);
  const metadataJson = useMemo(
    () => (node ? JSON.stringify(node.metadata, null, 2) : ''),
    [node],
  );

  if (!node) return null;

  return (
    <aside
      className="flex w-64 shrink-0 flex-col overflow-y-auto border-l border-slate-800 bg-slate-900/60 px-3 py-3 sm:w-72"
      aria-label={t('detail.title')}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-slate-100" title={node.title}>
            {node.title}
          </h2>
          <span className="text-[11px] text-slate-500">{t('detail.editHint')}</span>
        </div>
        <button
          type="button"
          onClick={() => selectNode(null)}
          aria-label={t('detail.close')}
          className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          ✕
        </button>
      </div>

      <dl className="divide-y divide-slate-800/60 border-y border-slate-800/60">
        <Row label={t('detail.type')} value={node.type} />
        <Row label={t('detail.id')} value={node.id} mono />
        <Row
          label={t('detail.position')}
          value={`${node.posX.toFixed(2)}, ${node.posY.toFixed(2)}, ${node.posZ.toFixed(2)}`}
          mono
        />
        <Row label={t('detail.version')} value={String(node.version)} mono />
        {node.updatedAt && (
          <Row
            label={t('detail.updatedAt')}
            value={new Date(node.updatedAt).toLocaleString(i18n.language)}
          />
        )}
      </dl>

      <h3 className="mb-1 mt-3 text-[11px] uppercase tracking-wide text-slate-500">
        {t('detail.metadata')}
      </h3>
      <pre className="max-h-72 overflow-auto rounded-md border border-slate-800 bg-slate-950/70 p-2 text-[11px] leading-relaxed text-slate-300">
        {metadataJson}
      </pre>
    </aside>
  );
});
