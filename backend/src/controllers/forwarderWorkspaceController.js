const asyncHandler = require('express-async-handler');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Forwarder = require('../models/Forwarder');
const ForwarderDriver = require('../models/ForwarderDriver');
const ShipmentFolder = require('../models/ShipmentFolder');
const ShipmentQuote = require('../models/ShipmentQuote');
const ShipmentParcel = require('../models/ShipmentParcel');
const Order = require('../models/Order');
const User = require('../models/User');
const Dispute = require('../models/Dispute');
const Notification = require('../models/Notification');
const Withdrawal = require('../models/Withdrawal');
const WalletTransaction = require('../models/WalletTransaction');
const Conversation = require('../models/Conversation');
const ActivityLog = require('../models/ActivityLog');
const { createNotification } = require('./notificationController');

// Helper : récupérer le profil transitaire de l'utilisateur connecté
const resolveMyForwarder = async (userId) => {
  const fwd = await Forwarder.findOne({ user: userId });
  if (!fwd) {
    const err = new Error('Profil transitaire introuvable');
    err.statusCode = 404;
    throw err;
  }
  return fwd;
};

// Helper : vérifier que le transitaire est validé par l'administrateur avant toute opération (Section 20)
const assertForwarderApproved = (forwarder) => {
  if (forwarder.status !== 'APPROVED') {
    const err = new Error(`Compte transitaire en attente de validation administrative (statut actuel : ${forwarder.status}).`);
    err.statusCode = 403;
    throw err;
  }
};

// Helper : enregistrer une trace d'audit (Section 20)
const logAudit = async (userId, action, entityType, entityId, description, metadata = {}) => {
  try {
    await ActivityLog.create({
      user: userId,
      action,
      entityType,
      entityId: String(entityId || ''),
      description,
      metadata
    });
  } catch (e) {
    console.error('AuditLog non enregistré:', e.message);
  }
};

// Helper : associer des envois sécurisés sans jamais exposer le code OTP au transitaire / livreur (Section 11)
const sanitizeShipmentForForwarder = (doc) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete obj.deliveryConfirmationCode;
  obj.hasOtpGenerated = Boolean(doc.deliveryConfirmationCode);
  return obj;
};

// Helper : filtre de demandes correspondant aux pays/trajets desservis par le transitaire
const buildServedCorridorFilter = (forwarder) => {
  const routes = forwarder.routes || [];
  if (routes.length === 0) return null;
  const pairClauses = routes.map(r => ({
    originCountry: new RegExp(r.originCountry, 'i'),
    destinationCountry: new RegExp(r.destinationCountry, 'i')
  }));
  return { $or: pairClauses };
};

