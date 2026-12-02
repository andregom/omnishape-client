import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, setLanguage, SupportedLanguage } from '../i18n';

export const LanguageSwitcher = memo(function LanguageSwitcher() {
  const { t, i18n } = useTranslation();

  const handleChange = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    setLanguage(e.target.value as SupportedLanguage);
  }, []);

  return (
    <label className="flex items-center gap-1.5 text-xs text-slate-400">
      <span className="hidden sm:inline">{t('language.label')}</span>
      <select
        value={i18n.language}
        onChange={handleChange}
        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-200 outline-none focus:border-slate-500"
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang} value={lang}>
            {t(`language.${lang}`)}
          </option>
        ))}
      </select>
    </label>
  );
});
