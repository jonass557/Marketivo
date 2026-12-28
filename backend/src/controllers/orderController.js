const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Vendor = require('../models/Vendor');
const User = require('../models/User');
const Coupon = require('../models/Coupon');
const Settings = require('../models/Settings');
const UserSubscription = require('../models/UserSubscription');
const Forwarder = require('../models/Forwarder');
const ShipmentFolder = require('../models/ShipmentFolder');
const { sendOrderNotifications, generateWhatsAppLink } = require('../services/notificationService');
const { createNotification } = require('./notificationController');
const { addPendingEscrowToVendors, creditOrderWallets } = require('../services/walletService');
const { estimateCrossBorderQuote, buildTrackingUrl, checkProhibitedForCountry } = require('../services/shippingCustomsService');
const { convertAmount } = require('../services/fxService');

// Configuration admin
const ADMIN_CONFIG = {
  email: process.env.ADMIN_EMAIL || 'admin@myshop.cm',
  whatsapp: process.env.ADMIN_WHATSAPP || '237600000000',
  phone: process.env.ADMIN_PHONE || '237600000000'
};

// @desc    Estimer les frais d'expédition transfrontalière, poids volumétrique et douane (Sections 15.4 & 15.5)
// @route   POST /api/orders/estimate-shipping
// @access  Public
const estimateShippingEndpoint = asyncHandler(async (req, res) => {
  const { items = [], destinationCountry = 'Cameroun', carrier = 'DHL', customsMode = 'DAP' } = req.body;
  const settings = await Settings.findById('main').lean();

  const restrictedList = (settings?.restrictedCountries || []).map(c => c.toLowerCase().trim());
  if (restrictedList.includes(String(destinationCountry).toLowerCase().trim())) {
    res.status(403);
    throw new Error(`Les livraisons vers ${destinationCountry} sont restreintes.`);
  }

  const productIds = items.map(i => i.productId).filter(Boolean);
  const docs = productIds.length > 0
    ? await Product.find({ _id: { $in: productIds } }).populate('category', 'name').lean()
    : [];

  const prohibitedIssues = [];
  const enrichedForQuote = items.map(it => {
    const doc = docs.find(d => d._id.toString() === String(it.productId));
    if (doc) {
      const check = checkProhibitedForCountry(
        { name: doc.name, description: doc.description, categoryName: doc.category?.name || '' },
        destinationCountry,
        settings
      );
      if (!check.allowed) {
        prohibitedIssues.push({ product: doc.name, keywords: check.blockedKeywords });
      }
    }
    return {
      productType: doc?.productType || it.productType || 'PHYSICAL',
      price: doc?.price ?? it.price ?? 0,
      quantity: it.quantity || 1,
      weight: doc?.weight ?? it.weight ?? 0.5,
      dimensions: doc?.dimensions || it.dimensions || {},
      volumetricWeight: doc?.volumetricWeight || 0,
      originCountry: doc?.originCountry || 'Cameroun'
    };
  });

  const quote = estimateCrossBorderQuote({
    items: enrichedForQuote,
    destinationCountry,
    carrier,
    customsMode,
    settings
  });

  res.json({
    ...quote,
    prohibitedIssues
  });
});

