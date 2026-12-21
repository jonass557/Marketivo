const asyncHandler = require('express-async-handler');
const ShipmentFolder = require('../models/ShipmentFolder');
const Order = require('../models/Order');
const Forwarder = require('../models/Forwarder');
const User = require('../models/User');
const Settings = require('../models/Settings');
const { createNotification } = require('./notificationController');
const { creditAdminWallet, creditOrderWallets } = require('../services/walletService');
const Vendor = require('../models/Vendor');
const Dispute = require('../models/Dispute');
const ForwarderDriver = require('../models/ForwarderDriver');

// @desc    Créer un dossier d'expédition tripartite (Section 16.3 & 16.4)
// @route   POST /api/shipments
// @access  Private (Acheteur ou Admin)
const createShipmentFolder = asyncHandler(async (req, res) => {
  const {
    orderId,
    forwarderId,
    isExternalForwarder,
    externalForwarderDetails,
    transportMode,
    destinationAddress
  } = req.body;

  const order = await Order.findById(orderId).populate('items.product items.vendor');
  if (!order) {
    res.status(404);
    throw new Error('Commande associée introuvable');
  }

  // Vérifier propriétaire de la commande ou admin
  const isOwner = order.user && order.user.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';
  if (!isOwner && !isAdmin) {
    res.status(403);
    throw new Error('Non autorisé à créer une expédition pour cette commande');
  }

  // Vérifier s'il existe déjà un dossier pour cette commande
  const existing = await ShipmentFolder.findOne({ order: orderId });
  if (existing) {
    return res.json({
      success: true,
      message: 'Un dossier d\'expédition existe déjà pour cette commande',
      shipment: existing
    });
  }

  let forwarder = null;
  let selectedWarehouse = {};
  let initialEstimate = 0;

  if (!isExternalForwarder && forwarderId) {
    forwarder = await Forwarder.findById(forwarderId);
    if (!forwarder) {
      res.status(404);
      throw new Error('Transitaire partenaire introuvable');
    }

    // Sélectionner l'entrepôt Chine par défaut (ex: Guangzhou)
    const wh = (forwarder.warehouses && forwarder.warehouses.length > 0)
      ? forwarder.warehouses[0]
      : null;

    const markingPrefix = wh?.markingCodePrefix || forwarder.companyName.slice(0, 3).toUpperCase();
    const orderRef = order.orderNumber || order._id.toString().slice(-6).toUpperCase();

    selectedWarehouse = {
      name: wh?.name || `${forwarder.companyName} - Hub Guangzhou`,
      country: wh?.country || 'Chine',
      city: wh?.city || 'Guangzhou',
      address: wh?.address || 'Baiyun Cargo Logistics Park',
      contactPhone: wh?.contactPhone || forwarder.phone,
      markingCode: `${markingPrefix}-GZ-${orderRef}`
    };

    // Estimer les frais selon le mode
    const mode = transportMode || 'AIR_FREIGHT';
    const route = forwarder.routes.find(r => r.mode === mode) || forwarder.routes[0];
    if (route) {
      const estimatedWeight = order.items.reduce((acc, it) => acc + (it.product?.weight || 1) * it.quantity, 0) || 1;
      initialEstimate = Math.max(route.minBillingAmount || 0, Math.round(estimatedWeight * (route.pricePerKg || 8500)));
    }
  } else if (isExternalForwarder) {
    selectedWarehouse = {
      name: externalForwarderDetails?.companyName || 'Transitaire Externe',
      country: 'Chine',
      city: 'Chine',
      address: externalForwarderDetails?.warehouseAddress || 'Adresse fournie par l\'acheteur',
      contactPhone: externalForwarderDetails?.phone || '',
      markingCode: `EXT-${order.orderNumber || order._id.toString().slice(-6).toUpperCase()}`
    };
  }

  // Déterminer le vendeur principal pour le dossier
  const firstVendorItem = order.items.find(i => i.vendor);
  const vendorId = firstVendorItem ? (firstVendorItem.vendor._id || firstVendorItem.vendor) : null;

  // Calcul du poids estimé total & assurance optionnelle (Sections 16.3 & 16.8)
  const totalWeight = order.items.reduce((acc, it) => acc + (it.product?.weight || 1) * it.quantity, 0) || 1;
  const settings = await Settings.findById('main').lean();
  const commRate = forwarder?.commissionRate ?? settings?.forwarderCommissionPercentage ?? 5;
  const insuranceSelected = Boolean(req.body.insuranceSelected);
  const insPct = forwarder?.extraFeesConfig?.insurancePercentage ?? 2.5;
  const insuranceFeeXaf = insuranceSelected ? Math.round((order.subTotal || order.totalAmount || 0) * (insPct / 100)) : 0;
  const finalInitialTotal = initialEstimate + insuranceFeeXaf;

  const shipment = await ShipmentFolder.create({
    order: order._id,
    buyer: order.user || req.user._id,
    vendor: vendorId,
    forwarder: forwarder ? forwarder._id : null,
    isExternalForwarder: !!isExternalForwarder,
    externalForwarderDetails: isExternalForwarder ? externalForwarderDetails : undefined,
    selectedWarehouse,
    transportMode: transportMode || 'AIR_FREIGHT',
    insuranceSelected,
    insuranceFeeXaf,
    items: order.items.map(item => ({
      product: item.product?._id || item.product,
      name: item.name || item.product?.name || 'Article',
      quantity: item.quantity,
      price: item.price,
      image: item.product?.images?.[0] || item.product?.image || ''
    })),
    estimatedWeightKg: totalWeight,
    quote: {
      initialEstimate: finalInitialTotal,
      finalAmount: finalInitialTotal,
      currency: 'XAF',
      platformCommission: Math.round((finalInitialTotal * commRate) / 100),
      isAcceptedByBuyer: false
    },
    status: isExternalForwarder ? 'FORWARDER_SELECTED' : (forwarder ? 'FORWARDER_SELECTED' : 'WAITING_FORWARDER_CHOICE'),
    destinationAddress: destinationAddress || {
      fullName: order.shippingAddress?.fullName || req.user.fullName,
      phone: order.phone || req.user.phone,
      city: order.city || 'Douala',
      street: order.shippingAddress?.street || order.shippingAddress || 'Akwa',
      notes: ''
    },
    trackingUpdates: [{
      status: 'FORWARDER_SELECTED',
      location: selectedWarehouse.city || 'Chine',
      note: `Dossier créé. Colis attendu à l'entrepôt avec le code de marquage : ${selectedWarehouse.markingCode}`,
      timestamp: new Date()
    }]
  });

  // Notifier via Socket.io
  const io = req.app.get('io');
  if (io) {
    if (forwarder && forwarder.user) {
      io.to(`user_${forwarder.user}`).emit('newShipmentAssigned', shipment);
    }
    if (vendorId) {
      io.to(`user_${vendorId}`).emit('newShipmentForVendor', shipment);
    }
    io.to('admin').emit('newShipmentCreated', shipment);
  }

  res.status(201).json({
    success: true,
    message: 'Dossier d\'expédition créé avec succès',
    shipment
  });
});

