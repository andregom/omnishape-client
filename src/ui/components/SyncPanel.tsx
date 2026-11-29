import { useGraphStore } from '../store/graphStore';

export function SyncPanel() {
  const syncing = useGraphStore((s) => s.syncing);
  const lastSequence = useGraphStore((s) => s.lastSequence);
  const error = useGraphStore((s) => s.error);
  const syncNow = useGraphStore((s) => s.syncNow);
  const addDemoNode = useGraphStore((s) => s.addDemoNode);

  return (
    <div className="flex items-center gap-3 text-xs text-slate-400">
      <button
        onClick={() => void addDemoNode()}
        className="rounded bg-slate-700/60 px-3 py-1 font-medium text-slate-300 hover:bg-slate-600"
      >
        + Node
      </button>
      <button
        onClick={() => void syncNow()}
        disabled={syncing}
        className="rounded bg-emerald-600/80 px-3 py-1 font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
      >
        {syncing ? 'Syncing…' : 'Sync'}
      </button>
      <span>seq: {lastSequence}</span>
      {error && <span className="text-red-400">{error}</span>}
    </div>
  );
}
