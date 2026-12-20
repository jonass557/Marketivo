import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import fr from './locales/fr.json';
import en from './locales/en.json';
import zh from './locales/zh.json';
import ar from './locales/ar.json';
import es from './locales/es.json';
import pt from './locales/pt.json';

const savedLanguage = localStorage.getItem('language') || 'fr';

const applyDocumentDirection = (lng) => {
  const code = String(lng || 'fr').split('-')[0];
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.lang = code;
};

i18n
  .use(initReactI18next)
  .init({
    resources: {
      fr: { translation: fr },
      en: { translation: en },
      zh: { translation: zh },
      ar: { translation: ar },
      es: { translation: es },
      pt: { translation: pt }
    },
    lng: savedLanguage,
    fallbackLng: 'fr',
    interpolation: {
      escapeValue: false
    }
  });

applyDocumentDirection(savedLanguage);
i18n.on('languageChanged', applyDocumentDirection);

export default i18n;
