import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { LABEL_PLACEMENTS, LabelPlacement } from '../labelPlacement';
import { useGraphStore } from '../store/graphStore';

/** Where node names sit relative to their card (ROADMAP U.4): above, in front or below. */
export const LabelPlacementSwitcher = memo(function LabelPlacementSwitcher() {
  const { t } = useTranslation();
  const placement = useGraphStore((s) => s.labelPlacement);
  const setPlacement = useGraphStore((s) => s.setLabelPlacement);

  return (
    <label className="flex items-center gap-1.5 text-xs text-slate-400">
      <span className="hidden sm:inline">{t('labels.label')}</span>
      <select
        value={placement}
        onChange={(e) => setPlacement(e.target.value as LabelPlacement)}
        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-200 outline-none focus:border-slate-500"
      >
        {LABEL_PLACEMENTS.map((p) => (
          <option key={p} value={p}>
            {t(`labels.${p}`)}
          </option>
        ))}
      </select>
    </label>
  );
});