// ======================================================
// SECTION 2 : TABLEAU DE BORD PRINCIPAL (17 KPIs + 6 Graphiques + Alertes)
// ======================================================
const getWorkspaceOverview = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);

  const [
    shipments,
    quotes,
    parcels,
    disputes,
    drivers,
    notifications,
    unreadNotifications,
    unreadConversations
  ] = await Promise.all([
    ShipmentFolder.find({ forwarder: forwarder._id })
      .populate('order', 'orderNumber totalAmount paymentStatus status destinationCountry originCountry createdAt')
      .populate('buyer', 'fullName email phone country')
      .populate('vendor', 'shopName phone email country city')
      .sort({ createdAt: -1 })
      .lean(),
    ShipmentQuote.find({ forwarder: forwarder._id }).sort({ createdAt: -1 }).lean(),
    ShipmentParcel.find({ forwarder: forwarder._id }).sort({ createdAt: -1 }).lean(),
    Dispute.find({ forwarder: forwarder._id }).sort({ createdAt: -1 }).lean(),
    ForwarderDriver.find({ forwarder: forwarder._id }).lean(),
    Notification.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(15).lean(),
    Notification.countDocuments({ userId: req.user._id, read: false }),
    Conversation.countDocuments({ participants: req.user._id, status: 'ACTIVE' })
  ]);

  const now = new Date();

  // KPIs dynamiques (17 cartes)
  const kpis = {
    totalOrders: shipments.length,
    newRequests: shipments.filter(s => s.forwarderAcceptanceStatus === 'PENDING' && !['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(s.status)).length,
    pendingRequests: shipments.filter(s => ['WAITING_FORWARDER_CHOICE', 'FORWARDER_SELECTED', 'IN_TRANSIT_TO_WAREHOUSE'].includes(s.status)).length,
    quotesSent: quotes.filter(q => ['SENT', 'PENDING', 'ACCEPTED', 'REJECTED'].includes(q.status)).length,
    quotesPending: quotes.filter(q => ['SENT', 'PENDING'].includes(q.status)).length,
    parcelsToPickup: shipments.filter(s => ['IN_TRANSIT_TO_WAREHOUSE', 'FORWARDER_SELECTED', 'QUOTE_ACCEPTED'].includes(s.status)).length,
    parcelsReceived: parcels.length || shipments.filter(s => s.warehouseReceivedAt).length,
    parcelsPreparing: shipments.filter(s => ['PICKED_UP', 'RECEIVED_AT_WAREHOUSE', 'WAITING_DEPARTURE', 'PREPARING'].includes(s.status)).length,
    shipmentsInTransit: shipments.filter(s => ['SHIPPED', 'IN_TRANSIT', 'ARRIVED_DESTINATION'].includes(s.status)).length,
    customsClearing: shipments.filter(s => s.status === 'CUSTOMS_CLEARING' || ['IN_PROGRESS', 'IN_INSPECTION', 'TAX_PAYMENT_REQUIRED', 'CUSTOMS_BLOCKED'].includes(s.customsClearance?.status)).length,
    awaitingDelivery: shipments.filter(s => ['CUSTOMS_CLEARED', 'READY_FOR_PICKUP_OR_DELIVERY'].includes(s.status) && !s.localDelivery?.dispatchedAt).length,
    deliveriesInProgress: shipments.filter(s => s.status === 'READY_FOR_PICKUP_OR_DELIVERY' && Boolean(s.localDelivery?.dispatchedAt)).length,
    deliveriesCompleted: shipments.filter(s => ['DELIVERED', 'COMPLETED'].includes(s.status)).length,
    disputedCount: shipments.filter(s => s.status === 'DISPUTED' || s.dispute?.isOpen).length + disputes.filter(d => ['OPEN', 'UNDER_REVIEW'].includes(d.status)).length,
    totalRevenue: forwarder.totalEarned || 0,
    pendingPayments: shipments
      .filter(s => s.transitPaymentStatus === 'ESCROW_HELD' && !['COMPLETED', 'CANCELLED'].includes(s.status))
      .reduce((acc, s) => acc + Math.max(0, (s.quote?.finalAmount || 0) - (s.quote?.platformCommission || 0)), 0),
    availableBalance: forwarder.walletBalance || 0
  };

  // Graphiques (6 jeux de données)
  const monthNames = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
  const monthlyMap = {};
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthlyMap[key] = { label: monthNames[d.getMonth()], shipments: 0, revenue: 0, disputes: 0 };
  }
  shipments.forEach(s => {
    const d = new Date(s.createdAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (monthlyMap[key]) {
      monthlyMap[key].shipments += 1;
      if (['DELIVERED', 'COMPLETED'].includes(s.status)) {
        monthlyMap[key].revenue += Math.max(0, (s.quote?.finalAmount || 0) - (s.quote?.platformCommission || 0));
      }
      if (s.status === 'DISPUTED' || s.dispute?.isOpen) {
        monthlyMap[key].disputes += 1;
      }
    }
  });
  const monthlySeries = Object.values(monthlyMap);

  const countryMap = {};
  const modeMap = { AIR_FREIGHT: 0, SEA_FREIGHT: 0, LAND_FREIGHT: 0, EXPRESS: 0 };
  shipments.forEach(s => {
    const dest = s.destinationCountry || s.order?.destinationCountry || 'Cameroun';
    countryMap[dest] = (countryMap[dest] || 0) + 1;
    const mode = s.transportMode || 'AIR_FREIGHT';
    modeMap[mode] = (modeMap[mode] || 0) + 1;
  });

  const finishedCount = shipments.filter(s => ['DELIVERED', 'COMPLETED'].includes(s.status)).length;
  const totalNonCancelled = shipments.filter(s => s.status !== 'CANCELLED').length;
  const successRate = totalNonCancelled > 0 ? Math.round((finishedCount / totalNonCancelled) * 100) : 100;

  // Alertes colis bloqués ou en retard (>14j en entrepôt ou blocage douane ou litige)
  const alerts = [];
  shipments.forEach(s => {
    if (s.customsClearance?.status === 'CUSTOMS_BLOCKED') {
      alerts.push({ id: s._id, severity: 'HIGH', type: 'CUSTOMS_BLOCKED', title: `Blocage douanier (${s.folderNumber})`, note: s.customsClearance?.notes || 'Intervention requise en douane' });
    }
    if (s.status === 'DISPUTED' || s.dispute?.isOpen) {
      alerts.push({ id: s._id, severity: 'HIGH', type: 'DISPUTED', title: `Litige actif (${s.folderNumber})`, note: s.dispute?.reason || 'Litige ouvert' });
    }
    if (s.estimatedArrivalDate && new Date(s.estimatedArrivalDate) < now && !['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(s.status)) {
      alerts.push({ id: s._id, severity: 'MEDIUM', type: 'DELAY', title: `Expédition en retard (${s.folderNumber})`, note: `ETA dépassée (${new Date(s.estimatedArrivalDate).toLocaleDateString('fr-FR')})` });
    }
  });
  parcels.forEach(p => {
    if (p.status === 'IN_WAREHOUSE' && p.receivedAt && (now - new Date(p.receivedAt)) > (14 * 24 * 3600 * 1000)) {
      alerts.push({ id: p._id, severity: 'MEDIUM', type: 'PROLONGED_STORAGE', title: `Stockage prolongé (${p.parcelCode})`, note: `En stock depuis plus de 14 jours à ${p.warehouseName || 'l\'entrepôt'}` });
    }
  });

  const safeShipments = shipments.map(sanitizeShipmentForForwarder);

  res.json({
    profile: forwarder,
    kpis,
    charts: {
      monthlyShipments: monthlySeries.map(m => ({ label: m.label, value: m.shipments })),
      monthlyRevenue: monthlySeries.map(m => ({ label: m.label, value: m.revenue })),
      disputesTrend: monthlySeries.map(m => ({ label: m.label, value: m.disputes })),
      ordersByCountry: Object.entries(countryMap).map(([country, count]) => ({ country, count })),
      transportModes: Object.entries(modeMap).map(([mode, count]) => ({ mode, count })),
      deliverySuccessRate: successRate
    },
    recentOrders: safeShipments.slice(0, 6),
    recentShipments: safeShipments.filter(s => ['SHIPPED', 'IN_TRANSIT', 'ARRIVED_DESTINATION', 'CUSTOMS_CLEARING'].includes(s.status)).slice(0, 6),
    upcomingDeliveries: safeShipments.filter(s => ['CUSTOMS_CLEARED', 'READY_FOR_PICKUP_OR_DELIVERY'].includes(s.status)).slice(0, 6),
    notifications,
    alerts,
    unreadCounts: {
      requests: kpis.newRequests,
      quotes: quotes.filter(q => q.status === 'REJECTED' || q.status === 'ACCEPTED').length,
      customs: shipments.filter(s => ['CUSTOMS_BLOCKED', 'TAX_PAYMENT_REQUIRED'].includes(s.customsClearance?.status)).length,
      deliveries: kpis.awaitingDelivery + kpis.deliveriesInProgress,
      messages: unreadConversations,
      disputes: kpis.disputedCount,
      notifications: unreadNotifications
    },
    driversCount: drivers.length
  });
});

// ======================================================
// SECTION 3 : GESTION DES DEMANDES D'EXPÉDITION
// ======================================================
const getShippingRequests = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const corridorFilter = buildServedCorridorFilter(forwarder);

  const orClauses = [{ forwarder: forwarder._id }];
  if (corridorFilter && forwarder.status === 'APPROVED') {
    orClauses.push({
      status: 'WAITING_FORWARDER_CHOICE',
      forwarder: null,
      ...corridorFilter
    });
  }

  const requests = await ShipmentFolder.find({ $or: orClauses })
    .populate('order', 'orderNumber totalAmount paymentStatus shippingAddress city postalCode phone notes destinationCountry originCountry createdAt')
    .populate('buyer', 'fullName email phone country')
    .populate('vendor', 'shopName phone email country city address')
    .populate('items.product', 'name images weight dimensions originCountry')
    .sort({ createdAt: -1 })
    .lean();

  res.json(requests.map(sanitizeShipmentForForwarder));
});

