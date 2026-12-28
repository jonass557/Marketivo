const asyncHandler = require('express-async-handler');
const bcrypt = require('bcryptjs');
const Forwarder = require('../models/Forwarder');
const ShipmentFolder = require('../models/ShipmentFolder');
const Order = require('../models/Order');
const PlanPayment = require('../models/PlanPayment');
const WalletTransaction = require('../models/WalletTransaction');
const User = require('../models/User');
const { createNotification } = require('./notificationController');
const { sendGenericEmailNotification } = require('../services/notificationService');
const { creditAdminWallet } = require('../services/walletService');

// @desc    Get all approved forwarders with filters & sort (Public)
// @route   GET /api/forwarders
// @access  Public
const getForwarders = asyncHandler(async (req, res) => {
  const { originCountry, destinationCountry, mode, service, verifiedOnly, search, sort } = req.query;

  const query = { status: 'APPROVED' };

  if (verifiedOnly === 'true') {
    query.isVerified = true;
  }

  if (originCountry) {
    query['routes.originCountry'] = new RegExp(originCountry, 'i');
  }

  if (destinationCountry) {
    query['routes.destinationCountry'] = new RegExp(destinationCountry, 'i');
  }

  if (mode) {
    query['routes.mode'] = mode.toUpperCase();
  }

  if (service) {
    query.services = service.toUpperCase();
  }

  if (search) {
    query.$or = [
      { companyName: { $regex: search, $options: 'i' } },
      { description: { $regex: search, $options: 'i' } }
    ];
  }

  let sortObj = { rating: -1, totalShipments: -1 };
  if (sort === 'days_asc') sortObj = { avgDeliveryDays: 1, rating: -1 };
  if (sort === 'price_asc') sortObj = { 'routes.pricePerKg': 1 };

  const forwarders = await Forwarder.find(query)
    .populate('user', 'fullName email phone')
    .sort(sortObj);

  res.json(forwarders);
});

// @desc    Get own forwarder profile + KPIs (Private/Forwarder)
// @route   GET /api/forwarders/my-profile
// @access  Private/Forwarder
const getMyForwarderProfile = asyncHandler(async (req, res) => {
  const forwarder = await Forwarder.findOne({ user: req.user._id }).populate('user', 'fullName email phone');
  if (!forwarder) {
    res.status(404);
    throw new Error('Profil transitaire introuvable');
  }

  const shipments = await ShipmentFolder.find({ forwarder: forwarder._id }).lean();
  const activeCount = shipments.filter(s => !['DELIVERED', 'CANCELLED'].includes(s.status)).length;
  const completedCount = shipments.filter(s => s.status === 'DELIVERED').length;

  res.json({
    ...forwarder.toObject(),
    id: forwarder._id,
    stats: {
      totalFolders: shipments.length,
      activeCount,
      completedCount,
      walletBalance: forwarder.walletBalance || 0,
      totalEarned: forwarder.totalEarned || 0,
      avgDeliveryDays: forwarder.avgDeliveryDays || 10,
      rating: forwarder.rating || 5
    }
  });
});

// @desc    Get forwarder by ID or slug (Public)
// @route   GET /api/forwarders/:id
// @access  Public
const getForwarderById = asyncHandler(async (req, res) => {
  const param = req.params.id;
  const isObjectId = param.match(/^[0-9a-fA-F]{24}$/);

  const forwarder = isObjectId
    ? await Forwarder.findById(param).populate('user', 'fullName email phone avatar')
    : await Forwarder.findOne({ slug: param }).populate('user', 'fullName email phone avatar');

  if (!forwarder) {
    res.status(404);
    throw new Error('Transitaire introuvable');
  }

  res.json(forwarder);
});

