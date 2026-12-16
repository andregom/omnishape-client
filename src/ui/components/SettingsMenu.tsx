import { memo, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useGraphStore } from '../store/graphStore';
import { prefersReducedMotion } from '../reducedMotion';
import { nextBackdrop } from '../../domain/model/Backdrop';

/**
 * Settings menu, top-right of the scene (REQUISITOS-2026-12-12 #4).
 * "Move" and "Backdrop" are always exposed (Backdrop cycles: singularity -> solar system -> none). The rest
 * hides behind the gear: on open, the ICONS slide in from the side in a top-to-bottom wave,
 * and the NAMES follow right after (index.css .wave-icon / .wave-label). Reduced motion: no
 * animation, same result.
 */
const ITEMS: readonly { key: string; icon: string }[] = [
  { key: 'edges', icon: 'M6 6a2 2 0 100 .01M18 18a2 2 0 100 .01M18 6a2 2 0 100 .01M7.5 7.5l9 9M7.5 6h9' },
  { key: 'names', icon: 'M4 7h16M4 12h10M4 17h7' },
  { key: 'glass', icon: 'M6 4h12l-2 16H8L6 4z' },
  { key: 'animations', icon: 'M3 12c3-6 6 6 9 0s6 6 9 0' },
  { key: 'camera', icon: 'M4 8h4l2-2h4l2 2h4v10H4zM12 11a3 3 0 100 6 3 3 0 000-6z' },
];
/** An orbit: tilted ellipse, a body on it and a direction arrow (scene motion). */
const MOVE_ICON = 'M3 12a9 4 0 1 0 18 0a9 4 0 1 0 -18 0M12 10.5a1.5 1.5 0 1 0 0.01 0M19.5 6.5l1.5 2.5-2.8.6M9 16.6a1.6 1.6 0 1 0 0.01 0';
const BACKDROP_ICON = 'M12 3a9 9 0 100 18 9 9 0 000-18zm0 4a5 5 0 110 10 5 5 0 010-10z';
const GEAR =
  'M12 9a3 3 0 100 6 3 3 0 000-6zm8 3l-2-1 .5-2.2-1.6-1.6L14.7 7.5 13.6 5h-3.2L9.3 7.5 7.1 6.2 5.5 7.8 6 10l-2 1v2l2 1-.5 2.2 1.6 1.6 2.2-1.3 1.1 2.5h3.2l1.1-2.5 2.2 1.3 1.6-1.6L18 14l2-1z';
/** Delay between items of the wave, and before the names follow their icons. */
const WAVE_STEP_MS = 70;
const NAME_LAG_MS = 220;
/** Closing runs the opening backwards: names leave first, then icons, bottom item first. */
const ICON_OUT_MS = 380;
const CLOSE_TOTAL_MS = (ITEMS.length - 1) * WAVE_STEP_MS + NAME_LAG_MS + ICON_OUT_MS;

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
  /** Still mounted while the closing wave plays. */
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => setClosing(false), CLOSE_TOTAL_MS);
    return () => clearTimeout(timer);
  }, [closing]);
  const toggle = () => {
    if (open && !prefersReducedMotion()) setClosing(true);
    setOpen((v) => !v);
  };
  const backdrop = useGraphStore((s) => s.homeBackdrop);
  const setBackdrop = useGraphStore((s) => s.setHomeBackdrop);
  const motion = useGraphStore((s) => s.motion);
  const showEdges = useGraphStore((s) => s.showEdges);
  const setShowEdges = useGraphStore((s) => s.setShowEdges);
  const setMotion = useGraphStore((s) => s.setMotion);
  return (
    <div className="absolute right-3 top-3 z-40 flex flex-col items-end gap-2">
      {/* always exposed */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-pressed={motion}
          aria-label={t('settings.move')}
          title={`${t('settings.move')}: ${motion ? t('settings.on') : t('settings.off')}`}
          onClick={() => setMotion(!motion)}
          className={`${chip} ${motion ? 'text-amber-300' : 'text-slate-400'}`}
        >
          <Icon d={MOVE_ICON} />
        </button>
        <button
          type="button"
          aria-pressed={backdrop !== 'none'}
          aria-label={t('settings.backdrop')}
          title={`${t('settings.backdrop')}: ${t(`backdrop.${backdrop}`)}`}
          // cycles singularity -> solar system -> none
          onClick={() => setBackdrop(nextBackdrop(backdrop))}
          className={`${chip} ${backdrop !== 'none' ? 'text-amber-300' : 'text-slate-400'}`}
        >
          <Icon d={BACKDROP_ICON} />
        </button>
        <button
          type="button"
          aria-expanded={open}
          aria-label={t('settings.open')}
          onClick={toggle}
          className={`${chip} transition-transform duration-500 ${open ? 'rotate-90' : ''}`}
        >
          <Icon d={GEAR} />
        </button>
      </div>
      {(open || closing) && (
        <ul role="menu" aria-label={t('settings.title')} className="flex flex-col items-end gap-1.5">
          {ITEMS.map((item, i) => {
            // reverse wave: the last item leaves first; its name goes before its icon
            const back = ITEMS.length - 1 - i;
            const labelDelay = open ? i * WAVE_STEP_MS + NAME_LAG_MS : back * WAVE_STEP_MS;
            const iconDelay = open ? i * WAVE_STEP_MS : back * WAVE_STEP_MS + NAME_LAG_MS;
            return (
            <li key={item.key} role="none">
              <button
                type="button"
                role={item.key === 'edges' ? 'menuitemcheckbox' : 'menuitem'}
                // "Edges" works (show/hide links); the others are still to come
                {...(item.key === 'edges'
                  ? { 'aria-checked': showEdges, onClick: () => setShowEdges(!showEdges), title: `${t('settings.edges')}: ${showEdges ? t('settings.on') : t('settings.off')}` }
                  : { 'aria-disabled': true, title: t('settings.soon') })}
                className={`flex items-center gap-2 text-xs ${item.key === 'edges' && !showEdges ? 'text-slate-500' : 'text-slate-200'}`}
              >
                <span
                  className={`${open ? 'wave-label' : 'wave-label-out'} rounded-full bg-slate-900/75 px-2.5 py-1 shadow backdrop-blur`}
                  style={{ animationDelay: `${labelDelay}ms` }}
                >
                  {t(`settings.${item.key}`)}
                </span>
                <span className={`${open ? 'wave-icon' : 'wave-icon-out'} ${chip}`} style={{ animationDelay: `${iconDelay}ms` }}>
                  <Icon d={item.icon} />
                </span>
              </button>
            </li>
            );
          })}
        </ul>
      )}
    </div>
  );
});