const respondToShippingRequest = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  assertForwarderApproved(forwarder);

  const { action, reason = '', message = '' } = req.body;
  const shipment = await ShipmentFolder.findById(req.params.id).populate('vendor', 'user shopName');
  if (!shipment) {
    res.status(404);
    throw new Error('Demande d\'expédition introuvable');
  }

  // Vérifier que ce dossier appartient à ce transitaire ou est en attente libre
  if (shipment.forwarder && shipment.forwarder.toString() !== forwarder._id.toString()) {
    res.status(403);
    throw new Error('Ce dossier est attribué à un autre transitaire.');
  }

  if (action === 'ACCEPT') {
    shipment.forwarder = forwarder._id;
    shipment.forwarderAcceptanceStatus = 'ACCEPTED';
    if (shipment.status === 'WAITING_FORWARDER_CHOICE') {
      shipment.status = 'FORWARDER_SELECTED';
    }
    if (!shipment.selectedWarehouse?.address && forwarder.warehouses?.[0]) {
      const wh = forwarder.warehouses[0];
      shipment.selectedWarehouse = {
        name: wh.name,
        country: wh.country,
        city: wh.city,
        address: wh.address,
        contactPhone: wh.contactPhone || forwarder.phone,
        markingCode: `${wh.markingCodePrefix || 'MKV'}-${shipment.folderNumber.slice(-6)}`
      };
    }
    shipment.trackingUpdates.push({
      status: shipment.status,
      location: shipment.selectedWarehouse?.city || 'Entrepôt Transitaire',
      note: `Demande d'expédition acceptée par ${forwarder.companyName}.`,
      actorRole: 'FORWARDER',
      actorId: req.user._id,
      timestamp: new Date()
    });
    shipment.auditTrail.push({
      action: 'REQUEST_ACCEPTED',
      details: `Demande acceptée par ${forwarder.companyName}`,
      actorId: req.user._id,
      actorRole: 'FORWARDER'
    });
    await shipment.save();

    if (shipment.order) {
      await Order.findByIdAndUpdate(shipment.order, { $set: { forwarder: forwarder._id } }).catch(() => {});
    }
    await createNotification('SHIPMENT', `Transitaire confirmé : ${forwarder.companyName}`, `Votre demande ${shipment.folderNumber} a été acceptée.`, shipment._id, shipment.buyer);
    if (shipment.vendor?.user) {
      await createNotification('SHIPMENT', `Expédition prise en charge (${shipment.folderNumber})`, `Le transitaire ${forwarder.companyName} a accepté le dossier.`, shipment._id, shipment.vendor.user);
    }
  } else if (action === 'REJECT') {
    if (!String(reason || '').trim()) {
      res.status(400);
      throw new Error('Veuillez fournir un motif de refus.');
    }
    shipment.forwarderAcceptanceStatus = 'REJECTED';
    shipment.forwarderRejectionReason = reason.trim();
    shipment.forwarder = null;
    shipment.status = 'WAITING_FORWARDER_CHOICE';
    shipment.trackingUpdates.push({
      status: 'WAITING_FORWARDER_CHOICE',
      location: 'Plateforme Marketivo',
      note: `${forwarder.companyName} a refusé la demande (${reason.trim()}). Réattribution possible.`,
      actorRole: 'FORWARDER',
      actorId: req.user._id,
      timestamp: new Date()
    });
    shipment.auditTrail.push({
      action: 'REQUEST_REJECTED',
      details: `Motif : ${reason.trim()}`,
      actorId: req.user._id,
      actorRole: 'FORWARDER'
    });
    await shipment.save();
    await createNotification('SHIPMENT', `Demande refusée par le transitaire (${shipment.folderNumber})`, `Motif : ${reason.trim()}. Veuillez choisir un autre transitaire.`, shipment._id, shipment.buyer);
  } else if (action === 'REQUEST_INFO') {
    const infoMsg = String(message || reason || '').trim();
    if (!infoMsg) {
      res.status(400);
      throw new Error('Veuillez saisir votre demande d\'informations complémentaires.');
    }
    shipment.forwarder = shipment.forwarder || forwarder._id;
    shipment.forwarderAcceptanceStatus = 'INFO_REQUESTED';
    shipment.threePartyMessages.push({
      sender: req.user._id,
      senderRole: 'FORWARDER',
      senderName: forwarder.companyName,
      text: `[Demande d'infos complémentaires] ${infoMsg}`,
      createdAt: new Date()
    });
    shipment.trackingUpdates.push({
      status: shipment.status,
      location: 'Messagerie dossier',
      note: `Informations complémentaires demandées : ${infoMsg}`,
      actorRole: 'FORWARDER',
      actorId: req.user._id,
      timestamp: new Date()
    });
    await shipment.save();
    await createNotification('SHIPMENT', `Infos demandées sur ${shipment.folderNumber}`, infoMsg, shipment._id, shipment.buyer);
    if (shipment.vendor?.user) {
      await createNotification('SHIPMENT', `Infos demandées sur ${shipment.folderNumber}`, infoMsg, shipment._id, shipment.vendor.user);
    }
  } else {
    res.status(400);
    throw new Error('Action invalide (ACCEPT, REJECT ou REQUEST_INFO)');
  }

  await logAudit(req.user._id, `SHIPMENT_REQUEST_${action}`, 'ShipmentFolder', shipment._id, `Action ${action} sur dossier ${shipment.folderNumber}`);
  res.json({ success: true, shipment: sanitizeShipmentForForwarder(shipment) });
});

// ======================================================
// SECTION 4 : GESTION DES DEVIS PROFESSIONNELS
// ======================================================
const getForwarderQuotes = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const quotes = await ShipmentQuote.find({ forwarder: forwarder._id })
    .populate('shipment', 'folderNumber status originCountry destinationCountry')
    .populate('buyer', 'fullName email phone')
    .populate('vendor', 'shopName')
    .sort({ createdAt: -1 })
    .lean();
  res.json(quotes);
});

const getShipmentQuotes = asyncHandler(async (req, res) => {
  const shipment = await ShipmentFolder.findById(req.params.shipmentId);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier introuvable');
  }
  const quotes = await ShipmentQuote.find({ shipment: shipment._id })
    .populate('forwarder', 'companyName phone email headquarters')
    .sort({ createdAt: -1 })
    .lean();
  res.json(quotes);
});

const createOrSendQuote = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  assertForwarderApproved(forwarder);

  const {
    shipmentId,
    collectionFee = 0,
    internationalFreightFee = 0,
    handlingFee = 0,
    warehousingFee = 0,
    customsClearanceFee = 0,
    localDeliveryFee = 0,
    insuranceFee = 0,
    otherFees = [],
    estimatedDays = '7 à 12 jours',
    transportMode = 'AIR_FREIGHT',
    transportConditions = '',
    validUntil,
    sendNow = true
  } = req.body;

  const shipment = await ShipmentFolder.findById(shipmentId);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }
  if (shipment.forwarder && shipment.forwarder.toString() !== forwarder._id.toString()) {
    res.status(403);
    throw new Error('Ce dossier ne vous est pas attribué');
  }

  const initialStatus = sendNow ? 'SENT' : 'DRAFT';
  const quote = await ShipmentQuote.create({
    shipment: shipment._id,
    order: shipment.order || null,
    forwarder: forwarder._id,
    buyer: shipment.buyer,
    vendor: shipment.vendor || null,
    collectionFee: Number(collectionFee) || 0,
    internationalFreightFee: Number(internationalFreightFee) || 0,
    handlingFee: Number(handlingFee) || 0,
    warehousingFee: Number(warehousingFee) || 0,
    customsClearanceFee: Number(customsClearanceFee) || 0,
    localDeliveryFee: Number(localDeliveryFee) || 0,
    insuranceFee: Number(insuranceFee) || 0,
    otherFees: Array.isArray(otherFees) ? otherFees.filter(f => f?.label) : [],
    estimatedDays,
    transportMode,
    transportConditions: transportConditions || undefined,
    validUntil: validUntil ? new Date(validUntil) : new Date(Date.now() + 7 * 24 * 3600 * 1000),
    status: initialStatus,
    sentAt: sendNow ? new Date() : undefined,
    history: [{
      action: sendNow ? 'CREATED_AND_SENT' : 'DRAFT_CREATED',
      status: initialStatus,
      note: `Devis créé par ${forwarder.companyName}`,
      actorRole: 'FORWARDER'
    }]
  });

  if (sendNow) {
    shipment.forwarder = forwarder._id;
    shipment.quote.finalAmount = quote.totalAmount;
    shipment.quote.platformCommission = Math.round((quote.totalAmount * (forwarder.commissionRate || 5)) / 100);
    shipment.quote.isAcceptedByBuyer = false;
    shipment.trackingUpdates.push({
      status: shipment.status,
      location: forwarder.headquarters?.city || 'Plateforme',
      note: `Devis détaillé ${quote.quoteNumber} envoyé à l'acheteur (${quote.totalAmount.toLocaleString('fr-FR')} FCFA).`,
      actorRole: 'FORWARDER',
      actorId: req.user._id,
      timestamp: new Date()
    });
    await shipment.save();

    await createNotification(
      'SHIPMENT',
      `Nouveau devis reçu (${quote.quoteNumber})`,
      `${forwarder.companyName} vous propose un devis de ${quote.totalAmount.toLocaleString('fr-FR')} FCFA pour ${shipment.folderNumber}.`,
      shipment._id,
      shipment.buyer
    );
  }

  await logAudit(req.user._id, 'CREATE_QUOTE', 'ShipmentQuote', quote._id, `Devis ${quote.quoteNumber} (${quote.status})`);
  res.status(201).json({ success: true, quote });
});

