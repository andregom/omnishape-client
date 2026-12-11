import { memo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useGraphStore } from '../store/graphStore';

/**
 * Settings menu, top-right of the scene (REQUISITOS-2026-12-12 #4).
 * "Move" and "Backdrop" are always exposed (Backdrop works: singularity <-> none). The rest
 * hides behind the gear: on open, the ICONS slide in from the side in a top-to-bottom wave,
 * and the NAMES follow right after (index.css .wave-icon / .wave-label). Reduced motion: no
 * animation, same result.
 */
const ITEMS: readonly { key: string; icon: string }[] = [
  { key: 'names', icon: 'M4 7h16M4 12h10M4 17h7' },
  { key: 'glass', icon: 'M6 4h12l-2 16H8L6 4z' },
  { key: 'motion', icon: 'M3 12c3-6 6 6 9 0s6 6 9 0' },
  { key: 'camera', icon: 'M4 8h4l2-2h4l2 2h4v10H4zM12 11a3 3 0 100 6 3 3 0 000-6z' },
];
const MOVE_ICON = 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3';
const BACKDROP_ICON = 'M12 3a9 9 0 100 18 9 9 0 000-18zm0 4a5 5 0 110 10 5 5 0 010-10z';
const GEAR =
  'M12 9a3 3 0 100 6 3 3 0 000-6zm8 3l-2-1 .5-2.2-1.6-1.6L14.7 7.5 13.6 5h-3.2L9.3 7.5 7.1 6.2 5.5 7.8 6 10l-2 1v2l2 1-.5 2.2 1.6 1.6 2.2-1.3 1.1 2.5h3.2l1.1-2.5 2.2 1.3 1.6-1.6L18 14l2-1z';
/** Delay between items of the wave, and before the names follow their icons. */
const WAVE_STEP_MS = 70;
const NAME_LAG_MS = 220;

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

const chip =
  'flex h-9 w-9 items-center justify-center rounded-full border border-slate-600/60 bg-slate-900/75 text-slate-200 shadow-lg backdrop-blur hover:bg-slate-800';

export const SettingsMenu = memo(function SettingsMenu() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const backdrop = useGraphStore((s) => s.homeBackdrop);
  const setBackdrop = useGraphStore((s) => s.setHomeBackdrop);
  return (
    <div className="absolute right-3 top-3 z-20 flex flex-col items-end gap-2">
      {/* always exposed */}
      <div className="flex items-center gap-2">
        <button type="button" aria-disabled="true" title={`${t('settings.move')} · ${t('settings.soon')}`} aria-label={t('settings.move')} className={chip}>
          <Icon d={MOVE_ICON} />
        </button>
        <button
          type="button"
          aria-pressed={backdrop === 'singularity'}
          aria-label={t('settings.backdrop')}
          title={`${t('settings.backdrop')}: ${t(`backdrop.${backdrop}`)}`}
          onClick={() => setBackdrop(backdrop === 'singularity' ? 'none' : 'singularity')}
          className={`${chip} ${backdrop === 'singularity' ? 'text-amber-300' : 'text-slate-400'}`}
        >
          <Icon d={BACKDROP_ICON} />
        </button>
        <button
          type="button"
          aria-expanded={open}
          aria-label={t('settings.open')}
          onClick={() => setOpen((v) => !v)}
          className={`${chip} transition-transform duration-500 ${open ? 'rotate-90' : ''}`}
        >
          <Icon d={GEAR} />
        </button>
      </div>
      {open && (
        <ul role="menu" aria-label={t('settings.title')} className="flex flex-col items-end gap-1.5">
          {ITEMS.map((item, i) => (
            <li key={item.key} role="none">
              <button
                type="button"
                role="menuitem"
                aria-disabled="true"
                title={t('settings.soon')}
                className="flex items-center gap-2 text-xs text-slate-200"
              >
                <span
                  className="wave-label rounded-full bg-slate-900/75 px-2.5 py-1 shadow backdrop-blur"
                  style={{ animationDelay: `${i * WAVE_STEP_MS + NAME_LAG_MS}ms` }}
                >
                  {t(`settings.${item.key}`)}
                </span>
                <span className={`wave-icon ${chip}`} style={{ animationDelay: `${i * WAVE_STEP_MS}ms` }}>
                  <Icon d={item.icon} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
