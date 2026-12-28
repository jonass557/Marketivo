const asyncHandler = require('express-async-handler');
const VirtualCard = require('../models/VirtualCard');
const Order = require('../models/Order');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const PlanPayment = require('../models/PlanPayment');
const ShipmentFolder = require('../models/ShipmentFolder');
const Vendor = require('../models/Vendor');
const Forwarder = require('../models/Forwarder');
const {
  getIkeecardConfig,
  xafToUsdCents,
  usdToXaf,
  createVirtualCardApi,
  getVirtualCardDetailsApi,
  fundOrWithdrawCardApi,
  deleteVirtualCardApi,
  verifyIkeecardSignature,
  processIkeecardWebhookEvent
} = require('../services/ikeecardService');
const {
  creditOrderWallets,
  creditInternationalOrderOnPayment,
  creditAdminWallet
} = require('../services/walletService');
const { createNotification } = require('./notificationController');
const {
  sendPaymentConfirmationEmails,
  sendTransactionEmailNotification
} = require('../services/notificationService');

const formatCardForClient = (cardDoc, usdRate = 618) => {
  const obj = typeof cardDoc.toObject === 'function' ? cardDoc.toObject() : { ...cardDoc };
  return {
    ...obj,
    id: obj._id,
    balanceXaf: usdToXaf(obj.balance || 0, usdRate),
    usdRate
  };
};

// @desc    Get public iKeeCard config (enabled, mode, fee, rate)
// @route   GET /api/ikeecard/config
// @access  Public
const getPublicIkeecardConfig = asyncHandler(async (req, res) => {
  const cfg = await getIkeecardConfig();
  res.json({
    enabled: cfg.enabled && Boolean(cfg.secretKey),
    mode: cfg.mode,
    creationFeeUsd: cfg.creationFeeUsd,
    usdToXafRate: cfg.usdRate
  });
});

// @desc    Get current user's virtual cards
// @route   GET /api/ikeecard/my-cards
// @access  Private
const getMyVirtualCards = asyncHandler(async (req, res) => {
  const cfg = await getIkeecardConfig();
  const cards = await VirtualCard.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json({
    config: {
      enabled: cfg.enabled && Boolean(cfg.secretKey),
      mode: cfg.mode,
      creationFeeUsd: cfg.creationFeeUsd,
      usdToXafRate: cfg.usdRate
    },
    cards: cards.map((c) => formatCardForClient(c, cfg.usdRate))
  });
});

