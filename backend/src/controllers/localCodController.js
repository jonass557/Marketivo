const asyncHandler = require('express-async-handler');
const bcrypt = require('bcryptjs');
const axios = require('axios');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Vendor = require('../models/Vendor');
const User = require('../models/User');
const Settings = require('../models/Settings');
const Notification = require('../models/Notification');
const Dispute = require('../models/Dispute');
const WalletTransaction = require('../models/WalletTransaction');
const PlanPayment = require('../models/PlanPayment');
const generateToken = require('../utils/generateToken');
const { createNotification } = require('./notificationController');
const { creditOrderWallets, creditAdminWallet, creditDriverDeliveryEarning } = require('../services/walletService');
const { sendGenericEmailNotification } = require('../services/notificationService');
const resolveActiveVendor = require('../utils/resolveActiveVendor');
const {
  formatIkeepayPhone,
  resolveIkeepayCurrency,
  extractIkeepayTxStatus,
  extractIkeepayProviderRef,
  extractIkeepayPaymentLink
} = require('../utils/ikeepayHelper');

// Helper : calculer la rémunération livreur, bonus et commissions (Section 12 & 20)
const computeDriverRemuneration = (order, settings, { driverCompletedCount = 0 } = {}) => {
  const mode = settings?.codDriverFeeType || 'PERCENTAGE_OF_SHIPPING';
  let grossFee = 0;

  if (mode === 'FIXED') {
    grossFee = Math.round(Number(settings?.codDriverFeeValue || 0));
  } else if (mode === 'BY_DISTANCE') {
    const base = Number(settings?.codDriverBaseDistanceFee ?? 500);
    const rate = Number(settings?.codDriverDistanceRatePerKm ?? 250);
    const km = Number(order?.localCod?.estimatedDistanceKm || 3);
    grossFee = Math.round(base + km * rate);
  } else if (mode === 'BY_ZONE') {
    const cleanCity = String(order?.city || '').trim().toLowerCase();
    const cleanQuarter = String(order?.quarter || '').trim().toLowerCase();
    const zones = Array.isArray(settings?.deliveryZones) ? settings.deliveryZones : [];
    const matched = zones.find(
      (z) =>
        String(z.city || '').trim().toLowerCase() === cleanCity &&
        (!z.quarter || String(z.quarter || '').trim().toLowerCase() === cleanQuarter)
    ) || zones.find((z) => String(z.city || '').trim().toLowerCase() === cleanCity);
    grossFee = Math.round(matched ? Number(matched.fee || 0) : Number(order?.shippingCost || 0));
  } else {
    grossFee = Math.round(((order?.shippingCost || 0) * Number(settings?.codDriverFeeValue ?? 100)) / 100);
  }

  const commPct = Number(settings?.codDriverCommissionPct || 0);
  const driverCommissionXaf = Math.round((grossFee * commPct) / 100);
  const bonusThreshold = Number(settings?.codDriverBonusThresholdCount || 10);
  const bonusAmt = Number(settings?.codDriverBonusAmountXaf || 0);
  const driverBonusXaf = bonusAmt > 0 && bonusThreshold > 0 && ((driverCompletedCount + 1) % bonusThreshold === 0)
    ? Math.round(bonusAmt)
    : 0;
  const netDriverEarningXaf = Math.max(0, grossFee + driverBonusXaf - driverCommissionXaf);

  return { driverFeeXaf: grossFee, driverBonusXaf, driverCommissionXaf, netDriverEarningXaf };
};

// Helper : vérifier que le compte livreur est validé avant toute action métier (Section 2 & 22)
const assertApprovedDriver = async (userId) => {
  const driverUser = await User.findById(userId);
  if (!driverUser) {
    const err = new Error('Compte livreur introuvable');
    err.statusCode = 404;
    throw err;
  }
  if (driverUser.isBanned) {
    const err = new Error('Votre compte livreur est suspendu.');
    err.statusCode = 403;
    throw err;
  }
  const st = driverUser.deliveryProfile?.approvalStatus || 'PENDING';
  if (driverUser.role === 'DELIVERY_AGENT' && st !== 'APPROVED') {
    const labels = {
      PENDING: 'en attente de validation administrative',
      REJECTED: 'refusé',
      SUSPENDED: 'suspendu',
      DISABLED: 'désactivé'
    };
    const err = new Error(`Votre compte livreur est ${labels[st] || st}. Aucune mission ne peut être exécutée avant validation.`);
    err.statusCode = 403;
    throw err;
  }
  return driverUser;
};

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

// Helper : masquer deliveryCode pour les livreurs/tiers & protéger les coordonnées acheteur avant acceptation (Section 22)
const sanitizeOrderForDriver = (orderObj, settings = null) => {
  if (!orderObj) return orderObj;
  const o = typeof orderObj.toObject === 'function' ? orderObj.toObject() : { ...orderObj };
  const hasCode = Boolean(o.deliveryCode);
  delete o.deliveryCode;
  if (Array.isArray(o.subOrders)) {
    o.subOrders = o.subOrders.map(({ deliveryCode, ...rest }) => rest);
  }

  const isCod = Boolean(o.localCod?.isCod) || String(o.paymentMethod || '').toLowerCase() === 'cod';
  const isPrepaidOnline = !isCod && o.paymentStatus === 'PAID';
  const expectedToCollectXaf = isPrepaidOnline
    ? 0
    : Math.round(o.localCod?.codSettlement?.expectedAmountXaf || o.totalAmount || 0);

  // Masquer téléphone complet acheteur tant que la mission n'a pas été acceptée (Section 22)
  const preAccept = o.status === 'DRIVER_ASSIGNED';
  if (preAccept) {
    o.phone = o.phone ? `${String(o.phone).slice(0, 4)}•••••` : 'Masqué avant acceptation';
    if (o.user && typeof o.user === 'object') {
      o.user = { ...o.user, phone: 'Masqué avant acceptation' };
    }
  }

  const remun = settings ? computeDriverRemuneration(o, settings) : null;

  return {
    ...o,
    id: o._id,
    requiresDeliveryCode: hasCode,
    isCod,
    isPrepaidOnline,
    expectedToCollectXaf,
    expectedDriverEarningXaf: o.localCod?.codSettlement?.driverFeeXaf || remun?.driverFeeXaf || o.shippingCost || 0,
    estimatedDistanceKm: o.localCod?.estimatedDistanceKm || 4.2,
    estimatedDurationMin: o.localCod?.estimatedDurationMin || 25
  };
};

