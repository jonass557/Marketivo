const axios = require('axios');

const SUPPORTED_LANGUAGES = ['fr', 'en', 'zh', 'ar', 'es', 'pt'];

/**
 * Traduit un texte vers la langue cible via l'endpoint public Google Translate,
 * avec repli sécurisé sur le texte source en cas d'indisponibilité réseau.
 */
const translateText = async (text, targetLang, sourceLang = 'auto') => {
  const clean = String(text || '').trim();
  if (!clean || !SUPPORTED_LANGUAGES.includes(targetLang)) return clean;

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(clean)}`;
    const resp = await axios.get(url, { timeout: 6000 });
    const chunks = resp.data?.[0];
    if (Array.isArray(chunks)) {
      const translated = chunks.map(c => c?.[0] || '').join('').trim();
      if (translated) return translated;
    }
  } catch (err) {
    // Repli silencieux : ne jamais bloquer la création de produit
  }

  return clean;
};

/**
 * Génère les traductions multilingues (name & description) pour un produit.
 */
const translateProductContent = async ({ name = '', description = '', targetLanguages = ['en', 'fr', 'zh', 'ar', 'es', 'pt'], sourceLang = 'auto' }) => {
  const langs = targetLanguages.filter(l => SUPPORTED_LANGUAGES.includes(l));
  const translations = {};

  await Promise.all(langs.map(async (lang) => {
    const [translatedName, translatedDesc] = await Promise.all([
      translateText(name, lang, sourceLang),
      translateText(description, lang, sourceLang)
    ]);
    translations[lang] = {
      name: translatedName,
      description: translatedDesc,
      autoTranslated: true,
      updatedAt: new Date().toISOString()
    };
  }));

  return translations;
};

module.exports = {
  SUPPORTED_LANGUAGES,
  translateText,
  translateProductContent
};