// @desc    Obtenir mes dossiers d'expédition (selon rôle: Acheteur, Vendeur, Transitaire, Admin)
// @route   GET /api/shipments/my-shipments
// @access  Private
const getMyShipments = asyncHandler(async (req, res) => {
  const { status, search } = req.query;
  const user = req.user;

  const query = {};

  if (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') {
    // Admin voit tout
  } else if (user.role === 'FORWARDER' || user.forwarder) {
    const fId = user.forwarder?._id || user.forwarder;
    query.forwarder = fId;
  } else if (user.role === 'VENDOR' || user.vendor) {
    const vId = user.vendor?._id || user.vendor;
    query.vendor = vId;
  } else {
    // Acheteur
    query.buyer = user._id;
  }

  if (status) {
    query.status = status;
  }

  if (search) {
    query.$or = [
      { folderNumber: { $regex: search, $options: 'i' } },
      { 'selectedWarehouse.markingCode': { $regex: search, $options: 'i' } },
      { trackingNumber: { $regex: search, $options: 'i' } }
    ];
  }

  const shipments = await ShipmentFolder.find(query)
    .populate('order', 'orderNumber totalAmount paymentStatus createdAt')
    .populate('forwarder', 'companyName phone email logo')
    .populate('buyer', 'fullName email phone')
    .populate('vendor', 'shopName email phone')
    .sort({ createdAt: -1 })
    .lean();

  const isPrivilegedOtp = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';
  const safeShipments = shipments.map((s) => {
    const isBuyer = s.buyer && (s.buyer._id || s.buyer).toString() === req.user._id.toString();
    if (isBuyer || isPrivilegedOtp) return s;
    const { deliveryConfirmationCode, ...rest } = s;
    return { ...rest, hasOtpGenerated: Boolean(deliveryConfirmationCode) };
  });

  res.json(safeShipments);
});

// @desc    Obtenir un dossier par son ID ou son folderNumber (Section 16.4)
// @route   GET /api/shipments/:id
// @access  Private
const getShipmentById = asyncHandler(async (req, res) => {
  const param = req.params.id;
  const isObjectId = param.match(/^[0-9a-fA-F]{24}$/);

  const query = isObjectId ? { _id: param } : { folderNumber: param };

  const shipment = await ShipmentFolder.findOne(query)
    .populate('order')
    .populate('forwarder')
    .populate('buyer', 'fullName email phone avatar')
    .populate('vendor', 'shopName email phone logo')
    .populate('items.product', 'name images sku weight')
    .populate('threePartyMessages.sender', 'fullName avatar role');

  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }

  // Vérifier droits d'accès
  const userId = req.user._id.toString();
  const isAdmin = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';
  const isBuyer = shipment.buyer && shipment.buyer._id.toString() === userId;
  const isVendor = shipment.vendor && (
    (shipment.vendor.user && shipment.vendor.user.toString() === userId) ||
    (req.user.vendor && shipment.vendor._id.toString() === req.user.vendor.toString())
  );
  const isForwarder = shipment.forwarder && (
    (shipment.forwarder.user && shipment.forwarder.user.toString() === userId) ||
    (req.user.forwarder && shipment.forwarder._id.toString() === req.user.forwarder.toString())
  );
  const isDeliveryAgent = req.user.role === 'DELIVERY_AGENT';

  if (!isAdmin && !isBuyer && !isVendor && !isForwarder && !isDeliveryAgent) {
    res.status(403);
    throw new Error('Non autorisé à consulter ce dossier d\'expédition');
  }

  // Règle Section 11 : le code OTP ne doit jamais être exposé au livreur ni au transitaire
  if (!isAdmin && !isBuyer) {
    const safeObj = shipment.toObject();
    delete safeObj.deliveryConfirmationCode;
    safeObj.hasOtpGenerated = Boolean(shipment.deliveryConfirmationCode);
    return res.json(safeObj);
  }

  res.json(shipment);
});

// @desc    ÉTAPE 5 : Vendeur confirme disponibilité, emballage, photos, poids, dimensions, facture & mise en expédition
// @route   PUT /api/shipments/:id/vendor-ready
// @access  Private (Vendeur ou Admin)
const vendorMarkGoodsReady = asyncHandler(async (req, res) => {
  const {
    availabilityConfirmed = true,
    conformityChecked = true,
    packagingConfirmed = true,
    weightKg = 0,
    lengthCm = 0,
    widthCm = 0,
    heightCm = 0,
    photos = [],
    commercialInvoiceUrl = '',
    packingListUrl = '',
    notes = ''
  } = req.body;

  const shipment = await ShipmentFolder.findById(req.params.id).populate('forwarder', 'user companyName');
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }

  const isAdmin = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';
  const isVendor = req.user.role === 'VENDOR' || Boolean(req.user.vendor);
  if (!isAdmin && !isVendor) {
    res.status(403);
    throw new Error('Seul le vendeur peut déclarer la marchandise prête');
  }

  if (!availabilityConfirmed || !conformityChecked || !packagingConfirmed) {
    res.status(400);
    throw new Error('Veuillez confirmer la disponibilité, la conformité et l\'emballage du colis.');
  }

  const cleanPhotos = Array.isArray(photos) ? photos.filter(Boolean) : [];
  shipment.vendorPreparation = {
    availabilityConfirmed: true,
    conformityChecked: true,
    packagingConfirmed: true,
    weightKg: Number(weightKg) || shipment.estimatedWeightKg || 1,
    dimensionsCm: {
      length: Number(lengthCm) || 0,
      width: Number(widthCm) || 0,
      height: Number(heightCm) || 0
    },
    photos: [...new Set([...(shipment.vendorPreparation?.photos || []), ...cleanPhotos])],
    commercialInvoiceUrl: commercialInvoiceUrl || shipment.vendorPreparation?.commercialInvoiceUrl || '',
    packingListUrl: packingListUrl || shipment.vendorPreparation?.packingListUrl || '',
    readyAt: new Date(),
    notes: String(notes || '').trim()
  };

  if (Number(weightKg) > 0) {
    shipment.estimatedWeightKg = Number(weightKg);
  }
  shipment.vendorAcceptedWarehouse = true;
  shipment.status = 'IN_TRANSIT_TO_WAREHOUSE';

  if (commercialInvoiceUrl) {
    shipment.documents.push({
      name: `Facture commerciale (${shipment.folderNumber})`,
      type: 'COMMERCIAL_INVOICE',
      url: commercialInvoiceUrl,
      uploadedBy: req.user._id,
      createdAt: new Date()
    });
  }
  if (packingListUrl) {
    shipment.documents.push({
      name: `Liste de colisage (${shipment.folderNumber})`,
      type: 'PACKING_LIST',
      url: packingListUrl,
      uploadedBy: req.user._id,
      createdAt: new Date()
    });
  }

  shipment.trackingUpdates.push({
    status: 'IN_TRANSIT_TO_WAREHOUSE',
    location: shipment.selectedWarehouse?.country || 'Pays du vendeur',
    note: notes
      ? `Marchandise prête pour expédition (${Number(weightKg) || shipment.estimatedWeightKg} kg) : ${notes}`
      : `Le vendeur a emballé et déclaré la marchandise prête pour expédition (${Number(weightKg) || shipment.estimatedWeightKg} kg).`,
    proofUrl: cleanPhotos[0] || commercialInvoiceUrl || '',
    actorRole: isAdmin ? 'ADMIN' : 'VENDOR',
    actorId: req.user._id,
    timestamp: new Date()
  });

  await shipment.save();

  // Mettre à jour le statut de la commande associée
  if (shipment.order) {
    await Order.findByIdAndUpdate(shipment.order, {
      $set: { status: 'PROCESSING' },
      $push: {
        trackingHistory: {
          status: 'PROCESSING',
          location: 'Entrepôt Vendeur',
          description: `Marchandise préparée et emballée par le vendeur (${shipment.folderNumber})`,
          proofUrl: cleanPhotos[0] || '',
          actorRole: isAdmin ? 'ADMIN' : 'VENDOR',
          timestamp: new Date()
        }
      }
    }).catch(() => {});
  }

  // Notifier le Transitaire et l'Acheteur
  if (shipment.forwarder?.user) {
    await createNotification(
      'SHIPMENT',
      `Marchandise prête à récupérer — Dossier ${shipment.folderNumber}`,
      `Le vendeur a confirmé l'emballage et joint les photos/factures. Code colis : ${shipment.selectedWarehouse?.markingCode || shipment.folderNumber}`,
      shipment._id,
      shipment.forwarder.user
    );
  }
  await createNotification(
    'SHIPMENT',
    `Votre vendeur a préparé votre colis (${shipment.folderNumber})`,
    `La marchandise est prête pour prise en charge par votre transitaire.`,
    shipment._id,
    shipment.buyer
  );

  res.json({
    success: true,
    message: 'Marchandise déclarée prête pour expédition ! Le transitaire a été notifié.',
    shipment
  });
});

