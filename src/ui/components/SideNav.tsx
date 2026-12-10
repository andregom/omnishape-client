import { memo, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NodeType } from '../../domain/model/NodeType';
import { effectivePresets, SpacePreset, spacePath, spaceTree, SpaceTreeItem } from '../../domain/model/Space';
import { useGraphStore } from '../store/graphStore';

/** Icons of the default root spaces (by `metadata.catalogKey`); other spaces get SPACE_ICON. */
const CATALOG_ICONS: Readonly<Record<string, string>> = {
  personalDevelopment: 'M12 6l-8 4 8 4 8-4-8-4zm-6 6.6V15c0 1.7 2.7 3 6 3s6-1.3 6-3v-2.4',
  professionalDashboard: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  readings: 'M4 5c2.5-1 5.5-1 8 1 2.5-2 5.5-2 8-1v13c-2.5-1-5.5-1-8 1-2.5-2-5.5-2-8-1V5z',
  health: 'M12 21C7 16.5 3 13 3 9a5 5 0 019-3 5 5 0 019 3c0 4-4 7.5-9 12z',
  exercises: 'M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10',
  homeAndChores: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  dayToDayLife: 'M12 3v2M12 19v2M3 12h2M19 12h2M12 8a4 4 0 100 8 4 4 0 000-8z',
};
const SPACE_ICON = 'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM12 12l8-4.5M12 12v9M12 12L4 7.5';
const ROOT_ICON = 'M4 12a8 8 0 1016 0 8 8 0 00-16 0zM12 4v16M4 12h16';

function Icon({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}

const itemClass = (active: boolean) =>
  `flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 py-2 text-left text-xs transition-colors ${
    active ? 'bg-slate-800 font-medium text-slate-100' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
  }`;

function SpaceBranch({
  item,
  depth,
  currentSpaceId,
  expanded,
  toggle,
}: {
  item: SpaceTreeItem;
  depth: number;
  currentSpaceId: string | null;
  expanded: ReadonlySet<string>;
  toggle(id: string): void;
}) {
  const { t } = useTranslation();
  const enterSpace = useGraphStore((s) => s.enterSpace);
  const { node, children } = item;
  const open = expanded.has(node.id);
  const catalogKey = typeof node.metadata.catalogKey === 'string' ? node.metadata.catalogKey : '';
  return (
    <li>
      <div className="flex items-center" style={{ paddingLeft: depth * 12 }}>
        {children.length > 0 ? (
          <button
            type="button"
            onClick={() => toggle(node.id)}
            aria-expanded={open}
            aria-label={t(open ? 'nav.collapse' : 'nav.expand', { space: node.title })}
            className="w-4 shrink-0 rounded text-[10px] text-slate-500 hover:text-slate-200"
          >
            {open ? '▾' : '▸'}
          </button>
        ) : (
          <span className="w-4 shrink-0" aria-hidden />
        )}
        <button
          type="button"
          onClick={() => enterSpace(node.id)}
          aria-current={currentSpaceId === node.id ? 'page' : undefined}
          className={itemClass(currentSpaceId === node.id)}
        >
          <Icon d={CATALOG_ICONS[catalogKey] ?? SPACE_ICON} />
          <span className="min-w-0 flex-1 truncate">{node.title}</span>
        </button>
      </div>
      {open && children.length > 0 && (
        <ul className="flex flex-col gap-0.5">
          {children.map((c) => (
            <SpaceBranch
              key={c.node.id}
              item={c}
              depth={depth + 1}
              currentSpaceId={currentSpaceId}
              expanded={expanded}
              toggle={toggle}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * Navigation (ADR-004 D2/D3/D6): the tree of spaces (any depth) and the quick-create presets
 * of the space being shown, inherited from its ancestors.
 */
export const SideNav = memo(function SideNav() {
  const { t } = useTranslation();
  const nodes = useGraphStore((s) => s.nodes);
  const currentSpaceId = useGraphStore((s) => s.currentSpaceId);
  const mode = useGraphStore((s) => s.mode);
  const enterSpace = useGraphStore((s) => s.enterSpace);
  const openCreate = useGraphStore((s) => s.openCreate);

  const tree = useMemo(() => spaceTree(nodes), [nodes]);
  const path = useMemo(() => spacePath(nodes, currentSpaceId), [nodes, currentSpaceId]);
  const presets = useMemo(() => effectivePresets(nodes, currentSpaceId), [nodes, currentSpaceId]);
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  // the path to the current space is always open; other branches follow the user's toggles
  const expanded = useMemo(() => {
    const set = new Set(toggled);
    for (const s of path) set.add(s.id);
    return set;
  }, [toggled, path]);
  const toggle = (id: string) =>
    setToggled((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // a subspace can always be created, whatever the space's own presets are
  const subspace: SpacePreset = { id: 'space', label: t('preset.space'), type: NodeType.SPACE };
  const creatable = mode !== 'signedOut';

  return (
    <div className="flex h-full flex-col gap-4">
      <nav aria-label={t('nav.spaces')}>
        <ul className="flex flex-col gap-0.5">
          <li className="flex items-center">
            <span className="w-4 shrink-0" aria-hidden />
            <button
              type="button"
              onClick={() => enterSpace(null)}
              aria-current={currentSpaceId === null ? 'page' : undefined}
              className={itemClass(currentSpaceId === null)}
            >
              <Icon d={ROOT_ICON} />
              <span className="min-w-0 flex-1 truncate">{t('nav.root')}</span>
            </button>
          </li>
          {tree.map((item) => (
            <SpaceBranch
              key={item.node.id}
              item={item}
              depth={0}
              currentSpaceId={currentSpaceId}
              expanded={expanded}
              toggle={toggle}
            />
          ))}
        </ul>
      </nav>

      {creatable && (
        <section aria-labelledby="presets-heading" className="border-t border-slate-800 pt-3">
          <h2 id="presets-heading" className="mb-1.5 px-2 text-[11px] uppercase tracking-wide text-slate-500">
            {t('nav.presets')}
          </h2>
          <ul className="flex flex-col gap-0.5">
            {[...presets, subspace].map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => openCreate(p)}
                  className="w-full truncate rounded-md px-2 py-1.5 text-left text-xs text-sky-300/90 hover:bg-slate-900 hover:text-sky-200"
                >
                  + {p.label}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
});