// @desc    Register as a new Forwarder (Private User)
// @route   POST /api/forwarders/register
// @access  Private
const registerForwarder = asyncHandler(async (req, res) => {
  const {
    companyName,
    description,
    phone,
    whatsapp,
    email,
    headquarters,
    warehouses,
    routes,
    services,
    businessRegistrationNumber,
    transportLicenseDoc,
    managerIdDoc,
    planPaymentRef
  } = req.body;

  // Vérifier si l'utilisateur a déjà un profil transitaire
  const existing = await Forwarder.findOne({ user: req.user._id });
  if (existing) {
    res.status(400);
    throw new Error('Vous avez déjà soumis un profil de transitaire.');
  }

  // Générer slug unique
  let baseSlug = companyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  let slug = baseSlug;
  let counter = 1;
  while (await Forwarder.findOne({ slug })) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  // Entrepôts par défaut si non spécifiés
  const defaultWarehouses = warehouses && warehouses.length > 0 ? warehouses : [
    {
      name: 'Entrepôt Guangzhou Central (Chine)',
      country: 'Chine',
      city: 'Guangzhou',
      address: 'Baiyun District, Shijing International Cargo Hub, Warehouse B4',
      postalCode: '510440',
      contactPerson: companyName,
      contactPhone: phone,
      markingCodePrefix: companyName.slice(0, 3).toUpperCase()
    }
  ];

  // Trajets par défaut si non spécifiés (Chine -> Cameroun)
  const defaultRoutes = routes && routes.length > 0 ? routes : [
    {
      originCountry: 'Chine',
      destinationCountry: 'Cameroun',
      destinationCity: 'Douala',
      mode: 'AIR_FREIGHT',
      pricePerKg: 8500, // 8 500 FCFA / kg
      minBillingAmount: 10000,
      estimatedDaysMin: 7,
      estimatedDaysMax: 12,
      includesCustoms: true
    },
    {
      originCountry: 'Chine',
      destinationCountry: 'Cameroun',
      destinationCity: 'Douala',
      mode: 'SEA_FREIGHT',
      pricePerKg: 2500,
      pricePerCbm: 380000, // 380 000 FCFA / m3
      minBillingAmount: 35000,
      estimatedDaysMin: 35,
      estimatedDaysMax: 50,
      includesCustoms: true
    }
  ];

  const forwarder = await Forwarder.create({
    user: req.user._id,
    companyName,
    slug,
    description: description || `Services de transit et fret international gérés par ${companyName}`,
    phone,
    whatsapp: whatsapp || phone,
    email: email || req.user.email,
    headquarters: headquarters || { country: 'Cameroun', city: 'Douala', address: 'Akwa' },
    warehouses: defaultWarehouses,
    routes: defaultRoutes,
    services: services || ['AIR_FREIGHT', 'SEA_FREIGHT', 'CUSTOMS_CLEARING', 'GROUPAGE'],
    businessRegistrationNumber: businessRegistrationNumber || '',
    transportLicenseDoc: transportLicenseDoc || '',
    managerIdDoc: managerIdDoc || '',
    kycStatus: (businessRegistrationNumber || transportLicenseDoc || managerIdDoc) ? 'PENDING' : 'NOT_SUBMITTED',
    status: 'PENDING', // Validation administrateur avant publication publique (Section 16.2)
    isVerified: false
  });

  // Mettre à jour l'utilisateur
  await User.findByIdAndUpdate(req.user._id, {
    $set: {
      role: (req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN') ? req.user.role : 'FORWARDER',
      forwarder: forwarder._id
    }
  });

  // Lier paiement de plan préalable si fourni et créditer le portefeuille administrateur (idempotent)
  if (planPaymentRef) {
    const planPayment = await PlanPayment.findOne({ externalReference: planPaymentRef }).populate('plan');
    if (planPayment && planPayment.status === 'PAID') {
      planPayment.usedByForwarder = forwarder._id;
      planPayment.usedByUser = req.user._id;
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
          description: `Abonnement Transitaire "${planPayment.plan?.name || 'Plan'}" - ${forwarder.companyName}`
        });
      }
    }
  }

  await createNotification(
    'SYSTEM',
    `Nouvelle inscription transitaire : ${forwarder.companyName}`,
    `Un nouveau transitaire attend la validation de ses documents KYC (${forwarder.email}).`,
    forwarder._id
  ).catch(() => {});

  res.status(201).json({
    success: true,
    message: 'Dossier transitaire enregistré ! En attente de validation KYC par l\'administrateur avant publication publique.',
    forwarder
  });
});