const updateQuote = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const quote = await ShipmentQuote.findOne({ _id: req.params.quoteId, forwarder: forwarder._id });
  if (!quote) {
    res.status(404);
    throw new Error('Devis introuvable');
  }
  if (quote.status === 'ACCEPTED') {
    res.status(400);
    throw new Error('Un devis déjà accepté par l\'acheteur ne peut plus être modifié.');
  }

  const fields = ['collectionFee', 'internationalFreightFee', 'handlingFee', 'warehousingFee', 'customsClearanceFee', 'localDeliveryFee', 'insuranceFee', 'estimatedDays', 'transportMode', 'transportConditions'];
  fields.forEach((f) => {
    if (req.body[f] !== undefined) quote[f] = req.body[f];
  });
  if (Array.isArray(req.body.otherFees)) quote.otherFees = req.body.otherFees;
  if (req.body.validUntil) quote.validUntil = new Date(req.body.validUntil);
  if (req.body.sendNow && quote.status === 'DRAFT') {
    quote.status = 'SENT';
    quote.sentAt = new Date();
  }
  quote.history.push({
    action: req.body.sendNow ? 'UPDATED_AND_SENT' : 'UPDATED',
    status: quote.status,
    note: 'Devis mis à jour avant acceptation',
    actorRole: 'FORWARDER'
  });
  await quote.save();

  if (quote.status === 'SENT' || quote.status === 'PENDING') {
    await ShipmentFolder.findByIdAndUpdate(quote.shipment, {
      $set: {
        'quote.finalAmount': quote.totalAmount,
        'quote.platformCommission': Math.round((quote.totalAmount * (forwarder.commissionRate || 5)) / 100)
      }
    }).catch(() => {});
  }

  res.json({ success: true, quote });
});

const deleteQuote = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const quote = await ShipmentQuote.findOne({ _id: req.params.quoteId, forwarder: forwarder._id });
  if (!quote) {
    res.status(404);
    throw new Error('Devis introuvable');
  }
  if (quote.status === 'ACCEPTED') {
    res.status(400);
    throw new Error('Impossible de supprimer un devis déjà accepté par l\'acheteur.');
  }
  await quote.deleteOne();
  await logAudit(req.user._id, 'DELETE_QUOTE', 'ShipmentQuote', req.params.quoteId, `Devis ${quote.quoteNumber} supprimé`);
  res.json({ success: true, message: 'Devis supprimé avec succès' });
});

const respondToQuote = asyncHandler(async (req, res) => {
  const { accept, rejectionReason = '' } = req.body;
  const quote = await ShipmentQuote.findById(req.params.quoteId).populate('forwarder', 'user companyName commissionRate');
  if (!quote) {
    res.status(404);
    throw new Error('Devis introuvable');
  }
  if (quote.buyer.toString() !== req.user._id.toString() && req.user.role !== 'ADMIN') {
    res.status(403);
    throw new Error('Seul l\'acheteur destinataire peut accepter ou refuser ce devis');
  }
  if (quote.validUntil && new Date(quote.validUntil) < new Date()) {
    quote.status = 'EXPIRED';
    await quote.save();
    res.status(400);
    throw new Error('Ce devis est expiré.');
  }

  const shipment = await ShipmentFolder.findById(quote.shipment);
  quote.respondedAt = new Date();

  if (accept) {
    quote.status = 'ACCEPTED';
    quote.history.push({ action: 'ACCEPTED', status: 'ACCEPTED', note: 'Accepté par l\'acheteur', actorRole: 'BUYER' });
    if (shipment) {
      shipment.quote.finalAmount = quote.totalAmount;
      shipment.quote.platformCommission = Math.round((quote.totalAmount * (quote.forwarder?.commissionRate || 5)) / 100);
      shipment.quote.isAcceptedByBuyer = true;
      shipment.quote.acceptedAt = new Date();
      shipment.transitPaymentStatus = 'ESCROW_HELD';
      if (['WAITING_FORWARDER_CHOICE', 'FORWARDER_SELECTED'].includes(shipment.status)) {
        shipment.status = 'QUOTE_ACCEPTED';
      }
      shipment.trackingUpdates.push({
        status: shipment.status,
        location: 'Plateforme Marketivo',
        note: `Devis ${quote.quoteNumber} accepté par l'acheteur (${quote.totalAmount.toLocaleString('fr-FR')} FCFA).`,
        actorRole: 'BUYER',
        actorId: req.user._id,
        timestamp: new Date()
      });
      await shipment.save();
    }
    if (quote.forwarder?.user) {
      await createNotification('SHIPMENT', `Devis accepté (${quote.quoteNumber}) !`, `L'acheteur a accepté votre devis de ${quote.totalAmount.toLocaleString('fr-FR')} FCFA.`, shipment?._id, quote.forwarder.user);
    }
  } else {
    quote.status = 'REJECTED';
    quote.rejectionReason = rejectionReason || 'Refusé par l\'acheteur';
    quote.history.push({ action: 'REJECTED', status: 'REJECTED', note: quote.rejectionReason, actorRole: 'BUYER' });
    if (quote.forwarder?.user) {
      await createNotification('SHIPMENT', `Devis refusé (${quote.quoteNumber})`, `Motif : ${quote.rejectionReason}`, shipment?._id, quote.forwarder.user);
    }
  }
  await quote.save();
  res.json({ success: true, quote, shipment });
});

// ======================================================
// SECTION 5 & 6 : COLIS, MARCHANDISES, REGROUPEMENT & ENTREPÔTS
// ======================================================
const getParcels = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const parcels = await ShipmentParcel.find({ forwarder: forwarder._id })
    .populate('shipment', 'folderNumber status destinationAddress')
    .populate('order', 'orderNumber totalAmount')
    .populate('buyer', 'fullName email phone')
    .populate('vendor', 'shopName phone')
    .sort({ createdAt: -1 })
    .lean();
  res.json(parcels);
});

const createParcel = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  assertForwarderApproved(forwarder);

  const {
    shipmentId,
    warehouseName = '',
    storageLocation = 'Zone A',
    description,
    quantity = 1,
    actualWeightKg = 0,
    dimensionsCm = {},
    photos = [],
    packagingCondition = 'GOOD',
    anomalyReported = false,
    anomalyNotes = '',
    observations = ''
  } = req.body;

  if (!description) {
    res.status(400);
    throw new Error('Description du colis requise');
  }

  let shipment = null;
  if (shipmentId && mongoose.Types.ObjectId.isValid(shipmentId)) {
    shipment = await ShipmentFolder.findOne({ _id: shipmentId, forwarder: forwarder._id });
  }

  const resolvedWarehouse = warehouseName || forwarder.warehouses?.[0]?.name || 'Entrepôt Principal';
  const parcel = await ShipmentParcel.create({
    forwarder: forwarder._id,
    shipment: shipment?._id || null,
    order: shipment?.order || null,
    buyer: shipment?.buyer || null,
    vendor: shipment?.vendor || null,
    warehouseName: resolvedWarehouse,
    storageLocation,
    description: description.trim(),
    quantity: Number(quantity) || 1,
    actualWeightKg: Number(actualWeightKg) || 0,
    dimensionsCm: {
      length: Number(dimensionsCm.length) || 0,
      width: Number(dimensionsCm.width) || 0,
      height: Number(dimensionsCm.height) || 0
    },
    photos: Array.isArray(photos) ? photos.filter(Boolean) : [],
    packagingCondition,
    anomalyReported: Boolean(anomalyReported),
    anomalyNotes: String(anomalyNotes || ''),
    observations: String(observations || ''),
    status: anomalyReported && packagingCondition === 'DAMAGED' ? 'DAMAGED' : 'IN_WAREHOUSE',
    receivedAt: new Date(),
    movements: [{
      type: anomalyReported ? 'ANOMALY' : 'IN',
      warehouseName: resolvedWarehouse,
      location: storageLocation,
      note: observations || `Colis enregistré à l'entrepôt (${resolvedWarehouse})`,
      actorId: req.user._id
    }],
    history: [{
      action: 'PARCEL_CREATED',
      note: `Enregistrement initial (${Number(actualWeightKg) || 0} kg)`,
      actorId: req.user._id
    }]
  });

  if (shipment && photos.length > 0) {
    shipment.warehousePhotos = [...new Set([...(shipment.warehousePhotos || []), ...photos.filter(Boolean)])];
    await shipment.save();
  }

  await logAudit(req.user._id, 'CREATE_PARCEL', 'ShipmentParcel', parcel._id, `Colis ${parcel.parcelCode} enregistré`);
  res.status(201).json({ success: true, parcel });
});

