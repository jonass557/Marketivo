// Utilitaires partagés pour l'intégration iKeepay H2H (Payin, Payout, Verify, Webhook)

const COUNTRY_DIAL_CODES = {
  CM: '237',
  CI: '225',
  SN: '221',
  BF: '226',
  BJ: '229',
  ML: '223',
  TG: '228',
  GN: '224',
  GA: '241',
  CG: '242',
  CD: '243',
  NE: '227',
  TD: '235',
  CF: '236',
  KE: '254',
  NG: '234'
};

const COUNTRY_CURRENCIES = {
  CM: 'XAF',
  GA: 'XAF',
  CG: 'XAF',
  TD: 'XAF',
  CF: 'XAF',
  CI: 'XOF',
  SN: 'XOF',
  BF: 'XOF',
  BJ: 'XOF',
  ML: 'XOF',
  TG: 'XOF',
  NE: 'XOF',
  GN: 'GNF',
  CD: 'CDF',
  KE: 'KES',
  NG: 'NGN'
};

/**
 * Formate un numéro Mobile Money au format international sans '+' attendu par iKeepay
 * ex: ("656102843", "CM") => "237656102843"
 * ex: ("+237 656 10 28 43", "CM") => "237656102843"
 * ex: ("0700000000", "CI") => "2250700000000"
 */
const formatIkeepayPhone = (phoneNumber, countryCode = 'CM') => {
  const cleanCountry = String(countryCode || 'CM').toUpperCase().trim();
  let digits = String(phoneNumber || '').replace(/[^0-9]/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  const dial = COUNTRY_DIAL_CODES[cleanCountry];
  if (dial && digits && !digits.startsWith(dial)) {
    // Au Cameroun, un numéro local à 9 chiffres commence par 6 (pas de 0 initial)
    if (cleanCountry === 'CM' && digits.length === 10 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    digits = `${dial}${digits}`;
  }
  return digits;
};

/**
 * Détermine la devise iKeepay cohérente avec le pays sélectionné
 */
const resolveIkeepayCurrency = (countryCode = 'CM', fallbackCurrency = 'XAF') => {
  const cleanCountry = String(countryCode || 'CM').toUpperCase().trim();
  if (COUNTRY_CURRENCIES[cleanCountry]) {
    return COUNTRY_CURRENCIES[cleanCountry];
  }
  return String(fallbackCurrency || 'XAF').toUpperCase().trim();
};

/**
 * Extrait le VRAI statut de transaction iKeepay depuis `response.data.data.status`.
 * IMPORTANT : Ne JAMAIS confondre le champ top-level `response.data.status === "success"`
 * (qui indique uniquement que l'appel HTTP API a réussi) avec une transaction Mobile Money débitée (`"completed"`).
 */
const extractIkeepayTxStatus = (respData) => {
  if (!respData || typeof respData !== 'object') return 'pending';

  const nested = (respData.data && typeof respData.data === 'object') ? respData.data : null;
  const raw = String(
    nested?.status ||
    nested?.transaction_status ||
    respData.transaction_status ||
    ''
  ).toLowerCase().trim();

  if (raw === 'completed' || raw === 'paid' || raw === 'successful') {
    return 'completed';
  }
  if (['failed', 'cancelled', 'canceled', 'rejected', 'expired', 'error'].includes(raw)) {
    return 'failed';
  }

  // Si l'enveloppe elle-même indique un échec API
  const topStatus = String(respData.status || '').toLowerCase().trim();
  if (topStatus === 'error' || topStatus === 'failed') {
    return 'failed';
  }

  return 'pending';
};

const extractIkeepayProviderRef = (respData) => {
  if (!respData || typeof respData !== 'object') return '';
  return (
    respData?.data?.provider_reference ||
    respData?.provider_reference ||
    respData?.data?.reference ||
    ''
  );
};

const extractIkeepayPaymentLink = (respData) => {
  if (!respData || typeof respData !== 'object') return '';
  return (
    respData?.payment_link ||
    respData?.data?.payment_link ||
    respData?.redirect_url ||
    respData?.data?.redirect_url ||
    ''
  );
};

module.exports = {
  COUNTRY_DIAL_CODES,
  COUNTRY_CURRENCIES,
  formatIkeepayPhone,
  resolveIkeepayCurrency,
  extractIkeepayTxStatus,
  extractIkeepayProviderRef,
  extractIkeepayPaymentLink
};
