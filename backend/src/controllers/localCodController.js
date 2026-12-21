const asyncHandler = require('express-async-handler');
const bcrypt = require('bcryptjs');
const axios = require('axios');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Vendor = require('../models/Vendor');
const User = require('../models/User');
const Settings = require('../models/Settings');
const WalletTransaction = require('../models/WalletTransaction');
const { createNotification } = require('./notificationController');
const { creditOrderWallets } = require('../services/walletService');
const resolveActiveVendor = require('../utils/resolveActiveVendor');
const {
  formatIkeepayPhone,
  resolveIkeepayCurrency,
  extractIkeepayTxStatus,
  extractIkeepayProviderRef,
  extractIkeepayPaymentLink
} = require('../utils/ikeepayHelper');

// Helper : ajouter une étape historisée sur la commande (Section 18)
const appendLocalAudit = (order, { status, action, actorId, actorRole, note, location = '' }) => {
  if (!order.localCod) order.localCod = {};
  if (!Array.isArray(order.localCod.auditLog)) order.localCod.auditLog = [];
  if (!Array.isArray(order.trackingHistory)) order.trackingHistory = [];

  const nextStatus = status || order.status;
  order.trackingHistory.push({
    status: nextStatus,
    location: location || [order.quarter, order.city].filter(Boolean).join(', ') || 'Cameroun',
    description: note || nextStatus,
    actorRole: actorRole || 'SYSTEM',
    timestamp: new Date()
  });
  order.localCod.auditLog.push({
    status: nextStatus,
    action: action || nextStatus,
    actorId: actorId || null,
    actorRole: actorRole || 'SYSTEM',
    note: note || '',
    timestamp: new Date()
  });
};

// Helper : masquer deliveryCode pour les livreurs/tiers
const sanitizeOrderForDriver = (orderObj) => {
  if (!orderObj) return orderObj;
  const o = typeof orderObj.toObject === 'function' ? orderObj.toObject() : { ...orderObj };
  const hasCode = Boolean(o.deliveryCode);
  delete o.deliveryCode;
  if (Array.isArray(o.subOrders)) {
    o.subOrders = o.subOrders.map(({ deliveryCode, ...rest }) => rest);
  }
  return { ...o, id: o._id, requiresDeliveryCode: hasCode };
};

// Helper : restaurer les stocks d'une commande refusée / annulée / retournée
const restoreOrderStock = async (order) => {
  for (const item of order.items || []) {
    if (item.product && item.productType !== 'DIGITAL') {
      await Product.findByIdAndUpdate(item.product, { $inc: { stock: Number(item.quantity) || 1 } }).catch(() => {});
    }
  }
};

// Helper : notifier tous les vendeurs uniques d'une commande
const notifyOrderVendors = async (order, title, message, io) => {
  const vendorIds = [...new Set((order.items || []).map((i) => i.vendor?.toString()).filter(Boolean))];
  if (vendorIds.length === 0 && Array.isArray(order.subOrders)) {
    order.subOrders.forEach((s) => s.vendor && vendorIds.push(s.vendor.toString()));
  }
  const vendors = await Vendor.find({ _id: { $in: vendorIds } }).select('user shopName').lean();
  for (const v of vendors) {
    if (v.user) {
      await createNotification('ORDER', title, message, order._id, v.user);
      if (io) io.to(`user_${v.user}`).emit('orderUpdated', { orderId: order._id, status: order.status });
    }
  }
};

// Helper : trouver le meilleur livreur disponible dans la zone (auto-attribution)
const findCandidateDrivers = async ({ city = '', quarter = '', ownerVendorId = null, excludeIds = [] }) => {
  const query = {
    role: 'DELIVERY_AGENT',
    isBanned: { $ne: true },
    assignedForwarder: null,
    'deliveryProfile.approvalStatus': 'APPROVED',
    'deliveryProfile.isAvailable': { $ne: false }
  };
  if (excludeIds.length > 0) {
    query._id = { $nin: excludeIds };
  }

  const agents = await User.find(query)
    .select('fullName phone email avatar deliveryProfile')
    .lean();

  // Compter les livraisons actives de chaque livreur
  const activeCountsAgg = await Order.aggregate([
    {
      $match: {
        localDeliveryAgent: { $in: agents.map((a) => a._id) },
        status: { $in: ['DRIVER_ASSIGNED', 'DRIVER_ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DRIVER_ARRIVED'] }
      }
    },
    { $group: { _id: '$localDeliveryAgent', count: { $sum: 1 } } }
  ]);
  const activeMap = new Map(activeCountsAgg.map((r) => [r._id.toString(), r.count]));

  const cleanCity = String(city || '').trim().toLowerCase();
  const cleanQuarter = String(quarter || '').trim().toLowerCase();

  return agents
    .map((a) => {
      const dp = a.deliveryProfile || {};
      const activeCount = activeMap.get(a._id.toString()) || 0;
      const maxCap = dp.maxActiveDeliveries || 10;
      const hasCapacity = activeCount < maxCap;
      const agentCity = String(dp.city || '').trim().toLowerCase();
      const agentQuarter = String(dp.quarter || '').trim().toLowerCase();
      const zones = (dp.coverageZones || []).map((z) => String(z).toLowerCase());

      let score = 0;
      if (ownerVendorId && dp.ownerVendor && dp.ownerVendor.toString() === ownerVendorId.toString()) score += 50;
      if (cleanCity && agentCity === cleanCity) score += 30;
      if (cleanQuarter && (agentQuarter === cleanQuarter || zones.some((z) => z.includes(cleanQuarter)))) score += 25;
      score += (dp.rating || 5) * 4;
      score -= activeCount * 3;

      return {
        _id: a._id,
        fullName: a.fullName,
        phone: a.phone || '',
        avatar: a.avatar || '',
        email: a.email,
        city: dp.city || 'Cameroun',
        quarter: dp.quarter || '',
        coverageZones: dp.coverageZones || [],
        vehicleType: dp.vehicleType || 'MOTO',
        isVendorDriver: Boolean(dp.ownerVendor),
        ownerVendor: dp.ownerVendor || null,
        activeDeliveries: activeCount,
        maxActiveDeliveries: maxCap,
        hasCapacity,
        rating: dp.rating || 5,
        completedDeliveries: dp.completedDeliveries || 0,
        score
      };
    })
    .filter((d) => d.hasCapacity)
    .sort((a, b) => b.score - a.score);
};

// ======================================================
// VENDEUR : LISTE & GESTION DES COMMANDES LOCALES COD
// ======================================================
const getVendorLocalOrders = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur introuvable');
  }

  const { status } = req.query;
  const query = {
    'items.vendor': vendor._id,
    isInternationalOrder: { $ne: true },
    isDigitalOnly: { $ne: true }
  };
  if (status && status !== 'ALL') {
    query.status = status;
  }

  const orders = await Order.find(query)
    .populate('user', 'fullName email phone')
    .populate('items.product', 'name images price stock productType')
    .populate('localDeliveryAgent', 'fullName phone avatar deliveryProfile')
    .sort({ createdAt: -1 })
    .lean();

  let totalCodExpected = 0;
  let totalCodCollected = 0;
  let totalCommission = 0;
  let totalRemittedToVendor = 0;
  let pendingRemittanceToVendor = 0;
  let deliveredCount = 0;
  let refusedCount = 0;

  const formatted = orders.map((o) => {
    const settlement = o.localCod?.codSettlement || {};
    const vendorItems = (o.items || []).filter((it) => it.vendor && it.vendor.toString() === vendor._id.toString());
    const isPaidDelivered = ['DELIVERED_PAID', 'DELIVERED', 'COMPLETED'].includes(o.status) && o.paymentStatus === 'PAID';
    const isRefused = ['REFUSED', 'RETURNED_TO_VENDOR', 'DELIVERY_FAILED', 'CANCELLED'].includes(o.status);

    if (isPaidDelivered) {
      deliveredCount += 1;
      totalCodCollected += settlement.collectedAmountXaf || o.totalAmount || 0;
      totalCommission += settlement.commissionAmountXaf || o.totalCommission || 0;
      if (settlement.remittanceStatus === 'SETTLED') {
        totalRemittedToVendor += settlement.vendorCreditedXaf || settlement.netVendorAmountXaf || 0;
      } else {
        pendingRemittanceToVendor += settlement.netVendorAmountXaf || 0;
      }
    } else if (isRefused) {
      refusedCount += 1;
    } else {
      totalCodExpected += settlement.expectedAmountXaf || o.totalAmount || 0;
    }

    const { deliveryCode, ...safeOrder } = o;
    return {
      ...safeOrder,
      id: o._id,
      items: vendorItems,
      vendorSummary: {
        itemsAmount: settlement.itemsAmountXaf ?? vendorItems.reduce((s, it) => s + it.price * it.quantity, 0),
        deliveryFee: settlement.deliveryFeeXaf ?? o.shippingCost ?? 0,
        commissionAmount: settlement.commissionAmountXaf ?? o.totalCommission ?? 0,
        netVendorAmount: settlement.netVendorAmountXaf ?? 0,
        expectedTotal: settlement.expectedAmountXaf ?? o.totalAmount ?? 0,
        collectedAmount: settlement.collectedAmountXaf || 0,
        remittanceStatus: settlement.remittanceStatus || 'NOT_COLLECTED',
        circuit: settlement.circuit || 'MARKETPLACE_ESCROW'
      }
    };
  });

  res.json({
    orders: formatted,
    metrics: {
      totalOrders: formatted.length,
      deliveredCount,
      refusedCount,
      totalCodExpected,
      totalCodCollected,
      totalCommission,
      totalRemittedToVendor,
      pendingRemittanceToVendor
    }
  });
});