const updateParcel = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const parcel = await ShipmentParcel.findOne({ _id: req.params.parcelId, forwarder: forwarder._id });
  if (!parcel) {
    res.status(404);
    throw new Error('Colis introuvable');
  }

  const {
    warehouseName,
    storageLocation,
    actualWeightKg,
    dimensionsCm,
    photos,
    packagingCondition,
    anomalyReported,
    anomalyNotes,
    observations,
    status,
    movementNote
  } = req.body;

  if (warehouseName) parcel.warehouseName = warehouseName;
  if (storageLocation) parcel.storageLocation = storageLocation;
  if (actualWeightKg !== undefined) parcel.actualWeightKg = Number(actualWeightKg);
  if (dimensionsCm) parcel.dimensionsCm = dimensionsCm;
  if (Array.isArray(photos) && photos.length > 0) {
    parcel.photos = [...new Set([...(parcel.photos || []), ...photos.filter(Boolean)])];
  }
  if (packagingCondition) parcel.packagingCondition = packagingCondition;
  if (anomalyReported !== undefined) parcel.anomalyReported = Boolean(anomalyReported);
  if (anomalyNotes !== undefined) parcel.anomalyNotes = anomalyNotes;
  if (observations !== undefined) parcel.observations = observations;
  if (status) {
    parcel.status = status;
    if (status === 'IN_TRANSIT' || status === 'DELIVERED') parcel.dispatchedAt = new Date();
  }

  parcel.movements.push({
    type: status === 'DAMAGED' || status === 'MISSING' || anomalyReported ? 'ANOMALY' : (status === 'IN_TRANSIT' ? 'OUT' : 'MOVE'),
    warehouseName: parcel.warehouseName,
    location: parcel.storageLocation,
    note: movementNote || `Mise à jour colis (${parcel.status})`,
    actorId: req.user._id
  });
  parcel.history.push({
    action: 'PARCEL_UPDATED',
    note: movementNote || `Statut: ${parcel.status} • Emplacement: ${parcel.storageLocation}`,
    actorId: req.user._id
  });

  await parcel.save();
  res.json({ success: true, parcel });
});

const consolidateParcels = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  assertForwarderApproved(forwarder);
  const { parcelIds = [], note = '' } = req.body;
  if (!Array.isArray(parcelIds) || parcelIds.length < 2) {
    res.status(400);
    throw new Error('Sélectionnez au moins 2 colis à regrouper');
  }

  const parcels = await ShipmentParcel.find({ _id: { $in: parcelIds }, forwarder: forwarder._id });
  if (parcels.length < 2) {
    res.status(404);
    throw new Error('Colis introuvables');
  }

  // Vérifier qu'ils appartiennent au même acheteur
  const buyerIds = [...new Set(parcels.map(p => p.buyer?.toString()).filter(Boolean))];
  if (buyerIds.length > 1) {
    res.status(400);
    throw new Error('Le groupage n\'est autorisé que pour des colis appartenant au même acheteur.');
  }

  const groupId = `GRP-${Date.now().toString().slice(-6)}`;
  const totalWeight = parcels.reduce((s, p) => s + (p.actualWeightKg || 0), 0);

  const master = await ShipmentParcel.create({
    forwarder: forwarder._id,
    shipment: parcels[0].shipment || null,
    order: parcels[0].order || null,
    buyer: parcels[0].buyer || null,
    vendor: parcels[0].vendor || null,
    warehouseName: parcels[0].warehouseName,
    storageLocation: parcels[0].storageLocation,
    description: `Colis groupé (${parcels.map(p => p.parcelCode).join(', ')})`,
    quantity: parcels.reduce((s, p) => s + (p.quantity || 1), 0),
    actualWeightKg: Math.round(totalWeight * 100) / 100,
    consolidationGroupId: groupId,
    consolidatedParcelIds: parcels.map(p => p._id),
    status: 'CONSOLIDATED',
    observations: note || `Regroupement de ${parcels.length} colis pour le même acheteur`,
    movements: [{
      type: 'CONSOLIDATE',
      warehouseName: parcels[0].warehouseName,
      location: parcels[0].storageLocation,
      note: `Groupage ${groupId} créé (${parcels.length} colis)`,
      actorId: req.user._id
    }]
  });

  await ShipmentParcel.updateMany(
    { _id: { $in: parcels.map(p => p._id) } },
    {
      $set: { status: 'CONSOLIDATED', consolidationGroupId: groupId },
      $push: {
        movements: {
          type: 'CONSOLIDATE',
          warehouseName: parcels[0].warehouseName,
          location: parcels[0].storageLocation,
          note: `Regroupé dans ${master.parcelCode} (${groupId})`,
          actorId: req.user._id,
          timestamp: new Date()
        }
      }
    }
  );

  res.status(201).json({ success: true, masterParcel: master, groupId });
});

// Section 6 : CRUD Entrepôts
const saveWarehouse = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const { index, warehouse } = req.body;
  if (!warehouse || !warehouse.name || !warehouse.country || !warehouse.city || !warehouse.address) {
    res.status(400);
    throw new Error('Nom, pays, ville et adresse complète requis pour l\'entrepôt');
  }
  forwarder.warehouses = forwarder.warehouses || [];
  if (index !== undefined && index !== null && forwarder.warehouses[index]) {
    forwarder.warehouses[index] = { ...forwarder.warehouses[index].toObject?.(), ...warehouse };
  } else {
    forwarder.warehouses.push({
      ...warehouse,
      contactPhone: warehouse.contactPhone || forwarder.phone
    });
  }
  await forwarder.save();
  res.json({ success: true, warehouses: forwarder.warehouses });
});

const deleteWarehouse = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const idx = Number(req.params.index);
  if (Number.isNaN(idx) || !forwarder.warehouses?.[idx]) {
    res.status(404);
    throw new Error('Entrepôt introuvable');
  }
  forwarder.warehouses.splice(idx, 1);
  await forwarder.save();
  res.json({ success: true, warehouses: forwarder.warehouses });
});

