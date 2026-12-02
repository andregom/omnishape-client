import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import ptBR from './locales/pt-BR.json';

export const SUPPORTED_LANGUAGES = ['en', 'pt-BR'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('omnishape.lang') : null;
const browserLang = typeof navigator !== 'undefined' ? navigator.language : 'en';
const initial: SupportedLanguage = SUPPORTED_LANGUAGES.includes(stored as SupportedLanguage)
  ? (stored as SupportedLanguage)
  : browserLang.toLowerCase().startsWith('pt')
    ? 'pt-BR'
    : 'en';

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    'pt-BR': { translation: ptBR },
  },
  lng: initial,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

export function setLanguage(lang: SupportedLanguage): void {
  localStorage.setItem('omnishape.lang', lang);
  void i18n.changeLanguage(lang);
}

export default i18n;