// @desc    ÉTAPE 6 : Enregistrer la récupération, vérification & pesée du colis à l'entrepôt (Transitaire)
// @route   PUT /api/shipments/:id/warehouse-intake
// @access  Private (Transitaire ou Admin)
const updateWarehouseIntake = asyncHandler(async (req, res) => {
  const {
    actualWeightKg,
    lengthCm,
    widthCm,
    heightCm,
    warehousePhotos,
    finalQuoteAmount,
    note,
    orderMatchVerified = true,
    quantityVerified = true,
    packagingCondition = 'GOOD',
    anomalyReported = false,
    anomalyNotes = '',
    shipmentReference = ''
  } = req.body;

  const shipment = await ShipmentFolder.findById(req.params.id).populate('vendor', 'user shopName');
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }

  const weight = parseFloat(actualWeightKg) || shipment.estimatedWeightKg;
  const length = parseFloat(lengthCm) || 0;
  const width = parseFloat(widthCm) || 0;
  const height = parseFloat(heightCm) || 0;

  // Calcul du volume m3 = (L * W * H) / 1 000 000
  const volumeCbm = (length && width && height) ? ((length * width * height) / 1000000) : 0;
  // Poids volumétrique aérien standard = (L * W * H) / 5000 (Section 15.4)
  const volumetricWeightKg = (length && width && height) ? ((length * width * height) / 5000) : 0;

  shipment.actualWeightKg = weight;
  shipment.actualDimensionsCm = { length, width, height };
  shipment.actualVolumeCbm = Math.round(volumeCbm * 1000) / 1000;
  shipment.warehouseReceivedAt = new Date();

  shipment.intakeVerification = {
    orderMatchVerified: Boolean(orderMatchVerified),
    quantityVerified: Boolean(quantityVerified),
    packagingCondition: ['GOOD', 'MINOR_DAMAGE', 'DAMAGED'].includes(packagingCondition) ? packagingCondition : 'GOOD',
    anomalyReported: Boolean(anomalyReported),
    anomalyNotes: String(anomalyNotes || '').trim(),
    shipmentReference: String(shipmentReference || shipment.trackingNumber || shipment.folderNumber).trim(),
    verifiedAt: new Date()
  };

  if (shipmentReference) {
    shipment.trackingNumber = shipmentReference;
  }

  if (warehousePhotos && Array.isArray(warehousePhotos) && warehousePhotos.length > 0) {
    shipment.warehousePhotos = [...new Set([...shipment.warehousePhotos, ...warehousePhotos])];
  }

  // Mise à jour du devis si spécifié
  if (finalQuoteAmount) {
    const finalAmt = Math.round(parseFloat(finalQuoteAmount));
    shipment.quote.finalAmount = finalAmt;
    shipment.quote.platformCommission = Math.round(finalAmt * 0.05); // 5% plateforme
    shipment.quote.isAcceptedByBuyer = false;
  }

  shipment.status = 'RECEIVED_AT_WAREHOUSE';

  const billingWeight = Math.max(weight, volumetricWeightKg);
  const intakeNote = note || `Colis récupéré et inspecté (${shipment.intakeVerification.shipmentReference}). Poids réel: ${weight} kg (Facturé: ${Math.round(billingWeight * 10) / 10} kg). Emballage: ${shipment.intakeVerification.packagingCondition}.${anomalyReported && anomalyNotes ? ` Anomalie: ${anomalyNotes}` : ''}`;

  shipment.trackingUpdates.push({
    status: 'RECEIVED_AT_WAREHOUSE',
    location: shipment.selectedWarehouse?.city || 'Entrepôt Transitaire',
    note: intakeNote,
    proofUrl: Array.isArray(warehousePhotos) ? (warehousePhotos[0] || '') : '',
    actorRole: req.user.role === 'ADMIN' ? 'ADMIN' : 'FORWARDER',
    actorId: req.user._id,
    timestamp: new Date()
  });

  await shipment.save();

  // Émettre notification temps réel
  const io = req.app.get('io');
  if (io) {
    io.to(`user_${shipment.buyer}`).emit('shipmentUpdated', shipment);
    io.to(`shipment_${shipment._id}`).emit('shipmentUpdated', shipment);
    if (shipment.vendor?.user) {
      io.to(`user_${shipment.vendor.user}`).emit('shipmentUpdated', shipment);
    }
  }

  // Notifier l'Acheteur et le Vendeur (Étape 6)
  await createNotification(
    'SHIPMENT',
    `Colis réceptionné et vérifié par le transitaire (${shipment.folderNumber})`,
    `Pesée réelle : ${weight} kg • Photos et rapport d'inspection ajoutés.`,
    shipment._id,
    shipment.buyer
  );
  if (shipment.vendor?.user) {
    await createNotification(
      'SHIPMENT',
      `Prise en charge confirmée par le transitaire (${shipment.folderNumber})`,
      `Réf: ${shipment.intakeVerification.shipmentReference} • État: ${shipment.intakeVerification.packagingCondition}`,
      shipment._id,
      shipment.vendor.user
    );
  }

  res.json({
    success: true,
    message: 'Réception et vérification à l\'entrepôt enregistrées avec succès',
    shipment
  });
});

// @desc    L'acheteur valide le devis et bloque le paiement en séquestre (Section 16.6)
// @route   PUT /api/shipments/:id/accept-quote
// @access  Private (Acheteur)
const acceptShipmentQuote = asyncHandler(async (req, res) => {
  const { paymentMethod, paymentReference } = req.body;

  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }

  if (shipment.buyer.toString() !== req.user._id.toString() && req.user.role !== 'ADMIN') {
    res.status(403);
    throw new Error('Non autorisé à valider ce devis');
  }

  shipment.quote.isAcceptedByBuyer = true;
  shipment.quote.acceptedAt = new Date();
  shipment.transitPaymentStatus = 'ESCROW_HELD';
  shipment.transitPaymentMethod = paymentMethod || 'momo';
  if (paymentReference) {
    shipment.transitPaymentReference = paymentReference;
  }
  shipment.status = 'QUOTE_ACCEPTED';

  shipment.trackingUpdates.push({
    status: 'QUOTE_ACCEPTED',
    location: shipment.selectedWarehouse?.city || 'Chine',
    note: `Devis de transit accepté par l'acheteur (${shipment.quote.finalAmount.toLocaleString('fr-FR')} FCFA séquestrés en toute sécurité). Préparation à l'expédition.`,
    timestamp: new Date()
  });

  await shipment.save();

  const io = req.app.get('io');
  if (io) {
    if (shipment.forwarder) {
      io.to(`shipment_${shipment._id}`).emit('shipmentQuoteAccepted', shipment);
    }
  }

  res.json({
    success: true,
    message: 'Devis validé ! Les frais de transit sont sécurisés en séquestre (Escrow).',
    shipment
  });
});

