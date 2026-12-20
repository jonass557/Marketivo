// Logistique transfrontalière, poids volumétrique, transporteurs internationaux et douane (Sections 15.4 & 15.5)

const VOLUMETRIC_DIVISOR = 5000; // Standard aérien international : (L × l × h en cm) / 5000

const CARRIERS = {
  DHL: {
    code: 'DHL',
    name: 'DHL Express International',
    baseFeeXaf: 18000,
    perKgXaf: 9500,
    minDays: 3,
    maxDays: 6,
    trackingTemplate: 'https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id={TRACKING}'
  },
  FEDEX: {
    code: 'FEDEX',
    name: 'FedEx International Priority',
    baseFeeXaf: 16500,
    perKgXaf: 9000,
    minDays: 4,
    maxDays: 7,
    trackingTemplate: 'https://www.fedex.com/fedextrack/?trknbr={TRACKING}'
  },
  UPS: {
    code: 'UPS',
    name: 'UPS Worldwide Expedited',
    baseFeeXaf: 16000,
    perKgXaf: 8800,
    minDays: 4,
    maxDays: 8,
    trackingTemplate: 'https://www.ups.com/track?tracknum={TRACKING}'
  },
  EMS: {
    code: 'EMS',
    name: 'EMS / Poste Nationale Internationale',
    baseFeeXaf: 8500,
    perKgXaf: 4800,
    minDays: 10,
    maxDays: 21,
    trackingTemplate: 'https://parcelsapp.com/en/tracking/{TRACKING}'
  },
  PARTNER_HUB: {
    code: 'PARTNER_HUB',
    name: 'Hub Partenaire Douala (Groupage Chine/International → Cameroun)',
    baseFeeXaf: 5500,
    perKgXaf: 6500,
    minDays: 8,
    maxDays: 15,
    trackingTemplate: ''
  },
  FORWARDER: {
    code: 'FORWARDER',
    name: 'Transitaire Chine-Afrique / International',
    baseFeeXaf: 0,
    perKgXaf: 6000,
    minDays: 7,
    maxDays: 18,
    trackingTemplate: ''
  }
};

// Estimations des droits de douane + TVA import par pays de destination
const COUNTRY_CUSTOMS_RATES = {
  'Cameroun': { dutyRate: 0.15, vatRate: 0.1925, label: 'CEMAC / Cameroun (~15% douane + TVA)' },
  'Côte d\'Ivoire': { dutyRate: 0.12, vatRate: 0.18, label: 'UEMOA (~12% douane + 18% TVA)' },
  'Sénégal': { dutyRate: 0.12, vatRate: 0.18, label: 'UEMOA (~12% douane + 18% TVA)' },
  'Gabon': { dutyRate: 0.15, vatRate: 0.18, label: 'CEMAC (~15% douane + 18% TVA)' },
  'Congo': { dutyRate: 0.15, vatRate: 0.18, label: 'CEMAC (~15% douane + 18% TVA)' },
  'Nigeria': { dutyRate: 0.15, vatRate: 0.075, label: 'Nigeria (~15% douane + 7.5% VAT)' },
  'Ghana': { dutyRate: 0.15, vatRate: 0.15, label: 'Ghana (~15% douane + 15% VAT)' },
  'France': { dutyRate: 0.04, vatRate: 0.20, label: 'UE (~4% douane + 20% TVA IOSS)' },
  'Belgique': { dutyRate: 0.04, vatRate: 0.21, label: 'UE (~4% douane + 21% TVA)' },
  'USA': { dutyRate: 0.05, vatRate: 0.07, label: 'USA (~5% droits + sales tax)' },
  'Canada': { dutyRate: 0.06, vatRate: 0.13, label: 'Canada (~6% droits + GST/HST)' },
  'Maroc': { dutyRate: 0.12, vatRate: 0.20, label: 'Maroc (~12% douane + 20% TVA)' },
  'DEFAULT': { dutyRate: 0.12, vatRate: 0.18, label: 'Estimation standard (~12% douane + TVA)' }
};

const calculateVolumetricWeight = (dimensions = {}) => {
  const length = Number(dimensions?.length) || 0;
  const width = Number(dimensions?.width) || 0;
  const height = Number(dimensions?.height) || 0;
  if (length <= 0 || width <= 0 || height <= 0) return 0;
  return Number(((length * width * height) / VOLUMETRIC_DIVISOR).toFixed(2));
};

const getBillableWeight = (actualWeight = 0, volumetricWeight = 0) => {
  const actual = Number(actualWeight) || 0;
  const vol = Number(volumetricWeight) || 0;
  return Math.max(0.5, actual, vol);
};

const buildTrackingUrl = (carrierCode, trackingNumber) => {
  if (!trackingNumber) return '';
  const carrier = CARRIERS[String(carrierCode || '').toUpperCase()];
  if (!carrier || !carrier.trackingTemplate) return '';
  return carrier.trackingTemplate.replace('{TRACKING}', encodeURIComponent(trackingNumber.trim()));
};

/**
 * Calcule un devis complet d'expédition transfrontalière, douane (DDP/DAP) et délai estimé.
 */