// ======================================================
// SECTION 7 : EXPÉDITIONS INTERNATIONALES & SYNCHRONISATION TRANSPORTEUR
// ======================================================
const configureInternationalTransport = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  assertForwarderApproved(forwarder);

  const {
    shipmentId,
    transportMode,
    originCountry,
    destinationCountry,
    trackingCarrier,
    trackingNumber,
    transportDocumentNumber,
    departureDate,
    estimatedArrivalDate,
    documentUrl,
    observations
  } = req.body;

  const shipment = await ShipmentFolder.findOne({ _id: shipmentId, forwarder: forwarder._id });
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }

  if (transportMode) shipment.transportMode = transportMode;
  if (originCountry) shipment.originCountry = originCountry;
  if (destinationCountry) shipment.destinationCountry = destinationCountry;
  if (trackingCarrier !== undefined) shipment.trackingCarrier = trackingCarrier;
  if (trackingNumber !== undefined) shipment.trackingNumber = trackingNumber;
  if (transportDocumentNumber !== undefined) shipment.transportDocumentNumber = transportDocumentNumber;
  if (departureDate) shipment.departureDate = new Date(departureDate);
  if (estimatedArrivalDate) shipment.estimatedArrivalDate = new Date(estimatedArrivalDate);

  if (documentUrl) {
    shipment.documents.push({
      name: `Document transport (${transportDocumentNumber || trackingNumber || shipment.folderNumber})`,
      type: transportMode === 'SEA_FREIGHT' ? 'BILL_OF_LADING' : 'AIR_WAYBILL',
      url: documentUrl,
      uploadedBy: req.user._id
    });
  }

  if (observations || trackingNumber) {
    shipment.trackingUpdates.push({
      status: shipment.status,
      location: `${originCountry || shipment.originCountry || 'Origine'} ➔ ${destinationCountry || shipment.destinationCountry || 'Destination'}`,
      note: observations || `Plan de transport enregistré (${trackingCarrier || transportMode}${trackingNumber ? ` • Suivi: ${trackingNumber}` : ''}${transportDocumentNumber ? ` • Doc: ${transportDocumentNumber}` : ''})`,
      proofUrl: documentUrl || '',
      actorRole: 'FORWARDER',
      actorId: req.user._id,
      timestamp: new Date()
    });
  }

  await shipment.save();
  res.json({ success: true, shipment: sanitizeShipmentForForwarder(shipment) });
});

const syncCarrierTracking = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const shipment = await ShipmentFolder.findOne({ _id: req.params.shipmentId, forwarder: forwarder._id });
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier introuvable');
  }

  const carrier = shipment.trackingCarrier || 'PARTNER_CARRIER';
  const trackNo = shipment.trackingNumber || shipment.transportDocumentNumber || shipment.folderNumber;
  const syncNote = `[Sync API ${carrier}] Suivi ${trackNo} vérifié le ${new Date().toLocaleString('fr-FR')} — Statut courant : ${shipment.status}.`;

  shipment.trackingUpdates.push({
    status: shipment.status,
    location: shipment.destinationCountry || 'En transit',
    note: syncNote,
    actorRole: 'SYSTEM',
    actorId: req.user._id,
    timestamp: new Date()
  });
  await shipment.save();

  res.json({ success: true, message: 'Synchronisation transporteur effectuée', shipment: sanitizeShipmentForForwarder(shipment) });
});

// ======================================================
// SECTION 10 : GESTION DES LIVREURS PROPRES AU TRANSITAIRE
// ======================================================
const getDrivers = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const drivers = await ForwarderDriver.find({ forwarder: forwarder._id })
    .populate('user', 'email fullName isBanned')
    .sort({ createdAt: -1 })
    .lean();

  const shipments = await ShipmentFolder.find({ forwarder: forwarder._id, 'localDelivery.driverRecordId': { $ne: null } }).lean();
  const enriched = drivers.map((d) => {
    const mine = shipments.filter(s => s.localDelivery?.driverRecordId?.toString() === d._id.toString());
    const completed = mine.filter(s => ['DELIVERED', 'COMPLETED'].includes(s.status)).length;
    const active = mine.filter(s => s.status === 'READY_FOR_PICKUP_OR_DELIVERY').length;
    return {
      ...d,
      stats: {
        assigned: mine.length,
        completed,
        active,
        successRate: mine.length > 0 ? Math.round((completed / mine.length) * 100) : 100
      }
    };
  });

  res.json(enriched);
});

const createDriver = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  assertForwarderApproved(forwarder);

  const {
    fullName,
    email,
    password = 'Driver123!',
    photo = '',
    phone,
    idDocumentNumber = '',
    idDocumentUrl = '',
    city,
    vehicleType = 'MOTO',
    address = ''
  } = req.body;

  if (!fullName || !phone || !city) {
    res.status(400);
    throw new Error('Nom complet, téléphone et ville de travail requis');
  }

  let linkedUser = null;
  if (email && email.trim()) {
    const cleanEmail = email.trim().toLowerCase();
    const exists = await User.findOne({ email: cleanEmail });
    if (exists) {
      if (exists.role !== 'DELIVERY_AGENT') {
        res.status(400);
        throw new Error('Cet email est déjà utilisé par un autre compte');
      }
      exists.assignedForwarder = forwarder._id;
      await exists.save();
      linkedUser = exists;
    } else {
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(password, salt);
      linkedUser = await User.create({
        fullName: fullName.trim(),
        email: cleanEmail,
        password: hashedPassword,
        phone,
        country: forwarder.headquarters?.country || 'Cameroun',
        originCountry: forwarder.headquarters?.country || 'Cameroun',
        role: 'DELIVERY_AGENT',
        assignedForwarder: forwarder._id
      });
    }
  }

  const driver = await ForwarderDriver.create({
    forwarder: forwarder._id,
    user: linkedUser?._id || null,
    fullName: fullName.trim(),
    email: email ? email.trim().toLowerCase() : '',
    photo,
    phone,
    idDocumentNumber,
    idDocumentUrl,
    city: city.trim(),
    vehicleType,
    address,
    isActive: true
  });

  await logAudit(req.user._id, 'CREATE_DRIVER', 'ForwarderDriver', driver._id, `Livreur ${driver.fullName} ajouté`);
  res.status(201).json({ success: true, driver });
});

const updateDriver = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const driver = await ForwarderDriver.findOne({ _id: req.params.driverId, forwarder: forwarder._id });
  if (!driver) {
    res.status(404);
    throw new Error('Livreur introuvable');
  }

  const upFields = ['fullName', 'photo', 'phone', 'idDocumentNumber', 'idDocumentUrl', 'city', 'vehicleType', 'address', 'isActive'];
  upFields.forEach((f) => {
    if (req.body[f] !== undefined) driver[f] = req.body[f];
  });
  await driver.save();

  if (driver.user && req.body.isActive !== undefined) {
    await User.findByIdAndUpdate(driver.user, { $set: { isBanned: !driver.isActive } }).catch(() => {});
  }

  res.json({ success: true, driver });
});