// @desc    Mettre à jour le statut du dossier d'expédition (Étape 7 : Transport international avec date, heure et preuve)
// @route   PUT /api/shipments/:id/status
// @access  Private (Transitaire, Livreur ou Admin)
const updateShipmentStatus = asyncHandler(async (req, res) => {
  const {
    status,
    location,
    note,
    trackingNumber,
    trackingCarrier,
    proofUrl = ''
  } = req.body;

  const validStatuses = [
    'WAITING_FORWARDER_CHOICE',
    'FORWARDER_SELECTED',
    'QUOTE_ACCEPTED',
    'IN_TRANSIT_TO_WAREHOUSE',
    'PICKED_UP',
    'RECEIVED_AT_WAREHOUSE',
    'WAITING_DEPARTURE',
    'PREPARING',
    'SHIPPED',
    'IN_TRANSIT',
    'ARRIVED_DESTINATION',
    'CUSTOMS_CLEARING',
    'CUSTOMS_CLEARED',
    'READY_FOR_PICKUP_OR_DELIVERY',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'COMPLETED',
    'DISPUTED',
    'CANCELLED'
  ];

  if (!validStatuses.includes(status)) {
    res.status(400);
    throw new Error(`Statut invalide: ${status}`);
  }

  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }

  shipment.status = status;
  if (trackingNumber) shipment.trackingNumber = trackingNumber;
  if (trackingCarrier) shipment.trackingCarrier = trackingCarrier;

  const defaultNotes = {
    PICKED_UP: 'Colis récupéré auprès du vendeur par le transitaire.',
    WAITING_DEPARTURE: 'Colis vérifié et en attente d\'embarquement international.',
    PREPARING: 'Colis groupé et préparé pour embarquement international.',
    SHIPPED: 'Colis expédié par fret international.',
    IN_TRANSIT: 'En transit international vers le pays de destination.',
    ARRIVED_DESTINATION: 'Arrivé au pays de destination (Port / Aéroport).',
    CUSTOMS_CLEARING: 'En cours de dédouanement par le transitaire partenaire.',
    CUSTOMS_CLEARED: 'Dédouanement achevé — marchandise libérée par la douane.',
    READY_FOR_PICKUP_OR_DELIVERY: 'En attente de livraison locale ou retrait en agence.',
    OUT_FOR_DELIVERY: 'En cours de livraison locale vers le destinataire.',
    DELIVERED: 'Colis remis à l\'acheteur avec confirmation OTP.',
    COMPLETED: 'Commande clôturée et paiements reversés.',
    DISPUTED: 'Dossier placé en litige.',
    CANCELLED: 'Dossier d\'expédition annulé.'
  };

  shipment.trackingUpdates.push({
    status,
    location: location || (status.includes('DESTINATION') || status.includes('CUSTOMS') ? (shipment.destinationAddress?.city || 'Pays de destination') : (shipment.selectedWarehouse?.city || 'Entrepôt')),
    note: note || defaultNotes[status] || `Mise à jour du statut : ${status}`,
    proofUrl: String(proofUrl || '').trim(),
    actorRole: req.user.role || 'FORWARDER',
    actorId: req.user._id,
    timestamp: new Date()
  });

  await shipment.save();

  // Synchroniser le statut sur la commande associée
  if (shipment.order) {
    const orderStatusMap = {
      SHIPPED: 'SHIPPED',
      IN_TRANSIT: 'IN_TRANSIT',
      ARRIVED_DESTINATION: 'IN_TRANSIT',
      CUSTOMS_CLEARING: 'CUSTOMS_CLEARANCE',
      CUSTOMS_CLEARED: 'CUSTOMS_CLEARANCE',
      READY_FOR_PICKUP_OR_DELIVERY: 'OUT_FOR_DELIVERY'
    };
    const mappedOrderStatus = orderStatusMap[status];
    await Order.findByIdAndUpdate(shipment.order, {
      ...(mappedOrderStatus ? { $set: { status: mappedOrderStatus, ...(trackingNumber ? { trackingNumber } : {}) } } : {}),
      $push: {
        trackingHistory: {
          status: mappedOrderStatus || status,
          location: location || 'Transit international',
          description: note || defaultNotes[status] || status,
          proofUrl: String(proofUrl || '').trim(),
          actorRole: req.user.role || 'FORWARDER',
          timestamp: new Date()
        }
      }
    }).catch(() => {});
  }

  const io = req.app.get('io');
  if (io) {
    io.to(`shipment_${shipment._id}`).emit('shipmentStatusUpdated', {
      shipmentId: shipment._id,
      status,
      trackingUpdates: shipment.trackingUpdates
    });
    io.to(`user_${shipment.buyer}`).emit('shipmentUpdated', shipment);
  }

  await createNotification(
    'SHIPMENT',
    `Mise à jour expédition (${shipment.folderNumber}) : ${note || defaultNotes[status] || status}`,
    `Suivi Transitaire`,
    shipment._id,
    shipment.buyer
  );

  res.json({
    success: true,
    message: `Statut mis à jour vers ${status}`,
    shipment
  });
});

// @desc    ÉTAPE 8 : Dédouanement dans le pays de destination (documents, droits & taxes, libération)
// @route   PUT /api/shipments/:id/customs
// @access  Private (Transitaire ou Admin)
const updateCustomsClearance = asyncHandler(async (req, res) => {
  const {
    status = 'IN_PROGRESS',
    handlerType = 'FORWARDER',
    brokerName = '',
    brokerLicenseNumber = '',
    dutiesAndTaxesPaidXaf = 0,
    taxReceiptUrl = '',
    declarationDocUrl = '',
    notes = '',
    extraFeeAmount = 0,
    extraFeeReason = ''
  } = req.body;

  const validCustoms = [
    'DOCUMENTS_PENDING', 'DOCUMENTS_INCOMPLETE', 'PENDING',
    'IN_PROGRESS', 'IN_INSPECTION', 'TAX_PAYMENT_REQUIRED',
    'CLEARED', 'RELEASED', 'CUSTOMS_BLOCKED'
  ];
  if (!validCustoms.includes(status)) {
    res.status(400);
    throw new Error('Statut de dédouanement invalide');
  }

  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }

  const isCleared = status === 'CLEARED' || status === 'RELEASED';

  shipment.customsClearance = {
    ...(shipment.customsClearance?.toObject?.() || shipment.customsClearance || {}),
    handlerType: handlerType === 'LICENSED_BROKER' ? 'LICENSED_BROKER' : 'FORWARDER',
    brokerName: String(brokerName || shipment.customsClearance?.brokerName || '').trim(),
    brokerLicenseNumber: String(brokerLicenseNumber || shipment.customsClearance?.brokerLicenseNumber || '').trim(),
    status,
    dutiesAndTaxesPaidXaf: Number(dutiesAndTaxesPaidXaf) || shipment.customsClearance?.dutiesAndTaxesPaidXaf || 0,
    taxReceiptUrl: taxReceiptUrl || shipment.customsClearance?.taxReceiptUrl || '',
    notes: notes || shipment.customsClearance?.notes || '',
    ...(isCleared ? { clearedAt: new Date() } : {})
  };

  if (declarationDocUrl) {
    shipment.documents.push({
      name: `Déclaration en douane (${shipment.folderNumber})`,
      type: 'CUSTOMS_DECLARATION',
      url: declarationDocUrl,
      uploadedBy: req.user._id,
      createdAt: new Date()
    });
  }
  if (taxReceiptUrl) {
    shipment.documents.push({
      name: `Quittance droits & taxes (${shipment.folderNumber})`,
      type: 'CUSTOMS_DECLARATION',
      url: taxReceiptUrl,
      uploadedBy: req.user._id,
      createdAt: new Date()
    });
  }

  if (Number(extraFeeAmount) > 0 && extraFeeReason) {
    shipment.quote.additionalFees = shipment.quote.additionalFees || [];
    shipment.quote.additionalFees.push({
      reason: `Douane : ${extraFeeReason}`,
      amount: Math.round(Number(extraFeeAmount)),
      isApproved: false
    });
  }

  const nextShipmentStatus = isCleared ? 'CUSTOMS_CLEARED' : 'CUSTOMS_CLEARING';
  shipment.status = nextShipmentStatus;

  const handlerLabel = shipment.customsClearance.handlerType === 'LICENSED_BROKER'
    ? `Déclarant agréé${shipment.customsClearance.brokerName ? ` (${shipment.customsClearance.brokerName})` : ''}`
    : 'Transitaire';

  shipment.trackingUpdates.push({
    status: nextShipmentStatus,
    location: shipment.destinationAddress?.city || 'Douane Pays Destination',
    note: isCleared
      ? `Dédouanement terminé & marchandise libérée (${handlerLabel}) ! Droits : ${Number(dutiesAndTaxesPaidXaf || 0).toLocaleString('fr-FR')} FCFA. ${notes}`
      : `Formalités douanières [${handlerLabel}] (${status}) : ${notes || 'Traitement douanier en cours'}`,
    proofUrl: taxReceiptUrl || declarationDocUrl || '',
    actorRole: req.user.role === 'ADMIN' ? 'ADMIN' : 'FORWARDER',
    actorId: req.user._id,
    timestamp: new Date()
  });

  shipment.auditTrail = shipment.auditTrail || [];
  shipment.auditTrail.push({
    action: `CUSTOMS_${status}`,
    details: `${handlerLabel} — ${notes || status}`,
    actorId: req.user._id,
    actorRole: req.user.role
  });

  await shipment.save();

  await createNotification(
    'SHIPMENT',
    isCleared
      ? `Marchandise dédouanée et libérée (${shipment.folderNumber}) !`
      : status === 'CUSTOMS_BLOCKED'
        ? `Alerte blocage douanier (${shipment.folderNumber})`
        : `Mise à jour douane (${shipment.folderNumber})`,
    notes || `Statut douane : ${status}`,
    shipment._id,
    shipment.buyer
  );

  res.json({
    success: true,
    message: isCleared ? 'Marchandise confirmée dédouanée et libérée !' : 'Informations douanières mises à jour.',
    shipment: req.user.role === 'ADMIN' ? shipment : (() => { const o = shipment.toObject(); delete o.deliveryConfirmationCode; return o; })()
  });
});

