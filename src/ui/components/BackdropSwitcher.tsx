import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { BACKDROPS, BackdropKind } from '../../domain/model/Backdrop';
import { useGraphStore } from '../store/graphStore';

/** Home-screen backdrop on/off (ROADMAP U.11). Per-space choice comes later (metadata.backdrop). */
export const BackdropSwitcher = memo(function BackdropSwitcher() {
  const { t } = useTranslation();
  const value = useGraphStore((s) => s.homeBackdrop);
  const setValue = useGraphStore((s) => s.setHomeBackdrop);
  return (
    <label className="flex items-center gap-1.5 text-xs text-slate-400">
      <span className="hidden sm:inline">{t('backdrop.label')}</span>
      <select
        value={value}
        onChange={(e) => setValue(e.target.value as BackdropKind)}
        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-200 outline-none focus:border-slate-500"
      >
        {BACKDROPS.map((b) => (
          <option key={b} value={b}>
            {t(`backdrop.${b}`)}
          </option>
        ))}
      </select>
    </label>
  );
});
