import { memo, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { NodeType } from '../../domain/model/NodeType';
import { GraphNode } from '../../domain/model/GraphNode';
import { childCount, isDefaultSpace, isSpace, presetEntries, presetsOf, SpacePreset, spacePath, spaceTree, SpaceTreeItem } from '../../domain/model/Space';
import { useGraphStore } from '../store/graphStore';
import { SPACE_CATALOG_ICONS } from '../nodeIcons';

/** Icons of the default root spaces: shared with the 3D cards (ui/nodeIcons.ts). */
const CATALOG_ICONS = SPACE_CATALOG_ICONS;
const SPACE_ICON = 'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM12 12l8-4.5M12 12v9M12 12L4 7.5';
const ROOT_ICON = 'M4 12a8 8 0 1016 0 8 8 0 00-16 0zM12 4v16M4 12h16';
const TRASH_ICON = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6';
const DISABLE_ICON = 'M12 21a9 9 0 100-18 9 9 0 000 18zM5.6 5.6l12.8 12.8';
const COLLAPSE_ICON = 'M15 6l-6 6 6 6M20 4v16';
const EXPAND_ICON = 'M9 6l6 6-6 6M4 4v16';

const spaceIcon = (node: GraphNode) =>
  CATALOG_ICONS[typeof node.metadata.catalogKey === 'string' ? node.metadata.catalogKey : ''] ?? SPACE_ICON;

/**
 * Removing a space from the tree, by the same rules as its panel (ADR-005): a default space is
 * disabled (reversible); an empty one is deleted with Undo; one with content opens the panel's
 * choice (move its content up, or delete everything after typing its name).
 */
function RemoveSpace({ node, visible }: { node: GraphNode; visible: boolean }) {
  const { t } = useTranslation();
  const nodes = useGraphStore((s) => s.nodes);
  const deleteNode = useGraphStore((s) => s.deleteNode);
  const setSpaceDisabled = useGraphStore((s) => s.setSpaceDisabled);
  const selectNode = useGraphStore((s) => s.selectNode);
  const bringPanelForward = useGraphStore((s) => s.bringPanelForward);
  const fixed = isDefaultSpace(node);
  const label = t(fixed ? 'nav.disableSpace' : 'nav.deleteSpace', { space: node.title });
  return (
    <button
      type="button"
      onClick={() => {
        if (fixed) {
          void setSpaceDisabled(node.id, true);
        } else if (childCount(nodes, node.id) === 0) {
          void deleteNode(node.id);
        } else {
          selectNode(node.id);
          bringPanelForward(true);
          setTimeout(() => document.getElementById('node-delete')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
        }
      }}
      aria-label={label}
      title={label}
      className={`shrink-0 rounded p-1 text-slate-500 transition-opacity hover:bg-slate-800 hover:text-red-300 focus-visible:opacity-100 group-hover/row:opacity-100 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <Icon d={fixed ? DISABLE_ICON : TRASH_ICON} small />
    </button>
  );
}

function Icon({ d, small }: { d: string; small?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${small ? 'h-3.5 w-3.5' : 'h-4 w-4'} shrink-0`}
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
      <div className="group/row flex items-center" style={{ paddingLeft: depth * 12 }}>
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
        {/* always visible on the current space (touch has no hover), on hover for the others */}
        <RemoveSpace node={node} visible={currentSpaceId === node.id} />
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
  const removeShortcut = useGraphStore((s) => s.removeShortcut);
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
                  onClick={() => void removeShortcut(owner, preset.id)}
                  aria-label={t('shortcut.remove', { preset: preset.label })}
                  className={`${iconButton} hover:text-red-300`}
                >
                  ✕
                </button>
              </>
            ) : (
              <div className="shortcut-row flex min-w-0 flex-1 items-center">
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
                {/* remove right where it was created: on hover/focus, always on touch screens; undoable */}
                <button
                  type="button"
                  onClick={() => void removeShortcut(owner, preset.id)}
                  aria-label={t('shortcut.remove', { preset: preset.label })}
                  title={t('shortcut.remove', { preset: preset.label })}
                  className="shortcut-remove shrink-0 rounded px-1 text-[11px] text-slate-500 hover:bg-slate-800 hover:text-red-300"
                >
                  ✕
                </button>
              </div>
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
  const collapsed = useGraphStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useGraphStore((s) => s.toggleSidebar);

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
  const toggleLabel = t(collapsed ? 'nav.expandSidebar' : 'nav.collapseSidebar');
  const toggleButton = (
    <button
      type="button"
      onClick={toggleSidebar}
      aria-label={toggleLabel}
      aria-expanded={!collapsed}
      title={toggleLabel}
      className="mb-2 flex h-8 w-full items-center justify-end rounded-md px-2 text-slate-500 hover:bg-slate-900 hover:text-slate-200"
    >
      <Icon d={collapsed ? EXPAND_ICON : COLLAPSE_ICON} />
    </button>
  );

  // retracted: icons only, each with a tooltip (hover/focus) and its name for screen readers;
  // the current space's path stays reachable even when it is nested
  // the bar owns its width: the retracted state narrows it to the icons (layout tokens in index.css)
  const shell = (children: ReactNode) => (
    <aside
      style={{ width: collapsed ? 'var(--sidebar-w-collapsed)' : 'var(--sidebar-w)' }}
      className={`relative z-20 shrink-0 border-r border-slate-800 py-3 transition-[width] duration-300 ease-out ${
        // retracted: tooltips must overflow the narrow bar (few icons, nothing to scroll)
        collapsed ? 'overflow-visible px-1.5' : 'overflow-y-auto overflow-x-hidden px-2'
      }`}
    >
      {children}
    </aside>
  );

  if (collapsed) {
    const top = tree.map((item) => item.node);
    const nested = path.filter((s) => !top.some((n) => n.id === s.id));
    const item = (id: string | null, label: string, d: string, inset = false) => (
      <li key={id ?? 'root'} className="relative">
        <button
          type="button"
          onClick={() => enterSpace(id)}
          aria-current={currentSpaceId === id ? 'page' : undefined}
          aria-label={label}
          className={`nav-tip-host group flex h-10 w-full items-center justify-center rounded-md transition-colors ${
            currentSpaceId === id ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
          } ${inset ? 'scale-90' : ''}`}
        >
          <Icon d={d} />
          <span role="tooltip" className="nav-tip">
            {label}
          </span>
        </button>
      </li>
    );
    return shell(
      <nav aria-label={t('nav.spaces')} className="h-full">
        {toggleButton}
        <ul className="flex flex-col gap-0.5">
          {item(null, t('nav.root'), ROOT_ICON)}
          {top.map((n) => item(n.id, n.title, spaceIcon(n)))}
          {nested.map((n) => item(n.id, n.title, spaceIcon(n), true))}
        </ul>
      </nav>,
    );
  }

  return shell(
    <nav aria-label={t('nav.spaces')} className="h-full">
      {toggleButton}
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
    </nav>,
  );
});