// @desc    ÉTAPE 9 : Organisation de la livraison locale après dédouanement (Domicile, Agence ou Point de collecte)
// @route   PUT /api/shipments/:id/local-delivery
// @access  Private (Transitaire ou Admin)
const arrangeLocalDelivery = asyncHandler(async (req, res) => {
  const {
    deliveryOption = 'HOME_DELIVERY',
    agencyAddress = '',
    driverRecordId = null,
    localDriverName = '',
    localDriverPhone = '',
    deliveryAgentUserId = null,
    localDeliveryFeeXaf = 0,
    estimatedDeliveryDate = ''
  } = req.body;

  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }

  let resolvedDriverName = String(localDriverName || '').trim();
  let resolvedDriverPhone = String(localDriverPhone || '').trim();
  let resolvedDriverUserId = deliveryAgentUserId || null;
  let resolvedDriverRecordId = null;

  if (driverRecordId && mongoose.Types.ObjectId.isValid(String(driverRecordId))) {
    const drv = await ForwarderDriver.findById(driverRecordId);
    if (drv) {
      resolvedDriverRecordId = drv._id;
      resolvedDriverName = resolvedDriverName || drv.fullName;
      resolvedDriverPhone = resolvedDriverPhone || drv.phone;
      resolvedDriverUserId = resolvedDriverUserId || drv.user || null;
      drv.totalAssigned = (drv.totalAssigned || 0) + 1;
      await drv.save().catch(() => {});
    }
  }

  const normalizedOption = ['HOME_DELIVERY', 'AGENCY_PICKUP', 'COLLECTION_POINT'].includes(deliveryOption)
    ? deliveryOption
    : 'HOME_DELIVERY';

  if (!shipment.deliveryConfirmationCode) {
    shipment.deliveryConfirmationCode = Math.floor(100000 + Math.random() * 900000).toString();
  }
  shipment.otpExpiresAt = new Date(Date.now() + 72 * 3600 * 1000);
  shipment.otpAttempts = 0;

  shipment.localDelivery = {
    ...(shipment.localDelivery?.toObject?.() || shipment.localDelivery || {}),
    deliveryOption: normalizedOption,
    agencyAddress: String(agencyAddress || '').trim(),
    driverRecordId: resolvedDriverRecordId,
    localDriverName: resolvedDriverName,
    localDriverPhone: resolvedDriverPhone,
    deliveryAgentUser: resolvedDriverUserId,
    localDeliveryFeeXaf: Number(localDeliveryFeeXaf) || 0,
    estimatedDeliveryDate: String(estimatedDeliveryDate || '').trim(),
    dispatchedAt: new Date()
  };

  shipment.status = 'READY_FOR_PICKUP_OR_DELIVERY';

  const modeLabel = normalizedOption === 'HOME_DELIVERY'
    ? `Livraison à domicile programmée${resolvedDriverName ? ` (Livreur: ${resolvedDriverName} ${resolvedDriverPhone})` : ''}`
    : `${normalizedOption === 'COLLECTION_POINT' ? 'Point de collecte' : 'Retrait en agence'} : ${agencyAddress || shipment.destinationAddress?.city || 'Agence partenaire'}`;

  shipment.trackingUpdates.push({
    status: 'READY_FOR_PICKUP_OR_DELIVERY',
    location: shipment.destinationAddress?.city || 'Destination Finale',
    note: `${modeLabel}${estimatedDeliveryDate ? ` • Date estimée : ${estimatedDeliveryDate}` : ''}`,
    actorRole: req.user.role === 'ADMIN' ? 'ADMIN' : 'FORWARDER',
    actorId: req.user._id,
    timestamp: new Date()
  });

  await shipment.save();

  if (shipment.order) {
    await Order.findByIdAndUpdate(shipment.order, {
      $set: {
        status: 'OUT_FOR_DELIVERY',
        ...(deliveryAgentUserId ? { localDeliveryAgent: deliveryAgentUserId } : {})
      },
      $push: {
        trackingHistory: {
          status: 'OUT_FOR_DELIVERY',
          location: shipment.destinationAddress?.city || 'Destination Finale',
          description: modeLabel,
          actorRole: req.user.role === 'ADMIN' ? 'ADMIN' : 'FORWARDER',
          timestamp: new Date()
        }
      }
    }).catch(() => {});
  }

  // Notification à l'acheteur avec son code OTP unique (Étape 9 & 10)
  await createNotification(
    'SHIPMENT',
    `Votre colis ${shipment.folderNumber} est arrivé et prêt pour livraison !`,
    `${modeLabel}. Votre code secret OTP de remise : ${shipment.deliveryConfirmationCode} (à communiquer uniquement après inspection du colis).`,
    shipment._id,
    shipment.buyer
  );

  res.json({
    success: true,
    message: 'Livraison locale / retrait programmé et acheteur notifié avec code OTP.',
    shipment
  });
});

// @desc    Messagerie tripartite in-dossier (Section 16.4)
// @route   POST /api/shipments/:id/messages
// @access  Private
const addThreePartyMessage = asyncHandler(async (req, res) => {
  const { text, attachments } = req.body;

  if (!text || !text.trim()) {
    res.status(400);
    throw new Error('Le message ne peut pas être vide');
  }

  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }

  const userId = req.user._id.toString();
  let senderRole = 'BUYER';

  if (req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN') {
    senderRole = 'ADMIN';
  } else if (shipment.forwarder && (req.user.role === 'FORWARDER' || req.user.forwarder)) {
    senderRole = 'FORWARDER';
  } else if (shipment.vendor && (req.user.role === 'VENDOR' || req.user.vendor)) {
    senderRole = 'VENDOR';
  }

  const newMessage = {
    sender: req.user._id,
    senderRole,
    senderName: req.user.fullName || (senderRole === 'FORWARDER' ? 'Transitaire' : 'Participant'),
    text: text.trim(),
    attachments: attachments || [],
    createdAt: new Date()
  };

  shipment.threePartyMessages.push(newMessage);
  await shipment.save();

  // Diffusion temps réel Socket.io dans la room du dossier
  const io = req.app.get('io');
  if (io) {
    io.to(`shipment_${shipment._id}`).emit('threePartyMessageReceived', {
      shipmentId: shipment._id,
      message: newMessage
    });
  }

  res.status(201).json({
    success: true,
    message: newMessage
  });
});

// @desc    Ajouter un document au dossier (Packing List, Connaissement B/L, LTA, Facture) (Section 16.4)
// @route   POST /api/shipments/:id/documents
// @access  Private
const uploadShipmentDocument = asyncHandler(async (req, res) => {
  const { name, type, url } = req.body;

  if (!name || !url) {
    res.status(400);
    throw new Error('Le nom et l\'URL du document sont obligatoires');
  }

  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }

  const doc = {
    name,
    type: type || 'OTHER',
    url,
    uploadedBy: req.user._id,
    createdAt: new Date()
  };

  shipment.documents.push(doc);
  await shipment.save();

  res.status(201).json({
    success: true,
    message: 'Document ajouté au dossier d\'expédition',
    document: doc
  });
});