// Vendeur : Accepter / Refuser / Demander confirmation sur commande locale (Étape 2)
const vendorRespondLocalOrder = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur introuvable');
  }

  const { action, reason = '', message = '' } = req.body;
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  const owns = order.items.some((it) => it.vendor && it.vendor.toString() === vendor._id.toString());
  if (!owns) {
    res.status(403);
    throw new Error('Non autorisé sur cette commande');
  }

  if (!order.localCod) order.localCod = { isCod: String(order.paymentMethod || '').toLowerCase() === 'cod' };
  const io = req.app.get('io');

  if (action === 'ACCEPT') {
    // Vérifier la disponibilité réelle des stocks
    for (const item of order.items) {
      if (item.vendor && item.vendor.toString() === vendor._id.toString() && item.product) {
        const prod = await Product.findById(item.product);
        if (prod && prod.productType !== 'DIGITAL' && prod.stock < 0) {
          res.status(400);
          throw new Error(`Stock insuffisant pour ${prod.name}`);
        }
      }
    }
    order.localCod.vendorDecision = 'ACCEPTED';
    order.localCod.vendorDecisionAt = new Date();
    order.localCod.stockVerified = true;
    order.status = 'CONFIRMED';
    (order.subOrders || []).forEach((s) => {
      if (s.vendor && s.vendor.toString() === vendor._id.toString()) s.status = 'CONFIRMED';
    });
    appendLocalAudit(order, {
      status: 'CONFIRMED',
      action: 'VENDOR_ACCEPTED',
      actorId: req.user._id,
      actorRole: 'VENDOR',
      note: `Commande acceptée par ${vendor.shopName}`
    });
    await order.save();
    if (order.user) {
      await createNotification('ORDER', `Commande #${order.orderNumber} acceptée`, `${vendor.shopName} a confirmé la disponibilité de votre commande et lance la préparation.`, order._id, order.user);
    }
  } else if (action === 'REFUSE') {
    if (!String(reason || '').trim()) {
      res.status(400);
      throw new Error('Veuillez indiquer un motif de refus');
    }
    order.localCod.vendorDecision = 'REFUSED';
    order.localCod.vendorDecisionNote = reason.trim();
    order.localCod.vendorDecisionAt = new Date();
    order.status = 'REFUSED';
    order.paymentStatus = 'CANCELLED';
    await restoreOrderStock(order);
    appendLocalAudit(order, {
      status: 'REFUSED',
      action: 'VENDOR_REFUSED',
      actorId: req.user._id,
      actorRole: 'VENDOR',
      note: `Commande refusée par ${vendor.shopName} : ${reason.trim()}`
    });
    await order.save();
    if (order.user) {
      await createNotification('ORDER', `Commande #${order.orderNumber} refusée`, `Motif : ${reason.trim()}`, order._id, order.user);
    }
  } else if (action === 'REQUEST_INFO') {
    const infoText = String(message || reason || '').trim();
    if (!infoText) {
      res.status(400);
      throw new Error('Veuillez préciser votre message de confirmation');
    }
    order.localCod.vendorDecision = 'INFO_REQUESTED';
    order.localCod.vendorDecisionNote = infoText;
    appendLocalAudit(order, {
      status: order.status,
      action: 'VENDOR_REQUEST_CONFIRMATION',
      actorId: req.user._id,
      actorRole: 'VENDOR',
      note: infoText
    });
    await order.save();
    if (order.user) {
      await createNotification('ORDER', `Confirmation requise sur #${order.orderNumber}`, infoText, order._id, order.user);
    }
  } else {
    res.status(400);
    throw new Error('Action invalide (ACCEPT, REFUSE ou REQUEST_INFO)');
  }

  if (io && order.user) io.to(`user_${order.user}`).emit('orderUpdated', { orderId: order._id, status: order.status });
  res.json({ success: true, order });
});

// Vendeur : Préparation colis & mise à disposition pour livraison (Étape 2)
const vendorPrepareLocalOrder = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur introuvable');
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  const owns = order.items.some((it) => it.vendor && it.vendor.toString() === vendor._id.toString());
  if (!owns) {
    res.status(403);
    throw new Error('Non autorisé sur cette commande');
  }

  const {
    productVerified = true,
    qtyVerified = true,
    conditionChecked = true,
    packagingConfirmed = true,
    photos = [],
    notes = '',
    markReady = true
  } = req.body;

  if (!order.localCod) order.localCod = {};
  order.localCod.vendorDecision = 'ACCEPTED';
  order.localCod.preparation = {
    productVerified: Boolean(productVerified),
    qtyVerified: Boolean(qtyVerified),
    conditionChecked: Boolean(conditionChecked),
    packagingConfirmed: Boolean(packagingConfirmed),
    photos: Array.isArray(photos) ? photos.filter(Boolean) : [],
    notes: String(notes || '').trim(),
    readyAt: markReady ? new Date() : null
  };

  order.status = markReady ? 'READY_FOR_DELIVERY' : 'PREPARING';
  (order.subOrders || []).forEach((s) => {
    if (s.vendor && s.vendor.toString() === vendor._id.toString()) {
      s.status = markReady ? 'PROCESSING' : 'CONFIRMED';
    }
  });

  appendLocalAudit(order, {
    status: order.status,
    action: markReady ? 'ORDER_READY_FOR_DELIVERY' : 'ORDER_PREPARING',
    actorId: req.user._id,
    actorRole: 'VENDOR',
    note: markReady
      ? `Commande emballée et prête pour récupération par le livreur (${vendor.shopName})`
      : 'Commande en cours de préparation'
  });

  await order.save();

  if (order.user) {
    await createNotification(
      'ORDER',
      markReady ? `Commande #${order.orderNumber} prête pour livraison` : `Commande #${order.orderNumber} en préparation`,
      markReady ? `${vendor.shopName} a terminé la préparation de votre colis. Un livreur va être attribué.` : 'Votre colis est en cours de préparation.',
      order._id,
      order.user
    );
  }

  res.json({ success: true, order });
});

// Liste des livreurs candidats filtrés par zone/ville/disponibilité (Étape 3)
const getLocalDriverCandidates = asyncHandler(async (req, res) => {
  const { orderId, city = '', quarter = '' } = req.query;
  let targetCity = city;
  let targetQuarter = quarter;
  let ownerVendorId = null;
  let excludeIds = [];

  if (orderId) {
    const order = await Order.findById(orderId).lean();
    if (order) {
      targetCity = targetCity || order.city || '';
      targetQuarter = targetQuarter || order.quarter || '';
      ownerVendorId = order.items?.find((i) => i.vendor)?.vendor || null;
      excludeIds = (order.localCod?.declinedDrivers || []).map((d) => d.driver).filter(Boolean);
    }
  } else if (req.user.role === 'VENDOR') {
    const v = await resolveActiveVendor(req.user);
    if (v) ownerVendorId = v._id;
  }

  const candidates = await findCandidateDrivers({
    city: targetCity,
    quarter: targetQuarter,
    ownerVendorId,
    excludeIds
  });

  res.json(candidates);
});

