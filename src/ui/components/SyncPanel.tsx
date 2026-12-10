import { useTranslation } from 'react-i18next';
import { useGraphStore } from '../store/graphStore';

export function SyncPanel() {
  const { t } = useTranslation();
  const syncing = useGraphStore((s) => s.syncing);
  const lastSequence = useGraphStore((s) => s.lastSequence);
  const error = useGraphStore((s) => s.error);
  const mode = useGraphStore((s) => s.mode);
  const syncNow = useGraphStore((s) => s.syncNow);
  const addDemoNode = useGraphStore((s) => s.addDemoNode);

  const signedOut = mode === 'signedOut';

  return (
    <div className="flex shrink-0 items-center gap-2 text-xs text-slate-400 sm:gap-3">
      <button
        onClick={() => void addDemoNode()}
        disabled={signedOut}
        className="rounded bg-slate-700/60 px-2 py-1 font-medium text-slate-300 hover:bg-slate-600 disabled:opacity-50 sm:px-3"
      >
        + Node
      </button>
      {mode === 'demo' ? (
        <span className="rounded border border-amber-500/40 px-2 py-0.5 text-amber-300">
          {t('sync.demo')}
        </span>
      ) : (
        <>
          <button
            onClick={() => void syncNow()}
            disabled={syncing || signedOut}
            title={signedOut ? t('errors.loginRequired') : undefined}
            className="rounded bg-emerald-600/80 px-2 py-1 font-medium text-white hover:bg-emerald-500 disabled:opacity-50 sm:px-3"
          >
            {syncing ? t('sync.syncing') : t('sync.sync')}
          </button>
          <span data-testid="sync-seq" className="hidden sm:inline">
            seq: {lastSequence}
          </span>
        </>
      )}
      {error && (
        <span role="alert" className="max-w-40 truncate text-red-400">
          {t(`errors.${error}`, { defaultValue: t('errors.unknown') })}
        </span>
      )}
    </div>
  );
}