// @desc    ÉTAPE 10 : Confirmer la livraison par code OTP à 6 chiffres et enregistrer la preuve
// @route   POST /api/shipments/:id/confirm-delivery
// @access  Private (Transitaire, Livreur, Acheteur ou Admin)
const confirmShipmentDelivery = asyncHandler(async (req, res) => {
  const { deliveryCode = '', deliveryProofPhotoUrl = '', signatureDataUrl = '', finalizeNow = false } = req.body;

  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }

  const isBuyer = shipment.buyer.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';

  // Le transitaire ou le livreur DOIT saisir le code OTP à 6 chiffres fourni par l'acheteur (Section 11)
  if (!isBuyer && !isAdmin) {
    if (shipment.otpLockedUntil && new Date(shipment.otpLockedUntil) > new Date()) {
      const minsLeft = Math.ceil((new Date(shipment.otpLockedUntil) - new Date()) / 60000);
      res.status(429);
      throw new Error(`Trop de tentatives erronées. Saisie OTP temporairement bloquée (${minsLeft} min).`);
    }

    if (shipment.otpExpiresAt && new Date(shipment.otpExpiresAt) < new Date()) {
      res.status(400);
      throw new Error('Code OTP expiré. Veuillez renvoyer un nouveau code à l\'acheteur.');
    }

    if (!deliveryCode || deliveryCode.trim() !== shipment.deliveryConfirmationCode) {
      shipment.otpAttempts = (shipment.otpAttempts || 0) + 1;
      const locked = shipment.otpAttempts >= 5;
      if (locked) {
        shipment.otpLockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      }
      shipment.otpValidationHistory = shipment.otpValidationHistory || [];
      shipment.otpValidationHistory.push({
        success: false,
        attemptedBy: req.user._id,
        note: `Code erroné saisi (tentative #${shipment.otpAttempts})${locked ? ' — compte bloqué 15 min' : ''}`
      });
      await shipment.save();

      res.status(400);
      throw new Error(
        locked
          ? 'Trop de tentatives erronées : validation OTP bloquée pendant 15 minutes.'
          : `Code OTP incorrect (${5 - shipment.otpAttempts} tentative(s) restante(s)). Demandez le code exact à l'acheteur.`
      );
    }
  }

  shipment.otpAttempts = 0;
  shipment.otpLockedUntil = null;
  shipment.otpValidationHistory = shipment.otpValidationHistory || [];
  shipment.otpValidationHistory.push({
    success: true,
    attemptedBy: req.user._id,
    note: isBuyer ? 'Confirmation directe par acheteur' : 'Code OTP validé côté serveur'
  });

  const settings = await Settings.findById('main').lean();
  const claimHours = Number(settings?.internationalClaimWindowHours || 48);

  shipment.status = 'DELIVERED';
  shipment.deliveredAt = shipment.deliveredAt || new Date();
  shipment.claimWindowEndsAt = shipment.claimWindowEndsAt || new Date(Date.now() + claimHours * 3600 * 1000);
  shipment.localDelivery = {
    ...(shipment.localDelivery?.toObject?.() || shipment.localDelivery || {}),
    otpVerifiedAt: new Date(),
    otpVerifiedBy: req.user._id,
    ...(deliveryProofPhotoUrl ? { deliveryProofPhotoUrl } : {}),
    ...(signatureDataUrl ? { signatureDataUrl } : {})
  };

  if (shipment.localDelivery?.driverRecordId) {
    await ForwarderDriver.findByIdAndUpdate(shipment.localDelivery.driverRecordId, {
      $inc: { totalDelivered: 1 }
    }).catch(() => {});
  }

  shipment.trackingUpdates.push({
    status: 'DELIVERED',
    location: shipment.destinationAddress?.city || 'Destination Finale',
    note: `Livraison confirmée par code OTP${deliveryProofPhotoUrl ? ' + preuve photo' : ''}${signatureDataUrl ? ' + signature' : ''}. Fenêtre de réclamation ouverte jusqu'au ${shipment.claimWindowEndsAt.toLocaleDateString('fr-FR')}.`,
    proofUrl: deliveryProofPhotoUrl || '',
    actorRole: req.user.role || (isBuyer ? 'BUYER' : 'FORWARDER'),
    actorId: req.user._id,
    timestamp: new Date()
  });

  await shipment.save();

  if (shipment.order) {
    await Order.findByIdAndUpdate(shipment.order, {
      $set: {
        status: 'DELIVERED',
        paymentStatus: 'PAID',
        claimWindowEndsAt: shipment.claimWindowEndsAt
      },
      $push: {
        trackingHistory: {
          status: 'DELIVERED',
          location: shipment.destinationAddress?.city || 'Destination Finale',
          description: 'Colis remis avec confirmation OTP.',
          proofUrl: deliveryProofPhotoUrl || '',
          actorRole: req.user.role || 'FORWARDER',
          timestamp: new Date()
        }
      }
    }).catch(() => {});
  }

  // Si l'acheteur (ou admin) confirme conformité immédiate sans litige, libérer directement (Étape 11)
  if (finalizeNow && (isBuyer || isAdmin) && !shipment.dispute?.isOpen) {
    req.params.id = shipment._id.toString();
    return finalizeShipmentAndRelease(req, res);
  }

  const io = req.app.get('io');
  if (io) {
    io.to(`shipment_${shipment._id}`).emit('shipmentDelivered', shipment);
    io.to(`user_${shipment.buyer}`).emit('shipmentUpdated', shipment);
  }

  await createNotification(
    'SHIPMENT',
    `Colis livré (${shipment.folderNumber}) — Vérifiez la conformité`,
    `Vous pouvez confirmer la conformité définitive ou ouvrir un litige avant le ${shipment.claimWindowEndsAt.toLocaleDateString('fr-FR')}.`,
    shipment._id,
    shipment.buyer
  );

  res.json({
    success: true,
    message: 'Livraison OTP enregistrée ! L\'acheteur peut maintenant clôturer définitivement la commande ou ouvrir une réclamation.',
    shipment: (isBuyer || isAdmin) ? shipment : (() => { const o = shipment.toObject(); delete o.deliveryConfirmationCode; return o; })()
  });
});

// @desc    Renvoyer / rafraîchir le code OTP vers l'acheteur (Section 11)
// @route   POST /api/shipments/:id/otp/resend
// @access  Private (Transitaire, Livreur, Acheteur ou Admin)
const resendShipmentOtp = asyncHandler(async (req, res) => {
  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier introuvable');
  }
  const newOtp = Math.floor(100000 + Math.random() * 900000).toString();
  shipment.deliveryConfirmationCode = newOtp;
  shipment.otpExpiresAt = new Date(Date.now() + 72 * 3600 * 1000);
  shipment.otpAttempts = 0;
  shipment.otpLockedUntil = null;
  shipment.otpResentCount = (shipment.otpResentCount || 0) + 1;
  shipment.otpValidationHistory = shipment.otpValidationHistory || [];
  shipment.otpValidationHistory.push({
    success: true,
    attemptedBy: req.user._id,
    note: `Nouveau code OTP généré et envoyé à l'acheteur (#${shipment.otpResentCount})`
  });
  await shipment.save();

  await createNotification(
    'SHIPMENT',
    `Votre nouveau code OTP de livraison (${shipment.folderNumber})`,
    `Nouveau code unique à communiquer uniquement après inspection du colis : ${newOtp} (valable 72h).`,
    shipment._id,
    shipment.buyer
  );

  res.json({ success: true, message: 'Nouveau code OTP généré et transmis à l\'acheteur par notification.' });
});