// @desc    Create new order (Hybride, Multi-vendeurs, Code promo, Sous-commandes)
// @route   POST /api/orders
// @access  Public / Private (Guest checkout autorisé pour digital)
const createOrder = asyncHandler(async (req, res) => {
  const {
    items,
    shippingAddress,
    city,
    quarter = '',
    addressDirections = '',
    postalCode = '',
    phone,
    paymentMethod,
    shippingCost = 0,
    serviceFee = 0,
    otherFees = 0,
    localDeliveryFee = 0,
    insuranceSelected = false,
    couponCode = '',
    notes,
    guestName,
    guestEmail,
    guestPhone,
    email,
    deliveryMethod = 'STANDARD',
    buyerCurrency = 'XAF',
    destinationCountry = 'Cameroun',
    shippingMode = 'LOCAL',
    carrier = '',
    customsMode = 'DAP',
    gdprConsent = true,
    selectedForwarderId = null,
    autoAssignForwarder = false,
    forwarderTransportMode = 'AIR_FREIGHT',
    selectedGoodsType = '',
    selectedCarrierCode = '',
    isExternalForwarder = false,
    externalForwarderDetails = null
  } = req.body;

  if (!items || items.length === 0) {
    res.status(400);
    throw new Error('Aucun article dans la commande');
  }

  // Vérifier si l'utilisateur est connecté ou commande invité
  let userId = req.user ? req.user._id : null;
  let isGuest = false;
  const effectiveEmail = (guestEmail || email || '').trim();
  const effectivePhone = (guestPhone || phone || '').trim();

  if (!userId) {
    if (!effectiveEmail && !effectivePhone) {
      res.status(400);
      throw new Error('Veuillez fournir un email ou un numéro de téléphone pour passer commande');
    }
    isGuest = true;
    if (effectiveEmail) {
      const existingUser = await User.findOne({ email: effectiveEmail.toLowerCase() });
      if (existingUser) {
        userId = existingUser._id;
        isGuest = false;
      }
    }
  }

  // Calcul du sous-total
  const subtotal = items.reduce((acc, item) => acc + ((Number(item.price) || 0) * (Number(item.quantity) || 1)), 0);

  // Paramètres globaux (commissions, conformité import & séquestre)
  const settings = await Settings.findById('main');
  const destCountry = String(destinationCountry || 'Cameroun').trim();

  // Vérifier si le pays de destination est bloqué
  const restrictedList = (settings?.restrictedCountries || []).map(c => c.toLowerCase().trim());
  if (restrictedList.includes(destCountry.toLowerCase())) {
    res.status(403);
    throw new Error(`Les livraisons vers ${destCountry} sont actuellement restreintes.`);
  }

  // Enrichir les articles avec les métadonnées vendeur et digitales
  let totalCommission = 0;
  let hasInternationalPhysical = false;
  let primaryOriginCountry = '';
  const vendorMonthlyTotals = {};
  const enrichedItems = await Promise.all(items.map(async (item) => {
    const rawProdRef = item.productId || item.id || item._id;
    let product = null;
    if (rawProdRef && mongoose.Types.ObjectId.isValid(String(rawProdRef))) {
      product = await Product.findById(rawProdRef).populate('vendor').populate('category', 'name');
    } else if (item.slug || rawProdRef) {
      product = await Product.findOne({ slug: String(item.slug || rawProdRef) }).populate('vendor').populate('category', 'name');
    }

    if (!product) {
      res.status(400);
      throw new Error(`L'article "${item.name || rawProdRef || 'sélectionné'}" n'est plus disponible dans le catalogue. Veuillez vider votre panier et réessayer.`);
    }
    let vendorId = null;
    let commission = 0;
    let commissionAmount = 0;

    let isItemDigital = false;
    let digitalType = '';
    let digitalFileUrl = '';
    let digitalFileName = '';
    let digitalAccessLink = '';
    let digitalInstructions = '';
    let downloadLimit = 0;
    let originalCurrency = 'XAF';
    let originalPrice = item.price;

    if (product) {
      // Vérification produits interdits à l'importation par pays (Section 15.5)
      const prohibitedCheck = checkProhibitedForCountry(
        { name: product.name, description: product.description, categoryName: product.category?.name || '' },
        destCountry,
        settings
      );
      if (!prohibitedCheck.allowed) {
        res.status(400);
        throw new Error(`"${product.name}" est interdit à l'importation vers ${destCountry} (${prohibitedCheck.blockedKeywords.join(', ')}).`);
      }

      const itemOrigin = String(product.originCountry || product.vendor?.country || 'Cameroun').trim();
      if (!primaryOriginCountry && product.productType !== 'DIGITAL') {
        primaryOriginCountry = itemOrigin;
      }
      if (product.productType !== 'DIGITAL' && (itemOrigin.toLowerCase() !== destCountry.toLowerCase() || product.requiresForwarder)) {
        hasInternationalPhysical = true;
      }
      originalCurrency = product.originalCurrency || 'XAF';
      originalPrice = product.originalPrice ?? product.price;

      if (product.productType === 'DIGITAL') {
        isItemDigital = true;
        digitalType = product.digitalType || 'EBOOK';
        digitalFileUrl = product.digitalFileUrl || '';
        digitalFileName = product.digitalFileName || '';
        digitalAccessLink = product.digitalAccessLink || '';
        digitalInstructions = product.digitalInstructions || '';
        downloadLimit = product.downloadLimit || 0;
      }

      if (product.vendor) {
        vendorId = product.vendor._id;
        const vendor = await Vendor.findById(vendorId);

        const safeUnitPrice = Number(item.price) || Number(product.price) || 0;
        const safeQty = Number(item.quantity) || 1;
        // Vérifier le plafond de vente progressif des nouveaux vendeurs étrangers (Section 15.1)
        if (vendor && vendor.monthlySalesCap > 0) {
          const lineTotal = safeUnitPrice * safeQty;
          vendorMonthlyTotals[vendorId.toString()] = (vendorMonthlyTotals[vendorId.toString()] || 0) + lineTotal;
          if ((vendor.totalRevenue || 0) + vendorMonthlyTotals[vendorId.toString()] > vendor.monthlySalesCap) {
            res.status(400);
            throw new Error(`La boutique ${vendor.shopName} a atteint son plafond progressif de vente (${vendor.monthlySalesCap.toLocaleString('fr-FR')} FCFA).`);
          }
        }

        const settingsRate = isItemDigital
          ? (settings?.digitalCommissionPercentage ?? 10)
          : (settings?.physicalCommissionPercentage ?? 10);

        // Déterminer le taux de commission (override vendeur > paramètres globaux > plan abonnement)
        if (vendor && vendor.commissionOverride !== null && vendor.commissionOverride !== undefined) {
          commission = vendor.commissionOverride;
        } else if (settings?.applySettingsCommission !== false) {
          commission = Number(settingsRate) || 0;
        } else {
          const subscription = await UserSubscription.findOne({ vendor: vendorId, status: 'ACTIVE' });
          if (subscription && subscription.planSnapshot?.commission !== undefined) {
            commission = subscription.planSnapshot.commission || 0;
          } else {
            commission = Number(settingsRate) || 0;
          }
        }

        commissionAmount = Math.round((safeUnitPrice * safeQty * (Number(commission) || 0)) / 100);
        totalCommission += commissionAmount;
      }
    }

    return {
      product: product._id,
      vendor: vendorId,
      name: item.name || product.name || 'Article',
      quantity: Number(item.quantity) || 1,
      price: Number(item.price) || product.price,
      originalCurrency,
      originalPrice,
      commission,
      commissionAmount,
      productType: isItemDigital ? 'DIGITAL' : 'PHYSICAL',
      digitalType,
      digitalFileUrl,
      digitalFileName,
      digitalAccessLink,
      digitalInstructions,
      downloadLimit,
      downloadCount: 0,
      selectedVariant: item.selectedVariant || null
    };
  }));

  const hasDigitalItems = enrichedItems.some(i => i.productType === 'DIGITAL');
  const isDigitalOnly = enrichedItems.length > 0 && enrichedItems.every(i => i.productType === 'DIGITAL');
  const normalizedMethod = String(paymentMethod || 'cod').toLowerCase();

  if (hasDigitalItems && normalizedMethod === 'cod') {
    res.status(400);
    throw new Error('Le paiement à la livraison n\'est pas autorisé pour les produits digitaux. Veuillez choisir Mobile Money ou un paiement en ligne.');
  }

  if (!isDigitalOnly && hasInternationalPhysical && normalizedMethod === 'cod') {
    res.status(400);
    throw new Error('Le paiement à la livraison est réservé aux commandes locales dans le même pays. Veuillez choisir Mobile Money ou un paiement en ligne.');
  }

  // Application éventuelle du code promo (ciblé produit ou boutique ou global, avec expiration automatique si quota atteint)
  let discountAmount = 0;
  let appliedCoupon = null;
  if (couponCode && couponCode.trim()) {
    const cleanCode = couponCode.trim().toUpperCase();
    const coupon = await Coupon.findOne({ code: cleanCode, isActive: true });
    if (coupon) {
      const now = new Date();
      const userActorKey = userId ? userId.toString() : (effectiveEmail ? effectiveEmail.toLowerCase() : effectivePhone);
      const isDateValid = (!coupon.startDate || now >= new Date(coupon.startDate)) &&
                          (!coupon.expiryDate || now <= new Date(coupon.expiryDate));
      const isUsageValid = !coupon.usageLimit || coupon.usageLimit === 0 || (coupon.usageCount || 0) < coupon.usageLimit;
      const notAlreadyUsedByActor = !userActorKey || !Array.isArray(coupon.usedBy) || !coupon.usedBy.includes(userActorKey);

      let eligibleSubtotal = subtotal;
      if (coupon.product) {
        const targetId = coupon.product.toString();
        const matched = enrichedItems.filter(it => it.product && it.product.toString() === targetId);
        eligibleSubtotal = matched.reduce((acc, it) => acc + (it.price * it.quantity), 0);
      } else if (coupon.vendor) {
        const targetV = coupon.vendor.toString();
        const matched = enrichedItems.filter(it => it.vendor && it.vendor.toString() === targetV);
        eligibleSubtotal = matched.reduce((acc, it) => acc + (it.price * it.quantity), 0);
      }

      const isMinAmountValid = eligibleSubtotal >= (coupon.minOrderAmount || 0);

      if (isDateValid && isUsageValid && notAlreadyUsedByActor && eligibleSubtotal > 0 && isMinAmountValid) {
        if (coupon.discountType === 'PERCENTAGE') {
          discountAmount = Math.round((eligibleSubtotal * coupon.discountValue) / 100);
          if (coupon.maxDiscountAmount && discountAmount > coupon.maxDiscountAmount) {
            discountAmount = coupon.maxDiscountAmount;
          }
        } else {
          discountAmount = Math.min(coupon.discountValue, eligibleSubtotal);
        }
        appliedCoupon = coupon;
        coupon.usageCount = (coupon.usageCount || 0) + 1;
        if (userActorKey && (!Array.isArray(coupon.usedBy) || !coupon.usedBy.includes(userActorKey))) {
          coupon.usedBy = [...(coupon.usedBy || []), userActorKey];
        }
        if (coupon.usageLimit > 0 && coupon.usageCount >= coupon.usageLimit) {
          coupon.isActive = false;
        }
        await coupon.save();
      }
    }
  }

  // Devis expédition transfrontalière, douane DDP/DAP & multi-devises (Sections 15.2 - 15.5)
  const productObjectIds = enrichedItems.map(i => i.product).filter(id => id && mongoose.Types.ObjectId.isValid(id.toString()));
  const productDocsForQuote = await Product.find({ _id: { $in: productObjectIds } })
    .select('weight dimensions volumetricWeight originCountry productType price')
    .lean();
  const quoteItems = enrichedItems.map((it) => {
    const doc = it.product ? productDocsForQuote.find(d => d._id.toString() === it.product.toString()) : null;
    return {
      ...it,
      weight: doc?.weight || 0.5,
      dimensions: doc?.dimensions || {},
      volumetricWeight: doc?.volumetricWeight || 0,
      originCountry: doc?.originCountry || 'Cameroun'
    };
  });
  // Paramètres séquestre & attribution transitaire AVANT calcul final du total (le client ne peut pas modifier les frais du transitaire)
  const isIntlOrder = Boolean(!isDigitalOnly && (hasInternationalPhysical || shippingMode !== 'LOCAL'));
  const resolvedOrderScope = isDigitalOnly ? 'DIGITAL' : (isIntlOrder ? 'INTERNATIONAL' : 'LOCAL');

  let resolvedForwarderDoc = null;
  if (isIntlOrder && !isExternalForwarder) {
    if (selectedForwarderId && mongoose.Types.ObjectId.isValid(String(selectedForwarderId))) {
      resolvedForwarderDoc = await Forwarder.findOne({ _id: selectedForwarderId, status: 'APPROVED' });
    }
    if (!resolvedForwarderDoc && (autoAssignForwarder || !selectedForwarderId)) {
      resolvedForwarderDoc = await Forwarder.findOne({
        status: 'APPROVED',
        isVerified: true,
        'routes.originCountry': new RegExp(primaryOriginCountry || 'Chine', 'i'),
        'routes.destinationCountry': new RegExp(destCountry || 'Cameroun', 'i')
      }).sort({ rating: -1, totalShipments: -1 });
      if (!resolvedForwarderDoc) {
        resolvedForwarderDoc = await Forwarder.findOne({ status: 'APPROVED' }).sort({ isVerified: -1, rating: -1 });
      }
    }
  }

  const intlQuote = isIntlOrder
    ? estimateCrossBorderQuote({
        items: quoteItems,
        destinationCountry: destCountry,
        carrier: carrier || (shippingMode === 'PARTNER_HUB' ? 'PARTNER_HUB' : 'DHL'),
        customsMode: customsMode === 'DDP' ? 'DDP' : 'DAP',
        settings
      })
    : {
        isInternational: false,
        shippingFeeXaf: parseFloat(shippingCost) || 0,
        dutyChargedAtCheckoutXaf: 0,
        customsDutyXaf: 0,
        taxXaf: 0,
        crossBorderFeeXaf: 0,
        estimatedDeliveryRange: settings?.estimatedDelivery || '24-48h',
        carrierCode: ''
      };

  // Calcul des frais exacts du transitaire choisi (frais par kg selon type marchandise, transporteur optionnel, DDP/DAP optionnel, frais annexes optionnels) + commission transit administrateur
  let forwarderFeeNet = 0;
  let platformTransitCommission = 0;
  let forwarderCustomsFeeXaf = 0;
  let forwarderCarrierFeeXaf = 0;
  let resolvedCarrierLabel = carrier || intlQuote.carrierCode || '';
  if (isIntlOrder && resolvedForwarderDoc) {
    const reqMode = ['AIR_FREIGHT', 'SEA_FREIGHT', 'EXPRESS', 'LAND_FREIGHT'].includes(forwarderTransportMode)
      ? forwarderTransportMode
      : 'AIR_FREIGHT';
    const route = (resolvedForwarderDoc.routes || []).find(r => r.mode === reqMode) || resolvedForwarderDoc.routes?.[0];
    const billableKg = quoteItems.reduce(
      (acc, q) => acc + (Math.max(Number(q.weight) || 0.5, Number(q.volumetricWeight) || 0) * (Number(q.quantity) || 1)),
      0
    ) || 1;

    // 1. Tarif par kg selon le type de marchandise si configuré et sélectionné, sinon tarif du trajet
    const goodsPricingList = resolvedForwarderDoc.goodsTypePricing || [];
    const matchedGoodsTier = selectedGoodsType
      ? (goodsPricingList.find(g => g.goodsType.toLowerCase() === String(selectedGoodsType).toLowerCase() && g.mode === reqMode) ||
         goodsPricingList.find(g => g.goodsType.toLowerCase() === String(selectedGoodsType).toLowerCase()))
      : (goodsPricingList.find(g => g.mode === reqMode) || null);

    let freightFee = 0;
    if (matchedGoodsTier && Number(matchedGoodsTier.pricePerKgXaf) > 0) {
      const effectiveKg = Math.max(billableKg, Number(matchedGoodsTier.minWeightKg) || 0);
      freightFee = Math.round(effectiveKg * Number(matchedGoodsTier.pricePerKgXaf));
    } else if (route) {
      freightFee = Math.max(Number(route.minBillingAmount) || 0, Math.round(billableKg * (Number(route.pricePerKg) || 0)));
    }

    // 2. Transporteur international choisi parmi ceux configurés par le transitaire (optionnel)
    const fwdCarriers = (resolvedForwarderDoc.internationalCarriers || []).filter(c => c.enabled !== false);
    const chosenFwdCarrier = (selectedCarrierCode || carrier)
      ? fwdCarriers.find(c =>
          String(c.code || '').toUpperCase() === String(selectedCarrierCode || carrier).toUpperCase() ||
          String(c.name || '').toLowerCase() === String(selectedCarrierCode || carrier).toLowerCase()
        )
      : null;
    if (chosenFwdCarrier) {
      forwarderCarrierFeeXaf = Math.max(0, Number(chosenFwdCarrier.feeXaf) || 0);
      resolvedCarrierLabel = chosenFwdCarrier.name;
    }

    // 3. Frais DDP / DAP configurés par le transitaire (optionnels — 0 si non configurés)
    const cp = resolvedForwarderDoc.customsPricingConfig || {};
    if (customsMode === 'DDP' && cp.ddpEnabled) {
      forwarderCustomsFeeXaf = Math.round((Number(cp.ddpFixedFeeXaf) || 0) + ((subtotal * (Number(cp.ddpPercentage) || 0)) / 100));
    } else if (customsMode === 'DAP' && cp.dapEnabled) {
      forwarderCustomsFeeXaf = Math.round((Number(cp.dapFixedFeeXaf) || 0) + ((subtotal * (Number(cp.dapPercentage) || 0)) / 100));
    }

    // 4. Frais annexes optionnels configurés par le transitaire
    const pkgFee = Number(resolvedForwarderDoc.extraFeesConfig?.packagingFeeXaf || 0);
    const customsHandling = Number(resolvedForwarderDoc.extraFeesConfig?.customsHandlingFeeXaf || 0);

    forwarderFeeNet = Math.round(freightFee + forwarderCarrierFeeXaf + forwarderCustomsFeeXaf + pkgFee + customsHandling);
    const transitCommRate = Number(resolvedForwarderDoc.commissionRate ?? settings?.forwarderCommissionPercentage ?? 5);
    platformTransitCommission = Math.round((forwarderFeeNet * transitCommRate) / 100);
  }

  const actualShippingCost = isDigitalOnly
    ? 0
    : (isIntlOrder && resolvedForwarderDoc
        ? (forwarderFeeNet + platformTransitCommission)
        : (parseFloat(shippingCost) > 0 ? parseFloat(shippingCost) : intlQuote.shippingFeeXaf));
  const actualLocalDeliveryFee = isDigitalOnly ? 0 : (parseFloat(localDeliveryFee) || 0);
  const actualServiceFee = parseFloat(serviceFee) || 0;
  const actualOtherFees = parseFloat(otherFees) || 0;
  // Si un transitaire partenaire est choisi, ses propres frais DDP/DAP (optionnels) sont déjà inclus dans forwarderFeeNet -> pas de double facturation douane par défaut
  const customsCharged = isDigitalOnly
    ? 0
    : (isIntlOrder && resolvedForwarderDoc ? 0 : (intlQuote.dutyChargedAtCheckoutXaf || 0));
  const crossBorderFee = isDigitalOnly ? 0 : (intlQuote.crossBorderFeeXaf || 0);
  const insuranceRatePct = resolvedForwarderDoc
    ? Number(resolvedForwarderDoc.extraFeesConfig?.insurancePercentage || 0)
    : 2.5;
  const insuranceFeeAmt = (!isDigitalOnly && insuranceSelected && insuranceRatePct > 0) ? Math.round((subtotal * insuranceRatePct) / 100) : 0;
  const total = Math.max(0, subtotal + actualShippingCost + actualLocalDeliveryFee + actualServiceFee + actualOtherFees + customsCharged + crossBorderFee + insuranceFeeAmt - discountAmount);

  const cleanBuyerCurrency = String(buyerCurrency || 'XAF').toUpperCase().trim();
  const ratesMap = settings?.exchangeRates || {};
  const buyerCurrencyRate = cleanBuyerCurrency === 'XAF' ? 1 : (Number(ratesMap[cleanBuyerCurrency]) || 1);
  const totalInBuyerCurrency = convertAmount(total, 'XAF', cleanBuyerCurrency, ratesMap, 0);

  // Génération des numéros uniques
  const orderNumber = `CMD-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}${Math.floor(10 + Math.random() * 90)}`;
  const invoiceNumber = `FAC-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
  // Code unique de livraison à 6 chiffres (Cahier des charges 4.7)
  const deliveryCode = Math.floor(100000 + Math.random() * 900000).toString();

  // DÉCOUPAGE AUTOMATIQUE EN SOUS-COMMANDES PAR VENDEUR (Cahier des charges 4.5)
  const vendorGroups = {};
  for (const item of enrichedItems) {
    const key = item.vendor ? item.vendor.toString() : 'marketplace';
    if (!vendorGroups[key]) {
      vendorGroups[key] = [];
    }
    vendorGroups[key].push(item);
  }

  const subOrders = await Promise.all(Object.entries(vendorGroups).map(async ([vKey, vItems]) => {
    let vendorShopName = 'Marketivo Direct';
    let vId = null;
    if (vKey !== 'marketplace') {
      const vDoc = await Vendor.findById(vKey);
      if (vDoc) {
        vendorShopName = vDoc.shopName;
        vId = vDoc._id;
      }
    }
    const subTot = vItems.reduce((acc, it) => acc + (it.price * it.quantity), 0);
    const commAmt = vItems.reduce((acc, it) => acc + (it.commissionAmount || 0), 0);

    return {
      vendor: vId,
      vendorShopName,
      items: vItems,
      subTotal: subTot,
      shippingCost: isDigitalOnly ? 0 : Math.round(actualShippingCost / Object.keys(vendorGroups).length),
      commissionAmount: commAmt,
      status: 'PENDING',
      escrowStatus: 'HELD',
      deliveryCode
    };
  }));

  const escrowDays = isIntlOrder
    ? (settings?.internationalEscrowHoldDays || 14)
    : (settings?.escrowHoldDays || 3);
  const escrowReleaseDate = new Date(Date.now() + (escrowDays * 24 * 60 * 60 * 1000));

  // Détection de fraude renforcée (Section 15.7)
  let fraudRiskScore = 0;
  const fraudFlags = [];
  if (isIntlOrder && total >= (settings?.amlKycEnhancedThreshold || 500000)) {
    fraudRiskScore += 35;
    fraudFlags.push('HIGH_VALUE_CROSS_BORDER');
  }
  if (req.user?.duplicateAccountWarning) {
    fraudRiskScore += 40;
    fraudFlags.push('DUPLICATE_ACCOUNT_PHONE');
  }
  if (isIntlOrder && cleanBuyerCurrency !== 'XAF' && cleanBuyerCurrency !== 'XOF') {
    fraudRiskScore += 10;
  }
  const fraudReviewRequired = fraudRiskScore >= 50;

  // Préparer données COD locales (Règle fondamentale : paiement non considéré payé tant que livraison + encaissement non confirmés)
  const isLocalCod = !isDigitalOnly && !isIntlOrder && normalizedMethod === 'cod';
  let resolvedCodCircuit = settings?.codDefaultCircuit || 'MARKETPLACE_ESCROW';
  if (isLocalCod && subOrders[0]?.vendor) {
    const primaryVendor = await Vendor.findById(subOrders[0].vendor).select('codPayoutCircuit').lean();
    if (primaryVendor?.codPayoutCircuit && primaryVendor.codPayoutCircuit !== 'DEFAULT') {
      resolvedCodCircuit = primaryVendor.codPayoutCircuit;
    }
  }
  const driverFeeXaf = isLocalCod
    ? (settings?.codDriverFeeType === 'FIXED'
        ? Math.round(Number(settings?.codDriverFeeValue || 0))
        : Math.round((actualShippingCost * Number(settings?.codDriverFeeValue ?? 100)) / 100))
    : 0;
  const itemsNetAfterDiscount = Math.max(0, subtotal - discountAmount);
  const netVendorAmountXaf = Math.max(0, itemsNetAfterDiscount - totalCommission);

  // Créer la commande
  const order = await Order.create({
    orderNumber,
    invoiceNumber,
    user: userId,
    guestCheckout: {
      isGuest,
      name: guestName || (req.user ? req.user.fullName : 'Client Invité'),
      email: guestEmail || (req.user ? req.user.email : ''),
      phone: guestPhone || phone || (req.user ? req.user.phone : '')
    },
    items: enrichedItems,
    subOrders,
    subTotal: subtotal,
    shippingCost: actualShippingCost,
    serviceFee: actualServiceFee,
    otherFees: actualOtherFees,
    discountAmount,
    couponCode: appliedCoupon ? appliedCoupon.code : '',
    totalAmount: total,
    shippingAddress: shippingAddress || (isDigitalOnly ? 'Livraison Numérique Instantanée' : 'Non spécifiée'),
    city: city || (isDigitalOnly ? 'Numérique' : ''),
    quarter: String(quarter || '').trim(),
    addressDirections: String(addressDirections || '').trim(),
    postalCode: String(postalCode || '').trim(),
    phone: phone || (req.user ? req.user.phone : guestPhone) || '',
    notes,
    paymentMethod: paymentMethod || 'cod',
    paymentStatus: 'PENDING',
    deliveryMethod,
    deliveryCode,
    orderScope: resolvedOrderScope,
    originCountry: primaryOriginCountry || 'Cameroun',
    buyerCurrency: cleanBuyerCurrency,
    buyerCurrencyRate,
    totalInBuyerCurrency,
    destinationCountry: destCountry,
    isInternationalOrder: isIntlOrder,
    shippingMode: isDigitalOnly ? 'LOCAL' : (['LOCAL', 'DIRECT_CARRIER', 'PARTNER_HUB', 'FORWARDER'].includes(shippingMode) ? shippingMode : (isIntlOrder ? 'FORWARDER' : 'LOCAL')),
    carrier: resolvedCarrierLabel || '',
    estimatedDeliveryRange: intlQuote.estimatedDeliveryRange || '',
    customsMode: customsMode === 'DDP' ? 'DDP' : 'DAP',
    customsEstimateAmount: resolvedForwarderDoc ? forwarderCustomsFeeXaf : (intlQuote.customsDutyXaf || 0),
    taxEstimateAmount: resolvedForwarderDoc ? 0 : (intlQuote.taxXaf || 0),
    crossBorderFeeAmount: crossBorderFee,
    internationalBreakdown: isIntlOrder ? {
      itemsSubtotal: subtotal,
      internationalShippingFee: actualShippingCost,
      forwarderFeeNet: forwarderFeeNet || actualShippingCost,
      platformTransitCommission: platformTransitCommission || 0,
      forwarderCarrierFeeXaf,
      forwarderCustomsFeeXaf,
      selectedGoodsType: String(selectedGoodsType || ''),
      estimatedCustomsFee: resolvedForwarderDoc ? forwarderCustomsFeeXaf : ((intlQuote.customsDutyXaf || 0) + (intlQuote.taxXaf || 0)),
      localDeliveryFee: actualLocalDeliveryFee,
      insuranceFee: insuranceFeeAmt,
      serviceFee: actualServiceFee,
      customsDueAtArrivalNote: customsMode === 'DAP'
        ? (forwarderCustomsFeeXaf > 0
            ? `Régime DAP (frais configurés par le transitaire : ${Math.round(forwarderCustomsFeeXaf).toLocaleString('fr-FR')} FCFA).`
            : `Régime DAP : droits de douane éventuels à régler à l'arrivée.`)
        : (forwarderCustomsFeeXaf > 0
            ? `Régime DDP : frais DDP du transitaire inclus (${Math.round(forwarderCustomsFeeXaf).toLocaleString('fr-FR')} FCFA).`
            : 'Régime DDP sélectionné (aucun frais DDP supplémentaire défini par ce transitaire).')
    } : undefined,
    forwarder: resolvedForwarderDoc ? resolvedForwarderDoc._id : null,
    gdprConsent: Boolean(gdprConsent),
    fraudRiskScore,
    fraudFlags,
    fraudReviewRequired,
    trackingHistory: [{
      status: isLocalCod ? 'AWAITING_VENDOR_CONFIRMATION' : 'PENDING',
      location: [quarter, city, destCountry].filter(Boolean).join(', '),
      description: isIntlOrder
        ? `Commande internationale créée (${primaryOriginCountry || 'Étranger'} ➔ ${destCountry}, ${customsMode === 'DDP' ? 'DDP taxes incluses' : 'DAP taxes à l\'arrivée'})`
        : (isLocalCod
            ? `Nouvelle commande locale COD enregistrée — Total à encaisser à la livraison : ${Math.round(total).toLocaleString('fr-FR')} FCFA`
            : 'Commande locale enregistrée'),
      actorRole: 'BUYER'
    }],
    status: isLocalCod ? 'AWAITING_VENDOR_CONFIRMATION' : 'PENDING',
    escrowStatus: 'HELD',
    escrowReleaseDate,
    totalCommission,
    hasDigitalItems,
    isDigitalOnly,
    localCod: isLocalCod ? {
      isCod: true,
      stockDeducted: false,
      vendorDecision: 'PENDING',
      codSettlement: {
        expectedAmountXaf: total,
        itemsAmountXaf: itemsNetAfterDiscount,
        deliveryFeeXaf: actualShippingCost,
        commissionAmountXaf: totalCommission,
        driverFeeXaf,
        netVendorAmountXaf,
        collectedAmountXaf: 0,
        circuit: resolvedCodCircuit,
        remittanceStatus: 'NOT_COLLECTED'
      },
      auditLog: [{
        status: 'AWAITING_VENDOR_CONFIRMATION',
        action: 'LOCAL_COD_ORDER_CREATED',
        actorId: userId,
        actorRole: 'BUYER',
        note: `Commande locale COD créée (${Math.round(total)} FCFA à encaisser à la livraison)`,
        timestamp: new Date()
      }]
    } : undefined
  });

  // Réserver le stock physique pour les commandes locales COD afin que les refus/retours restaurent exactement ce qui a été réservé
  if (isLocalCod) {
    let anyDeducted = false;
    for (const it of enrichedItems) {
      if (it.product && it.productType !== 'DIGITAL') {
        const qty = Number(it.quantity) || 1;
        const decRes = await Product.updateOne({ _id: it.product, stock: { $gte: qty } }, { $inc: { stock: -qty } }).catch(() => ({ modifiedCount: 0 }));
        if (decRes.modifiedCount > 0) anyDeducted = true;
      }
    }
    if (anyDeducted) {
      order.localCod.stockDeducted = true;
      await order.save();
    }
  }

  // Créer automatiquement le dossier d'expédition tripartite si commande internationale (Étape 2 & 4)
  if (isIntlOrder && (resolvedForwarderDoc || isExternalForwarder) && userId) {
    try {
      const firstVendorItem = enrichedItems.find(i => i.vendor);
      const vId = firstVendorItem ? firstVendorItem.vendor : null;
      const wh = resolvedForwarderDoc?.warehouses?.[0] || null;
      const markingPrefix = wh?.markingCodePrefix || (resolvedForwarderDoc?.companyName?.slice(0, 3).toUpperCase() || 'MKV');
      const shortRef = order.orderNumber || order._id.toString().slice(-6).toUpperCase();
      const selectedWarehouse = isExternalForwarder
        ? {
            name: externalForwarderDetails?.companyName || 'Transitaire Externe',
            country: primaryOriginCountry || 'Chine',
            city: primaryOriginCountry || 'Chine',
            address: externalForwarderDetails?.warehouseAddress || 'Adresse transmise par l\'acheteur',
            contactPhone: externalForwarderDetails?.phone || '',
            markingCode: `EXT-${shortRef}`
          }
        : {
            name: wh?.name || `${resolvedForwarderDoc.companyName} - Entrepôt`,
            country: wh?.country || primaryOriginCountry || 'Chine',
            city: wh?.city || 'Guangzhou',
            address: wh?.address || 'Hub Logistique International',
            contactPhone: wh?.contactPhone || resolvedForwarderDoc.phone,
            markingCode: `${markingPrefix}-${shortRef}`
          };
      const commRate = resolvedForwarderDoc?.commissionRate ?? settings?.forwarderCommissionPercentage ?? 5;
      const intlShippingAmt = actualShippingCost || 0;
      const shp = await ShipmentFolder.create({
        order: order._id,
        buyer: userId,
        vendor: vId,
        forwarder: resolvedForwarderDoc ? resolvedForwarderDoc._id : null,
        isExternalForwarder: Boolean(isExternalForwarder),
        externalForwarderDetails: isExternalForwarder ? externalForwarderDetails : undefined,
        selectedWarehouse,
        transportMode: ['AIR_FREIGHT', 'SEA_FREIGHT', 'EXPRESS'].includes(forwarderTransportMode) ? forwarderTransportMode : 'AIR_FREIGHT',
        insuranceSelected: Boolean(insuranceSelected),
        insuranceFeeXaf: insuranceFeeAmt,
        items: enrichedItems.map(it => ({
          product: it.product,
          name: it.name,
          quantity: it.quantity,
          price: it.price
        })),
        estimatedWeightKg: quoteItems.reduce((a, b) => a + ((b.weight || 0.5) * (b.quantity || 1)), 0) || 1,
        quote: {
          initialEstimate: intlShippingAmt + insuranceFeeAmt,
          finalAmount: intlShippingAmt + insuranceFeeAmt,
          currency: 'XAF',
          platformCommission: platformTransitCommission > 0
            ? platformTransitCommission
            : Math.round(((intlShippingAmt + insuranceFeeAmt) * commRate) / 100),
          isAcceptedByBuyer: true,
          acceptedAt: new Date()
        },
        customsClearance: {
          customsMode: customsMode === 'DDP' ? 'DDP' : 'DAP',
          responsibilityNote: customsMode === 'DDP'
            ? 'Dédouanement et droits inclus dans le paiement (DDP)'
            : 'Droits et taxes à la charge de l\'acheteur à l\'arrivée (DAP)',
          status: 'PENDING'
        },
        status: 'FORWARDER_SELECTED',
        destinationAddress: {
          fullName: guestName || req.user?.fullName || '',
          phone: phone || req.user?.phone || '',
          city: city || '',
          street: shippingAddress || '',
          notes: notes || ''
        },
        trackingUpdates: [{
          status: 'FORWARDER_SELECTED',
          location: selectedWarehouse.city || primaryOriginCountry || 'Origine',
          note: `Dossier d'expédition créé (${resolvedForwarderDoc ? resolvedForwarderDoc.companyName : 'Transitaire externe'}). Marquage colis : ${selectedWarehouse.markingCode}`,
          actorRole: 'BUYER',
          actorId: userId,
          timestamp: new Date()
        }]
      });
      order.shipmentFolder = shp._id;
      await order.save();
    } catch (shpCreateErr) {
      console.error('Auto-création dossier expédition échouée:', shpCreateErr);
    }
  }

  // Ajouter le séquestre physique en attente pour paiement en ligne / international (pour COD local, le montant n'est comptabilisé qu'après encaissement et confirmation)
  if (!isLocalCod && ((order.paymentMethod || 'cod').toLowerCase() === 'cod' || isIntlOrder)) {
    try {
      await addPendingEscrowToVendors(order);
    } catch (walletErr) {
      console.error('Erreur ajout séquestre vendeur:', walletErr);
    }
  }

  // Populate pour la réponse
  const populatedOrder = await Order.findById(order._id)
    .populate('user', 'fullName email phone')
    .populate('items.product');

  const customer = {
    fullName: req.user ? req.user.fullName : (guestName || 'Client'),
    email: req.user ? req.user.email : (guestEmail || ''),
    phone: phone || (req.user ? req.user.phone : guestPhone) || ''
  };

  const orderItems = populatedOrder.items.map(item => ({
    name: item.name || item.product?.name || 'Produit',
    quantity: item.quantity,
    price: item.price
  }));

  const orderData = {
    ...populatedOrder.toObject(),
    id: populatedOrder._id,
    total: populatedOrder.totalAmount,
    subtotal,
    shippingCost: actualShippingCost,
    discountAmount,
    deliveryCode,
    paymentMethod: paymentMethod || 'cod'
  };

  // Envoyer notifications
  try {
    await sendOrderNotifications(orderData, customer, orderItems, ADMIN_CONFIG);
  } catch (error) {
    console.error('Erreur notifications commande:', error);
  }

  // Lien WhatsApp vendeur / admin
  const whatsappLink = generateWhatsAppLink(ADMIN_CONFIG.whatsapp, orderData, customer, orderItems);

  // Notification Admin
  await createNotification(
    'ORDER',
    `Nouvelle commande${isLocalCod ? ' locale COD' : ''} #${order.orderNumber} !`,
    `${customer.fullName} a passé une commande de ${new Intl.NumberFormat('fr-CM').format(order.totalAmount)} FCFA`,
    order._id
  );

  // Notification Acheteur (code OTP unique conservé en sécurité)
  if (userId) {
    await createNotification(
      'ORDER',
      `Commande #${order.orderNumber} enregistrée`,
      isLocalCod
        ? `Paiement à la livraison (${new Intl.NumberFormat('fr-CM').format(order.totalAmount)} FCFA). Code OTP de remise (à communiquer uniquement après vérification du colis) : ${deliveryCode}`
        : `Votre commande a été enregistrée. Code de confirmation livraison : ${deliveryCode}`,
      order._id,
      userId
    );
  }

  const orderResponse = { ...populatedOrder.toObject(), id: populatedOrder._id };

  // Notifier chaque vendeur concerné (persistant en base + temps réel Socket.io)
  const io = req.app.get('io');
  if (io) {
    io.to('admin').emit('newOrder', orderResponse);
  }
  for (const sub of subOrders) {
    if (sub.vendor) {
      try {
        const vDoc = await Vendor.findById(sub.vendor);
        if (vDoc) {
          if (!isLocalCod) {
            vDoc.totalSales = (vDoc.totalSales || 0) + 1;
            vDoc.totalRevenue = (vDoc.totalRevenue || 0) + sub.subTotal;
            await vDoc.save();
          }
          if (vDoc.user) {
            await createNotification(
              'ORDER',
              `Nouvelle commande${isLocalCod ? ' locale COD' : ''} #${order.orderNumber}`,
              `${customer.fullName} • ${sub.items.length} article(s) • Total à encaisser : ${new Intl.NumberFormat('fr-CM').format(order.totalAmount)} FCFA`,
              order._id,
              vDoc.user
            );
          }
          if (io && vDoc.user) {
            io.to(`user_${vDoc.user}`).emit('newOrder', orderResponse);
          }
        }
      } catch (e) {
        console.error('Erreur notification vendeur:', e);
      }
    }
  }

  res.status(201).json({
    order: orderResponse,
    deliveryCode,
    invoiceNumber,
    message: 'Commande créée avec succès',
    whatsappLink
  });
});

