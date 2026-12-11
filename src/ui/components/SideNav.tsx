import { memo, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NodeType } from '../../domain/model/NodeType';
import { isSpace, presetEntries, presetsOf, SpacePreset, spacePath, spaceTree, SpaceTreeItem } from '../../domain/model/Space';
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
  showShortcuts,
}: {
  item: SpaceTreeItem;
  depth: number;
  currentSpaceId: string | null;
  expanded: ReadonlySet<string>;
  toggle(id: string): void;
  showShortcuts: boolean;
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
      {/* the selected space shows its shortcuts right under it */}
      {currentSpaceId === node.id && showShortcuts && (
        <div style={{ paddingLeft: depth * 12 + 16 }}>
          <SpaceShortcuts spaceId={node.id} />
        </div>
      )}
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
              showShortcuts={showShortcuts}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * Shortcuts of the selected space (its own + inherited), in a fixed-height scroll box under
 * its tree item: name on the left, "+" on the right. "Edit" renames, reorders and removes
 * them; a change is saved in the space that owns the shortcut (an inherited one says where).
 */
function SpaceShortcuts({ spaceId }: { spaceId: string }) {
  const { t } = useTranslation();
  const nodes = useGraphStore((s) => s.nodes);
  const openCreate = useGraphStore((s) => s.openCreate);
  const setSpacePresets = useGraphStore((s) => s.setSpacePresets);
  const [editing, setEditing] = useState(false);
  const entries = useMemo(() => presetEntries(nodes, spaceId), [nodes, spaceId]);
  const titleOf = (id: string) => nodes.find((n) => n.id === id)?.title ?? '';
  const space = titleOf(spaceId);

  /** Applies a change to the owner space's own list. */
  const edit = (ownerId: string, change: (list: SpacePreset[]) => SpacePreset[]) => {
    const owner = nodes.find((n) => n.id === ownerId);
    if (owner) void setSpacePresets(ownerId, change(presetsOf(owner)));
  };
  const move = (ownerId: string, id: string, by: -1 | 1) =>
    edit(ownerId, (list) => {
      const i = list.findIndex((p) => p.id === id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const subspace: SpacePreset = { id: 'space', label: t('preset.space'), type: NodeType.SPACE };
  const iconButton = 'shrink-0 rounded px-1 text-[11px] text-slate-500 hover:bg-slate-800 hover:text-slate-200';

  return (
    <section aria-label={t('nav.presetsIn', { space })} className="mb-1 mt-0.5 rounded-md border border-slate-800/80 bg-slate-900/40">
      <ul className="max-h-44 overflow-y-auto py-1">
        {entries.map(({ preset, spaceId: owner }) => (
          <li key={preset.id} className="flex items-center gap-1 px-1.5">
            {editing ? (
              <>
                <input
                  defaultValue={preset.label}
                  aria-label={t('shortcut.rename', { preset: preset.label })}
                  onBlur={(e) => {
                    const label = e.target.value.trim();
                    if (label && label !== preset.label) {
                      edit(owner, (list) => list.map((p) => (p.id === preset.id ? { ...p, label } : p)));
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="my-0.5 min-w-0 flex-1 rounded border border-slate-700 bg-slate-950/70 px-1.5 py-0.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                />
                <button type="button" onClick={() => move(owner, preset.id, -1)} aria-label={t('shortcut.moveUp', { preset: preset.label })} className={iconButton}>
                  ↑
                </button>
                <button type="button" onClick={() => move(owner, preset.id, 1)} aria-label={t('shortcut.moveDown', { preset: preset.label })} className={iconButton}>
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => edit(owner, (list) => list.filter((p) => p.id !== preset.id))}
                  aria-label={t('shortcut.remove', { preset: preset.label })}
                  className={`${iconButton} hover:text-red-300`}
                >
                  ✕
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => openCreate(preset)}
                aria-label={`+ ${preset.label}`}
                className="group flex min-w-0 flex-1 items-center gap-1.5 rounded px-1.5 py-1 text-left text-xs text-slate-300 hover:bg-slate-800/70 hover:text-slate-100"
              >
                <span className="min-w-0 flex-1 truncate">{preset.label}</span>
                {owner !== spaceId && <span className="shrink-0 truncate text-[10px] text-slate-500">{titleOf(owner)}</span>}
                <span aria-hidden className="shrink-0 text-sm leading-none text-sky-400 group-hover:text-sky-300">
                  +
                </span>
              </button>
            )}
          </li>
        ))}
        {!editing && (
          <li className="px-1.5">
            <button
              type="button"
              onClick={() => openCreate(subspace)}
              aria-label={`+ ${subspace.label}`}
              className="group flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-xs text-slate-400 hover:bg-slate-800/70 hover:text-slate-100"
            >
              <span className="min-w-0 flex-1 truncate">{subspace.label}</span>
              <span aria-hidden className="shrink-0 text-sm leading-none text-sky-400 group-hover:text-sky-300">
                +
              </span>
            </button>
          </li>
        )}
      </ul>
      <div className="flex items-center justify-end gap-2 border-t border-slate-800/80 px-2 py-0.5">
        {editing && <span className="mr-auto truncate text-[10px] text-slate-500">{t('shortcut.editHint')}</span>}
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="rounded px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-800 hover:text-slate-200"
        >
          {editing ? t('shortcut.done') : t('shortcut.edit')}
        </button>
      </div>
    </section>
  );
}

/**
 * Navigation (ADR-004 D2/D3/D6): the tree of spaces at any depth. The selected space shows
 * its shortcuts (presets) in a compact box right under it, instead of a long list below.
 */
export const SideNav = memo(function SideNav() {
  const { t } = useTranslation();
  const nodes = useGraphStore((s) => s.nodes);
  const currentSpaceId = useGraphStore((s) => s.currentSpaceId);
  const mode = useGraphStore((s) => s.mode);
  const enterSpace = useGraphStore((s) => s.enterSpace);
  const setSpaceDisabled = useGraphStore((s) => s.setSpaceDisabled);

  const tree = useMemo(() => spaceTree(nodes), [nodes]);
  const path = useMemo(() => spacePath(nodes, currentSpaceId), [nodes, currentSpaceId]);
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

  const disabled = nodes.filter((n) => !n.deleted && n.metadata.disabled === true && isSpace(n));

  return (
    <nav aria-label={t('nav.spaces')} className="h-full">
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
            showShortcuts={mode !== 'signedOut'}
          />
        ))}
      </ul>
      {disabled.length > 0 && (
        <details className="mt-3 border-t border-slate-800 px-2 pt-2 text-[11px] text-slate-500">
          <summary className="cursor-pointer select-none">{t('nav.disabled', { count: disabled.length })}</summary>
          <ul className="mt-1 flex flex-col gap-0.5">
            {disabled.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2">
                <span className="truncate">{s.title}</span>
                <button
                  type="button"
                  onClick={() => void setSpaceDisabled(s.id, false)}
                  className="shrink-0 rounded px-1.5 py-0.5 text-sky-400 hover:bg-sky-500/10"
                >
                  {t('nav.enable')}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </nav>
  );
});