// @desc    1. Create Virtual Card (action: "create-card")
// @route   POST /api/ikeecard/create
// @access  Private
const createVirtualCard = asyncHandler(async (req, res) => {
  const {
    firstName,
    lastName,
    email,
    dob,
    phone,
    line1,
    city,
    state,
    postalCode,
    country,
    idType = 'national_id',
    idNumber,
    initialAmountCents,
    creationFee,
    idImage,
    brand = 'MasterCard'
  } = req.body;

  if (!firstName || !lastName || !email || !dob || !phone || !line1 || !city || !country || !idNumber || !idImage) {
    res.status(400);
    throw new Error('Tous les champs KYC requis doivent être renseignés (prénom, nom, email, date de naissance, téléphone, adresse, ville, pays, pièce d\'identité et photo pièce d\'identité).');
  }

  const cfg = await getIkeecardConfig();
  const safeBrand = brand === 'Visa' ? 'Visa' : 'MasterCard';
  const safeInitialCents = Math.max(100, Math.round(Number(initialAmountCents) || 500));
  const safeCreationFee = creationFee !== undefined ? Number(creationFee) : Number(cfg.creationFeeUsd ?? 2.0);

  const payload = {
    firstName: String(firstName).trim(),
    lastName: String(lastName).trim(),
    email: String(email).trim(),
    dob: String(dob).trim(),
    phone: String(phone).trim(),
    line1: String(line1).trim(),
    city: String(city).trim(),
    state: String(state || city).trim(),
    postalCode: String(postalCode || '00000').trim(),
    country: String(country).trim().toUpperCase(),
    idType: String(idType || 'national_id').trim(),
    idNumber: String(idNumber).trim(),
    initialAmountCents: safeInitialCents,
    creationFee: safeCreationFee,
    idImage: String(idImage).trim(),
    brand: safeBrand
  };

  const apiRes = await createVirtualCardApi(payload);
  const d = apiRes.data || {};
  const ikeepayCardId = String(d.ikeepay_card_id || d.cardId || d.card_id || d.id || `IKC-${Date.now()}`);
  const initialBalanceUsd = d.balance !== undefined
    ? Number(d.balance)
    : Math.max(0, (safeInitialCents / 100) - safeCreationFee);
  const initialStatus = String(d.status || 'processing').toLowerCase();

  const card = await VirtualCard.create({
    user: req.user._id,
    providerId: String(d.id || ''),
    ikeepayCardId,
    brand: d.brand === 'Visa' || d.brand === 'MasterCard' ? d.brand : safeBrand,
    cardHolderName: d.card_holder_name || `${payload.firstName} ${payload.lastName}`,
    customerEmail: d.customer_email || payload.email,
    cardNumber: d.card_number || '',
    last4: d.card_number ? String(d.card_number).replace(/\D/g, '').slice(-4) : '',
    cvv: d.cvv || '',
    expiryDate: d.expiry_date || '',
    balance: initialBalanceUsd,
    status: ['processing', 'active', 'frozen', 'failed'].includes(initialStatus) ? initialStatus : 'processing',
    isActive: d.is_active !== undefined ? Boolean(d.is_active) : initialStatus === 'active',
    isSandbox: cfg.isSandbox,
    kycProfile: {
      firstName: payload.firstName,
      lastName: payload.lastName,
      dob: payload.dob,
      phone: payload.phone,
      line1: payload.line1,
      city: payload.city,
      state: payload.state,
      postalCode: payload.postalCode,
      country: payload.country,
      idType: payload.idType,
      idNumber: payload.idNumber,
      idImage: payload.idImage
    },
    transactions: [{
      providerTxId: String(d.id || ''),
      type: 'creation',
      amountUsd: initialBalanceUsd,
      amountXaf: usdToXaf(initialBalanceUsd, cfg.usdRate),
      status: initialStatus === 'active' ? 'completed' : 'pending',
      reference: ikeepayCardId,
      description: `Création carte virtuelle ${safeBrand} (frais $${safeCreationFee.toFixed(2)})`
    }]
  });

  res.status(201).json({
    success: true,
    message: 'Demande de création de carte virtuelle envoyée avec succès.',
    card: formatCardForClient(card, cfg.usdRate),
    providerResponse: apiRes.raw
  });
});

// @desc    2. Fetch / sync full card details (action: "get-details")
// @route   POST /api/ikeecard/:id/details
// @access  Private
const fetchVirtualCardDetails = asyncHandler(async (req, res) => {
  const card = await VirtualCard.findById(req.params.id);
  if (!card) {
    res.status(404);
    throw new Error('Carte virtuelle introuvable');
  }
  const isAdmin = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';
  if (card.user.toString() !== req.user._id.toString() && !isAdmin) {
    res.status(403);
    throw new Error('Accès non autorisé à cette carte virtuelle');
  }

  const apiRes = await getVirtualCardDetailsApi(card.ikeepayCardId);
  const d = apiRes.data || {};

  if (d.card_number) {
    card.cardNumber = String(d.card_number);
    card.last4 = String(d.card_number).replace(/\D/g, '').slice(-4);
  }
  if (d.cvv) card.cvv = String(d.cvv);
  if (d.expiry_date) card.expiryDate = String(d.expiry_date);
  if (d.card_holder_name) card.cardHolderName = d.card_holder_name;
  if (d.balance !== undefined) card.balance = Number(d.balance) || 0;
  if (d.brand === 'Visa' || d.brand === 'MasterCard') card.brand = d.brand;
  if (d.status) card.status = String(d.status).toLowerCase();
  if (d.is_active !== undefined) card.isActive = Boolean(d.is_active);
  else if (card.status === 'active') card.isActive = true;
  card.lastSyncedAt = new Date();
  await card.save();

  res.json({
    success: true,
    card: formatCardForClient(card, apiRes.config.usdRate),
    providerResponse: apiRes.raw
  });
});