// @desc    Confirmer la livraison par code unique (Cahier des charges 4.7)
// @route   POST /api/orders/:id/confirm-delivery
// @access  Private (Vendeur, Admin ou Acheteur)
const confirmDelivery = asyncHandler(async (req, res) => {
  const { deliveryCode } = req.body;
  const order = await Order.findById(req.params.id);

  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }

  if (order.status === 'DELIVERED') {
    return res.json({ message: 'Cette commande a déjà été confirmée comme livrée', order });
  }

  // Vérifier le code de livraison
  const cleanCode = (deliveryCode || '').trim();
  if (order.deliveryCode && order.deliveryCode !== cleanCode) {
    res.status(400);
    throw new Error('Code de livraison incorrect. Demandez le code à 6 chiffres à l\'acheteur.');
  }

  // Mettre à jour le statut global et libérer le séquestre
  order.status = 'DELIVERED';
  order.escrowStatus = 'RELEASED';
  order.paymentStatus = 'PAID';

  // Mettre à jour les sous-commandes
  order.subOrders.forEach(sub => {
    sub.status = 'DELIVERED';
    sub.escrowStatus = 'RELEASED';
  });

  await order.save();

  // Créditer les portefeuilles vendeurs (physiques + digitaux restants) et commissions admin
  try {
    await creditOrderWallets(order, { digitalOnly: false });
  } catch (walletErr) {
    console.error('Erreur crédit portefeuille à la livraison:', walletErr);
  }

  // Notification WebSocket
  const io = req.app.get('io');
  if (io) {
    if (order.user) io.to(`user_${order.user}`).emit('orderUpdated', order);
    io.to('admin').emit('orderUpdated', order);
  }

  res.json({
    success: true,
    message: 'Livraison confirmée avec succès ! Les fonds ont été libérés (Escrow Released).',
    order
  });
});

