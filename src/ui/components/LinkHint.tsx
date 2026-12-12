import { memo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useGraphStore } from '../store/graphStore';

/**
 * "Linking from X": shown while a link made in the scene waits for its target (Shift+click,
 * docs/roadmap/ARESTAS.md). The source survives entering another space, so links can cross spaces.
 */
export const LinkHint = memo(function LinkHint() {
  const { t } = useTranslation();
  const sourceId = useGraphStore((s) => s.linkSourceId);
  const title = useGraphStore((s) => s.nodes.find((n) => n.id === s.linkSourceId)?.title ?? '');
  const cancelLink = useGraphStore((s) => s.cancelLink);

  useEffect(() => {
    if (!sourceId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelLink();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sourceId, cancelLink]);

  if (!sourceId) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-14 z-40 flex justify-center px-4">
      <div
        role="status"
        className="pointer-events-auto flex items-center gap-3 rounded-lg border border-teal-500/40 bg-slate-900/95 px-4 py-2 text-xs text-slate-200 shadow-lg"
      >
        <span>{t('links.picking', { node: title })}</span>
        <kbd className="rounded border border-slate-600 px-1 text-[10px] text-slate-400">Esc</kbd>
        {/* abort the link: back to normal, nothing created */}
        <button
          type="button"
          onClick={cancelLink}
          aria-label={t('links.cancel')}
          title={t('links.cancel')}
          className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          ✕
        </button>
      </div>
    </div>
  );
});
