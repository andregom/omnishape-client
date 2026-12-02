import { memo } from 'react';
import { useTranslation } from 'react-i18next';

export type AppView = 'graph' | 'calendar';

export const ViewSwitcher = memo(function ViewSwitcher({
  view,
  onChange,
}: {
  view: AppView;
  onChange: (v: AppView) => void;
}) {
  const { t } = useTranslation();
  const views: AppView[] = ['graph', 'calendar'];
  return (
    <div role="tablist" aria-label="View" className="flex rounded-md border border-slate-700 bg-slate-900 p-0.5">
      {views.map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={view === v}
          onClick={() => onChange(v)}
          className={`rounded px-2.5 py-1 text-xs transition-colors ${
            view === v
              ? 'bg-slate-700 font-medium text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {t(`views.${v}`)}
        </button>
      ))}
    </div>
  );
});