// @desc    Remboursement total ou partiel par l'administrateur (Cahier des charges 4.6)
// @route   POST /api/orders/admin/:id/refund
// @access  Private/Admin
const adminRefundOrder = asyncHandler(async (req, res) => {
  const { amount, reason } = req.body;
  const order = await Order.findById(req.params.id);

  if (!order) {
    res.status(404);
    throw new Error('Commande non trouvée');
  }

  const refundAmt = parseFloat(amount) || order.totalAmount;

  order.refund = {
    isRefunded: true,
    amount: refundAmt,
    reason: reason || 'Remboursement accordé par l\'administrateur',
    refundedAt: new Date(),
    refundedBy: req.user._id
  };

  order.status = 'CANCELLED';
  order.escrowStatus = 'REFUNDED';
  order.subOrders.forEach(sub => {
    sub.escrowStatus = 'REFUNDED';
    sub.status = 'CANCELLED';
  });

  await order.save();

  const io = req.app.get('io');
  if (io) {
    if (order.user) io.to(`user_${order.user}`).emit('orderUpdated', order);
    io.to('admin').emit('orderUpdated', order);
  }

  res.json({
    success: true,
    message: `Remboursement de ${refundAmt.toLocaleString('fr-FR')} FCFA enregistré avec succès`,
    order
  });
});

