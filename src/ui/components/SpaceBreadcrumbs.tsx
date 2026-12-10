import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { spacePath } from '../../domain/model/Space';
import { useGraphStore } from '../store/graphStore';

/** "Root › Health › Exercises" over the canvas: each step goes back up to that space (ADR-004 D3). */
export const SpaceBreadcrumbs = memo(function SpaceBreadcrumbs() {
  const { t } = useTranslation();
  const nodes = useGraphStore((s) => s.nodes);
  const currentSpaceId = useGraphStore((s) => s.currentSpaceId);
  const enterSpace = useGraphStore((s) => s.enterSpace);
  const path = useMemo(() => spacePath(nodes, currentSpaceId), [nodes, currentSpaceId]);

  const crumbs = [{ id: null as string | null, title: t('nav.root') }, ...path.map((s) => ({ id: s.id, title: s.title }))];
  return (
    <nav
      aria-label={t('nav.breadcrumbs')}
      className="pointer-events-none absolute left-3 top-3 z-10 max-w-[calc(100%-1.5rem)]"
    >
      <ol className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-md bg-slate-950/70 px-2 py-1 text-xs text-slate-400 backdrop-blur">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={c.id ?? 'root'} className="flex min-w-0 items-center gap-1">
              {i > 0 && <span aria-hidden>›</span>}
              {last ? (
                <span aria-current="page" className="truncate font-medium text-slate-100">
                  {c.title}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => enterSpace(c.id)}
                  className="truncate rounded px-1 hover:bg-slate-800 hover:text-slate-100"
                >
                  {c.title}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
});
