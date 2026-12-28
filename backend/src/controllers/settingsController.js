const asyncHandler = require('express-async-handler');
const Settings = require('../models/Settings');
const WithdrawalFeeRule = require('../models/WithdrawalFeeRule');
const { syncLiveExchangeRates } = require('../services/fxService');

// Liste des devises supportées (Multi-devises Section 15.2)
const CURRENCIES = [
  { code: 'XAF', symbol: 'FCFA', name: 'Franc CFA (CEMAC)', country: 'Cameroun, Gabon, Congo...' },
  { code: 'XOF', symbol: 'FCFA', name: 'Franc CFA (UEMOA)', country: 'Sénégal, Côte d\'Ivoire...' },
  { code: 'EUR', symbol: '€', name: 'Euro', country: 'France, Allemagne, Belgique...' },
  { code: 'USD', symbol: '$', name: 'Dollar US', country: 'États-Unis' },
  { code: 'CNY', symbol: '¥', name: 'Yuan Renminbi', country: 'Chine' },
  { code: 'NGN', symbol: '₦', name: 'Naira', country: 'Nigeria' },
  { code: 'GBP', symbol: '£', name: 'Livre Sterling', country: 'Royaume-Uni' },
  { code: 'GHS', symbol: 'GH₵', name: 'Cedi', country: 'Ghana' },
  { code: 'KES', symbol: 'KSh', name: 'Shilling Kenyan', country: 'Kenya' },
  { code: 'ZAR', symbol: 'R', name: 'Rand', country: 'Afrique du Sud' },
  { code: 'MAD', symbol: 'DH', name: 'Dirham', country: 'Maroc' },
  { code: 'TND', symbol: 'DT', name: 'Dinar Tunisien', country: 'Tunisie' },
  { code: 'CAD', symbol: 'CA$', name: 'Dollar Canadien', country: 'Canada' },
  { code: 'TRY', symbol: '₺', name: 'Livre Turque', country: 'Turquie' },
  { code: 'AED', symbol: 'د.إ', name: 'Dirham EAU', country: 'Émirats Arabes Unis' },
];

// Liste des thèmes prédéfinis
const THEMES = [
  { name: 'Orange (Défaut)', primary: '#f97316', secondary: '#1f2937', accent: '#10b981' },
  { name: 'Bleu Professionnel', primary: '#3b82f6', secondary: '#1e293b', accent: '#06b6d4' },
  { name: 'Vert Nature', primary: '#22c55e', secondary: '#14532d', accent: '#84cc16' },
  { name: 'Rouge Passion', primary: '#ef4444', secondary: '#1f2937', accent: '#f59e0b' },
  { name: 'Violet Luxe', primary: '#8b5cf6', secondary: '#1e1b4b', accent: '#ec4899' },
  { name: 'Rose Élégant', primary: '#ec4899', secondary: '#831843', accent: '#f472b6' },
  { name: 'Cyan Moderne', primary: '#06b6d4', secondary: '#164e63', accent: '#22d3ee' },
  { name: 'Jaune Soleil', primary: '#eab308', secondary: '#422006', accent: '#facc15' },
];

// @desc    Get settings
// @route   GET /api/settings
// @access  Public
const getSettings = asyncHandler(async (req, res) => {
  // Synchroniser les taux de change automatiquement si le cache dépasse 6h
  await syncLiveExchangeRates(false).catch(() => {});

  let settings = await Settings.findById('main').lean();

  // Créer les paramètres par défaut s'ils n'existent pas
  if (!settings) {
    settings = await Settings.create({ _id: 'main' });
    settings = settings.toObject();
  }

  const hasIkeepaySecretKey = !!settings.ikeepaySecretKey;
  const hasIkeecardSecretKey = !!(settings.ikeecardSecretKey || settings.ikeepaySecretKey);

  // Sécuriser les clés sensibles avant de renvoyer
  res.json({
    ...settings,
    id: settings._id,
    hasIkeepaySecretKey,
    hasIkeecardSecretKey,
    // Ne jamais renvoyer les clés secrètes en clair
    ikeepaySecretKey: hasIkeepaySecretKey ? '••••••••••••••••••••••••••••••••' : '',
    ikeecardSecretKey: settings.ikeecardSecretKey ? '••••••••••••••••••••••••••••••••' : ''
  });
});