// @desc    Générer la facture / reçu PDF / JSON
// @route   GET /api/orders/:id/invoice
// @access  Private (Acheteur, Vendeur ou Admin)
const getOrderInvoice = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate('user', 'fullName email phone')
    .populate('items.product')
    .populate('items.vendor', 'shopName email phone address city country');

  if (!order) {
    res.status(404);
    throw new Error('Commande non trouvée');
  }

  // Vérification de sécurité
  const isOwner = req.user && order.user && order.user._id.toString() === req.user._id.toString();
  const isAdmin = req.user && (req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN');
  const isVendor = req.user && order.items.some(i => i.vendor && i.vendor.toString() === req.user._id.toString());

  if (!isOwner && !isAdmin && !isVendor) {
    res.status(403);
    throw new Error('Non autorisé à consulter cette facture');
  }

  const settings = await Settings.findById('main');

  const invoiceData = {
    invoiceNumber: order.invoiceNumber || `FAC-${order._id.toString().slice(-8).toUpperCase()}`,
    orderNumber: order.orderNumber || `CMD-${order._id.toString().slice(-8).toUpperCase()}`,
    date: order.createdAt,
    store: {
      name: settings?.storeName || 'Marketivo',
      logo: settings?.storeLogo || '',
      email: settings?.storeEmail || 'contact@marketivo.com',
      phone: settings?.storePhone || '+237 600 000 000',
      address: settings?.storeAddress || 'Douala, Cameroun'
    },
    customer: {
      name: order.guestCheckout?.name || order.user?.fullName || 'Client',
      email: order.guestCheckout?.email || order.user?.email || '',
      phone: order.phone || order.guestCheckout?.phone || order.user?.phone || '',
      address: order.shippingAddress,
      city: order.city
    },
    items: order.items.map(item => ({
      name: item.name || item.product?.name || 'Produit',
      type: item.productType,
      quantity: item.quantity,
      price: item.price,
      originalCurrency: item.originalCurrency || 'XAF',
      originalPrice: item.originalPrice ?? item.price,
      total: item.price * item.quantity
    })),
    subtotal: order.subTotal || order.items.reduce((acc, i) => acc + (i.price * i.quantity), 0),
    shippingCost: order.shippingCost || 0,
    serviceFee: order.serviceFee || 0,
    customsEstimateAmount: order.customsEstimateAmount || 0,
    taxEstimateAmount: order.taxEstimateAmount || 0,
    crossBorderFeeAmount: order.crossBorderFeeAmount || 0,
    customsMode: order.customsMode || 'DAP',
    destinationCountry: order.destinationCountry || 'Cameroun',
    isInternationalOrder: Boolean(order.isInternationalOrder),
    carrier: order.carrier || '',
    trackingNumber: order.trackingNumber || '',
    trackingUrl: order.trackingUrl || '',
    discountAmount: order.discountAmount || 0,
    couponCode: order.couponCode || '',
    total: order.totalAmount,
    currency: settings?.currencySymbol || 'FCFA',
    buyerCurrency: order.buyerCurrency || 'XAF',
    buyerCurrencyRate: order.buyerCurrencyRate || 1,
    totalInBuyerCurrency: order.totalInBuyerCurrency ?? order.totalAmount,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    deliveryCode: order.deliveryCode,
    isDelivered: order.status === 'DELIVERED'
  };

  res.json(invoiceData);
});

