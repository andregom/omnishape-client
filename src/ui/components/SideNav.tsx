import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useGraphStore } from '../store/graphStore';

export interface NavCategory {
  id: string;
  icon: string;
}

export const NAV_CATEGORIES: readonly NavCategory[] = [
  { id: 'personalDevelopment', icon: 'M12 6l-8 4 8 4 8-4-8-4zm-6 6.6V15c0 1.7 2.7 3 6 3s6-1.3 6-3v-2.4' },
  { id: 'professionalDashboard', icon: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z' },
  { id: 'readings', icon: 'M4 5c2.5-1 5.5-1 8 1 2.5-2 5.5-2 8-1v13c-2.5-1-5.5-1-8 1-2.5-2-5.5-2-8-1V5z' },
  { id: 'health', icon: 'M12 21C7 16.5 3 13 3 9a5 5 0 019-3 5 5 0 019 3c0 4-4 7.5-9 12z' },
  { id: 'exercises', icon: 'M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10' },
  { id: 'homeAndChores', icon: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10' },
  { id: 'dayToDayLife', icon: 'M12 3v2M12 19v2M3 12h2M19 12h2M12 8a4 4 0 100 8 4 4 0 000-8z' },
] as const;

const NavItem = memo(function NavItem({
  category,
  active,
  label,
  onSelect,
}: {
  category: NavCategory;
  active: boolean;
  label: string;
  onSelect: (id: string) => void;
}) {
  const handleClick = useCallback(() => onSelect(category.id), [onSelect, category.id]);
  return (
    <li>
      <button
        type="button"
        onClick={handleClick}
        aria-current={active ? 'page' : undefined}
        className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs transition-colors ${
          active
            ? 'bg-slate-800 font-medium text-slate-100'
            : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
        }`}
      >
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
          <path d={category.icon} />
        </svg>
        <span className="min-w-0 flex-1 truncate">{label}</span>
      </button>
    </li>
  );
});

export const SideNav = memo(function SideNav() {
  const { t } = useTranslation();
  const category = useGraphStore((s) => s.category);
  const selectCategory = useGraphStore((s) => s.selectCategory);

  return (
    <nav aria-label={t('nav.personalDevelopment')} className="h-full">
      <ul className="flex flex-col gap-0.5">
        {NAV_CATEGORIES.map((c) => (
          <NavItem
            key={c.id}
            category={c}
            active={category === c.id}
            label={t(`nav.${c.id}`)}
            onSelect={selectCategory}
          />
        ))}
      </ul>
    </nav>
  );
});
