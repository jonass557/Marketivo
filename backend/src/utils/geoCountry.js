const axios = require('axios');

const DEMO_EMAILS = new Set([
  'admin@marketivo.com',
  'admin@myshop.cm',
  'vendeur@marketivo.com',
  'vendor@marketivo.com',
  'user@myshop.cm',
  'acheteur@marketivo.com',
  'livreur@marketivo.com',
  'transitaire@marketivo.com'
]);

const COUNTRY_CODE_TO_NAME = {
  CM: 'Cameroun',
  CN: 'Chine',
  NG: 'Nigeria',
  CI: "Côte d'Ivoire",
  SN: 'Sénégal',
  BF: 'Burkina Faso',
  BJ: 'Bénin',
  TG: 'Togo',
  GA: 'Gabon',
  CG: 'Congo',
  CD: 'RD Congo',
  GH: 'Ghana',
  KE: 'Kenya',
  ZA: 'Afrique du Sud',
  MA: 'Maroc',
  TN: 'Tunisie',
  FR: 'France',
  GB: 'Royaume-Uni',
  UK: 'Royaume-Uni',
  DE: 'Allemagne',
  BE: 'Belgique',
  CH: 'Suisse',
  IT: 'Italie',
  ES: 'Espagne',
  TR: 'Turquie',
  AE: 'Émirats Arabes Unis',
  US: 'USA',
  CA: 'Canada'
};

const COUNTRY_ALIASES = {
  cameroon: 'Cameroun',
  cameroun: 'Cameroun',
  china: 'Chine',
  chine: 'Chine',
  'ivory coast': "Côte d'Ivoire",
  "cote d'ivoire": "Côte d'Ivoire",
  "côte d'ivoire": "Côte d'Ivoire",
  senegal: 'Sénégal',
  sénégal: 'Sénégal',
  nigeria: 'Nigeria',
  ghana: 'Ghana',
  gabon: 'Gabon',
  congo: 'Congo',
  'dr congo': 'RD Congo',
  'rd congo': 'RD Congo',
  togo: 'Togo',
  benin: 'Bénin',
  bénin: 'Bénin',
  'burkina faso': 'Burkina Faso',
  morocco: 'Maroc',
  maroc: 'Maroc',
  france: 'France',
  uk: 'Royaume-Uni',
  'united kingdom': 'Royaume-Uni',
  'royaume-uni': 'Royaume-Uni',
  germany: 'Allemagne',
  allemagne: 'Allemagne',
  belgium: 'Belgique',
  belgique: 'Belgique',
  turkey: 'Turquie',
  turkiye: 'Turquie',
  turquie: 'Turquie',
  uae: 'Émirats Arabes Unis',
  'united arab emirates': 'Émirats Arabes Unis',
  'émirats arabes unis': 'Émirats Arabes Unis',
  usa: 'USA',
  'united states': 'USA',
  canada: 'Canada'
};

const normalizeCountryName = (raw) => {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (COUNTRY_CODE_TO_NAME[s.toUpperCase()]) {
    return COUNTRY_CODE_TO_NAME[s.toUpperCase()];
  }
  const lower = s.toLowerCase();
  return COUNTRY_ALIASES[lower] || s;
};

const areSameCountries = (a, b) => {
  const na = normalizeCountryName(a).toLowerCase();
  const nb = normalizeCountryName(b).toLowerCase();
  if (!na || !nb) return false;
  return na === nb;
};

const isDemoAccountUser = (userOrEmail) => {
  if (!userOrEmail) return false;
  if (typeof userOrEmail === 'string') {
    return DEMO_EMAILS.has(userOrEmail.trim().toLowerCase());
  }
  if (userOrEmail.isDemoAccount) return true;
  if (userOrEmail.email && DEMO_EMAILS.has(String(userOrEmail.email).trim().toLowerCase())) {
    return true;
  }
  return false;
};

const extractClientIp = (req) => {
  const xff = req.headers['x-forwarded-for'];
  let ip = '';
  if (typeof xff === 'string' && xff.trim()) {
    ip = xff.split(',')[0].trim();
  } else {
    ip = req.headers['cf-connecting-ip'] || req.headers['x-real-ip'] || req.ip || req.connection?.remoteAddress || '';
  }
  ip = String(ip).replace(/^::ffff:/, '').trim();
  return ip;
};

const isPrivateOrLocalIp = (ip) => {
  if (!ip) return true;
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) return true;
  return false;
};

/**
 * Détecte automatiquement le pays réel d'origine depuis les en-têtes proxy/CDN ou une API GeoIP publique.
 * Ne fait jamais confiance au corps de requête client pour contourner le contrôle géographique.
 */
const detectCountryFromRequest = async (req) => {
  const ip = extractClientIp(req);

  // 1. En-têtes edge/CDN standards (Cloudflare, Vercel, CloudFront)
  const edgeCountryCode = (
    req.headers['cf-ipcountry'] ||
    req.headers['x-vercel-ip-country'] ||
    req.headers['cloudfront-viewer-country'] ||
    req.headers['x-country-code'] ||
    ''
  ).toString().trim().toUpperCase();

  if (edgeCountryCode && edgeCountryCode !== 'XX' && edgeCountryCode !== 'T1') {
    const countryName = COUNTRY_CODE_TO_NAME[edgeCountryCode] || edgeCountryCode;
    return {
      detected: true,
      countryCode: edgeCountryCode,
      countryName,
      ip,
      source: 'edge-header'
    };
  }

  // 2. En test / local / IP privée, éviter de bloquer si aucune IP publique n'est fournie
  if (isPrivateOrLocalIp(ip)) {
    return {
      detected: false,
      countryCode: '',
      countryName: '',
      ip,
      source: 'local'
    };
  }

  // 3. Requête GeoIP publique pour IP réelle (ipwho.is puis fallback ipapi.co)
  try {
    const resp = await axios.get(`https://ipwho.is/${encodeURIComponent(ip)}`, { timeout: 3000 });
    if (resp.data && resp.data.success !== false && (resp.data.country_code || resp.data.country)) {
      const code = String(resp.data.country_code || '').toUpperCase();
      const name = normalizeCountryName(code ? (COUNTRY_CODE_TO_NAME[code] || resp.data.country) : resp.data.country);
      return {
        detected: Boolean(name),
        countryCode: code,
        countryName: name,
        ip,
        source: 'ipwho.is'
      };
    }
  } catch (_) {
    // Fallback
  }

  try {
    const resp2 = await axios.get(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, { timeout: 3000 });
    if (resp2.data && !resp2.data.error && (resp2.data.country_code || resp2.data.country_name)) {
      const code = String(resp2.data.country_code || '').toUpperCase();
      const name = normalizeCountryName(code ? (COUNTRY_CODE_TO_NAME[code] || resp2.data.country_name) : resp2.data.country_name);
      return {
        detected: Boolean(name),
        countryCode: code,
        countryName: name,
        ip,
        source: 'ipapi.co'
      };
    }
  } catch (_) {
    // Ignorer si indisponible
  }

  return {
    detected: false,
    countryCode: '',
    countryName: '',
    ip,
    source: 'unavailable'
  };
};

module.exports = {
  DEMO_EMAILS,
  COUNTRY_CODE_TO_NAME,
  normalizeCountryName,
  areSameCountries,
  isDemoAccountUser,
  extractClientIp,
  isPrivateOrLocalIp,
  detectCountryFromRequest
};