// @desc    Enregistrer une tentative de livraison infructueuse (Section 9)
// @route   POST /api/shipments/:id/delivery-attempt
// @access  Private (Transitaire, Livreur ou Admin)
const recordFailedDeliveryAttempt = asyncHandler(async (req, res) => {
  const { reason = 'Client absent', note = '' } = req.body;
  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier introuvable');
  }
  shipment.localDelivery = shipment.localDelivery || {};
  shipment.localDelivery.failedAttempts = shipment.localDelivery.failedAttempts || [];
  shipment.localDelivery.failedAttempts.push({ reason, note, attemptedAt: new Date() });
  shipment.trackingUpdates.push({
    status: shipment.status,
    location: shipment.destinationAddress?.city || 'Destination',
    note: `Tentative de livraison infructueuse : ${reason}${note ? ` (${note})` : ''}`,
    actorRole: req.user.role || 'FORWARDER',
    actorId: req.user._id,
    timestamp: new Date()
  });
  if (shipment.localDelivery?.driverRecordId) {
    await ForwarderDriver.findByIdAndUpdate(shipment.localDelivery.driverRecordId, {
      $inc: { failedAttemptsCount: 1 }
    }).catch(() => {});
  }
  await shipment.save();

  await createNotification(
    'SHIPMENT',
    `Tentative de livraison manquée (${shipment.folderNumber})`,
    `Motif : ${reason}. Le livreur ou transitaire reprogrammera le passage.`,
    shipment._id,
    shipment.buyer
  );

  res.json({ success: true, message: 'Tentative infructueuse enregistrée et acheteur notifié', shipment: (() => { const o = shipment.toObject(); delete o.deliveryConfirmationCode; return o; })() });
});

// @desc    ÉTAPE 11 : Clôture définitive ("Terminée") et reversement des paiements (Vendeur, Transitaire, Commissions)
// @route   POST /api/shipments/:id/finalize
// @access  Private (Acheteur, Admin, ou Transitaire/Vendeur après expiration délai réclamation)
const finalizeShipmentAndRelease = asyncHandler(async (req, res) => {
  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }

  if (shipment.status === 'COMPLETED' && shipment.forwarderPayoutReleased) {
    return res.json({ success: true, message: 'Commande déjà finalisée et paiements reversés.', shipment });
  }

  const order = shipment.order ? await Order.findById(shipment.order) : null;
  if (shipment.dispute?.isOpen || shipment.status === 'DISPUTED' || order?.payoutFrozen) {
    res.status(400);
    throw new Error('Impossible de libérer les fonds : un litige actif gèle actuellement le versement.');
  }

  const isBuyer = shipment.buyer.toString() === req.user._id.toString();
  const isAdmin = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';
  const windowExpired = shipment.claimWindowEndsAt && new Date() >= new Date(shipment.claimWindowEndsAt);

  if (!isBuyer && !isAdmin) {
    if (shipment.status !== 'DELIVERED') {
      res.status(400);
      throw new Error('La livraison OTP doit d\'abord être confirmée avant la libération des fonds.');
    }
    if (!windowExpired) {
      res.status(400);
      throw new Error('Le délai de réclamation acheteur n\'est pas encore expiré.');
    }
  }

  // 1. Reverser le montant dû au transitaire + commission plateforme
  if (!shipment.forwarderPayoutReleased) {
    const platformComm = shipment.quote?.platformCommission || 0;
    if (shipment.forwarder) {
      const netPayout = Math.max(0, (shipment.quote?.finalAmount || 0) - platformComm);
      await Forwarder.findByIdAndUpdate(shipment.forwarder, {
        $inc: {
          walletBalance: netPayout,
          totalEarned: netPayout,
          totalShipments: 1,
          completedShipments: 1
        }
      });
    }
    if (platformComm > 0) {
      try {
        await creditAdminWallet({
          type: 'COMMISSION_REVENUE',
          amount: Math.round(platformComm),
          reference: shipment.folderNumber,
          description: `Commission plateforme sur prestation transitaire (${shipment.folderNumber})`
        });
      } catch (wErr) {
        console.error('Erreur crédit commission transit AdminWallet:', wErr);
      }
    }
    shipment.forwarderPayoutReleased = true;
    shipment.transitPaymentStatus = 'RELEASED_TO_FORWARDER';
  }

  // 2. Reverser au vendeur + commission marketplace sur la commande associée
  if (order) {
    order.status = 'COMPLETED';
    order.escrowStatus = 'RELEASED';
    order.paymentStatus = 'PAID';
    order.completedAt = new Date();
    (order.subOrders || []).forEach((sub) => {
      sub.status = 'DELIVERED';
      sub.escrowStatus = 'RELEASED';
    });
    order.trackingHistory.push({
      status: 'COMPLETED',
      location: shipment.destinationAddress?.city || 'Destination',
      description: 'Commande terminée : versements vendeur, transitaire et commissions plateforme libérés.',
      actorRole: isBuyer ? 'BUYER' : (isAdmin ? 'ADMIN' : 'SYSTEM'),
      timestamp: new Date()
    });
    await order.save();
    try {
      await creditOrderWallets(order, { digitalOnly: false });
    } catch (wErr) {
      console.error('Erreur crédit vendeur étape 11:', wErr);
    }
    shipment.vendorPayoutReleased = true;
  }

  shipment.status = 'COMPLETED';
  shipment.deliveredAt = shipment.deliveredAt || new Date();
  shipment.finalizedAt = new Date();
  shipment.trackingUpdates.push({
    status: 'COMPLETED',
    location: shipment.destinationAddress?.city || 'Destination Finale',
    note: 'Commande passée au statut « Terminée ». Paiements vendeur, transitaire et commissions marketplace reversés.',
    actorRole: isBuyer ? 'BUYER' : (isAdmin ? 'ADMIN' : 'SYSTEM'),
    actorId: req.user._id,
    timestamp: new Date()
  });

  await shipment.save();

  const io = req.app.get('io');
  if (io) {
    io.to(`shipment_${shipment._id}`).emit('shipmentDelivered', shipment);
    io.to(`user_${shipment.buyer}`).emit('shipmentUpdated', shipment);
  }

  res.json({
    success: true,
    message: 'Commande terminée ! Tous les reversements (vendeur, transitaire, commissions) ont été exécutés.',
    shipment
  });
});

// @desc    Vendeur accepte ou refuse d'expédier vers l'entrepôt du transitaire choisi (Section 16.8)
// @route   PUT /api/shipments/:id/vendor-decision
// @access  Private (Vendeur ou Admin)
const vendorWarehouseDecision = asyncHandler(async (req, res) => {
  const { accept, note = '' } = req.body;
  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }
  shipment.vendorAcceptedWarehouse = Boolean(accept);
  shipment.vendorWarehouseDecisionNote = note;
  shipment.trackingUpdates.push({
    status: shipment.status,
    location: shipment.selectedWarehouse?.city || 'Entrepôt',
    note: accept
      ? `Le vendeur a confirmé l'envoi vers l'entrepôt du transitaire (${shipment.selectedWarehouse?.name || ''}).`
      : `Le vendeur a refusé l'envoi vers l'entrepôt (${note || 'motif non précisé'}).`,
    timestamp: new Date()
  });
  await shipment.save();

  await createNotification(
    'SHIPMENT',
    accept
      ? `Le vendeur a accepté d'expédier votre colis vers ${shipment.selectedWarehouse?.city || 'l\'entrepôt'}`
      : `Attention : le vendeur a refusé l'envoi vers l'entrepôt du transitaire`,
    note || shipment.folderNumber,
    shipment._id,
    shipment.buyer
  );

  res.json({ success: true, shipment });
});

