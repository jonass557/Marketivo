const asyncHandler = require('express-async-handler');
const Forwarder = require('../models/Forwarder');
const ShipmentFolder = require('../models/ShipmentFolder');
const User = require('../models/User');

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
    managerIdDoc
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
    liabilityTerms,
    avgDeliveryDays,
    businessRegistrationNumber,
    transportLicenseDoc,
    managerIdDoc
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
  if (liabilityTerms !== undefined) forwarder.liabilityTerms = liabilityTerms;
  if (avgDeliveryDays !== undefined) forwarder.avgDeliveryDays = Number(avgDeliveryDays) || 10;
  if (businessRegistrationNumber) forwarder.businessRegistrationNumber = businessRegistrationNumber;
  if (transportLicenseDoc) forwarder.transportLicenseDoc = transportLicenseDoc;
  if (managerIdDoc) forwarder.managerIdDoc = managerIdDoc;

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
    ShipmentFolder.find().select('forwarder status estimatedArrivalDate deliveredAt dispute').lean()
  ]);

  const enriched = forwarders.map((f) => {
    const mine = allShipments.filter(s => s.forwarder && s.forwarder.toString() === f._id.toString());
    const nonCancelled = mine.filter(s => s.status !== 'CANCELLED').length;
    const completed = mine.filter(s => ['DELIVERED', 'COMPLETED'].includes(s.status)).length;
    const delayed = mine.filter(s => s.estimatedArrivalDate && s.deliveredAt && new Date(s.deliveredAt) > new Date(s.estimatedArrivalDate)).length;
    const disputed = mine.filter(s => s.status === 'DISPUTED' || s.dispute?.isOpen).length;
    return {
      ...f,
      metrics: {
        totalFolders: mine.length,
        completedCount: completed,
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
  const { status, isVerified, kycStatus, commissionRate } = req.body;
  const forwarder = await Forwarder.findById(req.params.id);

  if (!forwarder) {
    res.status(404);
    throw new Error('Transitaire introuvable');
  }

  if (status) forwarder.status = status;
  if (isVerified !== undefined) forwarder.isVerified = isVerified;
  if (kycStatus) {
    forwarder.kycStatus = kycStatus;
    if (kycStatus === 'VERIFIED') forwarder.isVerified = true;
  }
  if (status === 'APPROVED' && forwarder.kycStatus === 'PENDING') {
    forwarder.kycStatus = 'VERIFIED';
    forwarder.isVerified = true;
  }
  if (commissionRate !== undefined) forwarder.commissionRate = Number(commissionRate);

  await forwarder.save();

  res.json({
    success: true,
    message: `Statut transitaire mis à jour : ${forwarder.status}`,
    forwarder
  });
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
  adminUpdateForwarderStatus,
  adminDeleteForwarder
};