// Helper : restaurer les stocks d'une commande refusée / annulée / retournée (idempotent)
const restoreOrderStock = async (order) => {
  if (order.localCod && order.localCod.stockDeducted === false) return;
  if (!order.localCod || order.localCod.stockDeducted !== true) return;
  for (const item of order.items || []) {
    if (item.product && item.productType !== 'DIGITAL') {
      await Product.findByIdAndUpdate(item.product, { $inc: { stock: Number(item.quantity) || 1 } }).catch(() => {});
    }
  }
  order.localCod.stockDeducted = false;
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
    'deliveryProfile.isAvailable': { $ne: false },
    'deliveryProfile.availabilityStatus': { $nin: ['UNAVAILABLE', 'ON_BREAK'] }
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
        status: {
          $in: [
            'DRIVER_ASSIGNED',
            'DRIVER_ACCEPTED',
            'EN_ROUTE_TO_VENDOR',
            'ARRIVED_AT_VENDOR',
            'PICKED_UP',
            'OUT_FOR_DELIVERY',
            'DRIVER_ARRIVED',
            'PAYMENT_PENDING',
            'PAYMENT_DECLARED',
            'PAYMENT_VERIFIED'
          ]
        }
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
        vehiclePlateNumber: dp.vehiclePlateNumber || '',
        driverCategory: dp.driverCategory || (dp.ownerVendor ? 'VENDOR_ATTACHED' : 'INDEPENDENT'),
        companyOrShopName: dp.companyOrShopName || '',
        isVendorDriver: Boolean(dp.ownerVendor),
        ownerVendor: dp.ownerVendor || null,
        availabilityStatus: dp.availabilityStatus || 'AVAILABLE',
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
  const { fullName, email, password, phone, city = vendor.city || 'Douala', quarter = '', vehicleType = 'MOTO', vehiclePlateNumber = '', idDocumentNumber = '' } = req.body;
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
      driverCategory: 'VENDOR_ATTACHED',
      companyOrShopName: vendor.shopName || '',
      approvalStatus: 'APPROVED',
      availabilityStatus: 'AVAILABLE',
      isAvailable: true,
      city,
      quarter,
      coverageZones: quarter ? [quarter] : [],
      vehicleType: ['MOTO', 'VOITURE', 'CAMIONNETTE', 'VELO', 'AUTRE'].includes(vehicleType) ? vehicleType : 'MOTO',
      vehiclePlateNumber,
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
// INSCRIPTION PUBLIQUE LIVREUR (Section 2 : Indépendant ou Rattaché boutique)
// ======================================================
const getDriverRegistrationMeta = asyncHandler(async (req, res) => {
  const [shops, settings] = await Promise.all([
    Vendor.find({ status: 'APPROVED' }).select('shopName city country').sort({ shopName: 1 }).lean(),
    Settings.findById('main').select('deliveryZones').lean()
  ]);
  res.json({
    shops,
    zones: settings?.deliveryZones || []
  });
});

const registerDeliveryDriver = asyncHandler(async (req, res) => {
  const {
    fullName,
    avatar = '',
    phone,
    email,
    password,
    birthDate = '',
    country = 'Cameroun',
    city = 'Douala',
    quarter = '',
    address = '',
    driverCategory = 'INDEPENDENT',
    companyOrShopName = '',
    ownerVendor = null,
    vehicleType = 'MOTO',
    vehiclePlateNumber = '',
    coverageZones = [],
    experience = '',
    availabilitySchedule = 'Lundi - Samedi, 08h - 20h',
    idDocumentNumber = '',
    idDocumentUrl = '',
    driverLicenseUrl = '',
    vehicleDocsUrl = '',
    vehiclePhotoUrl = '',
    otherDocsUrls = [],
    payoutAccount = {},
    planPaymentRef = ''
  } = req.body;

  if (!fullName || !phone || !email || !password || !city) {
    res.status(400);
    throw new Error('Nom complet, téléphone, e-mail, mot de passe et ville sont obligatoires');
  }

  const cleanEmail = String(email).toLowerCase().trim();
  const exists = await User.findOne({ email: cleanEmail });
  if (exists) {
    res.status(400);
    throw new Error('Un compte utilisateur existe déjà avec cet e-mail');
  }

  let linkedVendor = null;
  let resolvedCompanyName = String(companyOrShopName || '').trim();
  if (driverCategory === 'VENDOR_ATTACHED' && ownerVendor) {
    linkedVendor = await Vendor.findById(ownerVendor).select('_id shopName');
    if (linkedVendor && !resolvedCompanyName) resolvedCompanyName = linkedVendor.shopName;
  }

  const zonesArray = Array.isArray(coverageZones)
    ? coverageZones.map((z) => String(z).trim()).filter(Boolean)
    : String(coverageZones || '').split(',').map((z) => z.trim()).filter(Boolean);

  const hashedPassword = await bcrypt.hash(String(password).trim(), 10);

  const driverUser = await User.create({
    fullName: String(fullName).trim(),
    email: cleanEmail,
    password: hashedPassword,
    phone: String(phone).trim(),
    avatar: String(avatar || ''),
    address: String(address || '').trim(),
    country: String(country || 'Cameroun').trim(),
    originCountry: String(country || 'Cameroun').trim(),
    role: 'DELIVERY_AGENT',
    deliveryProfile: {
      driverCategory: ['INDEPENDENT', 'VENDOR_ATTACHED'].includes(driverCategory) ? driverCategory : 'INDEPENDENT',
      companyOrShopName: resolvedCompanyName,
      birthDate: String(birthDate || '').trim(),
      approvalStatus: 'PENDING', // Section 2 : aucune mission avant validation admin
      availabilityStatus: 'AVAILABLE',
      isAvailable: true,
      city: String(city).trim(),
      quarter: String(quarter || '').trim(),
      coverageZones: zonesArray.length > 0 ? zonesArray : (quarter ? [String(quarter).trim()] : [String(city).trim()]),
      vehicleType: ['MOTO', 'VOITURE', 'CAMIONNETTE', 'VELO', 'AUTRE'].includes(vehicleType) ? vehicleType : 'MOTO',
      vehiclePlateNumber: String(vehiclePlateNumber || '').trim().toUpperCase(),
      experience: String(experience || '').trim(),
      availabilitySchedule: String(availabilitySchedule || '').trim(),
      idDocumentNumber: String(idDocumentNumber || '').trim(),
      idDocumentUrl: String(idDocumentUrl || '').trim(),
      driverLicenseUrl: String(driverLicenseUrl || '').trim(),
      vehicleDocsUrl: String(vehicleDocsUrl || '').trim(),
      vehiclePhotoUrl: String(vehiclePhotoUrl || '').trim(),
      otherDocsUrls: Array.isArray(otherDocsUrls) ? otherDocsUrls.filter(Boolean) : [],
      ownerVendor: linkedVendor ? linkedVendor._id : null,
      codCircuitOverride: linkedVendor ? 'DIRECT_TO_VENDOR' : '',
      payoutAccount: {
        channel: payoutAccount.channel || 'MTN_MOMO',
        accountNumber: String(payoutAccount.accountNumber || phone || '').trim(),
        accountName: String(payoutAccount.accountName || fullName || '').trim()
      }
    }
  });

  await createNotification(
    'SYSTEM',
    `Nouvelle inscription livreur (${driverUser.deliveryProfile.driverCategory === 'VENDOR_ATTACHED' ? 'Boutique' : 'Indépendant'})`,
    `${driverUser.fullName} (${driverUser.deliveryProfile.city}${driverUser.deliveryProfile.quarter ? ` - ${driverUser.deliveryProfile.quarter}` : ''}) attend la validation de ses documents.`,
    null
  );

  // Lier paiement d'abonnement préalable si fourni et créditer le portefeuille admin
  if (planPaymentRef) {
    const planPayment = await PlanPayment.findOne({ externalReference: planPaymentRef }).populate('plan');
    if (planPayment && planPayment.status === 'PAID') {
      planPayment.usedByUser = driverUser._id;
      planPayment.usedAt = new Date();
      await planPayment.save();

      const alreadyCredited = await WalletTransaction.findOne({
        ownerType: 'ADMIN',
        type: 'SUBSCRIPTION_REVENUE',
        reference: planPayment.externalReference
      });
      if (!alreadyCredited && planPayment.amount > 0) {
        await creditAdminWallet({
          type: 'SUBSCRIPTION_REVENUE',
          amount: planPayment.amount,
          reference: planPayment.externalReference,
          description: `Abonnement Livreur "${planPayment.plan?.name || 'Plan'}" - ${driverUser.fullName}`
        });
      }
    }
  }

  const safeObj = driverUser.toObject();
  delete safeObj.password;

  res.status(201).json({
    id: driverUser._id,
    _id: driverUser._id,
    fullName: driverUser.fullName,
    email: driverUser.email,
    phone: driverUser.phone,
    avatar: driverUser.avatar,
    role: driverUser.role,
    country: driverUser.country,
    deliveryProfile: safeObj.deliveryProfile,
    token: generateToken(driverUser._id)
  });
});

// ======================================================
// LIVREUR : DASHBOARD, MISSIONS, RÉCUPÉRATION, ENCAISSEMENT COD & OTP
// ======================================================
const getDriverLocalDashboard = asyncHandler(async (req, res) => {
  const myId = req.user._id;
  const [driverUser, settings, missions, notifications] = await Promise.all([
    User.findById(myId).select('-password').populate('deliveryProfile.ownerVendor', 'shopName city phone').lean(),
    Settings.findById('main').lean(),
    Order.find({
      localDeliveryAgent: myId,
      isDigitalOnly: { $ne: true }
    })
      .populate('user', 'fullName phone email')
      .populate('items.vendor', 'shopName phone address city country user')
      .populate('subOrders.vendor', 'shopName phone address city country user')
      .populate('shipmentFolder', 'folderNumber status localDelivery forwarder')
      .sort({ createdAt: -1 })
      .lean(),
    Notification.find({ userId: myId }).sort({ createdAt: -1 }).limit(40).lean()
  ]);

  const myOrderIds = missions.map((m) => m._id);
  const disputesCount = myOrderIds.length > 0
    ? await Dispute.countDocuments({ order: { $in: myOrderIds } }).catch(() => 0)
    : 0;

  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfWeek = new Date(startOfDay);
  startOfWeek.setDate(startOfWeek.getDate() - 7);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  let newMissions = 0;
  let pendingAcceptance = 0;
  let acceptedMissions = 0;
  let toPickup = 0;
  let pickedUpCount = 0;
  let inProgress = 0;
  let completedMissions = 0;
  let failedMissions = 0;
  let returnedCount = 0;
  let toCollectXaf = 0;
  let collectedTotalXaf = 0;
  let cashCollectedXaf = 0;
  let momoCollectedXaf = 0;
  let declaredPendingReconcileXaf = 0;
  let remittedXaf = 0;
  let remainingToRemitXaf = 0;
  let cashDiscrepancyXaf = 0;

  let driverEarningsXaf = 0;
  let earningsTodayXaf = 0;
  let earningsWeekXaf = 0;
  let earningsMonthXaf = 0;
  let driverBonusesXaf = 0;
  let driverCommissionsXaf = 0;
  let driverAvailableEarningsXaf = 0;
  let driverPendingValidationEarningsXaf = 0;

  let deliveryDurationSumMin = 0;
  let deliveryDurationCount = 0;
  let delaysCount = driverUser?.deliveryProfile?.delaysCount || 0;

  const transactions = [];
  const remittanceHistory = [];
  const payoutHistory = [];
  const ratingsHistory = [];

  const sanitizedMissions = missions.map((m) => {
    const settlement = m.localCod?.codSettlement || {};
    const isCod = Boolean(m.localCod?.isCod) || String(m.paymentMethod || '').toLowerCase() === 'cod';
    const isPrepaidOnline = !isCod && m.paymentStatus === 'PAID';
    const expected = isPrepaidOnline ? 0 : (settlement.expectedAmountXaf || m.totalAmount || 0);
    const isDeliveredDone = ['DELIVERED_PAID', 'DELIVERED', 'COMPLETED'].includes(m.status) && m.paymentStatus === 'PAID';

    if (m.status === 'DRIVER_ASSIGNED') {
      newMissions += 1;
      pendingAcceptance += 1;
    } else if (['DRIVER_ACCEPTED', 'EN_ROUTE_TO_VENDOR', 'ARRIVED_AT_VENDOR'].includes(m.status)) {
      acceptedMissions += 1;
      toPickup += 1;
    } else if (m.status === 'PICKED_UP') {
      pickedUpCount += 1;
      inProgress += 1;
    } else if (['OUT_FOR_DELIVERY', 'DRIVER_ARRIVED', 'PAYMENT_PENDING', 'PAYMENT_DECLARED', 'PAYMENT_VERIFIED'].includes(m.status)) {
      inProgress += 1;
    } else if (isDeliveredDone) {
      completedMissions += 1;
    } else if (m.status === 'DELIVERY_FAILED') {
      failedMissions += 1;
    } else if (['RETURN_REQUESTED', 'RETURNING_TO_VENDOR', 'RETURN_CONFIRMED', 'RETURNED_TO_VENDOR', 'REFUSED'].includes(m.status)) {
      returnedCount += 1;
      failedMissions += 1;
    }

    if (m.completedAt && m.localCod?.pickupVerification?.pickedUpAt) {
      const mins = Math.max(1, Math.round((new Date(m.completedAt) - new Date(m.localCod.pickupVerification.pickedUpAt)) / 60000));
      deliveryDurationSumMin += mins;
      deliveryDurationCount += 1;
    }

    if (!isDeliveredDone && !['CANCELLED', 'REFUSED', 'RETURNED_TO_VENDOR', 'RETURN_CONFIRMED'].includes(m.status) && isCod) {
      toCollectXaf += expected;
    }

    if (isDeliveredDone) {
      const colAmt = settlement.collectedAmountXaf || (isCod ? expected : 0);
      collectedTotalXaf += colAmt;
      if (settlement.paymentChannel === 'CASH') cashCollectedXaf += colAmt;
      else if (['MTN_MOMO', 'ORANGE_MONEY', 'OTHER'].includes(settlement.paymentChannel)) momoCollectedXaf += colAmt;

      const driverFee = settlement.driverFeeXaf ?? computeDriverRemuneration(m, settings).driverFeeXaf;
      const bonus = settlement.driverBonusXaf || 0;
      const drvComm = settlement.driverCommissionXaf || 0;
      const netEarning = settlement.netDriverEarningXaf ?? Math.max(0, driverFee + bonus - drvComm);

      driverEarningsXaf += netEarning;
      driverBonusesXaf += bonus;
      driverCommissionsXaf += drvComm;

      const earnDate = new Date(settlement.collectedAt || m.completedAt || m.updatedAt);
      if (earnDate >= startOfDay) earningsTodayXaf += netEarning;
      if (earnDate >= startOfWeek) earningsWeekXaf += netEarning;
      if (earnDate >= startOfMonth) earningsMonthXaf += netEarning;

      if (settlement.remittanceStatus === 'SETTLED' || isPrepaidOnline || settlement.ikeepayVerified) {
        driverAvailableEarningsXaf += netEarning;
      } else {
        driverPendingValidationEarningsXaf += netEarning;
      }

      payoutHistory.push({
        orderId: m._id,
        orderNumber: m.orderNumber,
        date: earnDate,
        grossFee: driverFee,
        bonus,
        commission: drvComm,
        netEarning,
        status: settlement.driverPayoutStatus || (settlement.remittanceStatus === 'SETTLED' ? 'AVAILABLE' : 'PENDING_VALIDATION')
      });

      const remStatus = settlement.remittanceStatus || 'NOT_COLLECTED';
      const dueFromDriver = Math.max(0, colAmt - driverFee);
      cashDiscrepancyXaf += Number(settlement.cashDiscrepancyXaf || 0);

      if (settlement.paymentChannel === 'CASH' || (isCod && colAmt > 0)) {
        if (remStatus === 'SETTLED') {
          remittedXaf += settlement.driverRemittedAmountXaf || dueFromDriver;
        } else if (remStatus === 'DECLARED_REMITTED') {
          declaredPendingReconcileXaf += settlement.driverRemittedAmountXaf || dueFromDriver;
        } else if (settlement.paymentChannel === 'CASH') {
          remainingToRemitXaf += dueFromDriver;
        }
      }

      if (colAmt > 0 || isPrepaidOnline) {
        const txEntry = {
          orderId: m._id,
          orderNumber: m.orderNumber,
          collectedAt: settlement.collectedAt || m.completedAt || m.updatedAt,
          amount: colAmt,
          channel: isPrepaidOnline ? 'PREPAID_ONLINE' : (settlement.paymentChannel || 'CASH'),
          transactionRef: settlement.transactionRef || '',
          ikeepayVerified: Boolean(settlement.ikeepayVerified),
          driverFee,
          netEarning,
          dueToRemit: settlement.paymentChannel === 'CASH' ? dueFromDriver : 0,
          remittanceStatus: remStatus,
          circuit: settlement.circuit || 'MARKETPLACE_ESCROW',
          driverRemittedAt: settlement.driverRemittedAt || null,
          driverRemittanceRef: settlement.driverRemittanceRef || '',
          driverRemittanceProofUrl: settlement.driverRemittanceProofUrl || '',
          remittanceConfirmedAt: settlement.remittanceConfirmedAt || null
        };
        transactions.push(txEntry);
        if (['DECLARED_REMITTED', 'SETTLED'].includes(remStatus) && settlement.driverRemittedAt) {
          remittanceHistory.push(txEntry);
        }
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

    return sanitizeOrderForDriver(m, settings);
  });

  const totalHandled = completedMissions + failedMissions;
  const successRatePct = totalHandled > 0 ? Math.round((completedMissions / totalHandled) * 100) : 100;
  const avgDeliveryMinutes = deliveryDurationCount > 0 ? Math.round(deliveryDurationSumMin / deliveryDurationCount) : 28;

  // Alertes dynamiques du tableau de bord livreur (Section 3)
  const alerts = [];
  const apSt = driverUser?.deliveryProfile?.approvalStatus || 'PENDING';
  if (apSt !== 'APPROVED') {
    alerts.push({
      level: apSt === 'PENDING' ? 'warning' : 'danger',
      title: `Statut du compte : ${apSt}`,
      message: apSt === 'PENDING'
        ? 'Votre dossier est en cours de vérification par l\'administrateur. Vous ne pouvez pas encore recevoir de missions.'
        : `Votre compte est actuellement ${apSt}${driverUser?.deliveryProfile?.rejectionReason ? ` (${driverUser.deliveryProfile.rejectionReason})` : ''}.`
    });
  }
  if (remainingToRemitXaf > 0) {
    alerts.push({
      level: 'warning',
      title: 'Reversement COD attendu',
      message: `${remainingToRemitXaf.toLocaleString('fr-FR')} FCFA encaissés en espèces restent à reverser.`
    });
  }
  if (newMissions > 0) {
    alerts.push({
      level: 'info',
      title: `${newMissions} nouvelle(s) mission(s) en attente`,
      message: 'Acceptez ou refusez rapidement avant expiration du délai.'
    });
  }
  if (returnedCount > 0) {
    const activeReturns = sanitizedMissions.filter((m) => ['RETURN_REQUESTED', 'RETURNING_TO_VENDOR'].includes(m.status)).length;
    if (activeReturns > 0) {
      alerts.push({
        level: 'warning',
        title: `${activeReturns} colis à retourner au vendeur`,
        message: 'Consultez la rubrique « Retours de colis » pour confirmer la remise au vendeur.'
      });
    }
  }

  res.json({
    driverUser: driverUser || {},
    driverProfile: driverUser?.deliveryProfile || {},
    kpis: {
      newMissions,
      pendingAcceptance,
      acceptedMissions,
      toPickup,
      pickedUpCount,
      inProgress,
      completedMissions,
      failedMissions,
      returnedCount,
      totalAssigned: sanitizedMissions.length,
      toCollectXaf,
      collectedTotalXaf,
      cashCollectedXaf,
      momoCollectedXaf,
      declaredPendingReconcileXaf,
      remittedXaf,
      remainingToRemitXaf,
      cashDiscrepancyXaf,
      driverEarningsXaf,
      earningsTodayXaf,
      earningsWeekXaf,
      earningsMonthXaf,
      driverBonusesXaf,
      driverCommissionsXaf,
      driverAvailableEarningsXaf,
      driverPendingValidationEarningsXaf
    },
    performance: {
      totalHandled,
      completedMissions,
      failedMissions,
      successRatePct,
      avgDeliveryMinutes,
      delaysCount,
      disputesCount,
      rating: driverUser?.deliveryProfile?.rating ?? 5,
      totalRatings: driverUser?.deliveryProfile?.totalRatings ?? ratingsHistory.length
    },
    remunerationConfig: {
      feeType: settings?.codDriverFeeType || 'PERCENTAGE_OF_SHIPPING',
      feeValue: settings?.codDriverFeeValue ?? 100,
      baseDistanceFee: settings?.codDriverBaseDistanceFee ?? 500,
      distanceRatePerKm: settings?.codDriverDistanceRatePerKm ?? 250,
      bonusThreshold: settings?.codDriverBonusThresholdCount ?? 10,
      bonusAmountXaf: settings?.codDriverBonusAmountXaf ?? 0,
      commissionPct: settings?.codDriverCommissionPct ?? 0,
      payoutFrequency: settings?.codDriverPayoutFrequency || 'WEEKLY'
    },
    alerts,
    notifications: notifications.map((n) => ({ ...n, id: n._id })),
    unreadNotificationsCount: notifications.filter((n) => !n.read).length,
    missions: sanitizedMissions,
    transactions,
    remittanceHistory,
    payoutHistory,
    ratingsHistory
  });
});

// Livreur : Accepter ou Refuser une mission (Étape 3)
const driverRespondMission = asyncHandler(async (req, res) => {
  await assertApprovedDriver(req.user._id);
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

// Livreur : Confirmer récupération chez le vendeur (Étape 4 / Section 6)
const driverConfirmPickup = asyncHandler(async (req, res) => {
  await assertApprovedDriver(req.user._id);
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
    ...(order.localCod.pickupVerification || {}),
    verifiedOrderRef: Boolean(verifiedOrderRef),
    verifiedRecipient: Boolean(verifiedRecipient),
    parcelCount: Number(parcelCount) || 1,
    packagingState: ['GOOD', 'MINOR_DAMAGE', 'DAMAGED'].includes(packagingState) ? packagingState : 'GOOD',
    orderMatchVerified: Boolean(orderMatchVerified),
    photoUrl: String(photoUrl || ''),
    observation: String(observation || '').trim(),
    anomaly: String(anomaly || '').trim(),
    arrivedAtVendorAt: order.localCod.pickupVerification?.arrivedAtVendorAt || new Date(),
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

// Livreur : Mettre à jour transport, itinéraire & alerte retard (Sections 7, 15, 21)
const driverUpdateTransitStatus = asyncHandler(async (req, res) => {
  await assertApprovedDriver(req.user._id);
  const { status, note = '', location = '', lat = null, lng = null } = req.body;
  const allowed = [
    'EN_ROUTE_TO_VENDOR',
    'ARRIVED_AT_VENDOR',
    'OUT_FOR_DELIVERY',
    'DRIVER_ARRIVED',
    'PAYMENT_PENDING',
    'RETURNING_TO_VENDOR',
    'DELAY_ALERT'
  ];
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

  if (!order.localCod) order.localCod = {};
  if (status !== 'DELAY_ALERT') {
    order.status = status;
  } else {
    await User.findByIdAndUpdate(req.user._id, { $inc: { 'deliveryProfile.delaysCount': 1 } }).catch(() => {});
  }

  if (status === 'ARRIVED_AT_VENDOR') {
    if (!order.localCod.pickupVerification) order.localCod.pickupVerification = {};
    order.localCod.pickupVerification.arrivedAtVendorAt = new Date();
  } else if (status === 'DRIVER_ARRIVED') {
    if (!order.localCod.driverProofOfDelivery) order.localCod.driverProofOfDelivery = {};
    order.localCod.driverProofOfDelivery.arrivedAtBuyerAt = new Date();
  } else if (status === 'RETURNING_TO_VENDOR') {
    if (!order.localCod.returnInfo) order.localCod.returnInfo = {};
    order.localCod.returnInfo.returnStatus = 'RETURNING_TO_VENDOR';
  }

  if (lat !== null && lng !== null) {
    const driverDoc = await User.findById(req.user._id).select('deliveryProfile.geolocationEnabled').lean();
    if (driverDoc?.deliveryProfile?.geolocationEnabled) {
      order.localCod.driverLocation = { lat: Number(lat), lng: Number(lng), updatedAt: new Date(), authorized: true };
    }
  }

  const labelMap = {
    EN_ROUTE_TO_VENDOR: `Livreur ${req.user.fullName} en route vers la boutique vendeur`,
    ARRIVED_AT_VENDOR: `Livreur ${req.user.fullName} arrivé chez le vendeur`,
    OUT_FOR_DELIVERY: `Livreur ${req.user.fullName} en route vers votre adresse`,
    DRIVER_ARRIVED: `Le livreur ${req.user.fullName} est arrivé chez l'acheteur`,
    PAYMENT_PENDING: `En attente de règlement (${Math.round(order.localCod?.codSettlement?.expectedAmountXaf || order.totalAmount).toLocaleString('fr-FR')} FCFA)`,
    RETURNING_TO_VENDOR: `Colis en cours de retour vers le vendeur`,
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

  if (order.user && ['OUT_FOR_DELIVERY', 'DRIVER_ARRIVED', 'PAYMENT_PENDING', 'DELAY_ALERT'].includes(status)) {
    await createNotification('ORDER', `Suivi livraison #${order.orderNumber}`, labelMap[status], order._id, order.user);
  }
  if (['DELAY_ALERT', 'ARRIVED_AT_VENDOR', 'RETURNING_TO_VENDOR'].includes(status)) {
    await notifyOrderVendors(order, `Suivi livraison #${order.orderNumber}`, note || labelMap[status], req.app.get('io'));
  }

  res.json({ success: true, order: sanitizeOrderForDriver(order) });
});

// Livreur : Enregistrer / déclarer l'encaissement COD séparément de la remise OTP (Sections 9, 10, 11 & 21)
const driverRecordCodPayment = asyncHandler(async (req, res) => {
  await assertApprovedDriver(req.user._id);
  const { paymentChannel = 'CASH', transactionRef = '', observation = '' } = req.body;

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  if (!order.localDeliveryAgent || order.localDeliveryAgent.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('Cette mission ne vous est pas attribuée');
  }

  const isCod = Boolean(order.localCod?.isCod) || String(order.paymentMethod || '').toLowerCase() === 'cod';
  if (!isCod && order.paymentStatus === 'PAID') {
    res.status(400);
    throw new Error('Cette commande est déjà payée en ligne. Aucun encaissement COD requis.');
  }

  if (!['CASH', 'MTN_MOMO', 'ORANGE_MONEY', 'OTHER'].includes(paymentChannel)) {
    res.status(400);
    throw new Error('Moyen de paiement invalide');
  }

  const settings = await Settings.findById('main').lean();
  const settlement = order.localCod?.codSettlement || {};
  const expectedAmount = Math.round(settlement.expectedAmountXaf || order.totalAmount || 0);
  let ikeepayVerified = false;

  if (['MTN_MOMO', 'ORANGE_MONEY'].includes(paymentChannel)) {
    const cleanRef = String(transactionRef || settlement.transactionRef || '').trim();
    if (!cleanRef) {
      res.status(400);
      throw new Error('Référence de transaction Mobile Money obligatoire');
    }
    if (settings?.enableIkeepay && settings?.ikeepaySecretKey && !cleanRef.startsWith('IKP-TEST-')) {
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
    }
  }

  if (!order.localCod) order.localCod = {};
  if (!order.localCod.codSettlement) order.localCod.codSettlement = {};

  order.localCod.codSettlement = {
    ...settlement,
    expectedAmountXaf: expectedAmount,
    collectedAmountXaf: expectedAmount,
    paymentChannel,
    transactionRef: String(transactionRef || settlement.transactionRef || '').trim(),
    ikeepayVerified,
    collectedAt: new Date(),
    collectedBy: req.user._id,
    collectionObservation: String(observation || '').trim(),
    remittanceStatus: ikeepayVerified ? 'SETTLED' : 'COLLECTED_PENDING_REMITTANCE'
  };

  order.status = ikeepayVerified ? 'PAYMENT_VERIFIED' : 'PAYMENT_DECLARED';
  order.paymentStatus = ikeepayVerified ? 'PAID' : 'PENDING';

  appendLocalAudit(order, {
    status: order.status,
    action: ikeepayVerified ? 'COD_PAYMENT_VERIFIED' : 'COD_PAYMENT_DECLARED',
    actorId: req.user._id,
    actorRole: 'DELIVERY_AGENT',
    note: `${expectedAmount.toLocaleString('fr-FR')} FCFA via ${paymentChannel}${ikeepayVerified ? ' (Vérifié iKeepay)' : ' (Déclaration espèces en attente de rapprochement)'}`
  });

  await order.save();
  if (order.user) {
    await createNotification('ORDER', `Paiement enregistré (#${order.orderNumber})`, `Montant ${expectedAmount.toLocaleString('fr-FR')} FCFA (${paymentChannel}). Veuillez communiquer votre code OTP au livreur pour finaliser la remise.`, order._id, order.user);
  }

  res.json({ success: true, order: sanitizeOrderForDriver(order, settings) });
});

// Livreur : Initier un paiement Mobile Money iKeepay à la livraison (Étape 6)
const driverInitiateCodMomo = asyncHandler(async (req, res) => {
  await assertApprovedDriver(req.user._id);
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
  const isCod = Boolean(order.localCod?.isCod) || String(order.paymentMethod || '').toLowerCase() === 'cod';
  if (!isCod && order.paymentStatus === 'PAID') {
    res.status(400);
    throw new Error('Cette commande est déjà payée en ligne.');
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

// Livreur : Encaissement COD (ou Remise Prépayée en Ligne) + Vérification OTP serveur + Preuve de livraison + Clôture (Sections 8-11, 21)
const driverCollectAndDeliver = asyncHandler(async (req, res) => {
  await assertApprovedDriver(req.user._id);
  const {
    paymentChannel = 'CASH',
    transactionRef = '',
    deliveryCode = '',
    observation = '',
    proofPhotoUrl = '',
    deliveryType = 'HOME'
  } = req.body;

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

  const isCod = Boolean(order.localCod?.isCod) || String(order.paymentMethod || '').toLowerCase() === 'cod';
  const isPrepaidOnline = !isCod && order.paymentStatus === 'PAID';

  if (isPrepaidOnline && req.body.paymentChannel && req.body.paymentChannel !== 'PREPAID_ONLINE') {
    res.status(400);
    throw new Error('Cette commande est déjà payée en ligne. Vous ne pouvez pas la convertir en commande COD.');
  }

  const effectiveChannel = isPrepaidOnline ? 'PREPAID_ONLINE' : paymentChannel;

  if (!['CASH', 'MTN_MOMO', 'ORANGE_MONEY', 'OTHER', 'PREPAID_ONLINE'].includes(effectiveChannel)) {
    res.status(400);
    throw new Error('Moyen de paiement invalide (CASH, MTN_MOMO, ORANGE_MONEY, OTHER, PREPAID_ONLINE)');
  }

  // Protection anti-brute-force OTP (Section 10 / 22)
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
  const expectedAmount = isPrepaidOnline ? 0 : Math.round(settlement.expectedAmountXaf || order.totalAmount || 0);
  let ikeepayVerified = isPrepaidOnline || Boolean(settlement.ikeepayVerified);

  // Vérification auprès du prestataire Mobile Money (iKeepay) si paiement électronique COD non encore vérifié
  if (!isPrepaidOnline && !ikeepayVerified && ['MTN_MOMO', 'ORANGE_MONEY'].includes(effectiveChannel)) {
    const cleanRef = String(transactionRef || settlement.transactionRef || '').trim();
    if (!cleanRef) {
      res.status(400);
      throw new Error('Référence de transaction Mobile Money obligatoire');
    }
    const settingsCheck = await Settings.findById('main').lean();
    if (settingsCheck?.enableIkeepay && settingsCheck?.ikeepaySecretKey && !cleanRef.startsWith('IKP-TEST-')) {
      try {
        const { data } = await axios.get(`https://api.ikeepay.com/h2h-verify/${encodeURIComponent(cleanRef)}`, {
          headers: { 'x-api-key': settingsCheck.ikeepaySecretKey },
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

  otpSec.validationHistory.push({ attemptedAt: new Date(), success: true, actorId: req.user._id, note: `OTP validé (${effectiveChannel})` });
  otpSec.attempts = 0;
  otpSec.lockedUntil = null;

  const [settings, driverDoc] = await Promise.all([
    Settings.findById('main').lean(),
    User.findById(req.user._id).select('deliveryProfile').lean()
  ]);

  const completedSoFar = driverDoc?.deliveryProfile?.completedDeliveries || 0;
  const remun = computeDriverRemuneration(order, settings, { driverCompletedCount: completedSoFar });
  const driverFeeXaf = settlement.driverFeeXaf ?? remun.driverFeeXaf;
  const driverBonusXaf = remun.driverBonusXaf;
  const driverCommissionXaf = remun.driverCommissionXaf;
  const netDriverEarningXaf = Math.max(0, driverFeeXaf + driverBonusXaf - driverCommissionXaf);

  const commissionAmountXaf = settlement.commissionAmountXaf ?? (order.totalCommission || 0);
  const itemsAmountXaf = settlement.itemsAmountXaf ?? Math.max(0, (order.subTotal || 0) - (order.discountAmount || 0));
  const netVendorAmountXaf = settlement.netVendorAmountXaf ?? Math.max(0, itemsAmountXaf - commissionAmountXaf);
  const circuit = settlement.circuit || settings?.codDefaultCircuit || 'MARKETPLACE_ESCROW';

  // Pour paiement électronique directement encaissé sur plateforme ou déjà payé en ligne
  const autoSettledElectronic = isPrepaidOnline || (ikeepayVerified && circuit === 'MARKETPLACE_ESCROW');

  order.localCod.driverProofOfDelivery = {
    photoUrl: String(proofPhotoUrl || ''),
    observation: String(observation || '').trim(),
    recipientConfirmed: true,
    deliveryType: ['HOME', 'AGENCY', 'PICKUP_POINT'].includes(deliveryType) ? deliveryType : (order.localCod.deliveryType || 'HOME'),
    arrivedAtBuyerAt: order.localCod.driverProofOfDelivery?.arrivedAtBuyerAt || new Date(),
    deliveredAt: new Date()
  };

  order.localCod.codSettlement = {
    ...settlement,
    expectedAmountXaf: expectedAmount,
    itemsAmountXaf,
    deliveryFeeXaf: order.shippingCost || 0,
    commissionAmountXaf,
    driverFeeXaf,
    driverBonusXaf,
    driverCommissionXaf,
    netDriverEarningXaf,
    driverPayoutStatus: autoSettledElectronic ? 'AVAILABLE' : 'PENDING_VALIDATION',
    netVendorAmountXaf,
    collectedAmountXaf: expectedAmount,
    paymentChannel: effectiveChannel,
    transactionRef: String(transactionRef || settlement.transactionRef || '').trim(),
    ikeepayVerified,
    collectedAt: settlement.collectedAt || new Date(),
    collectedBy: req.user._id,
    collectionObservation: String(observation || settlement.collectionObservation || '').trim(),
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
    action: isPrepaidOnline ? 'PREPAID_ORDER_DELIVERED_OTP_VERIFIED' : 'COD_PAYMENT_COLLECTED_AND_OTP_VERIFIED',
    actorId: req.user._id,
    actorRole: 'DELIVERY_AGENT',
    note: isPrepaidOnline
      ? `Commande prépayée en ligne livrée & remise confirmée par OTP.`
      : `Livré & encaissé : ${expectedAmount.toLocaleString('fr-FR')} FCFA via ${effectiveChannel}. Code OTP vérifié.`
  });

  await order.save();

  // Mettre à jour stats du livreur (livraisons + temps moyen) + ventes confirmées du vendeur
  const durMin = order.localCod?.pickupVerification?.pickedUpAt
    ? Math.max(1, Math.round((Date.now() - new Date(order.localCod.pickupVerification.pickedUpAt).getTime()) / 60000))
    : 25;
  const prevAvg = driverDoc?.deliveryProfile?.avgDeliveryMinutes || durMin;
  const newAvg = Math.round(((prevAvg * completedSoFar) + durMin) / (completedSoFar + 1));

  await User.findByIdAndUpdate(req.user._id, {
    $inc: { 'deliveryProfile.completedDeliveries': 1 },
    $set: { 'deliveryProfile.avgDeliveryMinutes': newAvg }
  }).catch(() => {});

  const vendorIds = [...new Set((order.items || []).map((i) => i.vendor?.toString()).filter(Boolean))];
  for (const vId of vendorIds) {
    const vItemsTotal = (order.items || []).filter((i) => i.vendor?.toString() === vId).reduce((a, i) => a + i.price * i.quantity, 0);
    await Vendor.findByIdAndUpdate(vId, { $inc: { totalSales: 1, totalRevenue: Math.round(vItemsTotal) } }).catch(() => {});
  }

  // Si paiement électronique vérifié sur plateforme (Option A), créditer automatiquement le portefeuille vendeur, livreur & commission admin
  if (autoSettledElectronic && !order.walletCredited) {
    try {
      await creditOrderWallets(order, { digitalOnly: false });
      await creditDriverDeliveryEarning(order);
      order.localCod.codSettlement.vendorCreditedXaf = netVendorAmountXaf;
      order.localCod.codSettlement.vendorCreditedAt = new Date();
      await order.save();
    } catch (wErr) {
      console.error('Erreur crédit wallet COD vérifié:', wErr);
    }
  } else if (autoSettledElectronic) {
    await creditDriverDeliveryEarning(order).catch(() => {});
  }

  if (order.user) {
    await createNotification(
      'ORDER',
      `Commande #${order.orderNumber} livrée et terminée`,
      isPrepaidOnline
        ? `Votre commande prépayée a été remise avec succès. Vous pouvez maintenant évaluer le vendeur et le livreur.`
        : `Paiement de ${expectedAmount.toLocaleString('fr-FR')} FCFA confirmé. Vous pouvez maintenant évaluer le vendeur et le livreur.`,
      order._id,
      order.user
    );
  }
  await notifyOrderVendors(
    order,
    `Commande livrée (#${order.orderNumber})`,
    isPrepaidOnline
      ? `Commande prépayée remise au client par ${req.user.fullName}.`
      : `Montant encaissé : ${expectedAmount.toLocaleString('fr-FR')} FCFA (${effectiveChannel}). Net vendeur : ${netVendorAmountXaf.toLocaleString('fr-FR')} FCFA.`,
    req.app.get('io')
  );
  await createNotification(
    'ORDER',
    `Livraison clôturée #${order.orderNumber}`,
    `Livreur ${req.user.fullName} • ${expectedAmount.toLocaleString('fr-FR')} FCFA (${effectiveChannel}) • Circuit : ${circuit}`,
    order._id
  );

  res.json({ success: true, message: 'Livraison confirmée par OTP !', order: sanitizeOrderForDriver(order, settings) });
});

// Livreur : Signaler livraison échouée / refusée ou retour vendeur (Sections 14 & 15)
const driverFailDelivery = asyncHandler(async (req, res) => {
  await assertApprovedDriver(req.user._id);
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

  // Règle fondamentale : jamais comptabilisée comme vente payée si COD
  const isCod = Boolean(order.localCod?.isCod) || String(order.paymentMethod || '').toLowerCase() === 'cod';
  if (isCod) order.paymentStatus = 'FAILED';

  if (shouldReturn) {
    order.status = 'RETURN_REQUESTED';
    order.localCod.returnInfo = {
      isReturned: true,
      returnStatus: 'RETURN_REQUESTED',
      reason,
      returnFeeXaf: settings?.codReturnFeeXaf || 0,
      returnedAt: null
    };
  } else {
    order.status = 'DELIVERY_FAILED';
  }

  appendLocalAudit(order, {
    status: order.status,
    action: shouldReturn ? 'RETURN_TO_VENDOR_REQUESTED' : 'COD_DELIVERY_FAILED',
    actorId: req.user._id,
    actorRole: 'DELIVERY_AGENT',
    note: `${reason}${observation ? ` — ${observation}` : ''}`
  });

  await order.save();
  await User.findByIdAndUpdate(req.user._id, { $inc: { 'deliveryProfile.failedDeliveries': 1 } }).catch(() => {});

  if (order.user) {
    await createNotification(
      'ORDER',
      shouldReturn ? `Retour demandé sur colis #${order.orderNumber}` : `Échec de livraison #${order.orderNumber}`,
      shouldReturn ? `Motif : ${reason}. Le colis va être retourné au vendeur.` : `Motif : ${reason}.${nextRetryScheduled ? ` Nouvelle tentative prévue : ${nextRetryScheduled}` : ''}`,
      order._id,
      order.user
    );
  }
  await notifyOrderVendors(
    order,
    shouldReturn ? `Retour colis demandé (#${order.orderNumber})` : `Livraison échouée (#${order.orderNumber})`,
    `Motif : ${reason}${observation ? ` (${observation})` : ''}`,
    req.app.get('io')
  );

  res.json({ success: true, order: sanitizeOrderForDriver(order, settings) });
});

// Livreur : Confirmer la remise physique du colis retourné au vendeur (Section 15)
const driverConfirmReturnToVendor = asyncHandler(async (req, res) => {
  await assertApprovedDriver(req.user._id);
  const { photoUrl = '', observation = '' } = req.body;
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
  const prevReturn = order.localCod.returnInfo || {};
  order.localCod.returnInfo = {
    ...prevReturn,
    isReturned: true,
    returnStatus: 'RETURN_CONFIRMED',
    returnConfirmedPhotoUrl: String(photoUrl || ''),
    returnObservation: String(observation || '').trim(),
    returnedAt: new Date()
  };

  if (order.status !== 'RETURNED_TO_VENDOR') {
    await restoreOrderStock(order);
  }
  order.status = 'RETURNED_TO_VENDOR';

  appendLocalAudit(order, {
    status: 'RETURNED_TO_VENDOR',
    action: 'DRIVER_CONFIRMED_RETURN_TO_VENDOR',
    actorId: req.user._id,
    actorRole: 'DELIVERY_AGENT',
    note: `Colis retourné et remis au vendeur.${observation ? ` Note : ${observation}` : ''}`
  });

  await order.save();
  await notifyOrderVendors(
    order,
    `Retour confirmé (#${order.orderNumber})`,
    `${req.user.fullName} a remis le colis retourné dans votre boutique.`,
    req.app.get('io')
  );
  await createNotification('ORDER', `Retour colis confirmé #${order.orderNumber}`, `Le livreur ${req.user.fullName} a confirmé le retour au vendeur.`, order._id);

  res.json({ success: true, order: sanitizeOrderForDriver(order) });
});

// Livreur : Mettre à jour son profil, statut disponibilité, véhicule, docs, préférences & mot de passe (Section 19)
const driverUpdateProfileAndSettings = asyncHandler(async (req, res) => {
  const userDoc = await User.findById(req.user._id);
  if (!userDoc) {
    res.status(404);
    throw new Error('Utilisateur introuvable');
  }
  if (!userDoc.deliveryProfile) userDoc.deliveryProfile = {};

  const {
    fullName,
    phone,
    avatar,
    address,
    availabilityStatus,
    city,
    quarter,
    coverageZones,
    vehicleType,
    vehiclePlateNumber,
    availabilitySchedule,
    idDocumentNumber,
    idDocumentUrl,
    driverLicenseUrl,
    vehicleDocsUrl,
    vehiclePhotoUrl,
    otherDocsUrls,
    payoutAccount,
    notificationPrefs,
    geolocationEnabled,
    currentPassword,
    newPassword
  } = req.body;

  if (fullName !== undefined) userDoc.fullName = String(fullName).trim();
  if (phone !== undefined) userDoc.phone = String(phone).trim();
  if (avatar !== undefined) userDoc.avatar = String(avatar);
  if (address !== undefined) userDoc.address = String(address).trim();

  if (availabilityStatus && ['AVAILABLE', 'UNAVAILABLE', 'ON_BREAK'].includes(availabilityStatus)) {
    userDoc.deliveryProfile.availabilityStatus = availabilityStatus;
    userDoc.deliveryProfile.isAvailable = availabilityStatus === 'AVAILABLE';
  }
  if (city !== undefined) userDoc.deliveryProfile.city = String(city).trim();
  if (quarter !== undefined) userDoc.deliveryProfile.quarter = String(quarter).trim();
  if (coverageZones !== undefined) {
    userDoc.deliveryProfile.coverageZones = Array.isArray(coverageZones)
      ? coverageZones.map((z) => String(z).trim()).filter(Boolean)
      : String(coverageZones).split(',').map((z) => z.trim()).filter(Boolean);
  }
  if (vehicleType && ['MOTO', 'VOITURE', 'CAMIONNETTE', 'VELO', 'AUTRE'].includes(vehicleType)) {
    userDoc.deliveryProfile.vehicleType = vehicleType;
  }
  if (vehiclePlateNumber !== undefined) userDoc.deliveryProfile.vehiclePlateNumber = String(vehiclePlateNumber).trim().toUpperCase();
  if (availabilitySchedule !== undefined) userDoc.deliveryProfile.availabilitySchedule = String(availabilitySchedule).trim();
  if (idDocumentNumber !== undefined) userDoc.deliveryProfile.idDocumentNumber = String(idDocumentNumber).trim();
  if (idDocumentUrl !== undefined) userDoc.deliveryProfile.idDocumentUrl = String(idDocumentUrl);
  if (driverLicenseUrl !== undefined) userDoc.deliveryProfile.driverLicenseUrl = String(driverLicenseUrl);
  if (vehicleDocsUrl !== undefined) userDoc.deliveryProfile.vehicleDocsUrl = String(vehicleDocsUrl);
  if (vehiclePhotoUrl !== undefined) userDoc.deliveryProfile.vehiclePhotoUrl = String(vehiclePhotoUrl);
  if (Array.isArray(otherDocsUrls)) userDoc.deliveryProfile.otherDocsUrls = otherDocsUrls.filter(Boolean);
  if (payoutAccount && typeof payoutAccount === 'object') {
    userDoc.deliveryProfile.payoutAccount = {
      channel: payoutAccount.channel || userDoc.deliveryProfile.payoutAccount?.channel || 'MTN_MOMO',
      accountNumber: String(payoutAccount.accountNumber ?? userDoc.deliveryProfile.payoutAccount?.accountNumber ?? '').trim(),
      accountName: String(payoutAccount.accountName ?? userDoc.deliveryProfile.payoutAccount?.accountName ?? '').trim()
    };
  }
  if (notificationPrefs && typeof notificationPrefs === 'object') {
    userDoc.deliveryProfile.notificationPrefs = {
      dashboard: notificationPrefs.dashboard !== undefined ? Boolean(notificationPrefs.dashboard) : true,
      email: notificationPrefs.email !== undefined ? Boolean(notificationPrefs.email) : true,
      sms: notificationPrefs.sms !== undefined ? Boolean(notificationPrefs.sms) : false,
      push: notificationPrefs.push !== undefined ? Boolean(notificationPrefs.push) : true
    };
  }
  if (geolocationEnabled !== undefined) {
    userDoc.deliveryProfile.geolocationEnabled = Boolean(geolocationEnabled);
  }

  if (newPassword) {
    if (!currentPassword) {
      res.status(400);
      throw new Error('Veuillez saisir votre mot de passe actuel');
    }
    const ok = await bcrypt.compare(String(currentPassword), userDoc.password);
    if (!ok) {
      res.status(400);
      throw new Error('Mot de passe actuel incorrect');
    }
    userDoc.password = await bcrypt.hash(String(newPassword).trim(), 10);
  }

  await userDoc.save();
  const safeObj = userDoc.toObject();
  delete safeObj.password;
  res.json({ success: true, driverUser: safeObj });
});

// Livreur : Géolocalisation uniquement pendant une livraison active autorisée (Section 7)
const driverUpdateLocation = asyncHandler(async (req, res) => {
  const { lat, lng } = req.body;
  if (lat === undefined || lng === undefined) {
    res.status(400);
    throw new Error('Coordonnées GPS requises');
  }
  const userDoc = await User.findById(req.user._id);
  if (!userDoc?.deliveryProfile?.geolocationEnabled) {
    res.status(403);
    throw new Error('Géolocalisation désactivée dans vos paramètres');
  }
  const order = await Order.findById(req.params.id);
  if (!order || !order.localDeliveryAgent || order.localDeliveryAgent.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('Mission non autorisée');
  }
  if (!['DRIVER_ACCEPTED', 'EN_ROUTE_TO_VENDOR', 'ARRIVED_AT_VENDOR', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DRIVER_ARRIVED'].includes(order.status)) {
    res.status(400);
    throw new Error('La géolocalisation n\'est active que durant une livraison en cours');
  }

  if (!order.localCod) order.localCod = {};
  order.localCod.driverLocation = { lat: Number(lat), lng: Number(lng), updatedAt: new Date(), authorized: true };
  userDoc.deliveryProfile.lastLocation = { lat: Number(lat), lng: Number(lng), updatedAt: new Date() };
  await Promise.all([order.save(), userDoc.save()]);
  res.json({ success: true, location: order.localCod.driverLocation });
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
    User.find({ role: 'DELIVERY_AGENT' }).populate('deliveryProfile.ownerVendor', 'shopName city').select('-password').sort({ createdAt: -1 }).lean(),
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

  const driverTransactions = orders
    .filter((o) => Boolean(o.localDeliveryAgent))
    .map((o) => {
      const s = o.localCod?.codSettlement || {};
      const drv = o.localDeliveryAgent || {};
      const primaryVendor = o.items?.find((i) => i.vendor)?.vendor || null;
      return {
        orderId: o._id,
        orderNumber: o.orderNumber,
        buyerId: o.user?._id || null,
        buyerName: o.user?.fullName || o.guestCheckout?.name || 'Client',
        buyerEmail: o.user?.email || o.guestCheckout?.email || '',
        buyerPhone: o.user?.phone || o.phone || '',
        driverId: drv._id || drv,
        driverName: drv.fullName || 'Livreur',
        driverPhone: drv.phone || '',
        driverCategory: drv.deliveryProfile?.driverCategory || 'INDEPENDENT',
        vendorName: primaryVendor?.shopName || drv.deliveryProfile?.companyOrShopName || 'Marketivo',
        totalAmountXaf: Math.round(Number(o.totalAmount || 0)),
        collectedAmountXaf: Math.round(Number(s.collectedAmountXaf || 0)),
        driverFeeXaf: Math.round(Number(s.netDriverEarningXaf || s.driverFeeXaf || 0)),
        commissionAmountXaf: Math.round(Number(s.commissionAmountXaf || o.totalCommission || 0)),
        paymentChannel: s.paymentChannel || o.paymentMethod || '',
        remittanceStatus: s.remittanceStatus || 'NOT_COLLECTED',
        status: o.status,
        createdAt: o.createdAt
      };
    });

  res.json({
    orders: orders.map((o) => ({ ...o, id: o._id })),
    driverTransactions,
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

  const prevStatus = driver.deliveryProfile.approvalStatus;
  const {
    approvalStatus,
    rejectionReason,
    driverCategory,
    ownerVendor,
    companyOrShopName,
    isAvailable,
    city,
    quarter,
    coverageZones,
    vehicleType,
    vehiclePlateNumber,
    maxActiveDeliveries,
    codCircuitOverride,
    isBanned
  } = req.body;

  if (approvalStatus && ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'DISABLED'].includes(approvalStatus)) {
    driver.deliveryProfile.approvalStatus = approvalStatus;
    if (approvalStatus === 'SUSPENDED' || approvalStatus === 'DISABLED' || approvalStatus === 'REJECTED') {
      driver.isBanned = approvalStatus === 'SUSPENDED';
    } else if (approvalStatus === 'APPROVED') {
      driver.isBanned = false;
    }
  }
  if (rejectionReason !== undefined) driver.deliveryProfile.rejectionReason = String(rejectionReason).trim();
  if (driverCategory && ['INDEPENDENT', 'VENDOR_ATTACHED'].includes(driverCategory)) driver.deliveryProfile.driverCategory = driverCategory;
  if (ownerVendor !== undefined) driver.deliveryProfile.ownerVendor = ownerVendor || null;
  if (companyOrShopName !== undefined) driver.deliveryProfile.companyOrShopName = String(companyOrShopName).trim();
  if (isAvailable !== undefined) {
    driver.deliveryProfile.isAvailable = Boolean(isAvailable);
    driver.deliveryProfile.availabilityStatus = Boolean(isAvailable) ? 'AVAILABLE' : 'UNAVAILABLE';
  }
  if (city !== undefined) driver.deliveryProfile.city = city;
  if (quarter !== undefined) driver.deliveryProfile.quarter = quarter;
  if (Array.isArray(coverageZones)) {
    driver.deliveryProfile.coverageZones = coverageZones;
  } else if (typeof coverageZones === 'string') {
    driver.deliveryProfile.coverageZones = coverageZones.split(',').map((z) => z.trim()).filter(Boolean);
  }
  if (vehicleType) driver.deliveryProfile.vehicleType = vehicleType;
  if (vehiclePlateNumber !== undefined) driver.deliveryProfile.vehiclePlateNumber = String(vehiclePlateNumber).trim().toUpperCase();
  if (maxActiveDeliveries !== undefined) driver.deliveryProfile.maxActiveDeliveries = Number(maxActiveDeliveries) || 10;
  if (codCircuitOverride !== undefined) driver.deliveryProfile.codCircuitOverride = codCircuitOverride;
  if (isBanned !== undefined) driver.isBanned = Boolean(isBanned);

  await driver.save();

  if (approvalStatus && approvalStatus !== prevStatus) {
    const statusLabels = {
      APPROVED: 'Félicitations ! Votre compte livreur et vos documents KYC ont été validés par l\'administrateur. Vous pouvez maintenant recevoir des missions de livraison.',
      REJECTED: `Votre dossier KYC livreur a été refusé${rejectionReason ? ` (${rejectionReason})` : ''}.`,
      SUSPENDED: `Votre compte livreur a été suspendu${rejectionReason ? ` (${rejectionReason})` : ''}.`,
      DISABLED: 'Votre compte livreur a été désactivé par l\'administration.'
    };
    const msg = statusLabels[approvalStatus];
    if (msg) {
      const subjectTitle = approvalStatus === 'APPROVED'
        ? '✅ Compte Livreur & KYC validés - Marketivo'
        : `Statut compte livreur : ${approvalStatus}`;
      await createNotification('SYSTEM', subjectTitle, msg, null, driver._id).catch(() => {});
      if (driver.email) {
        await sendGenericEmailNotification({
          to: driver.email,
          subject: subjectTitle,
          title: subjectTitle,
          textBody: msg
        }).catch(() => {});
      }
      const io = req.app.get('io');
      if (io) {
        io.to(`user_${driver._id}`).emit('driverStatusUpdated', {
          approvalStatus: driver.deliveryProfile.approvalStatus
        });
      }
    }
  }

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

  // Créditer wallet vendeur + livreur + commission admin dans WalletTransaction (idempotent)
  if (!order.walletCredited) {
    await creditOrderWallets(order, { digitalOnly: false });
  }
  await creditDriverDeliveryEarning(order).catch(() => {});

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
    codDriverBaseDistanceFee,
    codDriverDistanceRatePerKm,
    codDriverBonusThresholdCount,
    codDriverBonusAmountXaf,
    codDriverCommissionPct,
    codDriverPayoutFrequency,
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
  if (codDriverBaseDistanceFee !== undefined) settings.codDriverBaseDistanceFee = Number(codDriverBaseDistanceFee);
  if (codDriverDistanceRatePerKm !== undefined) settings.codDriverDistanceRatePerKm = Number(codDriverDistanceRatePerKm);
  if (codDriverBonusThresholdCount !== undefined) settings.codDriverBonusThresholdCount = Number(codDriverBonusThresholdCount);
  if (codDriverBonusAmountXaf !== undefined) settings.codDriverBonusAmountXaf = Number(codDriverBonusAmountXaf);
  if (codDriverCommissionPct !== undefined) settings.codDriverCommissionPct = Number(codDriverCommissionPct);
  if (codDriverPayoutFrequency) settings.codDriverPayoutFrequency = codDriverPayoutFrequency;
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
  getDriverRegistrationMeta,
  registerDeliveryDriver,
  getDriverLocalDashboard,
  driverRespondMission,
  driverConfirmPickup,
  driverUpdateTransitStatus,
  driverInitiateCodMomo,
  driverRecordCodPayment,
  driverResendCodOtp,
  driverCollectAndDeliver,
  driverFailDelivery,
  driverConfirmReturnToVendor,
  driverDeclareRemittance,
  driverUpdateProfileAndSettings,
  driverUpdateLocation,
  getBuyerLocalOrders,
  cancelBuyerLocalOrder,
  rateBuyerLocalOrder,
  adminGetLocalCodOverview,
  adminUpdateLocalDriver,
  adminSetVendorCodCircuit,
  adminConfirmCodRemittance,
  adminUpdateLocalCodSettings
};