// @desc    3a. Recharge card (action: "fund-withdraw", type: "fund")
// @route   POST /api/ikeecard/:id/fund
// @access  Private
const fundVirtualCard = asyncHandler(async (req, res) => {
  const { amountCents, amountUsd } = req.body;
  const card = await VirtualCard.findById(req.params.id);
  if (!card) {
    res.status(404);
    throw new Error('Carte virtuelle introuvable');
  }
  const isAdmin = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';
  if (card.user.toString() !== req.user._id.toString() && !isAdmin) {
    res.status(403);
    throw new Error('Accès non autorisé à cette carte');
  }
  if (card.status === 'frozen') {
    res.status(400);
    throw new Error('Impossible de recharger une carte gelée.');
  }

  const cents = amountCents ? Math.round(Number(amountCents)) : Math.round((Number(amountUsd) || 0) * 100);
  if (cents < 50) {
    res.status(400);
    throw new Error('Montant minimum de recharge : $0.50 (50 cents).');
  }

  const apiRes = await fundOrWithdrawCardApi(card.ikeepayCardId, cents, 'fund');
  const d = apiRes.data || {};
  const addedUsd = cents / 100;
  const txStatus = ['completed', 'pending', 'failed'].includes(String(d.status || '').toLowerCase())
    ? String(d.status).toLowerCase()
    : 'completed';

  if (d.balance !== undefined) {
    card.balance = Number(d.balance);
  } else if (txStatus !== 'failed') {
    card.balance = Math.round((Number(card.balance || 0) + addedUsd) * 100) / 100;
  }

  card.transactions.unshift({
    providerTxId: String(d.id || ''),
    type: 'topup',
    amountUsd: addedUsd,
    amountXaf: usdToXaf(addedUsd, apiRes.config.usdRate),
    status: txStatus,
    reference: String(d.reference || `TOPUP_${Date.now()}`),
    description: `Recharge carte virtuelle (+$${addedUsd.toFixed(2)})`
  });
  card.lastSyncedAt = new Date();
  await card.save();

  res.json({
    success: true,
    message: `Recharge de $${addedUsd.toFixed(2)} effectuée avec succès.`,
    card: formatCardForClient(card, apiRes.config.usdRate),
    providerResponse: apiRes.raw
  });
});

// @desc    3b. Withdraw from card (action: "fund-withdraw", type: "withdraw")
// @route   POST /api/ikeecard/:id/withdraw
// @access  Private
const withdrawFromVirtualCard = asyncHandler(async (req, res) => {
  const { amountCents, amountUsd } = req.body;
  const card = await VirtualCard.findById(req.params.id);
  if (!card) {
    res.status(404);
    throw new Error('Carte virtuelle introuvable');
  }
  const isAdmin = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';
  if (card.user.toString() !== req.user._id.toString() && !isAdmin) {
    res.status(403);
    throw new Error('Accès non autorisé à cette carte');
  }
  if (card.status === 'frozen') {
    res.status(400);
    throw new Error('Impossible de retirer depuis une carte gelée.');
  }

  const cents = amountCents ? Math.round(Number(amountCents)) : Math.round((Number(amountUsd) || 0) * 100);
  if (cents < 50) {
    res.status(400);
    throw new Error('Montant minimum de retrait : $0.50 (50 cents).');
  }

  const apiRes = await fundOrWithdrawCardApi(card.ikeepayCardId, cents, 'withdraw');
  const d = apiRes.data || {};
  const withdrawnUsd = cents / 100;
  const txStatus = ['completed', 'pending', 'failed'].includes(String(d.status || '').toLowerCase())
    ? String(d.status).toLowerCase()
    : 'completed';

  if (d.balance !== undefined) {
    card.balance = Number(d.balance);
  } else if (txStatus !== 'failed') {
    card.balance = Math.max(0, Math.round((Number(card.balance || 0) - withdrawnUsd) * 100) / 100);
  }

  card.transactions.unshift({
    providerTxId: String(d.id || ''),
    type: 'withdrawal',
    amountUsd: withdrawnUsd,
    amountXaf: usdToXaf(withdrawnUsd, apiRes.config.usdRate),
    status: txStatus,
    reference: String(d.reference || `WDR_${Date.now()}`),
    description: `Retrait depuis carte virtuelle (-$${withdrawnUsd.toFixed(2)})`
  });
  card.lastSyncedAt = new Date();
  await card.save();

  res.json({
    success: true,
    message: `Retrait de $${withdrawnUsd.toFixed(2)} effectué avec succès.`,
    card: formatCardForClient(card, apiRes.config.usdRate),
    providerResponse: apiRes.raw
  });
});

