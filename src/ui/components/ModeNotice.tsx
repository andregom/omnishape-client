import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { IS_DEMO } from '../appMode';
import { useGraphStore } from '../store/graphStore';

/**
 * Overlay that tells the visitor which flavor they are in:
 * demo build → "nothing leaves your browser"; real app signed out → "sign in to start".
 */
export const ModeNotice = memo(function ModeNotice() {
  const { t } = useTranslation();
  const mode = useGraphStore((s) => s.mode);

  if (IS_DEMO) {
    return (
      <p
        data-testid="demo-notice"
        className="pointer-events-none absolute bottom-3 left-3 rounded bg-slate-900/80 px-2 py-1 text-xs text-slate-400"
      >
        {t('mode.demo')}
      </p>
    );
  }

  if (mode !== 'signedOut') return null;

  return (
    <div
      data-testid="signed-out-notice"
      className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
    >
      <div className="max-w-sm rounded border border-slate-800 bg-slate-900/90 p-4 text-center text-sm text-slate-300">
        <p className="font-medium text-slate-100">{t('mode.signedOutTitle')}</p>
        <p className="mt-1 text-slate-400">{t('mode.signedOutBody')}</p>
      </div>
    </div>
  );
});