// @desc    Update forwarder profile (Private Forwarder)
// @route   PUT /api/forwarders/my-profile
// @access  Private
const updateForwarderProfile = asyncHandler(async (req, res) => {
  const forwarder = await Forwarder.findOne({ user: req.user._id });
  if (!forwarder) {
    res.status(404);
    throw new Error('Profil transitaire non trouvé');
  }

  const {
    companyName,
    description,
    logo,
    phone,
    whatsapp,
    email,
    headquarters,
    warehouses,
    routes,
    services,
    teamAgents,
    extraFeesConfig,
    customsPricingConfig,
    internationalCarriers,
    goodsTypePricing,
    liabilityTerms,
    avgDeliveryDays,
    businessRegistrationNumber,
    transportLicenseDoc,
    managerIdDoc,
    planPaymentRef
  } = req.body;

  if (companyName) forwarder.companyName = companyName;
  if (description !== undefined) forwarder.description = description;
  if (logo) forwarder.logo = logo;
  if (phone) forwarder.phone = phone;
  if (whatsapp) forwarder.whatsapp = whatsapp;
  if (email) forwarder.email = email;
  if (headquarters) forwarder.headquarters = headquarters;
  if (Array.isArray(warehouses)) forwarder.warehouses = warehouses;
  if (Array.isArray(routes)) forwarder.routes = routes;
  if (Array.isArray(services)) forwarder.services = services;
  if (Array.isArray(teamAgents)) forwarder.teamAgents = teamAgents;
  if (extraFeesConfig && typeof extraFeesConfig === 'object') {
    forwarder.extraFeesConfig = { ...(forwarder.extraFeesConfig?.toObject?.() || forwarder.extraFeesConfig || {}), ...extraFeesConfig };
  }
  if (customsPricingConfig && typeof customsPricingConfig === 'object') {
    forwarder.customsPricingConfig = { ...(forwarder.customsPricingConfig?.toObject?.() || forwarder.customsPricingConfig || {}), ...customsPricingConfig };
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
  if (avgDeliveryDays !== undefined) forwarder.avgDeliveryDays = Number(avgDeliveryDays) || 10;
  if (businessRegistrationNumber !== undefined) forwarder.businessRegistrationNumber = businessRegistrationNumber;
  if (transportLicenseDoc !== undefined) forwarder.transportLicenseDoc = transportLicenseDoc;
  if (managerIdDoc !== undefined) forwarder.managerIdDoc = managerIdDoc;

  if (
    (businessRegistrationNumber || transportLicenseDoc || managerIdDoc) &&
    ['NOT_SUBMITTED', 'REJECTED'].includes(forwarder.kycStatus)
  ) {
    forwarder.kycStatus = 'PENDING';
  }

  await forwarder.save();

  res.json({
    success: true,
    message: 'Profil transitaire mis à jour avec succès',
    forwarder
  });
});

// @desc    Admin: Get all forwarders including pending/suspended with performance metrics (Section 15)
// @route   GET /api/forwarders/admin/all
// @access  Private/Admin
const adminGetForwarders = asyncHandler(async (req, res) => {
  const [forwarders, allShipments] = await Promise.all([
    Forwarder.find().populate('user', 'fullName email phone').sort({ createdAt: -1 }).lean(),
    ShipmentFolder.find()
      .populate('buyer', 'fullName email phone country')
      .populate('order', 'orderNumber totalAmount shippingCost paymentStatus status internationalBreakdown createdAt')
      .select('forwarder buyer order folderNumber transportMode quote transitPaymentStatus status estimatedArrivalDate deliveredAt dispute createdAt')
      .sort({ createdAt: -1 })
      .lean()
  ]);

  const enriched = forwarders.map((f) => {
    const mine = allShipments.filter(s => s.forwarder && s.forwarder.toString() === f._id.toString());
    const nonCancelled = mine.filter(s => s.status !== 'CANCELLED').length;
    const completed = mine.filter(s => ['DELIVERED', 'COMPLETED'].includes(s.status)).length;
    const delayed = mine.filter(s => s.estimatedArrivalDate && s.deliveredAt && new Date(s.deliveredAt) > new Date(s.estimatedArrivalDate)).length;
    const disputed = mine.filter(s => s.status === 'DISPUTED' || s.dispute?.isOpen).length;

    const clientOrders = mine.map((s) => {
      const ord = s.order || {};
      const feePaid = Number(
        s.quote?.finalAmount ||
        s.quote?.initialEstimate ||
        ord.internationalBreakdown?.internationalShippingFee ||
        ord.shippingCost ||
        0
      );
      return {
        shipmentId: s._id,
        folderNumber: s.folderNumber || s._id.toString().slice(-6).toUpperCase(),
        orderId: ord._id || null,
        orderNumber: ord.orderNumber || '-',
        buyerId: s.buyer?._id || null,
        buyerName: s.buyer?.fullName || 'Client',
        buyerEmail: s.buyer?.email || '',
        buyerPhone: s.buyer?.phone || '',
        buyerCountry: s.buyer?.country || '',
        transportMode: s.transportMode || 'AIR_FREIGHT',
        transitFeesPaid: Math.round(feePaid),
        platformCommission: Math.round(Number(s.quote?.platformCommission || ord.internationalBreakdown?.platformTransitCommission || 0)),
        transitPaymentStatus: s.transitPaymentStatus || ord.paymentStatus || 'UNPAID',
        status: s.status,
        createdAt: s.createdAt || ord.createdAt
      };
    });

    return {
      ...f,
      clientOrders,
      metrics: {
        totalFolders: mine.length,
        completedCount: completed,
        totalTransitFeesPaid: clientOrders.reduce((acc, c) => acc + c.transitFeesPaid, 0),
        deliverySuccessRate: nonCancelled > 0 ? Math.round((completed / nonCancelled) * 100) : 100,
        delayRate: completed > 0 ? Math.round((delayed / completed) * 100) : 0,
        claimRate: mine.length > 0 ? Math.round((disputed / mine.length) * 100) : 0
      }
    };
  });

  res.json(enriched);
});

// @desc    Add review & rating for forwarder (Section 16.2)
// @route   POST /api/forwarders/:id/reviews
// @access  Private
const addForwarderReview = asyncHandler(async (req, res) => {
  const { rating, comment = '', shipmentId } = req.body;
  const forwarder = await Forwarder.findById(req.params.id);
  if (!forwarder) {
    res.status(404);
    throw new Error('Transitaire introuvable');
  }
  const numRating = Math.min(5, Math.max(1, Number(rating) || 5));
  forwarder.reviews = forwarder.reviews || [];
  forwarder.reviews.unshift({
    user: req.user._id,
    userName: req.user.fullName || 'Client',
    rating: numRating,
    comment: String(comment).trim(),
    shipmentFolder: shipmentId || undefined
  });
  forwarder.totalReviews = forwarder.reviews.length;
  forwarder.rating = Number(
    (forwarder.reviews.reduce((s, r) => s + r.rating, 0) / forwarder.reviews.length).toFixed(1)
  );
  await forwarder.save();
  res.status(201).json({ success: true, rating: forwarder.rating, totalReviews: forwarder.totalReviews, reviews: forwarder.reviews });
});

// @desc    Admin: Approve, verify, suspend or ban forwarder
// @route   PUT /api/forwarders/admin/:id/status
// @access  Private/Admin
const adminUpdateForwarderStatus = asyncHandler(async (req, res) => {
  const { status, isVerified, kycStatus, commissionRate, rejectionReason = '' } = req.body;
  const forwarder = await Forwarder.findById(req.params.id).populate('user', 'email fullName');

  if (!forwarder) {
    res.status(404);
    throw new Error('Transitaire introuvable');
  }

  const prevStatus = forwarder.status;
  const prevKyc = forwarder.kycStatus;

  if (status) forwarder.status = status;
  if (isVerified !== undefined) forwarder.isVerified = isVerified;
  if (kycStatus) {
    forwarder.kycStatus = kycStatus;
    if (kycStatus === 'VERIFIED') forwarder.isVerified = true;
    if (kycStatus === 'REJECTED') forwarder.isVerified = false;
  }
  if (status === 'APPROVED' && ['PENDING', 'NOT_SUBMITTED'].includes(forwarder.kycStatus)) {
    forwarder.kycStatus = 'VERIFIED';
    forwarder.isVerified = true;
  }
  if (commissionRate !== undefined) forwarder.commissionRate = Number(commissionRate);

  await forwarder.save();

  // Notification in-app & e-mail au transitaire lors de la validation KYC ou changement d'état
  const recipientEmail = forwarder.email || forwarder.user?.email || '';
  const ownerUserId = forwarder.user?._id || forwarder.user;

  if (status !== prevStatus || kycStatus !== prevKyc) {
    let notifTitle = `Statut Transitaire mis à jour : ${forwarder.status}`;
    let notifBody = `Le statut de votre compte transitaire (${forwarder.companyName}) est désormais : ${forwarder.status}.`;
    if (forwarder.status === 'APPROVED' && (kycStatus === 'VERIFIED' || prevStatus !== 'APPROVED')) {
      notifTitle = `✅ Compte Transitaire & KYC validés - ${forwarder.companyName}`;
      notifBody = `Félicitations ! Vos documents KYC ont été vérifiés et votre compte transitaire "${forwarder.companyName}" est maintenant actif. Vous apparaissez désormais auprès des acheteurs internationaux et pouvez recevoir des commandes.`;
    } else if (forwarder.status === 'REJECTED' || forwarder.kycStatus === 'REJECTED') {
      notifTitle = `❌ Dossier KYC Transitaire refusé - ${forwarder.companyName}`;
      notifBody = `Votre dossier KYC transitaire n'a pas été approuvé${rejectionReason ? ` : ${rejectionReason}` : ''}. Veuillez mettre à jour vos documents depuis votre dashboard.`;
    } else if (forwarder.status === 'SUSPENDED' || forwarder.status === 'DISABLED') {
      notifTitle = `⚠️ Compte Transitaire désactivé - ${forwarder.companyName}`;
      notifBody = `Votre compte transitaire "${forwarder.companyName}" a été temporairement désactivé par l'administrateur.`;
    }

    if (ownerUserId) {
      await createNotification('SYSTEM', notifTitle, notifBody, forwarder._id, ownerUserId).catch(() => {});
      const io = req.app.get('io');
      if (io) {
        io.to(`user_${ownerUserId}`).emit('forwarderStatusUpdated', {
          forwarderId: forwarder._id,
          status: forwarder.status,
          kycStatus: forwarder.kycStatus,
          isVerified: forwarder.isVerified
        });
      }
    }

    if (recipientEmail) {
      await sendGenericEmailNotification({
        to: recipientEmail,
        subject: notifTitle,
        title: notifTitle,
        textBody: notifBody
      }).catch(() => {});
    }
  }

  res.json({
    success: true,
    message: `Statut transitaire mis à jour : ${forwarder.status}`,
    forwarder
  });
});

// @desc    Admin: Create a new forwarder directly with login credentials & goods-type per-kg pricing
// @route   POST /api/forwarders/admin/create
// @access  Private/Admin
const adminCreateForwarder = asyncHandler(async (req, res) => {
  const {
    fullName,
    email,
    password,
    phone,
    country = 'Cameroun',
    companyName,
    description = '',
    whatsapp = '',
    headquarters,
    warehouses = [],
    routes = [],
    services = ['AIR_FREIGHT', 'SEA_FREIGHT', 'CUSTOMS_CLEARING', 'GROUPAGE'],
    goodsTypePricing = [],
    customsPricingConfig = {},
    internationalCarriers = [],
    extraFeesConfig = {},
    commissionRate = 5,
    autoApprove = true
  } = req.body;

  if (!email || !companyName || !phone) {
    res.status(400);
    throw new Error('Nom de l\'entreprise, email et téléphone sont requis.');
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const plainPassword = (password && String(password).trim().length >= 6)
    ? String(password).trim()
    : `Fwd@${Math.floor(100000 + Math.random() * 900000)}`;

  let userDoc = await User.findOne({ email: cleanEmail });
  if (userDoc) {
    const existingFwd = await Forwarder.findOne({ user: userDoc._id });
    if (existingFwd) {
      res.status(400);
      throw new Error(`Un transitaire existe déjà pour l'adresse email ${cleanEmail}.`);
    }
    if (password && String(password).trim().length >= 6) {
      const salt = await bcrypt.genSalt(10);
      userDoc.password = await bcrypt.hash(plainPassword, salt);
    }
    if (userDoc.role !== 'ADMIN' && userDoc.role !== 'SUPER_ADMIN') {
      userDoc.role = 'FORWARDER';
    }
    userDoc.fullName = fullName || userDoc.fullName || companyName;
    userDoc.phone = phone || userDoc.phone;
    userDoc.country = country || userDoc.country || 'Cameroun';
    userDoc.originCountry = country || userDoc.originCountry || 'Cameroun';
    await userDoc.save();
  } else {
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(plainPassword, salt);
    userDoc = await User.create({
      fullName: fullName || companyName,
      email: cleanEmail,
      password: hashedPassword,
      phone,
      country,
      originCountry: country,
      role: 'FORWARDER',
      isVerified: true
    });
  }

  let baseSlug = String(companyName)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'transitaire';
  let slug = baseSlug;
  let counter = 1;
  while (await Forwarder.findOne({ slug })) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  const cleanGoodsPricing = Array.isArray(goodsTypePricing)
    ? goodsTypePricing
        .filter((g) => g && String(g.goodsType || '').trim())
        .map((g) => ({
          goodsType: String(g.goodsType).trim(),
          mode: ['AIR_FREIGHT', 'SEA_FREIGHT', 'LAND_FREIGHT', 'EXPRESS'].includes(g.mode) ? g.mode : 'AIR_FREIGHT',
          pricePerKgXaf: Math.max(0, Number(g.pricePerKgXaf) || 0),
          minWeightKg: Math.max(0, Number(g.minWeightKg) || 1),
          notes: String(g.notes || '').trim()
        }))
    : [];

  const cleanCarriers = Array.isArray(internationalCarriers)
    ? internationalCarriers
        .filter((c) => c && String(c.name || '').trim())
        .map((c) => ({
          code: String(c.code || c.name).trim().toUpperCase().replace(/[^A-Z0-9_]+/g, '_'),
          name: String(c.name).trim(),
          mode: ['AIR_FREIGHT', 'SEA_FREIGHT', 'LAND_FREIGHT', 'EXPRESS'].includes(c.mode) ? c.mode : 'AIR_FREIGHT',
          feeXaf: Math.max(0, Number(c.feeXaf) || 0),
          estimatedDays: String(c.estimatedDays || '').trim(),
          enabled: c.enabled !== false,
          notes: String(c.notes || '').trim()
        }))
    : [];

  const cleanWarehouses = Array.isArray(warehouses) && warehouses.length > 0
    ? warehouses.filter((w) => w && w.name && w.address).map((w) => ({
        ...w,
        country: w.country || 'Chine',
        city: w.city || 'Guangzhou',
        contactPhone: w.contactPhone || phone
      }))
    : [{
        name: `Entrepôt Principal - ${companyName}`,
        country: 'Chine',
        city: 'Guangzhou',
        address: 'Baiyun International Cargo Hub',
        contactPerson: fullName || companyName,
        contactPhone: phone,
        markingCodePrefix: companyName.slice(0, 3).toUpperCase()
      }];

  const cleanRoutes = Array.isArray(routes) && routes.length > 0
    ? routes.filter((r) => r && r.originCountry && r.destinationCountry).map((r) => ({
        originCountry: r.originCountry,
        destinationCountry: r.destinationCountry,
        destinationCity: r.destinationCity || 'Douala',
        mode: ['AIR_FREIGHT', 'SEA_FREIGHT', 'LAND_FREIGHT', 'EXPRESS'].includes(r.mode) ? r.mode : 'AIR_FREIGHT',
        pricePerKg: Math.max(0, Number(r.pricePerKg) || 0),
        pricePerCbm: Math.max(0, Number(r.pricePerCbm) || 0),
        minBillingAmount: Math.max(0, Number(r.minBillingAmount) || 0),
        estimatedDaysMin: Number(r.estimatedDaysMin) || 7,
        estimatedDaysMax: Number(r.estimatedDaysMax) || 14,
        includesCustoms: r.includesCustoms === true
      }))
    : [{
        originCountry: 'Chine',
        destinationCountry: country || 'Cameroun',
        destinationCity: headquarters?.city || 'Douala',
        mode: 'AIR_FREIGHT',
        pricePerKg: cleanGoodsPricing[0]?.pricePerKgXaf || 8500,
        minBillingAmount: 10000,
        estimatedDaysMin: 7,
        estimatedDaysMax: 12,
        includesCustoms: Boolean(customsPricingConfig?.ddpEnabled)
      }];

  const forwarder = await Forwarder.create({
    user: userDoc._id,
    companyName: String(companyName).trim(),
    slug,
    description: description || `Transitaire partenaire agréé ${companyName}`,
    phone,
    whatsapp: whatsapp || phone,
    email: cleanEmail,
    headquarters: (headquarters && typeof headquarters === 'object')
      ? headquarters
      : { country: country || 'Cameroun', city: 'Douala', address: typeof headquarters === 'string' ? headquarters : '' },
    warehouses: cleanWarehouses,
    routes: cleanRoutes,
    services: Array.isArray(services) ? services : ['AIR_FREIGHT', 'SEA_FREIGHT', 'CUSTOMS_CLEARING'],
    goodsTypePricing: cleanGoodsPricing,
    customsPricingConfig: {
      ddpEnabled: Boolean(customsPricingConfig?.ddpEnabled),
      ddpFixedFeeXaf: Math.max(0, Number(customsPricingConfig?.ddpFixedFeeXaf) || 0),
      ddpPercentage: Math.max(0, Number(customsPricingConfig?.ddpPercentage) || 0),
      ddpNote: String(customsPricingConfig?.ddpNote || ''),
      dapEnabled: Boolean(customsPricingConfig?.dapEnabled),
      dapFixedFeeXaf: Math.max(0, Number(customsPricingConfig?.dapFixedFeeXaf) || 0),
      dapPercentage: Math.max(0, Number(customsPricingConfig?.dapPercentage) || 0),
      dapNote: String(customsPricingConfig?.dapNote || '')
    },
    internationalCarriers: cleanCarriers,
    extraFeesConfig: {
      packagingFeeXaf: Math.max(0, Number(extraFeesConfig?.packagingFeeXaf) || 0),
      storagePerDayXaf: Math.max(0, Number(extraFeesConfig?.storagePerDayXaf) || 0),
      customsHandlingFeeXaf: Math.max(0, Number(extraFeesConfig?.customsHandlingFeeXaf) || 0),
      insurancePercentage: Math.max(0, Number(extraFeesConfig?.insurancePercentage) || 0)
    },
    commissionRate: Number(commissionRate) >= 0 ? Number(commissionRate) : 5,
    kycStatus: autoApprove ? 'VERIFIED' : 'PENDING',
    status: autoApprove ? 'APPROVED' : 'PENDING',
    isVerified: Boolean(autoApprove)
  });

  userDoc.forwarder = forwarder._id;
  await userDoc.save();

  res.status(201).json({
    success: true,
    message: 'Transitaire créé avec succès par l\'administrateur !',
    forwarder,
    credentials: {
      email: cleanEmail,
      password: plainPassword,
      fullName: userDoc.fullName
    }
  });
});

// @desc    Admin: Update forwarder tariffs, goodsTypePricing, DDP/DAP, carriers, warehouses
// @route   PUT /api/forwarders/admin/:id
// @access  Private/Admin
const adminUpdateForwarder = asyncHandler(async (req, res) => {
  const forwarder = await Forwarder.findById(req.params.id);
  if (!forwarder) {
    res.status(404);
    throw new Error('Transitaire introuvable');
  }

  const {
    companyName,
    description,
    phone,
    whatsapp,
    email,
    headquarters,
    warehouses,
    routes,
    services,
    goodsTypePricing,
    customsPricingConfig,
    internationalCarriers,
    extraFeesConfig,
    commissionRate
  } = req.body;

  if (companyName) forwarder.companyName = companyName;
  if (description !== undefined) forwarder.description = description;
  if (phone) forwarder.phone = phone;
  if (whatsapp !== undefined) forwarder.whatsapp = whatsapp;
  if (email) forwarder.email = email;
  if (headquarters) forwarder.headquarters = headquarters;
  if (Array.isArray(warehouses)) forwarder.warehouses = warehouses;
  if (Array.isArray(routes)) forwarder.routes = routes;
  if (Array.isArray(services)) forwarder.services = services;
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
  if (customsPricingConfig && typeof customsPricingConfig === 'object') {
    forwarder.customsPricingConfig = { ...(forwarder.customsPricingConfig?.toObject?.() || {}), ...customsPricingConfig };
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
  if (extraFeesConfig && typeof extraFeesConfig === 'object') {
    forwarder.extraFeesConfig = { ...(forwarder.extraFeesConfig?.toObject?.() || {}), ...extraFeesConfig };
  }
  if (commissionRate !== undefined) forwarder.commissionRate = Number(commissionRate);

  await forwarder.save();
  res.json({ success: true, message: 'Transitaire mis à jour', forwarder });
});

// @desc    Admin: Delete forwarder
// @route   DELETE /api/forwarders/admin/:id
// @access  Private/Admin
const adminDeleteForwarder = asyncHandler(async (req, res) => {
  const forwarder = await Forwarder.findByIdAndDelete(req.params.id);
  if (!forwarder) {
    res.status(404);
    throw new Error('Transitaire introuvable');
  }
  res.json({ success: true, message: 'Transitaire supprimé' });
});

module.exports = {
  getForwarders,
  getForwarderById,
  getMyForwarderProfile,
  registerForwarder,
  updateForwarderProfile,
  addForwarderReview,
  adminGetForwarders,
  adminCreateForwarder,
  adminUpdateForwarder,
  adminUpdateForwarderStatus,
  adminDeleteForwarder
};