// @desc    Transitaire propose un frais supplémentaire (poids supérieur, stockage, douane) (Section 16.6)
// @route   POST /api/shipments/:id/additional-fees
// @access  Private (Transitaire ou Admin)
const proposeAdditionalFee = asyncHandler(async (req, res) => {
  const { reason, amount } = req.body;
  const numAmt = Math.round(Number(amount) || 0);
  if (!reason || numAmt <= 0) {
    res.status(400);
    throw new Error('Motif et montant positif requis');
  }
  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier d\'expédition introuvable');
  }
  shipment.quote.additionalFees = shipment.quote.additionalFees || [];
  shipment.quote.additionalFees.push({ reason, amount: numAmt, isApproved: false });
  shipment.trackingUpdates.push({
    status: shipment.status,
    location: shipment.selectedWarehouse?.city || 'Transit',
    note: `Demande de frais supplémentaire en attente de validation acheteur : ${reason} (+${numAmt.toLocaleString('fr-FR')} FCFA)`,
    timestamp: new Date()
  });
  await shipment.save();

  await createNotification(
    'SHIPMENT',
    `Validation requise : frais supplémentaire (+${numAmt.toLocaleString('fr-FR')} FCFA)`,
    `${reason} — Dossier ${shipment.folderNumber}`,
    shipment._id,
    shipment.buyer
  );

  res.status(201).json({ success: true, message: 'Demande de frais supplémentaire envoyée à l\'acheteur pour validation', shipment });
});

// @desc    Acheteur valide ou refuse un frais supplémentaire (Section 16.6)
// @route   PUT /api/shipments/:id/additional-fees/:feeId
// @access  Private (Acheteur ou Admin)
const respondAdditionalFee = asyncHandler(async (req, res) => {
  const { approve } = req.body;
  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier introuvable');
  }
  if (shipment.buyer.toString() !== req.user._id.toString() && req.user.role !== 'ADMIN') {
    res.status(403);
    throw new Error('Seul l\'acheteur peut valider un frais supplémentaire');
  }
  const feeItem = shipment.quote.additionalFees?.id(req.params.feeId);
  if (!feeItem) {
    res.status(404);
    throw new Error('Frais introuvable');
  }
  if (approve && !feeItem.isApproved) {
    feeItem.isApproved = true;
    shipment.quote.finalAmount = (shipment.quote.finalAmount || 0) + (feeItem.amount || 0);
  } else if (!approve) {
    shipment.quote.additionalFees.pull(req.params.feeId);
  }
  await shipment.save();
  res.json({ success: true, shipment });
});

// @desc    Ouvrir un litige tripartite sur un dossier d'expédition (Section 16.8)
// @route   POST /api/shipments/:id/dispute
// @access  Private (Acheteur, Vendeur, Transitaire)
const openShipmentDispute = asyncHandler(async (req, res) => {
  const { reason = 'OTHER', description, evidenceUrls = [] } = req.body;
  if (!description) {
    res.status(400);
    throw new Error('Veuillez décrire le litige');
  }
  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier introuvable');
  }
  shipment.status = 'DISPUTED';
  shipment.dispute = {
    isOpen: true,
    reason,
    description,
    openedBy: req.user._id,
    openedByRole: req.user.role,
    evidenceUrls: Array.isArray(evidenceUrls) ? evidenceUrls : [],
    status: 'OPEN'
  };
  shipment.trackingUpdates.push({
    status: 'DISPUTED',
    location: shipment.selectedWarehouse?.city || 'Transit',
    note: `Litige tripartite ouvert (${reason}) : ${description}`,
    proofUrl: Array.isArray(evidenceUrls) ? (evidenceUrls[0] || '') : '',
    actorRole: req.user.role || 'BUYER',
    actorId: req.user._id,
    timestamp: new Date()
  });
  await shipment.save();

  // Geler les paiements sur la commande et synchroniser dans le centre de litiges Admin
  if (shipment.order) {
    await Order.findByIdAndUpdate(shipment.order, {
      $set: { payoutFrozen: true, escrowStatus: 'DISPUTED' }
    }).catch(() => {});

    const reasonMap = {
      LOST_PARCEL: 'LOST_PARCEL',
      DAMAGED_PARCEL: 'DAMAGED_PARCEL',
      DELAY: 'DELIVERY_DELAY',
      FEE_DISPUTED: 'UNANNOUNCED_FEES',
      WRONG_PRODUCT: 'WRONG_ITEM',
      DEFECTIVE: 'ITEM_DEFECTIVE',
      NOT_RECEIVED: 'ITEM_NOT_RECEIVED'
    };
    const existingDisp = await Dispute.findOne({ order: shipment.order, status: { $in: ['OPEN', 'UNDER_REVIEW'] } });
    if (!existingDisp && shipment.vendor) {
      const openedRole = ['VENDOR', 'FORWARDER', 'ADMIN'].includes(req.user.role) ? req.user.role : 'BUYER';
      await Dispute.create({
        order: shipment.order,
        shipmentFolder: shipment._id,
        buyer: shipment.buyer,
        vendor: shipment.vendor,
        forwarder: shipment.forwarder || null,
        openedBy: req.user._id,
        openedByRole: openedRole,
        payoutFrozen: true,
        reason: reasonMap[reason] || 'OTHER',
        description: `[Dossier ${shipment.folderNumber}] ${description}`,
        attachments: Array.isArray(evidenceUrls) ? evidenceUrls.filter(Boolean) : [],
        evidencePhotos: Array.isArray(evidenceUrls) ? evidenceUrls.filter(Boolean) : [],
        isCrossBorder: true,
        mediationMessages: [{
          sender: req.user._id,
          senderRole: openedRole,
          senderName: req.user.fullName || openedRole,
          text: description,
          attachments: Array.isArray(evidenceUrls) ? evidenceUrls.filter(Boolean) : []
        }],
        status: 'OPEN'
      }).catch(() => {});
    }
  }

  res.json({ success: true, message: 'Litige tripartite ouvert et paiements suspendus en attente d\'examen.', shipment });
});

// @desc    Arbitrer un litige tripartite (Admin)
// @route   PUT /api/shipments/:id/dispute/resolve
// @access  Private/Admin
const resolveShipmentDispute = asyncHandler(async (req, res) => {
  const { status = 'RESOLVED_BUYER', resolutionNote = '' } = req.body;
  const shipment = await ShipmentFolder.findById(req.params.id);
  if (!shipment) {
    res.status(404);
    throw new Error('Dossier introuvable');
  }
  shipment.dispute.status = status;
  shipment.dispute.isOpen = false;
  shipment.dispute.resolutionNote = resolutionNote;
  shipment.dispute.resolvedAt = new Date();
  if (status === 'RESOLVED_BUYER') {
    shipment.transitPaymentStatus = 'REFUNDED';
    shipment.status = 'CANCELLED';
  } else if (status === 'RESOLVED_FORWARDER') {
    shipment.status = 'DELIVERED';
  }
  shipment.trackingUpdates.push({
    status: shipment.status,
    location: 'Administration Marketivo',
    note: `Litige arbitré (${status}) : ${resolutionNote}`,
    timestamp: new Date()
  });
  await shipment.save();
  res.json({ success: true, shipment });
});

// @desc    Admin: lister tous les dossiers d'expédition
// @route   GET /api/shipments/admin/all
// @access  Private/Admin
const adminGetAllShipments = asyncHandler(async (req, res) => {
  const shipments = await ShipmentFolder.find()
    .populate('order', 'orderNumber totalAmount paymentStatus')
    .populate('forwarder', 'companyName phone email')
    .populate('buyer', 'fullName email phone')
    .populate('vendor', 'shopName phone')
    .sort({ createdAt: -1 })
    .limit(100);
  res.json(shipments);
});

module.exports = {
  createShipmentFolder,
  getMyShipments,
  getShipmentById,
  vendorMarkGoodsReady,
  updateWarehouseIntake,
  acceptShipmentQuote,
  updateShipmentStatus,
  updateCustomsClearance,
  arrangeLocalDelivery,
  vendorWarehouseDecision,
  proposeAdditionalFee,
  respondAdditionalFee,
  openShipmentDispute,
  resolveShipmentDispute,
  addThreePartyMessage,
  uploadShipmentDocument,
  confirmShipmentDelivery,
  resendShipmentOtp,
  recordFailedDeliveryAttempt,
  finalizeShipmentAndRelease,
  adminGetAllShipments
};
