// Utilitaires de localisation internationale (Section 15.6 : adresses, téléphones, dates/fuseaux, traduction produit)

export const INTERNATIONAL_COUNTRIES = [
  { name: 'Cameroun', code: 'CM', dialCode: '+237', currency: 'XAF', timezone: 'Africa/Douala', phonePlaceholder: '+237 6XX XXX XXX', addressHint: 'Quartier, Rue, Ville (ex: Akwa, Douala)' },
  { name: 'Chine', code: 'CN', dialCode: '+86', currency: 'CNY', timezone: 'Asia/Shanghai', phonePlaceholder: '+86 13X XXXX XXXX', addressHint: 'Province, City, District, Street & Building' },
  { name: 'Nigeria', code: 'NG', dialCode: '+234', currency: 'NGN', timezone: 'Africa/Lagos', phonePlaceholder: '+234 80X XXX XXXX', addressHint: 'Street Address, LGA, City, State' },
  { name: "Côte d'Ivoire", code: 'CI', dialCode: '+225', currency: 'XOF', timezone: 'Africa/Abidjan', phonePlaceholder: '+225 07 XX XX XX XX', addressHint: 'Commune, Quartier, Rue, Ville' },
  { name: 'Sénégal', code: 'SN', dialCode: '+221', currency: 'XOF', timezone: 'Africa/Dakar', phonePlaceholder: '+221 77 XXX XX XX', addressHint: 'Quartier, Villa/Immeuble, Ville' },
  { name: 'Gabon', code: 'GA', dialCode: '+241', currency: 'XAF', timezone: 'Africa/Libreville', phonePlaceholder: '+241 06 XX XX XX', addressHint: 'Quartier, Arrondissement, Ville' },
  { name: 'Congo', code: 'CG', dialCode: '+242', currency: 'XAF', timezone: 'Africa/Brazzaville', phonePlaceholder: '+242 06 XXX XXXX', addressHint: 'Quartier, Avenue, Ville' },
  { name: 'Ghana', code: 'GH', dialCode: '+233', currency: 'GHS', timezone: 'Africa/Accra', phonePlaceholder: '+233 24 XXX XXXX', addressHint: 'Digital Address / Street, City, Region' },
  { name: 'France', code: 'FR', dialCode: '+33', currency: 'EUR', timezone: 'Europe/Paris', phonePlaceholder: '+33 6 XX XX XX XX', addressHint: 'N° Rue, Code postal, Ville' },
  { name: 'Belgique', code: 'BE', dialCode: '+32', currency: 'EUR', timezone: 'Europe/Brussels', phonePlaceholder: '+32 4XX XX XX XX', addressHint: 'Rue N°, Code postal, Commune' },
  { name: 'Royaume-Uni', code: 'GB', dialCode: '+44', currency: 'GBP', timezone: 'Europe/London', phonePlaceholder: '+44 7XXX XXXXXX', addressHint: 'Street, City, Postcode' },
  { name: 'USA', code: 'US', dialCode: '+1', currency: 'USD', timezone: 'America/New_York', phonePlaceholder: '+1 XXX XXX XXXX', addressHint: 'Street, Apt, City, State, ZIP Code' },
  { name: 'Canada', code: 'CA', dialCode: '+1', currency: 'CAD', timezone: 'America/Toronto', phonePlaceholder: '+1 XXX XXX XXXX', addressHint: 'Street, City, Province, Postal Code' },
  { name: 'Turquie', code: 'TR', dialCode: '+90', currency: 'TRY', timezone: 'Europe/Istanbul', phonePlaceholder: '+90 5XX XXX XXXX', addressHint: 'Mahalle, Cadde, İlçe, İl' },
  { name: 'Émirats Arabes Unis', code: 'AE', dialCode: '+971', currency: 'AED', timezone: 'Asia/Dubai', phonePlaceholder: '+971 50 XXX XXXX', addressHint: 'Building, Street, Area, Emirate' },
  { name: 'Maroc', code: 'MA', dialCode: '+212', currency: 'MAD', timezone: 'Africa/Casablanca', phonePlaceholder: '+212 6XX XXXXXX', addressHint: 'N°, Rue, Quartier, Code postal, Ville' },
  { name: 'Allemagne', code: 'DE', dialCode: '+49', currency: 'EUR', timezone: 'Europe/Berlin', phonePlaceholder: '+49 1XX XXXXXXXX', addressHint: 'Straße Nr., PLZ, Stadt' },
  { name: 'Kenya', code: 'KE', dialCode: '+254', currency: 'KES', timezone: 'Africa/Nairobi', phonePlaceholder: '+254 7XX XXX XXX', addressHint: 'Building, Street, Town' }
];

export const getCountryMeta = (countryName = 'Cameroun') => {
  const lower = String(countryName || '').trim().toLowerCase();
  return INTERNATIONAL_COUNTRIES.find(c => c.name.toLowerCase() === lower) || INTERNATIONAL_COUNTRIES[0];
};

export const formatLocalizedDate = (dateValue, lang = 'fr', countryName = '') => {
  if (!dateValue) return '';
  try {
    const localeMap = { fr: 'fr-FR', en: 'en-US', zh: 'zh-CN', ar: 'ar-SA', es: 'es-ES', pt: 'pt-PT' };
    const locale = localeMap[lang] || 'fr-FR';
    const meta = countryName ? getCountryMeta(countryName) : null;
    const tz = meta?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Douala';
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: tz
    }).format(new Date(dateValue));
  } catch (e) {
    return new Date(dateValue).toLocaleDateString();
  }
};

export const getLocalizedProductText = (product, lang = 'fr') => {
  if (!product) return { name: '', description: '' };
  const baseLang = String(lang || 'fr').split('-')[0];
  const tr = product.translations && product.translations[baseLang];
  return {
    name: (tr && tr.name) ? tr.name : (product.name || ''),
    description: (tr && tr.description) ? tr.description : (product.description || '')
  };
};