// Attribution d'un livreur : AUTO, VENDOR_MANUAL, ADMIN_MANUAL ou VENDOR_DRIVER (Étape 3)
const assignLocalDriver = asyncHandler(async (req, res) => {
  const { mode = 'AUTO', driverUserId = null } = req.body;
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }

  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(req.user.role);
  let actingVendor = null;
  if (!isAdmin) {
    actingVendor = await resolveActiveVendor(req.user);
    const owns = actingVendor && order.items.some((it) => it.vendor && it.vendor.toString() === actingVendor._id.toString());
    if (!owns) {
      res.status(403);
      throw new Error('Seul le vendeur concerné ou un administrateur peut attribuer un livreur');
    }
  }

  const settings = await Settings.findById('main').lean();
  const timeoutMinutes = settings?.codAssignmentTimeoutMinutes || 30;
  const excludeIds = (order.localCod?.declinedDrivers || []).map((d) => d.driver).filter(Boolean);

  let chosenDriver = null;
  if (mode === 'AUTO') {
    const candidates = await findCandidateDrivers({
      city: order.city,
      quarter: order.quarter,
      ownerVendorId: actingVendor?._id || order.items?.find((i) => i.vendor)?.vendor || null,
      excludeIds
    });
    if (candidates.length === 0) {
      order.status = 'AWAITING_DRIVER_ASSIGNMENT';
      await order.save();
      res.status(400);
      throw new Error('Aucun livreur disponible dans la zone pour le moment');
    }
    chosenDriver = await User.findById(candidates[0]._id);
  } else {
    if (!driverUserId) {
      res.status(400);
      throw new Error('Veuillez sélectionner un livreur');
    }
    chosenDriver = await User.findOne({ _id: driverUserId, role: 'DELIVERY_AGENT', isBanned: { $ne: true } });
    if (!chosenDriver) {
      res.status(404);
      throw new Error('Livreur introuvable ou inactif');
    }
    if (chosenDriver.deliveryProfile?.approvalStatus !== 'APPROVED') {
      res.status(400);
      throw new Error('Ce livreur n\'est pas encore validé par l\'administrateur');
    }
  }

  order.localDeliveryAgent = chosenDriver._id;
  order.status = 'DRIVER_ASSIGNED';
  if (!order.localCod) order.localCod = {};
  order.localCod.assignmentMode = mode;
  order.localCod.driverAssignedAt = new Date();
  order.localCod.driverExpiresAt = new Date(Date.now() + timeoutMinutes * 60 * 1000);
  order.localCod.driverResponseStatus = 'PENDING';

  // Circuit override si défini sur le livreur
  if (chosenDriver.deliveryProfile?.codCircuitOverride) {
    if (!order.localCod.codSettlement) order.localCod.codSettlement = {};
    order.localCod.codSettlement.circuit = chosenDriver.deliveryProfile.codCircuitOverride;
  }

  appendLocalAudit(order, {
    status: 'DRIVER_ASSIGNED',
    action: `DRIVER_ASSIGNED_${mode}`,
    actorId: req.user._id,
    actorRole: isAdmin ? 'ADMIN' : 'VENDOR',
    note: `Livreur attribué : ${chosenDriver.fullName} (${chosenDriver.phone || 'N/A'})`
  });

  await order.save();

  await createNotification(
    'ORDER',
    `Nouvelle mission de livraison #${order.orderNumber}`,
    `Récupération : ${order.city || ''} • Livraison : ${order.shippingAddress} • Montant à encaisser : ${Math.round(order.localCod?.codSettlement?.expectedAmountXaf || order.totalAmount).toLocaleString('fr-FR')} FCFA`,
    order._id,
    chosenDriver._id
  );
  if (order.user) {
    await createNotification(
      'ORDER',
      `Livreur attribué pour #${order.orderNumber}`,
      `${chosenDriver.fullName} (${chosenDriver.phone || ''}) a été désigné pour livrer votre commande.`,
      order._id,
      order.user
    );
  }

  res.json({
    success: true,
    order,
    assignedDriver: {
      _id: chosenDriver._id,
      fullName: chosenDriver.fullName,
      phone: chosenDriver.phone,
      vehicleType: chosenDriver.deliveryProfile?.vehicleType || 'MOTO'
    }
  });
});

// Vendeur : Gérer ses propres livreurs internes
const getVendorOwnDrivers = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur introuvable');
  }
  const drivers = await User.find({
    role: 'DELIVERY_AGENT',
    'deliveryProfile.ownerVendor': vendor._id
  }).select('-password').sort({ createdAt: -1 }).lean();
  res.json(drivers);
});

const createVendorOwnDriver = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur introuvable');
  }
  const { fullName, email, password, phone, city = vendor.city || 'Douala', quarter = '', vehicleType = 'MOTO', idDocumentNumber = '' } = req.body;
  if (!fullName || !email || !password || !phone) {
    res.status(400);
    throw new Error('Nom, email, mot de passe et téléphone requis');
  }
  const exists = await User.findOne({ email: email.toLowerCase().trim() });
  if (exists) {
    res.status(400);
    throw new Error('Un utilisateur utilise déjà cet email');
  }
  const hashedPassword = await bcrypt.hash(password, 10);
  const driverUser = await User.create({
    fullName: fullName.trim(),
    email: email.toLowerCase().trim(),
    password: hashedPassword,
    phone: phone.trim(),
    role: 'DELIVERY_AGENT',
    country: vendor.country || 'Cameroun',
    deliveryProfile: {
      approvalStatus: 'APPROVED',
      isAvailable: true,
      city,
      quarter,
      coverageZones: quarter ? [quarter] : [],
      vehicleType: ['MOTO', 'VOITURE', 'CAMIONNETTE', 'VELO', 'AUTRE'].includes(vehicleType) ? vehicleType : 'MOTO',
      idDocumentNumber,
      ownerVendor: vendor._id,
      codCircuitOverride: 'DIRECT_TO_VENDOR'
    }
  });
  const obj = driverUser.toObject();
  delete obj.password;
  res.status(201).json({ success: true, driver: obj });
});