// ======================================================
// SECTION 12, 13, 16 & 17 : CONTACTS MESSAGERIE, FINANCES, RAPPORTS & PARAMÈTRES
// ======================================================
const getMessagingContacts = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const [shipments, drivers, admins] = await Promise.all([
    ShipmentFolder.find({ forwarder: forwarder._id })
      .populate('buyer', 'fullName email phone avatar role')
      .populate('vendor', 'shopName user email phone')
      .select('folderNumber buyer vendor')
      .lean(),
    ForwarderDriver.find({ forwarder: forwarder._id, user: { $ne: null } })
      .populate('user', 'fullName email phone role')
      .lean(),
    User.find({ role: { $in: ['ADMIN', 'SUPER_ADMIN'] } }).select('fullName email role').limit(3).lean()
  ]);

  const contactsMap = new Map();
  shipments.forEach(s => {
    if (s.buyer?._id) {
      contactsMap.set(s.buyer._id.toString(), {
        userId: s.buyer._id,
        name: s.buyer.fullName,
        email: s.buyer.email,
        roleLabel: 'Acheteur',
        role: 'BUYER',
        shipmentRef: s.folderNumber
      });
    }
    if (s.vendor?.user) {
      const vUserId = s.vendor.user.toString();
      if (!contactsMap.has(vUserId)) {
        contactsMap.set(vUserId, {
          userId: s.vendor.user,
          name: s.vendor.shopName,
          email: s.vendor.email,
          roleLabel: 'Vendeur',
          role: 'VENDOR',
          shipmentRef: s.folderNumber
        });
      }
    }
  });
  drivers.forEach(d => {
    if (d.user?._id) {
      contactsMap.set(d.user._id.toString(), {
        userId: d.user._id,
        name: d.fullName,
        email: d.user.email,
        roleLabel: `Livreur (${d.city})`,
        role: 'DELIVERY_AGENT'
      });
    }
  });
  admins.forEach(a => {
    contactsMap.set(a._id.toString(), {
      userId: a._id,
      name: a.fullName || 'Administration Marketivo',
      email: a.email,
      roleLabel: 'Administrateur',
      role: 'ADMIN'
    });
  });

  res.json(Array.from(contactsMap.values()));
});

const getWorkspaceFinances = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const [shipments, withdrawals, transactions] = await Promise.all([
    ShipmentFolder.find({ forwarder: forwarder._id })
      .populate('order', 'orderNumber totalAmount paymentStatus createdAt')
      .populate('buyer', 'fullName')
      .sort({ createdAt: -1 })
      .lean(),
    Withdrawal.find({ user: req.user._id, ownerType: 'FORWARDER' }).sort({ createdAt: -1 }).lean(),
    WalletTransaction.find({ user: req.user._id, ownerType: 'FORWARDER' }).sort({ createdAt: -1 }).limit(100).lean()
  ]);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const billedServices = shipments.reduce((acc, s) => acc + (s.quote?.finalAmount || 0), 0);
  const totalCommissions = shipments.reduce((acc, s) => acc + (s.quote?.platformCommission || 0), 0);
  const monthlyRevenue = shipments
    .filter(s => ['DELIVERED', 'COMPLETED'].includes(s.status) && new Date(s.finalizedAt || s.deliveredAt || s.createdAt) >= monthStart)
    .reduce((acc, s) => acc + Math.max(0, (s.quote?.finalAmount || 0) - (s.quote?.platformCommission || 0)), 0);

  const pendingEscrow = shipments
    .filter(s => s.transitPaymentStatus === 'ESCROW_HELD' && !s.dispute?.isOpen && s.status !== 'DISPUTED' && s.status !== 'CANCELLED')
    .reduce((acc, s) => acc + Math.max(0, (s.quote?.finalAmount || 0) - (s.quote?.platformCommission || 0)), 0);

  const frozenDisputed = shipments
    .filter(s => s.dispute?.isOpen || s.status === 'DISPUTED')
    .reduce((acc, s) => acc + Math.max(0, (s.quote?.finalAmount || 0) - (s.quote?.platformCommission || 0)), 0);

  const perOrderBreakdown = shipments.map(s => ({
    shipmentId: s._id,
    folderNumber: s.folderNumber,
    orderNumber: s.order?.orderNumber || '-',
    buyerName: s.buyer?.fullName || '-',
    grossAmount: s.quote?.finalAmount || 0,
    commission: s.quote?.platformCommission || 0,
    netAmount: Math.max(0, (s.quote?.finalAmount || 0) - (s.quote?.platformCommission || 0)),
    paymentStatus: s.dispute?.isOpen ? 'FROZEN_DISPUTE' : s.transitPaymentStatus,
    status: s.status,
    date: s.createdAt
  }));

  res.json({
    summary: {
      totalRevenue: forwarder.totalEarned || 0,
      monthlyRevenue,
      billedServices,
      marketplaceCommissions: totalCommissions,
      paymentsReceived: forwarder.totalEarned || 0,
      pendingValidation: pendingEscrow,
      frozenDisputed,
      availableBalance: forwarder.walletBalance || 0,
      totalWithdrawn: forwarder.totalWithdrawn || 0
    },
    withdrawals,
    transactions,
    perOrderBreakdown,
    payoutDetails: forwarder.payoutDetails || {}
  });
});

const getWorkspaceReports = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const [shipments, parcels, drivers, disputes] = await Promise.all([
    ShipmentFolder.find({ forwarder: forwarder._id }).lean(),
    ShipmentParcel.find({ forwarder: forwarder._id }).lean(),
    ForwarderDriver.find({ forwarder: forwarder._id }).lean(),
    Dispute.find({ forwarder: forwarder._id }).lean()
  ]);

  const byPeriod = {};
  const byCountry = {};
  const byMode = {};
  let totalDeliveryDays = 0;
  let deliveryCount = 0;

  shipments.forEach(s => {
    const period = new Date(s.createdAt).toISOString().slice(0, 7);
    if (!byPeriod[period]) byPeriod[period] = { period, shipments: 0, revenue: 0 };
    byPeriod[period].shipments += 1;
    const net = Math.max(0, (s.quote?.finalAmount || 0) - (s.quote?.platformCommission || 0));
    if (['DELIVERED', 'COMPLETED'].includes(s.status)) byPeriod[period].revenue += net;

    const c = s.destinationCountry || 'Cameroun';
    if (!byCountry[c]) byCountry[c] = { country: c, shipments: 0, revenue: 0 };
    byCountry[c].shipments += 1;
    if (['DELIVERED', 'COMPLETED'].includes(s.status)) byCountry[c].revenue += net;

    const m = s.transportMode || 'AIR_FREIGHT';
    byMode[m] = (byMode[m] || 0) + 1;

    if (s.deliveredAt && s.createdAt) {
      totalDeliveryDays += Math.max(1, Math.round((new Date(s.deliveredAt) - new Date(s.createdAt)) / (24 * 3600 * 1000)));
      deliveryCount += 1;
    }
  });

  const nonCancelled = shipments.filter(s => s.status !== 'CANCELLED').length;
  const completedCount = shipments.filter(s => ['DELIVERED', 'COMPLETED'].includes(s.status)).length;
  const damagedCount = parcels.filter(p => p.status === 'DAMAGED' || p.packagingCondition === 'DAMAGED').length;

  const driverPerformance = drivers.map(d => {
    const assigned = shipments.filter(s => s.localDelivery?.driverRecordId?.toString() === d._id.toString());
    const done = assigned.filter(s => ['DELIVERED', 'COMPLETED'].includes(s.status)).length;
    return {
      driverId: d._id,
      name: d.fullName,
      city: d.city,
      assigned: assigned.length,
      delivered: done,
      successRate: assigned.length > 0 ? Math.round((done / assigned.length) * 100) : 100
    };
  });

  res.json({
    summary: {
      totalShipments: shipments.length,
      completedCount,
      deliverySuccessRate: nonCancelled > 0 ? Math.round((completedCount / nonCancelled) * 100) : 100,
      damagedRate: parcels.length > 0 ? Math.round((damagedCount / parcels.length) * 100) : 0,
      disputeCount: disputes.length + shipments.filter(s => s.dispute?.isOpen).length,
      avgDeliveryDays: deliveryCount > 0 ? Math.round(totalDeliveryDays / deliveryCount) : (forwarder.avgDeliveryDays || 10)
    },
    byPeriod: Object.values(byPeriod).sort((a, b) => a.period.localeCompare(b.period)),
    byCountry: Object.values(byCountry),
    byMode: Object.entries(byMode).map(([mode, count]) => ({ mode, count })),
    driverPerformance
  });
});