// @desc    4. Freeze / Delete card (action: "delete-card")
// @route   POST /api/ikeecard/:id/freeze
// @access  Private (Owner or Admin)
const freezeVirtualCard = asyncHandler(async (req, res) => {
  const card = await VirtualCard.findById(req.params.id);
  if (!card) {
    res.status(404);
    throw new Error('Carte virtuelle introuvable');
  }
  const isAdmin = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';
  if (card.user.toString() !== req.user._id.toString() && !isAdmin) {
    res.status(403);
    throw new Error('Accès non autorisé à cette carte');
  }

  const apiRes = await deleteVirtualCardApi(card.ikeepayCardId);
  const d = apiRes.data || {};

  card.status = 'frozen';
  card.isActive = false;
  if (d.balance !== undefined) card.balance = Number(d.balance) || 0;
  card.deletedAt = d.deleted_at ? new Date(d.deleted_at) : new Date();
  card.lastSyncedAt = new Date();
  await card.save();

  res.json({
    success: true,
    message: 'Carte virtuelle gelée / supprimée avec succès.',
    card: formatCardForClient(card, apiRes.config.usdRate),
    providerResponse: apiRes.raw
  });
});

// @desc    Pay any Marketplace Order (Local, International, Digital) using iKeeCard Virtual Card
// @route   POST /api/ikeecard/pay-order
// @access  Private
const payOrderWithVirtualCard = asyncHandler(async (req, res) => {
  const { orderId, cardId } = req.body;
  if (!orderId || !cardId) {
    res.status(400);
    throw new Error('Identifiant de commande (orderId) et carte virtuelle (cardId) requis.');
  }

  const [order, card] = await Promise.all([
    Order.findById(orderId),
    VirtualCard.findOne({ _id: cardId, user: req.user._id })
  ]);

  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  if (order.paymentStatus === 'PAID') {
    return res.json({ success: true, alreadyPaid: true, orderId: order._id, message: 'Commande déjà payée.' });
  }
  if (!card) {
    res.status(404);
    throw new Error('Carte virtuelle introuvable sur votre compte');
  }
  if (card.status === 'frozen' || card.status === 'failed') {
    res.status(400);
    throw new Error('Cette carte virtuelle est gelée ou inactive. Veuillez utiliser une carte active.');
  }

  const cfg = await getIkeecardConfig();
  const amountXaf = Math.round(Number(order.totalAmount) || 0);
  const amountCents = xafToUsdCents(amountXaf, cfg.usdRate);
  const amountUsd = amountCents / 100;

  if (Number(card.balance || 0) < amountUsd) {
    res.status(400);
    throw new Error(`Solde carte insuffisant ($${Number(card.balance || 0).toFixed(2)} disponible pour $${amountUsd.toFixed(2)} requis). Veuillez recharger votre carte virtuelle.`);
  }

  // Débiter la carte virtuelle via iKeeCard (action: "fund-withdraw", type: "withdraw")
  const apiRes = await fundOrWithdrawCardApi(card.ikeepayCardId, amountCents, 'withdraw');
  const d = apiRes.data || {};
  const txStatus = String(d.status || 'completed').toLowerCase();
  if (txStatus === 'failed') {
    res.status(400);
    throw new Error('Le débit de la carte virtuelle a été refusé par iKeeCard.');
  }

  const txRef = String(d.reference || `IKC_ORD_${Date.now()}_${order._id.toString().slice(-4)}`);
  if (d.balance !== undefined) {
    card.balance = Number(d.balance);
  } else {
    card.balance = Math.max(0, Math.round((Number(card.balance || 0) - amountUsd) * 100) / 100);
  }
  card.transactions.unshift({
    providerTxId: String(d.id || ''),
    type: 'order_payment',
    amountUsd,
    amountXaf,
    status: 'completed',
    reference: txRef,
    description: `Paiement commande #${order.orderNumber} (${amountXaf.toLocaleString('fr-FR')} FCFA)`,
    orderId: order._id
  });
  await card.save();

  order.paymentMethod = 'ikeecard';
  order.paymentStatus = 'PAID';
  order.paymentReference = txRef;
  if (d.id) order.providerReference = String(d.id);
  if (order.status === 'PENDING') {
    order.status = order.orderScope === 'DIGITAL' ? 'DELIVERED' : 'CONFIRMED';
  }
  await order.save();

  // Créditer immédiatement les portefeuilles (Vendeur, Transitaire si international, Admin)
  const io = req.app.get('io');
  if (order.isInternationalOrder) {
    await creditInternationalOrderOnPayment(order).catch((e) => console.error('Erreur crédit portefeuilles intl:', e));
    const shipment = await ShipmentFolder.findOne({ order: order._id }).populate('forwarder', 'user companyName');
    if (shipment?.forwarder?.user) {
      await createNotification(
        'SHIPMENT',
        `Commande internationale payée par Carte Virtuelle (${shipment.folderNumber})`,
        `Commande #${order.orderNumber} réglée via iKeeCard. Vos frais de transit ont été crédités dans votre portefeuille.`,
        shipment._id,
        shipment.forwarder.user
      ).catch(() => {});
      if (io) io.to(`user_${shipment.forwarder.user}`).emit('shipmentUpdated', shipment);
    }
    const vIds = [...new Set((order.items || []).map((i) => i.vendor?.toString()).filter(Boolean))];
    for (const vId of vIds) {
      const vDoc = await Vendor.findById(vId).select('user').lean();
      if (vDoc?.user) {
        await createNotification(
          'ORDER',
          `Commande internationale payée #${order.orderNumber}`,
          'Réglée par Carte Virtuelle iKeeCard. Préparez la marchandise pour le transitaire.',
          order._id,
          vDoc.user
        ).catch(() => {});
      }
    }
  } else {
    await creditOrderWallets(order, { digitalOnly: false }).catch((e) => console.error('Erreur crédit portefeuilles local:', e));
  }

  // Envoyer les notifications email de paiement à l'acheteur, au(x) vendeur(s), au transitaire et à l'admin
  sendPaymentConfirmationEmails({
    order,
    extraNote: `Réglé via Carte Virtuelle ${card.brand} (iKeeCard •••• ${card.last4 || '****'}) — Référence : ${txRef}`
  }).catch(() => {});

  res.json({
    success: true,
    isPaid: true,
    orderId: order._id,
    orderNumber: order.orderNumber,
    reference: txRef,
    amountUsd,
    amountXaf,
    card: formatCardForClient(card, cfg.usdRate),
    message: 'Paiement par Carte Virtuelle Visa/Mastercard (iKeeCard) confirmé !'
  });
});