// ======================================================
// LIVREUR : DASHBOARD, MISSIONS, RÉCUPÉRATION, ENCAISSEMENT COD & OTP
// ======================================================
const getDriverLocalDashboard = asyncHandler(async (req, res) => {
  const myId = req.user._id;
  const missions = await Order.find({
    localDeliveryAgent: myId,
    isDigitalOnly: { $ne: true }
  })
    .populate('user', 'fullName phone email')
    .populate('items.vendor', 'shopName phone address city country')
    .populate('subOrders.vendor', 'shopName phone address city country')
    .populate('shipmentFolder', 'folderNumber status localDelivery forwarder')
    .sort({ createdAt: -1 })
    .lean();

  let newMissions = 0;
  let acceptedMissions = 0;
  let toPickup = 0;
  let inProgress = 0;
  let completedMissions = 0;
  let failedMissions = 0;
  let toCollectXaf = 0;
  let collectedTotalXaf = 0;
  let cashCollectedXaf = 0;
  let momoCollectedXaf = 0;
  let remittedXaf = 0;
  let remainingToRemitXaf = 0;
  let driverEarningsXaf = 0;

  const transactions = [];
  const ratingsHistory = [];

  const sanitizedMissions = missions.map((m) => {
    const settlement = m.localCod?.codSettlement || {};
    const expected = settlement.expectedAmountXaf || m.totalAmount || 0;
    const isCod = m.localCod?.isCod || String(m.paymentMethod || '').toLowerCase() === 'cod';
    const isDeliveredPaid = ['DELIVERED_PAID', 'DELIVERED', 'COMPLETED'].includes(m.status) && m.paymentStatus === 'PAID';

    if (m.status === 'DRIVER_ASSIGNED') newMissions += 1;
    else if (m.status === 'DRIVER_ACCEPTED') { acceptedMissions += 1; toPickup += 1; }
    else if (['PICKED_UP', 'OUT_FOR_DELIVERY', 'DRIVER_ARRIVED', 'PAYMENT_PENDING'].includes(m.status)) inProgress += 1;
    else if (isDeliveredPaid) completedMissions += 1;
    else if (['DELIVERY_FAILED', 'RETURNED_TO_VENDOR', 'REFUSED'].includes(m.status)) failedMissions += 1;

    if (!isDeliveredPaid && !['CANCELLED', 'REFUSED', 'RETURNED_TO_VENDOR'].includes(m.status) && isCod) {
      toCollectXaf += expected;
    }

    if (isDeliveredPaid) {
      const colAmt = settlement.collectedAmountXaf || (isCod ? expected : 0);
      collectedTotalXaf += colAmt;
      if (settlement.paymentChannel === 'CASH') cashCollectedXaf += colAmt;
      else if (['MTN_MOMO', 'ORANGE_MONEY', 'OTHER'].includes(settlement.paymentChannel)) momoCollectedXaf += colAmt;

      const driverFee = settlement.driverFeeXaf || 0;
      driverEarningsXaf += driverFee;

      const remStatus = settlement.remittanceStatus || 'NOT_COLLECTED';
      const dueFromDriver = Math.max(0, colAmt - driverFee);
      if (settlement.paymentChannel === 'CASH' || colAmt > 0) {
        if (['DECLARED_REMITTED', 'SETTLED'].includes(remStatus)) {
          remittedXaf += settlement.driverRemittedAmountXaf || dueFromDriver;
        } else if (settlement.paymentChannel === 'CASH') {
          remainingToRemitXaf += dueFromDriver;
        }
      }

      if (colAmt > 0) {
        transactions.push({
          orderId: m._id,
          orderNumber: m.orderNumber,
          collectedAt: settlement.collectedAt || m.updatedAt,
          amount: colAmt,
          channel: settlement.paymentChannel || 'CASH',
          transactionRef: settlement.transactionRef || '',
          ikeepayVerified: Boolean(settlement.ikeepayVerified),
          driverFee,
          dueToRemit: settlement.paymentChannel === 'CASH' ? dueFromDriver : 0,
          remittanceStatus: remStatus,
          circuit: settlement.circuit || 'MARKETPLACE_ESCROW'
        });
      }
    }

    if (m.localCod?.ratings?.driverRating) {
      ratingsHistory.push({
        orderNumber: m.orderNumber,
        buyerName: m.user?.fullName || 'Acheteur',
        rating: m.localCod.ratings.driverRating,
        comment: m.localCod.ratings.driverComment || '',
        ratedAt: m.localCod.ratings.driverRatedAt
      });
    }

    return sanitizeOrderForDriver(m);
  });

  res.json({
    driverProfile: req.user.deliveryProfile || {},
    kpis: {
      newMissions,
      acceptedMissions,
      toPickup,
      inProgress,
      completedMissions,
      failedMissions,
      toCollectXaf,
      collectedTotalXaf,
      cashCollectedXaf,
      momoCollectedXaf,
      remittedXaf,
      remainingToRemitXaf,
      driverEarningsXaf
    },
    missions: sanitizedMissions,
    transactions,
    ratingsHistory
  });
});

// Livreur : Accepter ou Refuser une mission (Étape 3)
const driverRespondMission = asyncHandler(async (req, res) => {
  const { action, reason = '' } = req.body;
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Mission introuvable');
  }
  if (!order.localDeliveryAgent || order.localDeliveryAgent.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('Cette mission ne vous est pas attribuée');
  }

  if (!order.localCod) order.localCod = {};

  if (action === 'ACCEPT') {
    order.status = 'DRIVER_ACCEPTED';
    order.localCod.driverResponseStatus = 'ACCEPTED';
    appendLocalAudit(order, {
      status: 'DRIVER_ACCEPTED',
      action: 'DRIVER_ACCEPTED_MISSION',
      actorId: req.user._id,
      actorRole: 'DELIVERY_AGENT',
      note: `Mission acceptée par ${req.user.fullName}`
    });
    await order.save();
    await notifyOrderVendors(order, `Mission acceptée (#${order.orderNumber})`, `Le livreur ${req.user.fullName} a accepté la livraison.`, req.app.get('io'));
    if (order.user) {
      await createNotification('ORDER', `Livreur confirmé (#${order.orderNumber})`, `${req.user.fullName} va récupérer votre colis chez le vendeur.`, order._id, order.user);
    }
    return res.json({ success: true, order: sanitizeOrderForDriver(order) });
  }

  if (action === 'DECLINE') {
    if (!Array.isArray(order.localCod.declinedDrivers)) order.localCod.declinedDrivers = [];
    order.localCod.declinedDrivers.push({ driver: req.user._id, reason: reason || 'Indisponible', at: new Date() });
    order.localCod.driverResponseStatus = 'DECLINED';
    order.localDeliveryAgent = null;
    order.status = 'AWAITING_DRIVER_ASSIGNMENT';

    appendLocalAudit(order, {
      status: 'AWAITING_DRIVER_ASSIGNMENT',
      action: 'DRIVER_DECLINED_MISSION',
      actorId: req.user._id,
      actorRole: 'DELIVERY_AGENT',
      note: `Mission refusée par ${req.user.fullName} (${reason || 'Indisponible'})`
    });

    // Tenter de proposer immédiatement à un autre livreur disponible dans la zone
    const excludeIds = order.localCod.declinedDrivers.map((d) => d.driver);
    const nextCandidates = await findCandidateDrivers({
      city: order.city,
      quarter: order.quarter,
      excludeIds
    });

    let reassignedTo = null;
    if (nextCandidates.length > 0) {
      const nextDrv = nextCandidates[0];
      order.localDeliveryAgent = nextDrv._id;
      order.status = 'DRIVER_ASSIGNED';
      order.localCod.driverResponseStatus = 'PENDING';
      order.localCod.driverAssignedAt = new Date();
      reassignedTo = nextDrv;
      appendLocalAudit(order, {
        status: 'DRIVER_ASSIGNED',
        action: 'AUTO_REASSIGNED_AFTER_DECLINE',
        actorId: null,
        actorRole: 'SYSTEM',
        note: `Mission réattribuée automatiquement à ${nextDrv.fullName}`
      });
      await createNotification('ORDER', `Nouvelle mission #${order.orderNumber}`, `Mission réattribuée dans votre zone (${order.shippingAddress}).`, order._id, nextDrv._id);
    }

    await order.save();
    await notifyOrderVendors(
      order,
      `Livreur indisponible (#${order.orderNumber})`,
      reassignedTo
        ? `${req.user.fullName} a décliné la mission. Réattribution automatique envoyée à ${reassignedTo.fullName}.`
        : `${req.user.fullName} a décliné la mission. Aucun autre livreur auto trouvé, veuillez réattribuer manuellement.`,
      req.app.get('io')
    );

    return res.json({ success: true, order: sanitizeOrderForDriver(order), reassignedTo });
  }

  res.status(400);
  throw new Error('Action invalide (ACCEPT ou DECLINE)');
});

// Livreur : Confirmer récupération chez le vendeur (Étape 4)
const driverConfirmPickup = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Mission introuvable');
  }
  if (!order.localDeliveryAgent || order.localDeliveryAgent.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('Cette mission ne vous est pas attribuée');
  }

  const {
    verifiedOrderRef = true,
    verifiedRecipient = true,
    parcelCount = 1,
    packagingState = 'GOOD',
    orderMatchVerified = true,
    photoUrl = '',
    observation = '',
    anomaly = ''
  } = req.body;

  if (!order.localCod) order.localCod = {};
  order.localCod.pickupVerification = {
    verifiedOrderRef: Boolean(verifiedOrderRef),
    verifiedRecipient: Boolean(verifiedRecipient),
    parcelCount: Number(parcelCount) || 1,
    packagingState: ['GOOD', 'MINOR_DAMAGE', 'DAMAGED'].includes(packagingState) ? packagingState : 'GOOD',
    orderMatchVerified: Boolean(orderMatchVerified),
    photoUrl: String(photoUrl || ''),
    observation: String(observation || '').trim(),
    anomaly: String(anomaly || '').trim(),
    pickedUpAt: new Date()
  };

  order.status = 'PICKED_UP';
  order.localCod.driverResponseStatus = 'ACCEPTED';
  appendLocalAudit(order, {
    status: 'PICKED_UP',
    action: 'DRIVER_PICKED_UP_PARCEL',
    actorId: req.user._id,
    actorRole: 'DELIVERY_AGENT',
    note: anomaly
      ? `Colis récupéré avec anomalie signalée : ${anomaly}`
      : `Colis récupéré chez le vendeur (${parcelCount} colis, état : ${packagingState})`
  });

  await order.save();

  await notifyOrderVendors(order, `Colis récupéré (#${order.orderNumber})`, `${req.user.fullName} a confirmé la récupération du colis.`, req.app.get('io'));
  if (order.user) {
    await createNotification('ORDER', `Votre colis #${order.orderNumber} a été récupéré`, `${req.user.fullName} a pris en charge votre commande chez le vendeur.`, order._id, order.user);
  }

  res.json({ success: true, order: sanitizeOrderForDriver(order) });
});

