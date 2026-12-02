import { memo } from 'react';
import { useTranslation } from 'react-i18next';

export const CalendarScreen = memo(function CalendarScreen() {
  const { t } = useTranslation();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <svg
        viewBox="0 0 24 24"
        className="h-10 w-10 text-slate-600"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path d="M8 2v4M16 2v4M3 9h18" />
      </svg>
      <h2 className="text-sm font-semibold text-slate-300">{t('calendar.title')}</h2>
      <p className="max-w-md text-xs leading-relaxed text-slate-500">{t('calendar.emptyState')}</p>
    </div>
  );
});