// @desc    Pay any Subscription Plan (Vendor, Forwarder, Driver) using iKeeCard Virtual Card
// @route   POST /api/ikeecard/pay-plan
// @access  Private
const payPlanWithVirtualCard = asyncHandler(async (req, res) => {
  const { planId, duration = 'monthly', cardId, customerEmail } = req.body;
  if (!planId || !cardId) {
    res.status(400);
    throw new Error('Plan et carte virtuelle requis.');
  }

  const [plan, card] = await Promise.all([
    SubscriptionPlan.findById(planId),
    VirtualCard.findOne({ _id: cardId, user: req.user._id })
  ]);

  if (!plan || !plan.isActive) {
    res.status(404);
    throw new Error('Plan de souscription introuvable ou inactif');
  }
  if (!card) {
    res.status(404);
    throw new Error('Carte virtuelle introuvable sur votre compte');
  }
  if (card.status === 'frozen' || card.status === 'failed') {
    res.status(400);
    throw new Error('Cette carte virtuelle est gelée ou inactive.');
  }

  const amountXaf = duration === 'quarterly' && !plan.isFree
    ? Math.round(plan.price * 3 * 0.9)
    : Number(plan.price || 0);
  const cfg = await getIkeecardConfig();
  const amountCents = xafToUsdCents(amountXaf, cfg.usdRate);
  const amountUsd = amountCents / 100;

  if (Number(card.balance || 0) < amountUsd) {
    res.status(400);
    throw new Error(`Solde carte insuffisant ($${Number(card.balance || 0).toFixed(2)} disponible pour $${amountUsd.toFixed(2)} requis).`);
  }

  const apiRes = await fundOrWithdrawCardApi(card.ikeepayCardId, amountCents, 'withdraw');
  const d = apiRes.data || {};
  if (String(d.status || '').toLowerCase() === 'failed') {
    res.status(400);
    throw new Error('Débit de la carte virtuelle refusé par iKeeCard.');
  }

  const externalReference = `PLAN_PAY_IKC_${Date.now()}_${plan._id.toString().slice(-5)}`;
  const planPayment = await PlanPayment.create({
    plan: plan._id,
    targetRole: plan.targetRole || 'VENDOR',
    duration: duration === 'quarterly' ? 'quarterly' : 'monthly',
    amount: amountXaf,
    currency: 'XAF',
    paymentMethod: 'ikeecard',
    operator: card.brand.toUpperCase(),
    customerEmail: customerEmail || req.user.email,
    externalReference,
    providerReference: String(d.reference || d.id || ''),
    status: 'PAID',
    paidAt: new Date()
  });

  if (d.balance !== undefined) {
    card.balance = Number(d.balance);
  } else {
    card.balance = Math.max(0, Math.round((Number(card.balance || 0) - amountUsd) * 100) / 100);
  }
  card.transactions.unshift({
    providerTxId: String(d.id || ''),
    type: 'plan_payment',
    amountUsd,
    amountXaf,
    status: 'completed',
    reference: externalReference,
    description: `Abonnement plan "${plan.name}" (${amountXaf.toLocaleString('fr-FR')} FCFA)`,
    planPaymentId: planPayment._id
  });
  await card.save();

  if (amountXaf > 0) {
    await creditAdminWallet({
      type: 'SUBSCRIPTION_REVENUE',
      amount: amountXaf,
      reference: externalReference,
      description: `Abonnement "${plan.name}" (${plan.targetRole || 'VENDOR'}) payé par Carte Virtuelle iKeeCard`
    }).catch(() => {});
  }

  res.json({
    success: true,
    isPaid: true,
    external_reference: externalReference,
    amount: amountXaf,
    amountUsd,
    card: formatCardForClient(card, cfg.usdRate),
    message: 'Abonnement payé avec succès par Carte Virtuelle iKeeCard !'
  });
});