// Livreur : Mettre à jour transport & alerte retard (Étape 5)
const driverUpdateTransitStatus = asyncHandler(async (req, res) => {
  const { status, note = '', location = '' } = req.body;
  const allowed = ['OUT_FOR_DELIVERY', 'DRIVER_ARRIVED', 'PAYMENT_PENDING', 'DELAY_ALERT'];
  if (!allowed.includes(status)) {
    res.status(400);
    throw new Error('Statut de transit invalide');
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Mission introuvable');
  }
  if (!order.localDeliveryAgent || order.localDeliveryAgent.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('Cette mission ne vous est pas attribuée');
  }

  if (status !== 'DELAY_ALERT') {
    order.status = status;
  }

  const labelMap = {
    OUT_FOR_DELIVERY: `Livreur ${req.user.fullName} en route vers votre adresse`,
    DRIVER_ARRIVED: `Le livreur ${req.user.fullName} est arrivé à destination`,
    PAYMENT_PENDING: `En attente de règlement (${Math.round(order.localCod?.codSettlement?.expectedAmountXaf || order.totalAmount).toLocaleString('fr-FR')} FCFA)`,
    DELAY_ALERT: `Retard / difficulté signalé(e) par le livreur : ${note || 'Trafic ou aléa logistique'}`
  };

  appendLocalAudit(order, {
    status: order.status,
    action: status,
    actorId: req.user._id,
    actorRole: 'DELIVERY_AGENT',
    location: location || [order.quarter, order.city].filter(Boolean).join(', '),
    note: note || labelMap[status]
  });

  await order.save();

  if (order.user) {
    await createNotification('ORDER', `Suivi livraison #${order.orderNumber}`, labelMap[status], order._id, order.user);
  }
  if (status === 'DELAY_ALERT') {
    await notifyOrderVendors(order, `Alerte retard livraison #${order.orderNumber}`, note || labelMap.DELAY_ALERT, req.app.get('io'));
  }

  res.json({ success: true, order: sanitizeOrderForDriver(order) });
});

// Livreur : Initier un paiement Mobile Money iKeepay à la livraison (Étape 6)
const driverInitiateCodMomo = asyncHandler(async (req, res) => {
  const { operator = 'MTN', phoneNumber, country = 'CM', otp = '' } = req.body;
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  if (!order.localDeliveryAgent || order.localDeliveryAgent.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('Cette mission ne vous est pas attribuée');
  }

  const settings = await Settings.findById('main').lean();
  const expectedAmount = Math.round(order.localCod?.codSettlement?.expectedAmountXaf || order.totalAmount || 0);
  const formattedPhone = formatIkeepayPhone(phoneNumber || order.phone, country);
  const currency = resolveIkeepayCurrency(country);
  const externalRef = `COD_${order._id}_${Date.now()}`;

  if (!settings?.enableIkeepay || !settings?.ikeepaySecretKey) {
    res.status(400);
    throw new Error('Passerelle Mobile Money iKeepay non activée. Vous pouvez encaisser en espèces.');
  }

  const payload = {
    amount: expectedAmount,
    currency,
    country: country.toUpperCase(),
    phoneNumber: formattedPhone,
    operator: String(operator || 'MTN').toUpperCase(),
    external_reference: externalRef,
    customer_email: order.guestCheckout?.email || 'client@marketivo.cm'
  };
  if (otp) payload.otp = otp;

  const { data } = await axios.post('https://api.ikeepay.com/h2h-payin', payload, {
    headers: { 'x-api-key': settings.ikeepaySecretKey, 'Content-Type': 'application/json' },
    timeout: 20000
  });

  if (!order.localCod) order.localCod = {};
  if (!order.localCod.codSettlement) order.localCod.codSettlement = {};
  order.localCod.codSettlement.transactionRef = externalRef;
  order.status = 'PAYMENT_PENDING';
  await order.save();

  res.json({
    success: true,
    external_reference: externalRef,
    amount: expectedAmount,
    currency,
    payment_link: extractIkeepayPaymentLink(data),
    provider_status: extractIkeepayTxStatus(data),
    raw: data
  });
});

// Livreur : Renvoyer le code OTP à l'acheteur (Étape 7)
const driverResendCodOtp = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  const isBuyer = order.user && order.user.toString() === req.user._id.toString();
  const isDriver = order.localDeliveryAgent && order.localDeliveryAgent.toString() === req.user._id.toString();
  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(req.user.role);
  if (!isBuyer && !isDriver && !isAdmin) {
    res.status(403);
    throw new Error('Non autorisé');
  }

  const newCode = Math.floor(100000 + Math.random() * 900000).toString();
  order.deliveryCode = newCode;
  if (!order.localCod) order.localCod = {};
  if (!order.localCod.otpSecurity) order.localCod.otpSecurity = {};
  order.localCod.otpSecurity.attempts = 0;
  order.localCod.otpSecurity.lockedUntil = null;
  order.localCod.otpSecurity.resentCount = (order.localCod.otpSecurity.resentCount || 0) + 1;
  order.localCod.otpSecurity.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await order.save();

  if (order.user) {
    await createNotification(
      'ORDER',
      `Nouveau code OTP livraison #${order.orderNumber}`,
      `Votre nouveau code secret de réception à 6 chiffres est : ${newCode}`,
      order._id,
      order.user
    );
  }

  res.json({ success: true, message: 'Nouveau code OTP généré et envoyé à l\'acheteur.' });
});