// @desc    Get logged in user orders
// @route   GET /api/orders/myorders
// @access  Private
const getMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ user: req.user._id })
    .populate('items.product')
    .sort({ createdAt: -1 })
    .lean();

  const ordersWithId = orders.map(o => ({ ...o, id: o._id }));
  res.json(ordersWithId);
});

// @desc    Get order by ID
// @route   GET /api/orders/:id
// @access  Private
const getOrderById = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate('user', 'fullName email phone')
    .populate({
      path: 'items.product',
      populate: { path: 'category' }
    })
    .lean();

  if (!order) {
    res.status(404);
    throw new Error('Commande non trouvée');
  }

  // Vérifier l'accès
  const isOwner = order.user && order.user._id.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';
  if (!isOwner && !isAdmin) {
    res.status(403);
    throw new Error('Non autorisé');
  }

  res.json({ ...order, id: order._id });
});

// @desc    Get all orders (admin)
// @route   GET /api/orders
// @access  Private/Admin
const getAllOrders = asyncHandler(async (req, res) => {
  const { status, page = 1, limit = 20 } = req.query;

  const query = status ? { status } : {};
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const orders = await Order.find(query)
    .populate('user', 'fullName email phone')
    .populate({
      path: 'items.product',
      populate: { path: 'category' }
    })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit))
    .lean();

  const total = await Order.countDocuments(query);
  const ordersWithId = orders.map(o => ({ ...o, id: o._id }));

  res.json({
    orders: ordersWithId,
    page: parseInt(page),
    pages: Math.ceil(total / parseInt(limit)),
    total
  });
});