// @desc    Pay Shipment Transit / Quote Balance using iKeeCard Virtual Card
// @route   POST /api/ikeecard/pay-shipment
// @access  Private
const payShipmentWithVirtualCard = asyncHandler(async (req, res) => {
  const { shipmentId, cardId, amountXaf: customAmountXaf } = req.body;
  if (!shipmentId || !cardId) {
    res.status(400);
    throw new Error('Dossier d\'expédition (shipmentId) et carte virtuelle (cardId) requis.');
  }

  const [shipment, card] = await Promise.all([
    ShipmentFolder.findById(shipmentId).populate('forwarder'),
    VirtualCard.findOne({ _id: cardId, user: req.user._id })
  ]);

  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }
  if (!card || card.status === 'frozen' || card.status === 'failed') {
    res.status(400);
    throw new Error('Carte virtuelle introuvable ou inactive');
  }

  const amountXaf = Math.round(Number(customAmountXaf || shipment.quote?.finalAmount || shipment.quote?.initialEstimate || 0));
  if (amountXaf <= 0) {
    res.status(400);
    throw new Error('Montant de transit invalide');
  }

  const cfg = await getIkeecardConfig();
  const amountCents = xafToUsdCents(amountXaf, cfg.usdRate);
  const amountUsd = amountCents / 100;

  if (Number(card.balance || 0) < amountUsd) {
    res.status(400);
    throw new Error(`Solde carte insuffisant ($${Number(card.balance || 0).toFixed(2)} disponible pour $${amountUsd.toFixed(2)} requis).`);
  }

  const apiRes = await fundOrWithdrawCardApi(card.ikeepayCardId, amountCents, 'withdraw');
  const d = apiRes.data || {};
  if (String(d.status || '').toLowerCase() === 'failed') {
    res.status(400);
    throw new Error('Débit carte virtuelle refusé par iKeeCard.');
  }

  const txRef = String(d.reference || `IKC_SHP_${Date.now()}`);
  if (d.balance !== undefined) {
    card.balance = Number(d.balance);
  } else {
    card.balance = Math.max(0, Math.round((Number(card.balance || 0) - amountUsd) * 100) / 100);
  }
  card.transactions.unshift({
    providerTxId: String(d.id || ''),
    type: 'transit_payment',
    amountUsd,
    amountXaf,
    status: 'completed',
    reference: txRef,
    description: `Paiement transit dossier ${shipment.folderNumber}`,
    shipmentId: shipment._id
  });
  await card.save();

  // Règle plateforme : 0% commission sur les achats/transit (uniquement sur les retraits)
  const commXaf = 0;
  const netFwdXaf = Math.max(0, amountXaf);

  shipment.transitPaymentStatus = 'RELEASED_TO_FORWARDER';
  shipment.transitPaymentMethod = 'ikeecard';
  shipment.transitPaymentReference = txRef;
  shipment.quote.isAcceptedByBuyer = true;
  shipment.quote.acceptedAt = shipment.quote.acceptedAt || new Date();
  shipment.forwarderPayoutReleased = true;
  shipment.trackingUpdates.push({
    status: shipment.status,
    location: 'Plateforme Marketivo',
    note: `Frais de transit (${amountXaf.toLocaleString('fr-FR')} FCFA) réglés par Carte Virtuelle iKeeCard (${txRef}).`,
    actorRole: 'BUYER',
    actorId: req.user._id,
    timestamp: new Date()
  });
  await shipment.save();

  if (shipment.forwarder?._id) {
    await Forwarder.findByIdAndUpdate(shipment.forwarder._id, {
      $inc: { walletBalance: netFwdXaf, totalEarned: netFwdXaf }
    });
  }
  if (commXaf > 0) {
    await creditAdminWallet({
      type: 'TRANSIT_COMMISSION',
      amount: commXaf,
      reference: txRef,
      description: `Commission transit dossier ${shipment.folderNumber} (iKeeCard)`
    }).catch(() => {});
  }

  res.json({
    success: true,
    reference: txRef,
    amountXaf,
    amountUsd,
    shipment,
    card: formatCardForClient(card, cfg.usdRate),
    message: 'Frais de transit réglés avec succès par Carte Virtuelle iKeeCard !'
  });
});