// Livreur : Encaissement COD + Vérification paiement + Vérification OTP serveur + Clôture (Étapes 6, 7, 8, 10)
const driverCollectAndDeliver = asyncHandler(async (req, res) => {
  const { paymentChannel = 'CASH', transactionRef = '', deliveryCode = '', observation = '' } = req.body;

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(req.user.role);
  if (!isAdmin && (!order.localDeliveryAgent || order.localDeliveryAgent.toString() !== req.user._id.toString())) {
    res.status(403);
    throw new Error('Cette mission ne vous est pas attribuée');
  }

  if (!['CASH', 'MTN_MOMO', 'ORANGE_MONEY', 'OTHER'].includes(paymentChannel)) {
    res.status(400);
    throw new Error('Moyen de paiement invalide (CASH, MTN_MOMO, ORANGE_MONEY, OTHER)');
  }

  // Protection anti-brute-force OTP (Section 7 / 17)
  if (!order.localCod) order.localCod = {};
  if (!order.localCod.otpSecurity) order.localCod.otpSecurity = { attempts: 0, validationHistory: [] };
  const otpSec = order.localCod.otpSecurity;

  if (otpSec.lockedUntil && new Date(otpSec.lockedUntil) > new Date()) {
    res.status(429);
    throw new Error('Trop de tentatives OTP incorrectes. Demandez un renvoi de code ou patientez 15 minutes.');
  }

  const expectedCode = String(order.deliveryCode || '').trim();
  const providedCode = String(deliveryCode || '').trim();
  if (expectedCode && expectedCode !== providedCode) {
    otpSec.attempts = (otpSec.attempts || 0) + 1;
    otpSec.validationHistory.push({ attemptedAt: new Date(), success: false, actorId: req.user._id, note: `Code erroné (tentative ${otpSec.attempts})` });
    if (otpSec.attempts >= 5) {
      otpSec.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
    }
    await order.save();
    res.status(otpSec.attempts >= 5 ? 429 : 400);
    throw new Error(otpSec.attempts >= 5
      ? 'Compte bloqué 15 minutes après 5 codes OTP erronés.'
      : `Code OTP incorrect (${otpSec.attempts}/5 tentatives).`);
  }

  // Montant strictement calculé côté backend (le livreur ne peut pas modifier le prix)
  const settlement = order.localCod.codSettlement || {};
  const expectedAmount = Math.round(settlement.expectedAmountXaf || order.totalAmount || 0);
  let ikeepayVerified = false;

  // Vérification auprès du prestataire Mobile Money (iKeepay) si paiement électronique
  if (['MTN_MOMO', 'ORANGE_MONEY'].includes(paymentChannel)) {
    const cleanRef = String(transactionRef || settlement.transactionRef || '').trim();
    if (!cleanRef) {
      res.status(400);
      throw new Error('Référence de transaction Mobile Money obligatoire');
    }
    const settings = await Settings.findById('main').lean();
    if (settings?.enableIkeepay && settings?.ikeepaySecretKey && !cleanRef.startsWith('IKP-TEST-')) {
      try {
        const { data } = await axios.get(`https://api.ikeepay.com/h2h-verify/${encodeURIComponent(cleanRef)}`, {
          headers: { 'x-api-key': settings.ikeepaySecretKey },
          timeout: 15000
        });
        const txSt = extractIkeepayTxStatus(data);
        if (!['completed', 'success', 'paid', 'approved'].includes(String(txSt || '').toLowerCase())) {
          res.status(400);
          throw new Error(`Paiement Mobile Money non confirmé par iKeepay (statut : ${txSt || 'pending'})`);
        }
        ikeepayVerified = true;
      } catch (verErr) {
        if (verErr.response || !verErr.message.includes('non confirmé')) {
          res.status(400);
          throw new Error(verErr.response?.data?.message || verErr.message || 'Échec vérification Mobile Money');
        }
        throw verErr;
      }
    }
  }

  otpSec.validationHistory.push({ attemptedAt: new Date(), success: true, actorId: req.user._id, note: `OTP validé (${paymentChannel})` });
  otpSec.attempts = 0;
  otpSec.lockedUntil = null;

  const settings = await Settings.findById('main').lean();
  const driverFeeXaf = settlement.driverFeeXaf ?? (
    settings?.codDriverFeeType === 'FIXED'
      ? Math.round(Number(settings?.codDriverFeeValue || 0))
      : Math.round(((order.shippingCost || 0) * Number(settings?.codDriverFeeValue ?? 100)) / 100)
  );
  const commissionAmountXaf = settlement.commissionAmountXaf ?? (order.totalCommission || 0);
  const itemsAmountXaf = settlement.itemsAmountXaf ?? Math.max(0, (order.subTotal || 0) - (order.discountAmount || 0));
  const netVendorAmountXaf = settlement.netVendorAmountXaf ?? Math.max(0, itemsAmountXaf - commissionAmountXaf);
  const circuit = settlement.circuit || settings?.codDefaultCircuit || 'MARKETPLACE_ESCROW';

  // Pour paiement électronique directement encaissé par la plateforme iKeepay : prêt au règlement immédiat si vérifié
  const autoSettledElectronic = ikeepayVerified && circuit === 'MARKETPLACE_ESCROW';

  order.localCod.codSettlement = {
    ...settlement,
    expectedAmountXaf: expectedAmount,
    itemsAmountXaf,
    deliveryFeeXaf: order.shippingCost || 0,
    commissionAmountXaf,
    driverFeeXaf,
    netVendorAmountXaf,
    collectedAmountXaf: expectedAmount,
    paymentChannel,
    transactionRef: String(transactionRef || settlement.transactionRef || '').trim(),
    ikeepayVerified,
    collectedAt: new Date(),
    collectedBy: req.user._id,
    collectionObservation: String(observation || '').trim(),
    circuit,
    remittanceStatus: autoSettledElectronic ? 'SETTLED' : 'COLLECTED_PENDING_REMITTANCE',
    remittanceConfirmedByAdmin: autoSettledElectronic,
    remittanceConfirmedAt: autoSettledElectronic ? new Date() : null
  };

  order.status = 'COMPLETED';
  order.paymentStatus = 'PAID';
  order.escrowStatus = autoSettledElectronic ? 'RELEASED' : 'HELD';
  order.completedAt = new Date();
  (order.subOrders || []).forEach((s) => {
    s.status = 'DELIVERED';
    if (autoSettledElectronic) s.escrowStatus = 'RELEASED';
  });

  appendLocalAudit(order, {
    status: 'COMPLETED',
    action: 'COD_PAYMENT_COLLECTED_AND_OTP_VERIFIED',
    actorId: req.user._id,
    actorRole: 'DELIVERY_AGENT',
    note: `Livré & encaissé : ${expectedAmount.toLocaleString('fr-FR')} FCFA via ${paymentChannel}. Code OTP vérifié.`
  });

  await order.save();

  // Mettre à jour stats du livreur + ventes confirmées du vendeur (Règle fondamentale COD)
  await User.findByIdAndUpdate(req.user._id, { $inc: { 'deliveryProfile.completedDeliveries': 1 } }).catch(() => {});

  const vendorIds = [...new Set((order.items || []).map((i) => i.vendor?.toString()).filter(Boolean))];
  for (const vId of vendorIds) {
    const vItemsTotal = (order.items || []).filter((i) => i.vendor?.toString() === vId).reduce((a, i) => a + i.price * i.quantity, 0);
    await Vendor.findByIdAndUpdate(vId, { $inc: { totalSales: 1, totalRevenue: Math.round(vItemsTotal) } }).catch(() => {});
  }

  // Si paiement électronique vérifié sur plateforme (Option A), créditer automatiquement le portefeuille vendeur & commission admin
  if (autoSettledElectronic) {
    try {
      await creditOrderWallets(order, { digitalOnly: false });
      order.localCod.codSettlement.vendorCreditedXaf = netVendorAmountXaf;
      order.localCod.codSettlement.vendorCreditedAt = new Date();
      await order.save();
    } catch (wErr) {
      console.error('Erreur crédit wallet COD vérifié:', wErr);
    }
  }

  if (order.user) {
    await createNotification('ORDER', `Commande #${order.orderNumber} terminée et payée`, `Merci ! Paiement de ${expectedAmount.toLocaleString('fr-FR')} FCFA confirmé. Vous pouvez maintenant évaluer le vendeur et le livreur.`, order._id, order.user);
  }
  await notifyOrderVendors(
    order,
    `Commande COD livrée & encaissée (#${order.orderNumber})`,
    `Montant encaissé : ${expectedAmount.toLocaleString('fr-FR')} FCFA (${paymentChannel}). Net vendeur : ${netVendorAmountXaf.toLocaleString('fr-FR')} FCFA.`,
    req.app.get('io')
  );
  await createNotification(
    'ORDER',
    `COD livré & encaissé #${order.orderNumber}`,
    `Livreur ${req.user.fullName} • ${expectedAmount.toLocaleString('fr-FR')} FCFA (${paymentChannel}) • Circuit : ${circuit}`,
    order._id
  );

  res.json({ success: true, message: 'Paiement encaissé et livraison confirmée par OTP !', order: sanitizeOrderForDriver(order) });
});

// Livreur : Signaler livraison échouée / refusée ou retour vendeur (Étape 9)
const driverFailDelivery = asyncHandler(async (req, res) => {
  const { reason, observation = '', photoUrl = '', nextRetryScheduled = '', returnToVendor = false } = req.body;
  if (!reason) {
    res.status(400);
    throw new Error('Veuillez sélectionner un motif d\'échec');
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Mission introuvable');
  }
  if (!order.localDeliveryAgent || order.localDeliveryAgent.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('Cette mission ne vous est pas attribuée');
  }

  const settings = await Settings.findById('main').lean();
  const maxAttempts = settings?.codMaxDeliveryAttempts || 3;

  if (!order.localCod) order.localCod = {};
  if (!Array.isArray(order.localCod.failedAttempts)) order.localCod.failedAttempts = [];

  order.localCod.failedAttempts.push({
    reason,
    observation: String(observation || '').trim(),
    photoUrl: String(photoUrl || ''),
    at: new Date(),
    actorId: req.user._id,
    nextRetryScheduled: String(nextRetryScheduled || '')
  });

  const reachedMax = order.localCod.failedAttempts.length >= maxAttempts;
  const shouldReturn = Boolean(returnToVendor) || reachedMax || reason === 'BUYER_REFUSED';

  // Règle fondamentale : jamais comptabilisée comme vente payée
  order.paymentStatus = 'FAILED';

  if (shouldReturn) {
    order.status = 'RETURNED_TO_VENDOR';
    order.localCod.returnInfo = {
      isReturned: true,
      reason,
      returnFeeXaf: settings?.codReturnFeeXaf || 0,
      returnedAt: new Date()
    };
    await restoreOrderStock(order);
  } else {
    order.status = 'DELIVERY_FAILED';
  }

  appendLocalAudit(order, {
    status: order.status,
    action: shouldReturn ? 'COD_RETURNED_TO_VENDOR' : 'COD_DELIVERY_FAILED',
    actorId: req.user._id,
    actorRole: 'DELIVERY_AGENT',
    note: `${reason}${observation ? ` — ${observation}` : ''}`
  });

  await order.save();
  await User.findByIdAndUpdate(req.user._id, { $inc: { 'deliveryProfile.failedDeliveries': 1 } }).catch(() => {});

  if (order.user) {
    await createNotification(
      'ORDER',
      shouldReturn ? `Colis #${order.orderNumber} retourné au vendeur` : `Échec de livraison #${order.orderNumber}`,
      shouldReturn ? `Motif : ${reason}. Le colis est retourné au vendeur.` : `Motif : ${reason}.${nextRetryScheduled ? ` Nouvelle tentative prévue : ${nextRetryScheduled}` : ''}`,
      order._id,
      order.user
    );
  }
  await notifyOrderVendors(
    order,
    shouldReturn ? `Retour colis vendeur (#${order.orderNumber})` : `Livraison échouée (#${order.orderNumber})`,
    `Motif : ${reason}${observation ? ` (${observation})` : ''}`,
    req.app.get('io')
  );

  res.json({ success: true, order: sanitizeOrderForDriver(order) });
});