const estimateCrossBorderQuote = ({
  items = [],
  destinationCountry = 'Cameroun',
  carrier = 'DHL',
  customsMode = 'DAP',
  settings = null
}) => {
  let physicalSubtotal = 0;
  let totalActualWeight = 0;
  let totalVolumetricWeight = 0;
  let hasInternational = false;
  const originCountries = new Set();

  for (const item of items) {
    if (item.productType === 'DIGITAL') continue;
    const qty = Number(item.quantity) || 1;
    const price = Number(item.price) || 0;
    physicalSubtotal += price * qty;

    const origin = (item.originCountry || 'Cameroun').trim();
    originCountries.add(origin);
    if (origin.toLowerCase() !== String(destinationCountry || 'Cameroun').trim().toLowerCase()) {
      hasInternational = true;
    }

    const w = Number(item.weight) || 0.5;
    const vw = Number(item.volumetricWeight) || calculateVolumetricWeight(item.dimensions);
    totalActualWeight += w * qty;
    totalVolumetricWeight += vw * qty;
  }

  if (physicalSubtotal === 0) {
    return {
      isInternational: false,
      billableWeightKg: 0,
      actualWeightKg: 0,
      volumetricWeightKg: 0,
      shippingFeeXaf: 0,
      customsDutyXaf: 0,
      taxXaf: 0,
      totalCustomsAndTaxesXaf: 0,
      crossBorderFeeXaf: 0,
      estimatedDeliveryRange: 'Livraison digitale instantanée',
      carrierCode: '',
      carrierName: ''
    };
  }

  const billableWeightKg = Number(Math.max(0.5, totalActualWeight, totalVolumetricWeight).toFixed(2));
  const selectedCarrier = CARRIERS[String(carrier || 'DHL').toUpperCase()] || CARRIERS.DHL;

  // Frais d'expédition
  const shippingFeeXaf = hasInternational
    ? Math.round(selectedCarrier.baseFeeXaf + billableWeightKg * selectedCarrier.perKgXaf)
    : Math.round(settings?.defaultShippingFee || 2000);

  // Estimation douane & TVA selon pays de destination
  const rates = COUNTRY_CUSTOMS_RATES[destinationCountry] || COUNTRY_CUSTOMS_RATES.DEFAULT;
  const customsDutyXaf = hasInternational ? Math.round(physicalSubtotal * rates.dutyRate) : 0;
  const taxXaf = hasInternational ? Math.round((physicalSubtotal + customsDutyXaf) * rates.vatRate * 0.5) : 0;
  const totalCustomsAndTaxesXaf = customsDutyXaf + taxXaf;

  // En mode DDP, les droits/taxes sont encaissés au paiement ; en DAP, ils sont affichés à titre informatif
  const crossBorderPct = Number(settings?.crossBorderFeePercentage ?? 2);
  const crossBorderFeeXaf = hasInternational ? Math.round((physicalSubtotal * crossBorderPct) / 100) : 0;

  return {
    isInternational: hasInternational,
    originCountries: Array.from(originCountries),
    destinationCountry,
    actualWeightKg: Number(totalActualWeight.toFixed(2)),
    volumetricWeightKg: Number(totalVolumetricWeight.toFixed(2)),
    billableWeightKg,
    carrierCode: hasInternational ? selectedCarrier.code : 'LOCAL',
    carrierName: hasInternational ? selectedCarrier.name : 'Livraison locale',
    estimatedDeliveryRange: hasInternational
      ? `${selectedCarrier.minDays}-${selectedCarrier.maxDays} jours ouvrés`
      : (settings?.estimatedDelivery || '24-48h'),
    shippingFeeXaf,
    customsMode: customsMode === 'DDP' ? 'DDP' : 'DAP',
    customsLabel: rates.label,
    customsDutyXaf,
    taxXaf,
    totalCustomsAndTaxesXaf,
    dutyChargedAtCheckoutXaf: (hasInternational && customsMode === 'DDP') ? totalCustomsAndTaxesXaf : 0,
    crossBorderFeeXaf
  };
};

/**
 * Vérifie si un produit contient des termes interdits ou restreints à l'importation.
 */
const checkProhibitedForCountry = ({ name = '', description = '', categoryName = '' }, destinationCountry = 'Cameroun', settings = null) => {
  const haystack = `${name} ${description} ${categoryName}`.toLowerCase();
  const matched = [];

  const globalList = Array.isArray(settings?.prohibitedProducts) ? settings.prohibitedProducts : [];
  globalList.forEach((kw) => {
    const clean = String(kw || '').trim().toLowerCase();
    if (clean && haystack.includes(clean)) matched.push(kw);
  });

  const rules = Array.isArray(settings?.prohibitedImportRules) ? settings.prohibitedImportRules : [];
  const destLower = String(destinationCountry || '').trim().toLowerCase();
  rules.forEach((rule) => {
    const ruleCountry = String(rule?.country || 'ALL').trim().toLowerCase();
    if (ruleCountry === 'all' || ruleCountry === destLower) {
      const kws = Array.isArray(rule.keywords) ? rule.keywords : [];
      kws.forEach((kw) => {
        const clean = String(kw || '').trim().toLowerCase();
        if (clean && haystack.includes(clean) && !matched.includes(kw)) matched.push(kw);
      });
    }
  });

  return {
    allowed: matched.length === 0,
    blockedKeywords: matched
  };
};

module.exports = {
  VOLUMETRIC_DIVISOR,
  CARRIERS,
  COUNTRY_CUSTOMS_RATES,
  calculateVolumetricWeight,
  getBillableWeight,
  buildTrackingUrl,
  estimateCrossBorderQuote,
  checkProhibitedForCountry
};