// @desc    Update settings
// @route   PUT /api/settings
// @access  Private/Admin
const updateSettings = asyncHandler(async (req, res) => {
  const {
    storeName,
    storeLogo,
    storeDescription,
    storeEmail,
    storePhone,
    storeAddress,
    currency,
    currencySymbol,
    currencyPosition,
    adminEmail,
    adminWhatsApp,
    orderNotifications,
    stockAlerts,
    primaryColor,
    secondaryColor,
    accentColor,
    // Livraison & Zones
    enableShipping,
    freeShippingThreshold,
    defaultShippingFee,
    estimatedDelivery,
    deliveryZones,
    // Modération & Séquestre & Frais
    productModeration,
    prohibitedProducts,
    escrowHoldDays,
    serviceFeeFixed,
    serviceFeePercentage,
    // Extension internationale & Transitaires
    internationalEnabled,
    rolloutStage,
    cdnBaseUrl,
    allowedOriginCountries,
    restrictedCountries,
    exchangeRates,
    fxSpreadPercentage,
    crossBorderFeePercentage,
    internationalEscrowHoldDays,
    internationalEscrowMaxDays,
    newForeignVendorSalesCap,
    amlDailyLimit,
    amlKycEnhancedThreshold,
    prohibitedImportRules,
    translationApiEnabled,
    gdprComplianceEnabled,
    internationalTermsUrl,
    forwarderCommissionPercentage,
    forwardersEnabled,
    enableMobileMoney,
    enableOrangeMoney,
    enableCashOnDelivery,
    // Stripe
    enableStripe,
    stripePublicKey,
    stripeSecretKey,
    stripeWebhookSecret,
    // PayPal
    enablePaypal,
    paypalClientId,
    paypalClientSecret,
    paypalMode,
    // CinetPay
    enableCinetpay,
    cinetpayApiKey,
    cinetpaySiteId,
    cinetpaySecretKey,
    cinetpayMode,
    // iKeepay
    enableIkeepay,
    ikeepayPublicKey,
    ikeepaySecretKey,
    // iKeeCard (Cartes Virtuelles Visa/Mastercard)
    enableIkeecard,
    ikeecardMode,
    ikeecardSecretKey,
    ikeecardCreationFeeUsd,
    // Multi-boutiques & Retraits vendeurs
    maxShopsPerVendor,
    vendorWithdrawalFeePercentage,
    vendorWithdrawalFixedFee,
    // Commissions produits
    physicalCommissionPercentage,
    digitalCommissionPercentage,
    applySettingsCommission,
    // SEO
    metaTitle,
    metaDescription,
    // Footer
    footerEmail,
    footerPhone,
    footerAddress
  } = req.body;

  // Vérifier si les paramètres existent
  let settings = await Settings.findById('main');

  if (!settings) {
    settings = await Settings.create({ _id: 'main' });
  }

  // Mettre à jour
  const updateData = {
    storeName: storeName ?? settings.storeName,
    storeLogo: storeLogo ?? settings.storeLogo,
    storeDescription: storeDescription ?? settings.storeDescription,
    storeEmail: storeEmail ?? settings.storeEmail,
    storePhone: storePhone ?? settings.storePhone,
    storeAddress: storeAddress ?? settings.storeAddress,
    currency: currency ?? settings.currency,
    currencySymbol: currencySymbol ?? settings.currencySymbol,
    currencyPosition: currencyPosition ?? settings.currencyPosition,
    adminEmail: adminEmail ?? settings.adminEmail,
    adminWhatsApp: adminWhatsApp ?? settings.adminWhatsApp,
    orderNotifications: orderNotifications ?? settings.orderNotifications,
    stockAlerts: stockAlerts ?? settings.stockAlerts,
    primaryColor: primaryColor ?? settings.primaryColor,
    secondaryColor: secondaryColor ?? settings.secondaryColor,
    accentColor: accentColor ?? settings.accentColor,
    enableShipping: enableShipping ?? settings.enableShipping,
    freeShippingThreshold: freeShippingThreshold ?? settings.freeShippingThreshold,
    defaultShippingFee: defaultShippingFee ?? settings.defaultShippingFee,
    estimatedDelivery: estimatedDelivery ?? settings.estimatedDelivery,
    deliveryZones: Array.isArray(deliveryZones) ? deliveryZones : settings.deliveryZones,
    productModeration: productModeration !== undefined ? productModeration : settings.productModeration,
    prohibitedProducts: Array.isArray(prohibitedProducts)
      ? prohibitedProducts
      : (typeof prohibitedProducts === 'string'
        ? prohibitedProducts.split('\n').map(s => s.trim()).filter(Boolean)
        : settings.prohibitedProducts),
    escrowHoldDays: escrowHoldDays !== undefined ? Number(escrowHoldDays) : settings.escrowHoldDays,
    serviceFeeFixed: serviceFeeFixed !== undefined ? Number(serviceFeeFixed) : settings.serviceFeeFixed,
    serviceFeePercentage: serviceFeePercentage !== undefined ? Number(serviceFeePercentage) : settings.serviceFeePercentage,
    internationalEnabled: internationalEnabled !== undefined ? internationalEnabled : settings.internationalEnabled,
    rolloutStage: ['STAGE_1_AFRICA', 'STAGE_2_ASIA', 'STAGE_3_GLOBAL'].includes(rolloutStage) ? rolloutStage : settings.rolloutStage,
    cdnBaseUrl: cdnBaseUrl !== undefined ? String(cdnBaseUrl).trim() : settings.cdnBaseUrl,
    allowedOriginCountries: Array.isArray(allowedOriginCountries)
      ? allowedOriginCountries
      : (typeof allowedOriginCountries === 'string'
        ? allowedOriginCountries.split(',').map(s => s.trim()).filter(Boolean)
        : settings.allowedOriginCountries),
    restrictedCountries: Array.isArray(restrictedCountries)
      ? restrictedCountries
      : (typeof restrictedCountries === 'string'
        ? restrictedCountries.split(',').map(s => s.trim()).filter(Boolean)
        : settings.restrictedCountries),
    exchangeRates: (exchangeRates && typeof exchangeRates === 'object') ? exchangeRates : settings.exchangeRates,
    fxSpreadPercentage: fxSpreadPercentage !== undefined ? Math.max(0, Number(fxSpreadPercentage) || 0) : settings.fxSpreadPercentage,
    crossBorderFeePercentage: crossBorderFeePercentage !== undefined ? Math.max(0, Number(crossBorderFeePercentage) || 0) : settings.crossBorderFeePercentage,
    internationalEscrowHoldDays: internationalEscrowHoldDays !== undefined ? Math.max(1, parseInt(internationalEscrowHoldDays) || 14) : settings.internationalEscrowHoldDays,
    internationalEscrowMaxDays: internationalEscrowMaxDays !== undefined ? Math.max(1, parseInt(internationalEscrowMaxDays) || 30) : settings.internationalEscrowMaxDays,
    newForeignVendorSalesCap: newForeignVendorSalesCap !== undefined ? Math.max(0, Number(newForeignVendorSalesCap) || 0) : settings.newForeignVendorSalesCap,
    amlDailyLimit: amlDailyLimit !== undefined ? Math.max(0, Number(amlDailyLimit) || 0) : settings.amlDailyLimit,
    amlKycEnhancedThreshold: amlKycEnhancedThreshold !== undefined ? Math.max(0, Number(amlKycEnhancedThreshold) || 0) : settings.amlKycEnhancedThreshold,
    prohibitedImportRules: Array.isArray(prohibitedImportRules) ? prohibitedImportRules : settings.prohibitedImportRules,
    translationApiEnabled: translationApiEnabled !== undefined ? Boolean(translationApiEnabled) : settings.translationApiEnabled,
    gdprComplianceEnabled: gdprComplianceEnabled !== undefined ? Boolean(gdprComplianceEnabled) : settings.gdprComplianceEnabled,
    internationalTermsUrl: internationalTermsUrl ?? settings.internationalTermsUrl,
    forwarderCommissionPercentage: forwarderCommissionPercentage !== undefined ? Number(forwarderCommissionPercentage) : settings.forwarderCommissionPercentage,
    forwardersEnabled: forwardersEnabled !== undefined ? forwardersEnabled : settings.forwardersEnabled,
    enableMobileMoney: enableMobileMoney ?? settings.enableMobileMoney,
    enableOrangeMoney: enableOrangeMoney ?? settings.enableOrangeMoney,
    enableCashOnDelivery: enableCashOnDelivery ?? settings.enableCashOnDelivery,
    enableStripe: enableStripe ?? settings.enableStripe,
    stripePublicKey: stripePublicKey ?? settings.stripePublicKey,
    stripeSecretKey: stripeSecretKey ?? settings.stripeSecretKey,
    stripeWebhookSecret: stripeWebhookSecret ?? settings.stripeWebhookSecret,
    enablePaypal: enablePaypal ?? settings.enablePaypal,
    paypalClientId: paypalClientId ?? settings.paypalClientId,
    paypalClientSecret: paypalClientSecret ?? settings.paypalClientSecret,
    paypalMode: paypalMode ?? settings.paypalMode,
    enableCinetpay: enableCinetpay ?? settings.enableCinetpay,
    cinetpayApiKey: cinetpayApiKey ?? settings.cinetpayApiKey,
    cinetpaySiteId: cinetpaySiteId ?? settings.cinetpaySiteId,
    cinetpaySecretKey: cinetpaySecretKey ?? settings.cinetpaySecretKey,
    cinetpayMode: cinetpayMode ?? settings.cinetpayMode,
    enableIkeepay: enableIkeepay !== undefined ? enableIkeepay : settings.enableIkeepay,
    ikeepayPublicKey: ikeepayPublicKey !== undefined ? String(ikeepayPublicKey).trim() : settings.ikeepayPublicKey,
    enableIkeecard: enableIkeecard !== undefined ? Boolean(enableIkeecard) : settings.enableIkeecard,
    ikeecardMode: ['live', 'sandbox'].includes(ikeecardMode) ? ikeecardMode : (settings.ikeecardMode || 'live'),
    ikeecardCreationFeeUsd: ikeecardCreationFeeUsd !== undefined ? Math.max(0, Number(ikeecardCreationFeeUsd) || 0) : (settings.ikeecardCreationFeeUsd ?? 2.0),
    maxShopsPerVendor: maxShopsPerVendor !== undefined ? Math.max(1, parseInt(maxShopsPerVendor) || 1) : settings.maxShopsPerVendor,
    vendorWithdrawalFeePercentage: vendorWithdrawalFeePercentage !== undefined ? Math.max(0, Math.min(100, Number(vendorWithdrawalFeePercentage) || 0)) : settings.vendorWithdrawalFeePercentage,
    vendorWithdrawalFixedFee: vendorWithdrawalFixedFee !== undefined ? Math.max(0, Number(vendorWithdrawalFixedFee) || 0) : settings.vendorWithdrawalFixedFee,
    physicalCommissionPercentage: physicalCommissionPercentage !== undefined ? Math.max(0, Math.min(100, Number(physicalCommissionPercentage) || 0)) : settings.physicalCommissionPercentage,
    digitalCommissionPercentage: digitalCommissionPercentage !== undefined ? Math.max(0, Math.min(100, Number(digitalCommissionPercentage) || 0)) : settings.digitalCommissionPercentage,
    applySettingsCommission: applySettingsCommission !== undefined ? Boolean(applySettingsCommission) : settings.applySettingsCommission,
    metaTitle: metaTitle ?? settings.metaTitle,
    metaDescription: metaDescription ?? settings.metaDescription,
    footerEmail: footerEmail ?? settings.footerEmail,
    footerPhone: footerPhone ?? settings.footerPhone,
    footerAddress: footerAddress ?? settings.footerAddress
  };

  // Mettre à jour les clés iKeepay / iKeeCard uniquement si une nouvelle valeur réelle est transmise
  if (ikeepaySecretKey && typeof ikeepaySecretKey === 'string' && !ikeepaySecretKey.includes('•••') && ikeepaySecretKey.trim().length > 0) {
    updateData.ikeepaySecretKey = ikeepaySecretKey.trim();
  }
  if (ikeecardSecretKey && typeof ikeecardSecretKey === 'string' && !ikeecardSecretKey.includes('•••') && ikeecardSecretKey.trim().length > 0) {
    updateData.ikeecardSecretKey = ikeecardSecretKey.trim();
  }

  const updatedSettings = await Settings.findByIdAndUpdate('main', updateData, { new: true });

  // Synchroniser la règle par défaut des commissions sur retraits vendeurs
  if (vendorWithdrawalFeePercentage !== undefined || vendorWithdrawalFixedFee !== undefined) {
    const pct = Number(updatedSettings.vendorWithdrawalFeePercentage || 0);
    const fixed = Number(updatedSettings.vendorWithdrawalFixedFee || 0);
    const defaultRule = await WithdrawalFeeRule.findOne({ targetRole: 'VENDOR', method: 'ALL' });
    if (defaultRule) {
      defaultRule.percentage = pct;
      defaultRule.fixedFee = fixed;
      defaultRule.isActive = true;
      await defaultRule.save();
    } else {
      await WithdrawalFeeRule.create({
        name: 'Commission retrait vendeurs (Paramètres)',
        targetRole: 'VENDOR',
        method: 'ALL',
        percentage: pct,
        fixedFee: fixed,
        minAmount: 500,
        maxAmount: 0,
        description: 'Commission configurée depuis Paramètres Admin',
        isActive: true
      });
    }
  }

  const hasIkeepaySecretKey = !!updatedSettings.ikeepaySecretKey;
  const hasIkeecardSecretKey = !!(updatedSettings.ikeecardSecretKey || updatedSettings.ikeepaySecretKey);

  res.json({
    message: 'Paramètres mis à jour avec succès',
    settings: {
      ...updatedSettings.toObject(),
      id: updatedSettings._id,
      hasIkeepaySecretKey,
      hasIkeecardSecretKey,
      ikeepaySecretKey: hasIkeepaySecretKey ? '••••••••••••••••••••••••••••••••' : '',
      ikeecardSecretKey: updatedSettings.ikeecardSecretKey ? '••••••••••••••••••••••••••••••••' : ''
    }
  });
});

// @desc    Get available currencies
// @route   GET /api/settings/currencies
// @access  Public
const getCurrencies = asyncHandler(async (req, res) => {
  res.json(CURRENCIES);
});

// @desc    Get available themes
// @route   GET /api/settings/themes
// @access  Public
const getThemes = asyncHandler(async (req, res) => {
  res.json(THEMES);
});

// @desc    Force sync live exchange rates from FX API
// @route   POST /api/settings/fx/sync
// @access  Private/Admin
const syncExchangeRatesEndpoint = asyncHandler(async (req, res) => {
  const result = await syncLiveExchangeRates(true);
  res.json({
    success: true,
    message: result.source === 'live'
      ? 'Taux de change mis à jour en direct avec succès'
      : 'Taux de change de référence appliqués (API FX distante temporairement indisponible)',
    ...result
  });
});

module.exports = {
  getSettings,
  updateSettings,
  getCurrencies,
  getThemes,
  syncExchangeRatesEndpoint
};