// @desc    Update order status
// @route   PUT /api/orders/:id/status
// @access  Private/Admin
const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status, trackingNumber, carrier, location, description } = req.body;

  const validStatuses = [
    'PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'IN_TRANSIT', 'CUSTOMS_CLEARANCE',
    'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'RETURNED'
  ];
  if (!validStatuses.includes(status)) {
    res.status(400);
    throw new Error(`Statut invalide: ${status}`);
  }

  const existingOrder = await Order.findById(req.params.id);
  if (!existingOrder) {
    res.status(404);
    throw new Error('Commande non trouvée');
  }

  const effectiveTracking = (trackingNumber || existingOrder.trackingNumber || '').trim();
  if (existingOrder.isInternationalOrder && !existingOrder.isDigitalOnly && ['SHIPPED', 'IN_TRANSIT'].includes(status) && !effectiveTracking) {
    res.status(400);
    throw new Error('Numéro de suivi obligatoire pour expédier une commande internationale (Section 15.4).');
  }

  const updateFields = { status };
  if (trackingNumber) {
    const cleanCarrier = carrier || existingOrder.carrier || 'DHL';
    updateFields.trackingNumber = effectiveTracking;
    updateFields.carrier = cleanCarrier;
    updateFields.trackingUrl = buildTrackingUrl(cleanCarrier, effectiveTracking);
  }
  if (status === 'DELIVERED') {
    updateFields.escrowStatus = 'RELEASED';
    updateFields.paymentStatus = 'PAID';
  } else if (status === 'CANCELLED' || status === 'RETURNED') {
    updateFields.escrowStatus = 'REFUNDED';
  }

  const historyEntry = {
    status,
    location: location || existingOrder.destinationCountry || 'Hub International',
    description: description || `Statut mis à jour : ${status}`,
    timestamp: new Date()
  };

  const order = await Order.findByIdAndUpdate(
    req.params.id,
    { $set: updateFields, $push: { trackingHistory: historyEntry } },
    { new: true }
  )
    .populate('user', 'fullName email phone')
    .populate('items.product');

  if (!order) {
    res.status(404);
    throw new Error('Commande non trouvée');
  }

  if (status === 'DELIVERED') {
    try {
      await creditOrderWallets(order, { digitalOnly: false });
    } catch (walletErr) {
      console.error('Erreur crédit portefeuille updateOrderStatus:', walletErr);
    }
  }

  const orderData = { ...order.toObject(), id: order._id };

  const io = req.app.get('io');
  if (io) {
    if (order.user) io.to(`user_${order.user._id}`).emit('orderUpdated', orderData);
    io.to('admin').emit('orderUpdated', orderData);
  }

  const statusMessages = {
    CONFIRMED: 'Votre commande a été confirmée !',
    PROCESSING: 'Votre commande est en cours de préparation.',
    SHIPPED: 'Votre commande a été expédiée avec numéro de suivi.',
    IN_TRANSIT: 'Votre colis est en transit international.',
    CUSTOMS_CLEARANCE: 'Votre colis est en cours de dédouanement.',
    OUT_FOR_DELIVERY: 'Votre livreur est en route vers votre adresse !',
    DELIVERED: 'Votre commande a été livrée !',
    CANCELLED: 'Votre commande a été annulée.',
    RETURNED: 'Votre commande a été retournée.'
  };

  if (statusMessages[status] && order.user) {
    await createNotification(
      'ORDER',
      statusMessages[status],
      `Commande #${order.orderNumber || order._id.toString().slice(-8).toUpperCase()}`,
      order._id,
      order.user._id
    );
  }

  res.json(orderData);
});

// @desc    Delete order
// @route   DELETE /api/orders/:id
// @access  Private/Admin
const deleteOrder = asyncHandler(async (req, res) => {
  const order = await Order.findByIdAndDelete(req.params.id);

  if (!order) {
    res.status(404);
    throw new Error('Commande non trouvée');
  }

  res.json({ message: 'Commande supprimée' });
});

// @desc    Get user's purchased digital products
// @route   GET /api/orders/my-digital-downloads
// @access  Private
const getMyDigitalDownloads = asyncHandler(async (req, res) => {
  const orders = await Order.find({
    user: req.user._id,
    $or: [
      { paymentStatus: 'PAID' },
      { status: 'DELIVERED' },
      { status: 'CONFIRMED' }
    ]
  }).populate('items.product').sort({ createdAt: -1 });

  const downloads = [];

  orders.forEach(order => {
    order.items.forEach(item => {
      const isDigital = item.productType === 'DIGITAL' || item.product?.productType === 'DIGITAL';
      if (isDigital) {
        const prod = item.product || {};
        const prodId = (prod._id || item.product || '').toString();

        downloads.push({
          orderId: order._id,
          orderNumber: order.orderNumber,
          orderDate: order.createdAt,
          paymentStatus: order.paymentStatus,
          orderStatus: order.status,
          productId: prodId,
          name: prod.name || item.name || 'Produit Digital',
          image: prod.images?.[0] || prod.image || '',
          price: item.price,
          quantity: item.quantity,
          digitalType: item.digitalType || prod.digitalType || 'EBOOK',
          downloadUrl: item.digitalFileUrl || prod.digitalFileUrl || '',
          fileName: item.digitalFileName || prod.digitalFileName || `${prod.name || 'produit'}.pdf`,
          accessLink: item.digitalAccessLink || prod.digitalAccessLink || '',
          instructions: item.digitalInstructions || prod.digitalInstructions || '',
          courseModules: prod.courseModules || [],
          coachingDetails: prod.coachingDetails || null,
          externalProduct: prod.externalProduct || null,
          licenseKey: item.licenseKey || ''
        });
      }
    });
  });

  res.json(downloads);
});