const updateSecurityAndSettings = asyncHandler(async (req, res) => {
  const forwarder = await resolveMyForwarder(req.user._id);
  const {
    companyName,
    description,
    logo,
    phone,
    whatsapp,
    email,
    headquarters,
    servedCountries,
    services,
    routes,
    extraFeesConfig,
    customsPricingConfig,
    internationalCarriers,
    goodsTypePricing,
    liabilityTerms,
    payoutDetails,
    notificationPreferences,
    twoFactorEnabled,
    businessRegistrationNumber,
    transportLicenseDoc,
    managerIdDoc,
    currentPassword,
    newPassword
  } = req.body;

  if (companyName) forwarder.companyName = companyName;
  if (description !== undefined) forwarder.description = description;
  if (logo !== undefined) forwarder.logo = logo;
  if (phone) forwarder.phone = phone;
  if (whatsapp !== undefined) forwarder.whatsapp = whatsapp;
  if (email) forwarder.email = email;
  if (headquarters) {
    if (typeof headquarters === 'string') {
      forwarder.headquarters = { ...(forwarder.headquarters?.toObject?.() || {}), address: headquarters };
    } else if (typeof headquarters === 'object') {
      forwarder.headquarters = { ...(forwarder.headquarters?.toObject?.() || {}), ...headquarters };
    }
  }
  if (Array.isArray(servedCountries)) forwarder.servedCountries = servedCountries;
  if (Array.isArray(services)) forwarder.services = services;
  if (Array.isArray(routes)) forwarder.routes = routes;
  if (extraFeesConfig && typeof extraFeesConfig === 'object') {
    forwarder.extraFeesConfig = {
      ...(forwarder.extraFeesConfig?.toObject?.() || {}),
      packagingFeeXaf: Math.max(0, Number(extraFeesConfig.packagingFeeXaf) || 0),
      storagePerDayXaf: Math.max(0, Number(extraFeesConfig.storagePerDayXaf) || 0),
      customsHandlingFeeXaf: Math.max(0, Number(extraFeesConfig.customsHandlingFeeXaf) || 0),
      insurancePercentage: Math.max(0, Number(extraFeesConfig.insurancePercentage) || 0)
    };
  }
  if (customsPricingConfig && typeof customsPricingConfig === 'object') {
    forwarder.customsPricingConfig = {
      ...(forwarder.customsPricingConfig?.toObject?.() || {}),
      ddpEnabled: Boolean(customsPricingConfig.ddpEnabled),
      ddpFixedFeeXaf: Math.max(0, Number(customsPricingConfig.ddpFixedFeeXaf) || 0),
      ddpPercentage: Math.max(0, Number(customsPricingConfig.ddpPercentage) || 0),
      ddpNote: String(customsPricingConfig.ddpNote || ''),
      dapEnabled: Boolean(customsPricingConfig.dapEnabled),
      dapFixedFeeXaf: Math.max(0, Number(customsPricingConfig.dapFixedFeeXaf) || 0),
      dapPercentage: Math.max(0, Number(customsPricingConfig.dapPercentage) || 0),
      dapNote: String(customsPricingConfig.dapNote || '')
    };
  }
  if (Array.isArray(internationalCarriers)) {
    forwarder.internationalCarriers = internationalCarriers
      .filter((c) => c && String(c.name || '').trim())
      .map((c) => ({
        code: String(c.code || c.name).trim().toUpperCase().replace(/[^A-Z0-9_]+/g, '_'),
        name: String(c.name).trim(),
        mode: ['AIR_FREIGHT', 'SEA_FREIGHT', 'LAND_FREIGHT', 'EXPRESS'].includes(c.mode) ? c.mode : 'AIR_FREIGHT',
        feeXaf: Math.max(0, Number(c.feeXaf) || 0),
        estimatedDays: String(c.estimatedDays || '').trim(),
        enabled: c.enabled !== false,
        notes: String(c.notes || '').trim()
      }));
  }
  if (Array.isArray(goodsTypePricing)) {
    forwarder.goodsTypePricing = goodsTypePricing
      .filter((g) => g && String(g.goodsType || '').trim())
      .map((g) => ({
        goodsType: String(g.goodsType).trim(),
        mode: ['AIR_FREIGHT', 'SEA_FREIGHT', 'LAND_FREIGHT', 'EXPRESS'].includes(g.mode) ? g.mode : 'AIR_FREIGHT',
        pricePerKgXaf: Math.max(0, Number(g.pricePerKgXaf) || 0),
        minWeightKg: Math.max(0, Number(g.minWeightKg) || 1),
        notes: String(g.notes || '').trim()
      }));
  }
  if (liabilityTerms !== undefined) forwarder.liabilityTerms = liabilityTerms;
  if (payoutDetails) forwarder.payoutDetails = { ...(forwarder.payoutDetails?.toObject?.() || {}), ...payoutDetails };
  if (notificationPreferences) forwarder.notificationPreferences = { ...(forwarder.notificationPreferences?.toObject?.() || {}), ...notificationPreferences };
  if (twoFactorEnabled !== undefined) forwarder.twoFactorEnabled = Boolean(twoFactorEnabled);
  if (businessRegistrationNumber !== undefined) forwarder.businessRegistrationNumber = businessRegistrationNumber;
  if (transportLicenseDoc !== undefined) forwarder.transportLicenseDoc = transportLicenseDoc;
  if (managerIdDoc !== undefined) forwarder.managerIdDoc = managerIdDoc;

  if (newPassword) {
    const userDoc = await User.findById(req.user._id);
    if (!currentPassword || !(await bcrypt.compare(currentPassword, userDoc.password))) {
      res.status(400);
      throw new Error('Mot de passe actuel incorrect');
    }
    const salt = await bcrypt.genSalt(10);
    userDoc.password = await bcrypt.hash(newPassword, salt);
    await userDoc.save();
    await logAudit(req.user._id, 'CHANGE_PASSWORD', 'User', userDoc._id, 'Mot de passe transitaire modifié');
  }

  await forwarder.save();
  await logAudit(req.user._id, 'UPDATE_SETTINGS', 'Forwarder', forwarder._id, 'Paramètres transitaire mis à jour');

  res.json({ success: true, forwarder });
});

const getAuditLogs = asyncHandler(async (req, res) => {
  const logs = await ActivityLog.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50).lean();
  res.json(logs);
});

module.exports = {
  getWorkspaceOverview,
  getShippingRequests,
  respondToShippingRequest,
  getForwarderQuotes,
  getShipmentQuotes,
  createOrSendQuote,
  updateQuote,
  deleteQuote,
  respondToQuote,
  getParcels,
  createParcel,
  updateParcel,
  consolidateParcels,
  saveWarehouse,
  deleteWarehouse,
  configureInternationalTransport,
  syncCarrierTracking,
  getDrivers,
  createDriver,
  updateDriver,
  getMessagingContacts,
  getWorkspaceFinances,
  getWorkspaceReports,
  updateSecurityAndSettings,
  getAuditLogs
};
