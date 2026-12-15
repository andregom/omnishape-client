import { useTranslation } from 'react-i18next';
import { CloudArrangement } from '../../domain/model/CloudArrangement';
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

/** One button per layout; the 3D cloud has two: the sphere ("Cloud 3D") and the orbits. */
type Choice = { kind: LayoutKind; arrangement?: CloudArrangement };
const CHOICES: readonly Choice[] = Object.values(LayoutKind).flatMap((kind): Choice[] =>
  kind === LayoutKind.CLOUD_3D ? [{ kind, arrangement: 'sphere' }, { kind, arrangement: 'orbits' }] : [{ kind }],
);

export function LayoutSwitcher() {
  const { t } = useTranslation();
  const layout = useGraphStore((s) => s.layout);
  const arrangement = useGraphStore((s) => s.cloudArrangement);
  const morphTo = useGraphStore((s) => s.morphTo);
  const arrangeCloud = useGraphStore((s) => s.arrangeCloud);

  return (
    <div className="flex min-w-0 flex-wrap justify-center gap-1">
      {CHOICES.map((choice) => {
        const active = layout === choice.kind && (!choice.arrangement || choice.arrangement === arrangement);
        return (
          <button
            key={choice.arrangement ?? choice.kind}
            aria-pressed={active}
            onClick={() => (choice.arrangement ? arrangeCloud(choice.arrangement) : morphTo(choice.kind))}
            className={`shrink-0 rounded px-2 py-1 text-xs font-medium transition-colors sm:px-3 ${
              active ? 'bg-indigo-500 text-white' : 'bg-slate-700/60 text-slate-300 hover:bg-slate-600'
            }`}
          >
            {choice.arrangement === 'orbits' ? t('layout.orbits') : LABELS[choice.kind]}
          </button>
        );
      })}
    </div>
  );
}