// Livreur : Déclarer un reversement des sommes encaissées (Étape 8)
const driverDeclareRemittance = asyncHandler(async (req, res) => {
  const { orderIds = [], reference = '', proofUrl = '' } = req.body;
  if (!Array.isArray(orderIds) || orderIds.length === 0) {
    res.status(400);
    throw new Error('Sélectionnez au moins une commande à reverser');
  }

  const orders = await Order.find({
    _id: { $in: orderIds },
    localDeliveryAgent: req.user._id,
    'localCod.codSettlement.remittanceStatus': 'COLLECTED_PENDING_REMITTANCE'
  });

  if (orders.length === 0) {
    res.status(400);
    throw new Error('Aucune commande éligible au reversement');
  }

  let totalRemitted = 0;
  for (const order of orders) {
    const s = order.localCod.codSettlement;
    const due = Math.max(0, (s.collectedAmountXaf || 0) - (s.driverFeeXaf || 0));
    s.remittanceStatus = 'DECLARED_REMITTED';
    s.driverRemittedAmountXaf = due;
    s.driverRemittedAt = new Date();
    s.driverRemittanceRef = String(reference || `REM-${Date.now()}`).trim();
    s.driverRemittanceProofUrl = String(proofUrl || '');
    totalRemitted += due;

    appendLocalAudit(order, {
      status: order.status,
      action: 'DRIVER_DECLARED_REMITTANCE',
      actorId: req.user._id,
      actorRole: 'DELIVERY_AGENT',
      note: `Reversement déclaré : ${due.toLocaleString('fr-FR')} FCFA (Réf: ${s.driverRemittanceRef}) — en attente de validation`
    });
    await order.save();
  }

  await createNotification(
    'WALLET',
    `Reversement COD déclaré par ${req.user.fullName}`,
    `${orders.length} commande(s) • Total déclaré : ${totalRemitted.toLocaleString('fr-FR')} FCFA (Réf: ${reference || 'N/A'}) à rapprocher.`,
    orders[0]._id
  );

  res.json({ success: true, count: orders.length, totalRemitted });
});

// ======================================================
// ACHETEUR : MES COMMANDES LOCALES, ANNULATION & ÉVALUATION
// ======================================================
const getBuyerLocalOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({
    user: req.user._id,
    isInternationalOrder: { $ne: true },
    isDigitalOnly: { $ne: true }
  })
    .populate('items.product', 'name images price slug')
    .populate('items.vendor', 'shopName phone city rating')
    .populate('localDeliveryAgent', 'fullName phone avatar deliveryProfile')
    .sort({ createdAt: -1 })
    .lean();

  res.json(orders.map((o) => ({ ...o, id: o._id })));
});

const cancelBuyerLocalOrder = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  if (!order.user || order.user.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('Non autorisé');
  }
  if (['PICKED_UP', 'OUT_FOR_DELIVERY', 'DRIVER_ARRIVED', 'DELIVERED_PAID', 'DELIVERED', 'COMPLETED'].includes(order.status)) {
    res.status(400);
    throw new Error('Le colis a déjà été pris en charge par le livreur. Veuillez contacter le support ou refuser à la remise.');
  }

  order.status = 'CANCELLED';
  order.paymentStatus = 'CANCELLED';
  await restoreOrderStock(order);
  appendLocalAudit(order, {
    status: 'CANCELLED',
    action: 'BUYER_CANCELLED_ORDER',
    actorId: req.user._id,
    actorRole: 'BUYER',
    note: req.body?.reason || 'Annulée par l\'acheteur avant récupération'
  });
  await order.save();

  await notifyOrderVendors(order, `Commande #${order.orderNumber} annulée`, 'L\'acheteur a annulé sa commande locale avant expédition.', req.app.get('io'));
  if (order.localDeliveryAgent) {
    await createNotification('ORDER', `Mission #${order.orderNumber} annulée`, 'L\'acheteur a annulé cette commande.', order._id, order.localDeliveryAgent);
  }

  res.json({ success: true, order });
});

const rateBuyerLocalOrder = asyncHandler(async (req, res) => {
  const { vendorRating, vendorComment = '', driverRating, driverComment = '' } = req.body;
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  if (!order.user || order.user.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('Non autorisé');
  }
  if (!['DELIVERED_PAID', 'DELIVERED', 'COMPLETED'].includes(order.status)) {
    res.status(400);
    throw new Error('Vous pourrez évaluer le vendeur et le livreur une fois la commande livrée');
  }

  if (!order.localCod) order.localCod = {};
  if (!order.localCod.ratings) order.localCod.ratings = {};

  if (vendorRating) {
    const vr = Math.min(5, Math.max(1, Number(vendorRating)));
    order.localCod.ratings.vendorRating = vr;
    order.localCod.ratings.vendorComment = String(vendorComment || '').trim();
    order.localCod.ratings.vendorRatedAt = new Date();
    const vId = order.items?.[0]?.vendor;
    if (vId) {
      const vDoc = await Vendor.findById(vId);
      if (vDoc) {
        const prevCount = vDoc.totalReviews || 0;
        const prevSum = (vDoc.rating || 5) * prevCount;
        vDoc.totalReviews = prevCount + 1;
        vDoc.rating = Number(((prevSum + vr) / vDoc.totalReviews).toFixed(2));
        await vDoc.save();
      }
    }
  }

  if (driverRating && order.localDeliveryAgent) {
    const dr = Math.min(5, Math.max(1, Number(driverRating)));
    order.localCod.ratings.driverRating = dr;
    order.localCod.ratings.driverComment = String(driverComment || '').trim();
    order.localCod.ratings.driverRatedAt = new Date();
    const dUser = await User.findById(order.localDeliveryAgent);
    if (dUser) {
      if (!dUser.deliveryProfile) dUser.deliveryProfile = {};
      const prevCount = dUser.deliveryProfile.totalRatings || 0;
      const prevSum = (dUser.deliveryProfile.rating || 5) * prevCount;
      dUser.deliveryProfile.totalRatings = prevCount + 1;
      dUser.deliveryProfile.rating = Number(((prevSum + dr) / dUser.deliveryProfile.totalRatings).toFixed(2));
      await dUser.save();
    }
  }

  await order.save();
  res.json({ success: true, ratings: order.localCod.ratings });
});

