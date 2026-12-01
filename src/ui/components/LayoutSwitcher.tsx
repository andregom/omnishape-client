import { LayoutKind } from '../../domain/port/ILayoutStrategy';
import { useGraphStore } from '../store/graphStore';

const LABELS: Record<LayoutKind, string> = {
  [LayoutKind.CLOUD_3D]: 'Cloud 3D',
  [LayoutKind.LIST_2D]: 'List 2D',
  [LayoutKind.CALENDAR_GRID]: 'Calendar',
  [LayoutKind.KANBAN_BOARD]: 'Kanban',
  [LayoutKind.GANTT_TIMELINE]: 'Gantt',
  [LayoutKind.DRAWER_PERSPECTIVE]: 'Drawer',
};

export function LayoutSwitcher() {
  const layout = useGraphStore((s) => s.layout);
  const morphTo = useGraphStore((s) => s.morphTo);

  return (
    <div className="flex min-w-0 flex-wrap justify-center gap-1">
      {Object.values(LayoutKind).map((kind) => (
        <button
          key={kind}
          onClick={() => morphTo(kind)}
          className={`shrink-0 rounded px-2 py-1 text-xs font-medium transition-colors sm:px-3 ${
            layout === kind
              ? 'bg-indigo-500 text-white'
              : 'bg-slate-700/60 text-slate-300 hover:bg-slate-600'
          }`}
        >
          {LABELS[kind]}
        </button>
      ))}
    </div>
  );
}