// @desc    Get physical orders for Delivery Agent dashboard (Local orders + International final local handover after customs)
// @route   GET /api/orders/delivery/list
// @access  Private/DeliveryAgent
const getDeliveryOrders = asyncHandler(async (req, res) => {
  const { status, search, scope = 'ALL' } = req.query;
  const query = { isDigitalOnly: { $ne: true } };

  if (scope === 'LOCAL') {
    query.isInternationalOrder = { $ne: true };
  } else if (scope === 'INTERNATIONAL') {
    query.isInternationalOrder = true;
    query.status = { $in: ['CUSTOMS_CLEARANCE', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED'] };
  }

  if (status && status !== 'ALL') {
    query.status = status;
  } else if (!query.status) {
    query.status = {
      $in: [
        'PENDING', 'CONFIRMED', 'PROCESSING', 'READY_FOR_DELIVERY',
        'AWAITING_DRIVER_ASSIGNMENT', 'DRIVER_ASSIGNED', 'DRIVER_ACCEPTED',
        'PICKED_UP', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DRIVER_ARRIVED',
        'PAYMENT_PENDING', 'DELIVERED_PAID', 'DELIVERED', 'DELIVERY_FAILED',
        'RETURNED_TO_VENDOR', 'COMPLETED'
      ]
    };
  }

  if (search) {
    query.$or = [
      { orderNumber: { $regex: search, $options: 'i' } },
      { city: { $regex: search, $options: 'i' } },
      { shippingAddress: { $regex: search, $options: 'i' } },
      { phone: { $regex: search, $options: 'i' } }
    ];
  }

  const orders = await Order.find(query)
    .populate('user', 'fullName email phone')
    .populate('subOrders.vendor', 'shopName phone city country')
    .populate('shipmentFolder', 'folderNumber status deliveryConfirmationCode localDelivery forwarder')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  // Filtrer les commandes internationales non encore dédouanées / prêtes pour livraison locale (Étape 9)
  // Et restreindre tout livreur (rattaché ou partenaire local) uniquement aux livraisons qui lui sont attribuées (Section 17)
  const isDriverAssignedOnly = req.user.role === 'DELIVERY_AGENT';
  const myUserIdStr = req.user._id.toString();

  const filteredOrders = orders.filter((o) => {
    if (isDriverAssignedOnly) {
      const matchOrderDriver = o.localDeliveryAgent && o.localDeliveryAgent.toString() === myUserIdStr;
      const matchShpDriver = o.shipmentFolder?.localDelivery?.deliveryAgentUser && o.shipmentFolder.localDelivery.deliveryAgentUser.toString() === myUserIdStr;
      if (!matchOrderDriver && !matchShpDriver) return false;
    }
    if (!o.isInternationalOrder) return true;
    if (o.shipmentFolder && typeof o.shipmentFolder === 'object') {
      return ['READY_FOR_PICKUP_OR_DELIVERY', 'DELIVERED', 'COMPLETED'].includes(o.shipmentFolder.status);
    }
    return ['OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED'].includes(o.status);
  });

  // Masquer deliveryCode pour le livreur : le client doit lui communiquer le code à la remise (Étape 10)
  const sanitized = filteredOrders.map((o) => {
    const { deliveryCode, ...rest } = o;
    const sanitizedSubs = (o.subOrders || []).map(({ deliveryCode: _dc, ...subRest }) => subRest);
    let sanitizedShipment = o.shipmentFolder;
    if (sanitizedShipment && typeof sanitizedShipment === 'object') {
      const { deliveryConfirmationCode: _sc, ...sRest } = sanitizedShipment;
      sanitizedShipment = { ...sRest, requiresOtpCode: Boolean(_sc) };
    }
    return {
      ...rest,
      shipmentFolder: sanitizedShipment,
      subOrders: sanitizedSubs,
      id: o._id,
      orderScope: o.orderScope || (o.isInternationalOrder ? 'INTERNATIONAL' : 'LOCAL'),
      requiresDeliveryCode: Boolean(deliveryCode) || Boolean(sanitizedShipment?.requiresOtpCode)
    };
  });

  res.json(sanitized);
});

// @desc    Update delivery status by Delivery Agent
// @route   PUT /api/orders/:id/delivery-status
// @access  Private/DeliveryAgent
const updateDeliveryOrderStatus = asyncHandler(async (req, res) => {
  const { status, deliveryCode } = req.body;
  const allowed = ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'];

  if (!allowed.includes(status)) {
    res.status(400);
    throw new Error('Statut de livraison invalide. Autorisés: SHIPPED, OUT_FOR_DELIVERY, DELIVERED');
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }

  if (status === 'DELIVERED') {
    const cleanCode = (deliveryCode || '').trim();
    if (order.deliveryCode && order.deliveryCode !== cleanCode) {
      res.status(400);
      throw new Error('Code de livraison à 6 chiffres incorrect. Veuillez le demander au client.');
    }
    order.status = 'DELIVERED';
    order.escrowStatus = 'RELEASED';
    order.paymentStatus = 'PAID';
    (order.subOrders || []).forEach((sub) => {
      sub.status = 'DELIVERED';
      sub.escrowStatus = 'RELEASED';
    });
    await order.save();
    try {
      await creditOrderWallets(order, { digitalOnly: false });
    } catch (walletErr) {
      console.error('Erreur crédit portefeuille livraison livreur:', walletErr);
    }
  } else {
    order.status = status;
    (order.subOrders || []).forEach((sub) => {
      if (sub.status !== 'DELIVERED') {
        sub.status = status;
      }
    });
    await order.save();
  }

  const io = req.app.get('io');
  if (io) {
    const payload = { orderId: order._id, orderNumber: order.orderNumber, status: order.status };
    if (order.user) io.to(`user_${order.user}`).emit('orderUpdated', payload);
    io.to('admin').emit('orderUpdated', payload);
  }

  const responseObj = order.toObject();
  delete responseObj.deliveryCode;
  res.json({ message: `Statut mis à jour : ${status}`, order: responseObj });
});

// @desc    Update international tracking & status by Vendor or Admin (Section 15.4)
// @route   PUT /api/orders/:id/tracking
// @access  Private/VendorOrAdmin
const updateOrderTracking = asyncHandler(async (req, res) => {
  const { status, trackingNumber, carrier, location, description } = req.body;
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }

  if (req.user.role === 'VENDOR') {
    const VendorModel = require('../models/Vendor');
    const resolveActiveVendor = require('../utils/resolveActiveVendor');
    const vendor = await resolveActiveVendor(req.user) || await VendorModel.findOne({ user: req.user._id });
    const ownsItem = vendor && order.items.some(i => i.vendor && i.vendor.toString() === vendor._id.toString());
    if (!ownsItem) {
      res.status(403);
      throw new Error('Non autorisé sur cette commande');
    }
  }

  const nextStatus = status || order.status;
  const effectiveTracking = (trackingNumber !== undefined ? trackingNumber : order.trackingNumber || '').trim();
  if (order.isInternationalOrder && !order.isDigitalOnly && ['SHIPPED', 'IN_TRANSIT'].includes(nextStatus) && !effectiveTracking) {
    res.status(400);
    throw new Error('Un numéro de suivi transporteur est obligatoire pour expédier à l\'international.');
  }

  const effectiveCarrier = carrier || order.carrier || 'DHL';
  if (trackingNumber !== undefined) {
    order.trackingNumber = effectiveTracking;
    order.carrier = effectiveCarrier;
    order.trackingUrl = buildTrackingUrl(effectiveCarrier, effectiveTracking);
  }
  if (status) {
    order.status = status;
  }
  order.trackingHistory = order.trackingHistory || [];
  order.trackingHistory.push({
    status: order.status,
    location: location || effectiveCarrier || 'Transit',
    description: description || (effectiveTracking ? `Suivi ${effectiveCarrier} : ${effectiveTracking}` : `Mise à jour : ${order.status}`),
    timestamp: new Date()
  });

  await order.save();

  if (order.user) {
    await createNotification(
      'ORDER',
      `Suivi commande #${order.orderNumber} : ${order.status}`,
      effectiveTracking ? `Transporteur ${effectiveCarrier} • N° suivi : ${effectiveTracking}` : (description || order.status),
      order._id,
      order.user
    );
  }

  res.json({ success: true, order });
});

module.exports = {
  createOrder,
  estimateShippingEndpoint,
  confirmDelivery,
  adminRefundOrder,
  getOrderInvoice,
  getMyOrders,
  getMyDigitalDownloads,
  getOrderById,
  getAllOrders,
  updateOrderStatus,
  updateOrderTracking,
  deleteOrder,
  getDeliveryOrders,
  updateDeliveryOrderStatus
};
