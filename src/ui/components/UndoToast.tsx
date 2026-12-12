import { memo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useGraphStore } from '../store/graphStore';

/** How long a delete can be undone from the toast (ADR-005 L2). */
const UNDO_MS = 8000;

/** "'X' deleted · Undo": deleting is instant, and this is the safety net instead of a dialog. */
export const UndoToast = memo(function UndoToast() {
  const { t } = useTranslation();
  const undo = useGraphStore((s) => s.undo);
  const undoDelete = useGraphStore((s) => s.undoDelete);
  const dismissUndo = useGraphStore((s) => s.dismissUndo);

  // each delete restarts the timer (entry id changes)
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(dismissUndo, UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo, dismissUndo]);

  if (!undo) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-12 z-40 flex justify-center px-4">
      <div
        role="status"
        className="pointer-events-auto flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/95 px-4 py-2 text-xs text-slate-200 shadow-lg"
      >
        <span>
          {undo.shortcut
            ? t('shortcut.removed', { preset: undo.title })
            : undo.count > 1
              ? t('lifecycle.deletedMany', { title: undo.title, count: undo.count })
              : t('lifecycle.deleted', { title: undo.title })}
        </span>
        <button
          type="button"
          onClick={() => void undoDelete()}
          className="rounded px-2 py-0.5 font-medium text-sky-300 hover:bg-sky-500/10 hover:text-sky-200"
        >
          {t('lifecycle.undo')}
        </button>
        <button
          type="button"
          onClick={dismissUndo}
          aria-label={t('detail.close')}
          className="rounded px-1 text-slate-500 hover:text-slate-200"
        >
          ✕
        </button>
      </div>
    </div>
  );
});