// @desc    iKeeCard Webhook (card.created, card.updated, transaction.created, card.frozen)
// @route   POST /api/ikeecard/webhook
// @access  Public
const ikeecardWebhook = asyncHandler(async (req, res) => {
  const cfg = await getIkeecardConfig();
  const signature = req.headers['x-ikeepay-signature'];
  const rawBody = Buffer.isBuffer(req.body) ? req.body : req.rawBody;

  if (signature && rawBody && !verifyIkeecardSignature(rawBody, signature, cfg)) {
    return res.status(401).json({ message: 'Signature HMAC SHA-256 invalide' });
  }

  let bodyObj = req.body;
  if (Buffer.isBuffer(req.body)) {
    try {
      bodyObj = JSON.parse(req.body.toString('utf8'));
    } catch {
      return res.status(400).json({ message: 'Payload JSON invalide' });
    }
  }

  const { event, data } = bodyObj || {};
  const result = await processIkeecardWebhookEvent(event, data, req.app.get('io'));
  res.status(200).json({ received: true, ...result });
});

// @desc    Admin: List all virtual cards & platform stats
// @route   GET /api/ikeecard/admin/all
// @access  Private/Admin
const adminGetAllVirtualCards = asyncHandler(async (req, res) => {
  const cfg = await getIkeecardConfig();
  const cards = await VirtualCard.find()
    .populate('user', 'fullName email phone role country')
    .sort({ createdAt: -1 })
    .lean();

  const stats = {
    totalCards: cards.length,
    activeCards: cards.filter((c) => c.status === 'active' || c.isActive).length,
    processingCards: cards.filter((c) => c.status === 'processing').length,
    frozenCards: cards.filter((c) => c.status === 'frozen').length,
    totalBalanceUsd: Math.round(cards.reduce((acc, c) => acc + (Number(c.balance) || 0), 0) * 100) / 100,
    totalBalanceXaf: usdToXaf(cards.reduce((acc, c) => acc + (Number(c.balance) || 0), 0), cfg.usdRate)
  };

  res.json({
    stats,
    config: {
      enabled: cfg.enabled,
      mode: cfg.mode,
      hasSecretKey: Boolean(cfg.secretKey),
      creationFeeUsd: cfg.creationFeeUsd,
      usdToXafRate: cfg.usdRate
    },
    cards: cards.map((c) => formatCardForClient(c, cfg.usdRate))
  });
});

module.exports = {
  getPublicIkeecardConfig,
  getMyVirtualCards,
  createVirtualCard,
  fetchVirtualCardDetails,
  fundVirtualCard,
  withdrawFromVirtualCard,
  freezeVirtualCard,
  payOrderWithVirtualCard,
  payPlanWithVirtualCard,
  payShipmentWithVirtualCard,
  ikeecardWebhook,
  adminGetAllVirtualCards
};