// ======================================================
// ADMINISTRATEUR : PILOTAGE CENTRALISÉ COD LOCAL (Section 15)
// ======================================================
const adminGetLocalCodOverview = asyncHandler(async (req, res) => {
  const [orders, drivers, vendors, settings] = await Promise.all([
    Order.find({ isInternationalOrder: { $ne: true }, isDigitalOnly: { $ne: true } })
      .populate('user', 'fullName email phone')
      .populate('items.vendor', 'shopName codPayoutCircuit')
      .populate('localDeliveryAgent', 'fullName phone deliveryProfile')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean(),
    User.find({ role: 'DELIVERY_AGENT' }).select('-password').sort({ createdAt: -1 }).lean(),
    Vendor.find({ status: 'APPROVED' }).select('shopName city phone codPayoutCircuit rating totalSales wallet').sort({ shopName: 1 }).lean(),
    Settings.findById('main').lean()
  ]);

  let totalCodCollected = 0;
  let totalCashCollected = 0;
  let totalMomoVerified = 0;
  let totalDeclaredPendingConfirm = 0;
  let totalSettled = 0;
  let totalUnremittedGap = 0;
  let totalCommissions = 0;
  let totalDriverFees = 0;

  orders.forEach((o) => {
    const s = o.localCod?.codSettlement || {};
    const paid = ['DELIVERED_PAID', 'DELIVERED', 'COMPLETED'].includes(o.status) && o.paymentStatus === 'PAID';
    if (!paid) return;

    const col = s.collectedAmountXaf || (o.localCod?.isCod ? o.totalAmount : 0);
    totalCodCollected += col;
    if (s.paymentChannel === 'CASH') totalCashCollected += col;
    else if (s.ikeepayVerified) totalMomoVerified += col;

    totalCommissions += s.commissionAmountXaf || o.totalCommission || 0;
    totalDriverFees += s.driverFeeXaf || 0;
    const due = Math.max(0, col - (s.driverFeeXaf || 0));

    if (s.remittanceStatus === 'COLLECTED_PENDING_REMITTANCE') {
      totalUnremittedGap += due;
    } else if (s.remittanceStatus === 'DECLARED_REMITTED') {
      totalDeclaredPendingConfirm += s.driverRemittedAmountXaf || due;
    } else if (s.remittanceStatus === 'SETTLED') {
      totalSettled += s.vendorCreditedXaf || s.netVendorAmountXaf || 0;
    }
  });

  res.json({
    orders: orders.map((o) => ({ ...o, id: o._id })),
    drivers,
    vendors,
    settings,
    summary: {
      totalOrders: orders.length,
      totalCodCollected,
      totalCashCollected,
      totalMomoVerified,
      totalDeclaredPendingConfirm,
      totalSettled,
      totalUnremittedGap,
      totalCommissions,
      totalDriverFees
    }
  });
});

const adminUpdateLocalDriver = asyncHandler(async (req, res) => {
  const driver = await User.findOne({ _id: req.params.userId, role: 'DELIVERY_AGENT' });
  if (!driver) {
    res.status(404);
    throw new Error('Compte livreur introuvable');
  }
  if (!driver.deliveryProfile) driver.deliveryProfile = {};

  const { approvalStatus, isAvailable, city, quarter, coverageZones, vehicleType, maxActiveDeliveries, codCircuitOverride, isBanned } = req.body;
  if (approvalStatus) driver.deliveryProfile.approvalStatus = approvalStatus;
  if (isAvailable !== undefined) driver.deliveryProfile.isAvailable = Boolean(isAvailable);
  if (city !== undefined) driver.deliveryProfile.city = city;
  if (quarter !== undefined) driver.deliveryProfile.quarter = quarter;
  if (Array.isArray(coverageZones)) driver.deliveryProfile.coverageZones = coverageZones;
  if (vehicleType) driver.deliveryProfile.vehicleType = vehicleType;
  if (maxActiveDeliveries !== undefined) driver.deliveryProfile.maxActiveDeliveries = Number(maxActiveDeliveries) || 10;
  if (codCircuitOverride !== undefined) driver.deliveryProfile.codCircuitOverride = codCircuitOverride;
  if (isBanned !== undefined) driver.isBanned = Boolean(isBanned);

  await driver.save();
  const obj = driver.toObject();
  delete obj.password;
  res.json({ success: true, driver: obj });
});

const adminSetVendorCodCircuit = asyncHandler(async (req, res) => {
  const { codPayoutCircuit } = req.body;
  if (!['DEFAULT', 'MARKETPLACE_ESCROW', 'DIRECT_TO_VENDOR'].includes(codPayoutCircuit)) {
    res.status(400);
    throw new Error('Circuit COD invalide');
  }
  const vendor = await Vendor.findByIdAndUpdate(
    req.params.vendorId,
    { $set: { codPayoutCircuit } },
    { new: true }
  );
  if (!vendor) {
    res.status(404);
    throw new Error('Vendeur introuvable');
  }
  res.json({ success: true, vendor });
});

// Admin : Valider le rapprochement & confirmer le reversement au vendeur (Étape 8)
const adminConfirmCodRemittance = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }

  if (!order.localCod) order.localCod = {};
  if (!order.localCod.codSettlement) order.localCod.codSettlement = {};
  const s = order.localCod.codSettlement;

  if (s.remittanceStatus === 'SETTLED' && order.walletCredited) {
    res.status(400);
    throw new Error('Ce reversement a déjà été confirmé et crédité');
  }

  const netVendor = s.netVendorAmountXaf ?? Math.max(0, (order.subTotal || 0) - (order.discountAmount || 0) - (order.totalCommission || 0));
  s.remittanceStatus = 'SETTLED';
  s.remittanceConfirmedByAdmin = true;
  s.remittanceConfirmedAt = new Date();
  s.vendorCreditedXaf = netVendor;
  s.vendorCreditedAt = new Date();
  order.escrowStatus = 'RELEASED';
  (order.subOrders || []).forEach((sub) => { sub.escrowStatus = 'RELEASED'; });

  appendLocalAudit(order, {
    status: order.status,
    action: 'ADMIN_CONFIRMED_COD_REMITTANCE',
    actorId: req.user._id,
    actorRole: 'ADMIN',
    note: `Reversement COD validé par l'administration (${netVendor.toLocaleString('fr-FR')} FCFA net vendeur, circuit ${s.circuit})`
  });

  await order.save();

  // Créditer wallet vendeur + commission admin dans WalletTransaction (idempotent)
  if (!order.walletCredited) {
    await creditOrderWallets(order, { digitalOnly: false });
  }

  await notifyOrderVendors(
    order,
    `Reversement COD effectué (#${order.orderNumber})`,
    `Le montant net de ${netVendor.toLocaleString('fr-FR')} FCFA a été validé et crédité (${s.circuit}).`,
    req.app.get('io')
  );
  if (order.localDeliveryAgent) {
    await createNotification('WALLET', `Reversement rapproché (#${order.orderNumber})`, `Votre reversement a été vérifié et validé par l'administration.`, order._id, order.localDeliveryAgent);
  }

  res.json({ success: true, order });
});

const adminUpdateLocalCodSettings = asyncHandler(async (req, res) => {
  const {
    codDefaultCircuit,
    codDriverFeeType,
    codDriverFeeValue,
    codAssignmentTimeoutMinutes,
    codMaxDeliveryAttempts,
    codReturnFeeXaf,
    physicalCommissionPercentage,
    deliveryZones
  } = req.body;

  let settings = await Settings.findById('main');
  if (!settings) settings = new Settings({ _id: 'main' });

  if (codDefaultCircuit) settings.codDefaultCircuit = codDefaultCircuit;
  if (codDriverFeeType) settings.codDriverFeeType = codDriverFeeType;
  if (codDriverFeeValue !== undefined) settings.codDriverFeeValue = Number(codDriverFeeValue);
  if (codAssignmentTimeoutMinutes !== undefined) settings.codAssignmentTimeoutMinutes = Number(codAssignmentTimeoutMinutes);
  if (codMaxDeliveryAttempts !== undefined) settings.codMaxDeliveryAttempts = Number(codMaxDeliveryAttempts);
  if (codReturnFeeXaf !== undefined) settings.codReturnFeeXaf = Number(codReturnFeeXaf);
  if (physicalCommissionPercentage !== undefined) settings.physicalCommissionPercentage = Number(physicalCommissionPercentage);
  if (Array.isArray(deliveryZones)) settings.deliveryZones = deliveryZones;

  await settings.save();
  res.json({ success: true, settings });
});

module.exports = {
  getVendorLocalOrders,
  vendorRespondLocalOrder,
  vendorPrepareLocalOrder,
  getLocalDriverCandidates,
  assignLocalDriver,
  getVendorOwnDrivers,
  createVendorOwnDriver,
  getDriverLocalDashboard,
  driverRespondMission,
  driverConfirmPickup,
  driverUpdateTransitStatus,
  driverInitiateCodMomo,
  driverResendCodOtp,
  driverCollectAndDeliver,
  driverFailDelivery,
  driverDeclareRemittance,
  getBuyerLocalOrders,
  cancelBuyerLocalOrder,
  rateBuyerLocalOrder,
  adminGetLocalCodOverview,
  adminUpdateLocalDriver,
  adminSetVendorCodCircuit,
  adminConfirmCodRemittance,
  adminUpdateLocalCodSettings
};
