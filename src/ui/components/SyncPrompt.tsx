import { memo, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useGraphStore } from '../store/graphStore';
import { startSyncReminder } from '../syncSchedule';

/**
 * "Sync now?" every 10 minutes in the signed-in app (REQUISITOS-2026-12-12 #10). Syncs only
 * when the user confirms; "Not now" waits for the next reminder. Never in the demo or signed out.
 */
export const SyncPrompt = memo(function SyncPrompt() {
  const { t } = useTranslation();
  const mode = useGraphStore((s) => s.mode);
  const syncing = useGraphStore((s) => s.syncing);
  const syncNow = useGraphStore((s) => s.syncNow);
  const [due, setDue] = useState(false);

  useEffect(() => {
    if (mode !== 'workspace') return;
    return startSyncReminder(() => setDue(true));
  }, [mode]);

  if (!due || mode !== 'workspace') return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-24 z-20 flex justify-center px-4">
      <div
        role="alertdialog"
        aria-label={t('syncPrompt.title')}
        className="pointer-events-auto flex items-center gap-3 rounded-lg border border-sky-700/60 bg-slate-900/95 px-4 py-2 text-xs text-slate-200 shadow-lg"
      >
        <span>{t('syncPrompt.question')}</span>
        <button
          type="button"
          disabled={syncing}
          onClick={() => {
            setDue(false);
            void syncNow();
          }}
          className="rounded bg-sky-600/90 px-2.5 py-1 font-medium text-white hover:bg-sky-500 disabled:opacity-50"
        >
          {t('syncPrompt.sync')}
        </button>
        <button type="button" onClick={() => setDue(false)} className="rounded px-2 py-1 text-slate-400 hover:bg-slate-800">
          {t('syncPrompt.later')}
        </button>
      </div>
    </div>
  );
});
