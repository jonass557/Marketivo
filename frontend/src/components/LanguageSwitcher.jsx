import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, ChevronDown } from 'lucide-react';

const LanguageSwitcher = () => {
  const { i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  const languages = [
    { code: 'fr', name: 'Français', flag: '🇫🇷', dir: 'ltr' },
    { code: 'en', name: 'English', flag: '🇬🇧', dir: 'ltr' },
    { code: 'zh', name: '中文', flag: '🇨🇳', dir: 'ltr' },
    { code: 'ar', name: 'العربية', flag: '🇸🇦', dir: 'rtl' },
    { code: 'es', name: 'Español', flag: '🇪🇸', dir: 'ltr' },
    { code: 'pt', name: 'Português', flag: '🇵🇹', dir: 'ltr' }
  ];

  const currentCode = (i18n.language || 'fr').split('-')[0];
  const currentLanguage = languages.find(lang => lang.code === currentCode) || languages[0];

  const changeLanguage = (lang) => {
    i18n.changeLanguage(lang.code);
    localStorage.setItem('language', lang.code);
    document.documentElement.dir = lang.dir;
    document.documentElement.lang = lang.code;
    setIsOpen(false);
  };

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-gray-700 transition-colors text-xs sm:text-sm text-white"
        title="Changer de langue"
      >
        <Globe size={15} />
        <span className="hidden sm:inline">{currentLanguage.flag} {currentLanguage.name}</span>
        <span className="sm:hidden">{currentLanguage.flag}</span>
        <ChevronDown size={13} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute right-0 top-full mt-2 bg-gray-800 rounded-lg shadow-xl border border-gray-700 z-50 w-44 py-2">
            <p className="px-4 py-1 text-[11px] text-gray-400 border-b border-gray-700 mb-1">Langue / Language</p>
            {languages.map((lang) => (
              <button
                key={lang.code}
                onClick={() => changeLanguage(lang)}
                className={`w-full flex items-center justify-between gap-2 px-4 py-2 text-left transition-colors ${
                  lang.code === currentCode
                    ? 'bg-orange-500 text-white'
                    : 'text-gray-200 hover:bg-gray-700'
                }`}
              >
                <span className="flex items-center gap-2.5 text-xs sm:text-sm font-medium">
                  <span>{lang.flag}</span>
                  <span>{lang.name}</span>
                </span>
                {lang.dir === 'rtl' && (
                  <span className="text-[10px] opacity-75">RTL</span>
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export default LanguageSwitcher;
