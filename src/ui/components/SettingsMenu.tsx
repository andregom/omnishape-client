import { memo, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Settings menu, top-right of the scene (visual shell only — buttons not wired yet).
 * Opens with a "whip": items unfurl one after another with a staggered delay and a slight
 * overshoot (index.css .whip-item). Respects prefers-reduced-motion.
 */
const ITEMS: readonly { key: string; icon: string }[] = [
  { key: 'backdrop', icon: 'M12 3a9 9 0 100 18 9 9 0 000-18zm0 4a5 5 0 110 10 5 5 0 010-10z' },
  { key: 'names', icon: 'M4 7h16M4 12h10M4 17h7' },
  { key: 'glass', icon: 'M6 4h12l-2 16H8L6 4z' },
  { key: 'motion', icon: 'M3 12c3-6 6 6 9 0s6 6 9 0' },
  { key: 'camera', icon: 'M4 8h4l2-2h4l2 2h4v10H4zM12 11a3 3 0 100 6 3 3 0 000-6z' },
];
const GEAR =
  'M12 9a3 3 0 100 6 3 3 0 000-6zm8 3l-2-1 .5-2.2-1.6-1.6L14.7 7.5 13.6 5h-3.2L9.3 7.5 7.1 6.2 5.5 7.8 6 10l-2 1v2l2 1-.5 2.2 1.6 1.6 2.2-1.3 1.1 2.5h3.2l1.1-2.5 2.2 1.3 1.6-1.6L18 14l2-1z';

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export const SettingsMenu = memo(function SettingsMenu() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div className="absolute right-3 top-3 z-20 flex flex-col items-end gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-label={t('settings.open')}
        onClick={() => setOpen((v) => !v)}
        className={`flex h-9 w-9 items-center justify-center rounded-full border border-slate-600/60 bg-slate-900/70 text-slate-200 backdrop-blur transition-transform duration-500 hover:bg-slate-800 ${
          open ? 'rotate-90' : ''
        }`}
      >
        <Icon d={GEAR} />
      </button>
      {open && (
        <ul role="menu" aria-label={t('settings.title')} className="flex flex-col items-end gap-1.5">
          {ITEMS.map((item, i) => (
            <li key={item.key} role="none" className="whip-item" style={{ animationDelay: `${i * 55}ms` }}>
              <button
                type="button"
                role="menuitem"
                aria-disabled="true"
                title={t('settings.soon')}
                className="flex items-center gap-2 rounded-full border border-slate-600/50 bg-slate-900/75 py-1.5 pl-3 pr-2.5 text-xs text-slate-200 shadow-lg backdrop-blur hover:bg-slate-800/80"
              >
                <span>{t(`settings.${item.key}`)}</span>
                <Icon d={item.icon} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
