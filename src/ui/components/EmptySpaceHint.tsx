import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useGraphStore } from '../store/graphStore';

/**
 * A new space starts empty and the 3D scene is then just dark: say so, and point at the
 * shortcuts / "+ Node" so the user knows what to do next (and that nothing is broken).
 */
export const EmptySpaceHint = memo(function EmptySpaceHint() {
  const { t } = useTranslation();
  const empty = useGraphStore((s) => s.visibleNodes.length === 0);
  const mode = useGraphStore((s) => s.mode);
  const space = useGraphStore((s) => s.nodes.find((n) => n.id === s.currentSpaceId)?.title);
  if (!empty || mode === 'signedOut') return null;
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
      <div role="status" className="max-w-sm rounded-lg border border-slate-800 bg-slate-950/80 px-4 py-3 text-center">
        <p className="text-sm font-medium text-slate-200">
          {space ? t('empty.spaceTitle', { space }) : t('empty.rootTitle')}
        </p>
        <p className="mt-1 text-xs text-slate-400">{t('empty.hint')}</p>
      </div>
    </div>
  );
});
