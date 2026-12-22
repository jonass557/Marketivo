const asyncHandler = require('express-async-handler');
const bcrypt = require('bcryptjs');
const dns = require('dns').promises;
const User = require('../models/User');
const Vendor = require('../models/Vendor');
const Product = require('../models/Product');
const Order = require('../models/Order');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const UserSubscription = require('../models/UserSubscription');
const PlanPayment = require('../models/PlanPayment');
const Settings = require('../models/Settings');
const Coupon = require('../models/Coupon');
const axios = require('axios');
const { creditAdminWallet } = require('../services/walletService');
const generateToken = require('../utils/generateToken');
const resolveActiveVendor = require('../utils/resolveActiveVendor');

// Fonction pour générer un slug
const generateSlug = (name) => {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
};

// @desc    Register as vendor
// @route   POST /api/vendors/register
// @access  Public
const registerVendor = asyncHandler(async (req, res) => {
  const {
    fullName, email, password, shopName, phone, whatsapp, city, country,
    residenceCountry, originCountry, shippingCountries, preferredCurrency, payoutMethod,
    businessType, description, planId, duration, planPaymentRef, paymentReference
  } = req.body;

  if (!fullName || !email || !password || !shopName || !phone) {
    res.status(400);
    throw new Error('Veuillez remplir tous les champs requis');
  }

  const resolvedOrigin = (originCountry || country || 'Cameroun').trim();
  const resolvedResidence = (residenceCountry || country || 'Cameroun').trim();
  const platformSettings = await Settings.findById('main').lean();
  const blockedCountries = (platformSettings?.restrictedCountries || []).map(c => c.toLowerCase().trim());
  if (
    blockedCountries.includes(resolvedOrigin.toLowerCase()) ||
    blockedCountries.includes(resolvedResidence.toLowerCase())
  ) {
    res.status(403);
    throw new Error('Les inscriptions depuis ce pays sont temporairement restreintes pour des raisons de conformité.');
  }

  const userExists = await User.findOne({ email });
  if (userExists) {
    res.status(400);
    throw new Error('Cet email est déjà utilisé');
  }

  const shopExists = await Vendor.findOne({ shopName });
  if (shopExists) {
    res.status(400);
    throw new Error('Ce nom de boutique est déjà pris');
  }

  // Déterminer le plan choisi et vérifier le paiement préalable si plan payant
  let selectedPlan = null;
  if (planId) {
    selectedPlan = await SubscriptionPlan.findById(planId);
  }
  if (!selectedPlan) {
    selectedPlan = await SubscriptionPlan.findOne({ isFree: true, isActive: true });
  }

  let verifiedPlanPayment = null;
  if (selectedPlan && !selectedPlan.isFree && Number(selectedPlan.price) > 0) {
    const refCode = (planPaymentRef || paymentReference || '').trim();
    if (!refCode) {
      res.status(402);
      throw new Error('Paiement requis : veuillez d\'abord payer ce plan avant de créer votre compte et votre boutique.');
    }

    verifiedPlanPayment = await PlanPayment.findOne({
      $or: [
        { externalReference: refCode },
        { providerReference: refCode }
      ]
    });

    if (!verifiedPlanPayment || verifiedPlanPayment.plan.toString() !== selectedPlan._id.toString()) {
      res.status(402);
      throw new Error('Référence de paiement invalide pour le plan sélectionné.');
    }

    if (verifiedPlanPayment.usedByVendor) {
      res.status(400);
      throw new Error('Ce paiement a déjà été utilisé pour activer une boutique.');
    }

    // Dernière vérification en direct auprès d'iKeepay si le webhook n'est pas encore arrivé
    if (verifiedPlanPayment.status === 'PENDING' && verifiedPlanPayment.paymentMethod === 'ikeepay') {
      const settings = await Settings.findById('main');
      if (settings?.ikeepaySecretKey) {
        try {
          const resp = await axios.get(
            `https://api.ikeepay.com/h2h-verify/${encodeURIComponent(verifiedPlanPayment.externalReference)}`,
            { headers: { 'x-api-key': settings.ikeepaySecretKey }, timeout: 15000 }
          );
          const txData = resp.data?.data || resp.data || {};
          const txStatus = (txData?.status || '').toLowerCase();
          if (txStatus === 'completed' || txStatus === 'success') {
            verifiedPlanPayment.status = 'PAID';
            verifiedPlanPayment.paidAt = new Date();
            if (txData?.provider_reference) {
              verifiedPlanPayment.providerReference = txData.provider_reference;
            }
            await verifiedPlanPayment.save();
          }
        } catch (e) {
          // ignore
        }
      }
    }

    if (verifiedPlanPayment.status !== 'PAID') {
      res.status(402);
      throw new Error('Votre paiement n\'est pas encore confirmé. Veuillez finaliser le paiement avant de créer votre boutique.');
    }
  }

  // Générer slug unique pour la boutique
  let baseSlug = generateSlug(shopName);
  let slug = baseSlug;
  let counter = 1;
  while (await Vendor.findOne({ slug })) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);

  // Créer le user avec rôle VENDOR
  const user = await User.create({
    fullName,
    email,
    password: hashedPassword,
    phone,
    role: 'VENDOR'
  });

  const isForeign = resolvedOrigin.toLowerCase() !== 'cameroun' || resolvedResidence.toLowerCase() !== 'cameroun';
  const defaultCap = isForeign ? Number(platformSettings?.newForeignVendorSalesCap ?? 500000) : 0;

  // Créer le profil vendeur
  const vendor = await Vendor.create({
    user: user._id,
    shopName,
    slug,
    description: description || '',
    phone,
    whatsapp: whatsapp || phone,
    email,
    city: city || '',
    country: resolvedResidence,
    residenceCountry: resolvedResidence,
    originCountry: resolvedOrigin,
    shippingCountries: Array.isArray(shippingCountries) && shippingCountries.length > 0 ? shippingCountries : ['Cameroun', resolvedOrigin],
    isInternational: isForeign,
    isForeignVendor: isForeign,
    monthlySalesCap: defaultCap,
    preferredCurrency: (preferredCurrency || 'XAF').toUpperCase(),
    preferredSettlementCurrency: (preferredCurrency || 'XAF').toUpperCase(),
    payoutMethod: ['MOBILE_MONEY', 'BANK_TRANSFER', 'WISE', 'PAYONEER'].includes(payoutMethod) ? payoutMethod : (isForeign ? 'BANK_TRANSFER' : 'MOBILE_MONEY'),
    businessType: businessType || 'individual',
    visibilityScore: selectedPlan ? (selectedPlan.visibilityLevel || 1) * 25 : 25,
    status: 'APPROVED'
  });

  // Lier le vendor au user
  user.vendor = vendor._id;
  await user.save();

  if (selectedPlan) {
    const startDate = new Date();
    startDate.setHours(0, 0, 0, 0);

    const effectiveDuration = verifiedPlanPayment?.duration || duration || 'monthly';
    const endDate = new Date(startDate);
    if (selectedPlan.isFree) {
      endDate.setFullYear(endDate.getFullYear() + 10);
    } else if (effectiveDuration === 'quarterly') {
      endDate.setDate(endDate.getDate() + 90);
    } else {
      endDate.setDate(endDate.getDate() + (selectedPlan.duration || 30));
    }

    const paidAmount = verifiedPlanPayment ? verifiedPlanPayment.amount : 0;

    await UserSubscription.create({
      vendor: vendor._id,
      plan: selectedPlan._id,
      planSnapshot: {
        name: selectedPlan.name,
        price: selectedPlan.price,
        commission: selectedPlan.commission,
        maxProducts: selectedPlan.maxProducts,
        visibilityLevel: selectedPlan.visibilityLevel,
        chatPriority: selectedPlan.chatPriority,
        supportPremium: selectedPlan.supportPremium
      },
      status: 'ACTIVE',
      startDate,
      endDate,
      paymentMethod: verifiedPlanPayment ? 'mobile_money' : 'free',
      paymentReference: verifiedPlanPayment ? verifiedPlanPayment.externalReference : '',
      amountPaid: paidAmount,
      currency: verifiedPlanPayment?.currency || selectedPlan.currency || 'XAF'
    });

    if (verifiedPlanPayment) {
      verifiedPlanPayment.usedByVendor = vendor._id;
      verifiedPlanPayment.usedAt = new Date();
      await verifiedPlanPayment.save();

      if (paidAmount > 0) {
        try {
          await creditAdminWallet({
            type: 'SUBSCRIPTION_REVENUE',
            amount: paidAmount,
            reference: verifiedPlanPayment.externalReference,
            description: `Abonnement vendeur "${selectedPlan.name}" à l'inscription - ${vendor.shopName}`
          });
        } catch (wErr) {
          console.error('Erreur crédit portefeuille admin inscription plan:', wErr);
        }
      }
    }
  }

  res.status(201).json({
    id: user._id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    vendor: {
      id: vendor._id,
      shopName: vendor.shopName,
      slug: vendor.slug,
      status: vendor.status
    },
    token: generateToken(user._id)
  });
});

// @desc    Get vendor profile (own)
// @route   GET /api/vendors/me
// @access  Private/Vendor
const getMyVendorProfile = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user, { path: 'user', select: 'fullName email' });

  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  // Récupérer l'abonnement actif
  const subscription = await UserSubscription.findOne({
    vendor: vendor._id,
    status: 'ACTIVE'
  }).populate('plan');

  // Compter les produits + nombre total de boutiques du vendeur + limite admin
  const [productCount, totalShops, settings] = await Promise.all([
    Product.countDocuments({ vendor: vendor._id }),
    Vendor.countDocuments({ user: req.user._id }),
    Settings.findById('main').select('maxShopsPerVendor').lean()
  ]);

  res.json({
    ...vendor.toObject(),
    id: vendor._id,
    subscription: subscription || null,
    productCount,
    totalShops,
    maxShopsPerVendor: settings?.maxShopsPerVendor || 3
  });
});

// @desc    Update vendor profile
// @route   PUT /api/vendors/me
// @access  Private/Vendor
const updateVendorProfile = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);

  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  const {
    shopName, description, logo, banner, phone, whatsapp, address, city, country,
    residenceCountry, originCountry, shippingCountries, preferredCurrency, preferredSettlementCurrency,
    payoutMethod, payoutDetails, shippingRatesByCountry,
    socialLinks, acceptedPayments, physicalDeliveryConfig, accentColor, tagline, theme
  } = req.body;

  if (shopName && shopName !== vendor.shopName) {
    const shopExists = await Vendor.findOne({ shopName, _id: { $ne: vendor._id } });
    if (shopExists) {
      res.status(400);
      throw new Error('Ce nom de boutique est déjà pris');
    }
    vendor.shopName = shopName;
    // Mettre à jour le slug
    let baseSlug = generateSlug(shopName);
    let slug = baseSlug;
    let counter = 1;
    while (await Vendor.findOne({ slug, _id: { $ne: vendor._id } })) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }
    vendor.slug = slug;
  }

  if (description !== undefined) vendor.description = description;
  if (logo !== undefined) vendor.logo = logo;
  if (banner !== undefined) vendor.banner = banner;
  if (phone !== undefined) vendor.phone = phone;
  if (whatsapp !== undefined) vendor.whatsapp = whatsapp;
  if (address !== undefined) vendor.address = address;
  if (city !== undefined) vendor.city = city;
  if (country !== undefined) vendor.country = country;
  if (residenceCountry !== undefined) vendor.residenceCountry = residenceCountry;
  if (originCountry !== undefined) {
    vendor.originCountry = originCountry;
    const foreign = originCountry.trim().toLowerCase() !== 'cameroun';
    vendor.isInternational = foreign;
    vendor.isForeignVendor = foreign;
  }
  if (Array.isArray(shippingCountries)) vendor.shippingCountries = shippingCountries;
  if (preferredCurrency !== undefined) vendor.preferredCurrency = String(preferredCurrency).toUpperCase();
  if (preferredSettlementCurrency !== undefined) vendor.preferredSettlementCurrency = String(preferredSettlementCurrency).toUpperCase();
  if (payoutMethod && ['MOBILE_MONEY', 'BANK_TRANSFER', 'WISE', 'PAYONEER'].includes(payoutMethod)) vendor.payoutMethod = payoutMethod;
  if (payoutDetails && typeof payoutDetails === 'object') {
    vendor.payoutDetails = { ...(vendor.payoutDetails?.toObject?.() || vendor.payoutDetails || {}), ...payoutDetails };
  }
  if (Array.isArray(shippingRatesByCountry)) vendor.shippingRatesByCountry = shippingRatesByCountry;
  if (accentColor !== undefined) vendor.accentColor = accentColor;
  if (tagline !== undefined) vendor.tagline = tagline;
  if (theme !== undefined) vendor.theme = theme;
  if (socialLinks !== undefined) vendor.socialLinks = { ...vendor.socialLinks?.toObject?.() || {}, ...socialLinks };
  if (acceptedPayments !== undefined) vendor.acceptedPayments = acceptedPayments;
  if (physicalDeliveryConfig && typeof physicalDeliveryConfig === 'object') {
    const existingCfg = vendor.physicalDeliveryConfig?.toObject?.() || vendor.physicalDeliveryConfig || {};
    const incomingModes = physicalDeliveryConfig.modes || {};
    const existingModes = existingCfg.modes || {};
    vendor.physicalDeliveryConfig = {
      defaultDeliveryMethod: ['', 'STANDARD', 'EXPRESS', 'PICKUP'].includes(physicalDeliveryConfig.defaultDeliveryMethod)
        ? physicalDeliveryConfig.defaultDeliveryMethod
        : (existingCfg.defaultDeliveryMethod || ''),
      modes: {
        STANDARD: { ...(existingModes.STANDARD || {}), ...(incomingModes.STANDARD || {}) },
        EXPRESS: { ...(existingModes.EXPRESS || {}), ...(incomingModes.EXPRESS || {}) },
        PICKUP: { ...(existingModes.PICKUP || {}), ...(incomingModes.PICKUP || {}) }
      }
    };
  }

  await vendor.save();

  res.json({ ...vendor.toObject(), id: vendor._id });
});

const buildPublicShopPayload = async (vendor, reqQuery) => {
  const { page = 1, limit = 20, category, sort } = reqQuery;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  let query = { vendor: vendor._id, isApproved: true };
  if (category) {
    const Category = require('../models/Category');
    const cat = await Category.findOne({ slug: category });
    if (cat) query.category = cat._id;
  }

  let sortOption = { createdAt: -1 };
  if (sort === 'price-low') sortOption = { price: 1 };
  else if (sort === 'price-high') sortOption = { price: -1 };
  else if (sort === 'popular') sortOption = { isPopular: -1 };

  const products = await Product.find(query)
    .populate('category')
    .sort(sortOption)
    .skip(skip)
    .limit(parseInt(limit))
    .lean();

  const total = await Product.countDocuments(query);

  return {
    vendor: {
      id: vendor._id,
      shopName: vendor.shopName,
      slug: vendor.slug,
      customDomain: vendor.customDomain || '',
      customDomainStatus: vendor.customDomainStatus || 'NONE',
      tagline: vendor.tagline || '',
      accentColor: vendor.accentColor || '#f97316',
      description: vendor.description,
      logo: vendor.logo,
      banner: vendor.banner,
      rating: vendor.rating,
      totalReviews: vendor.totalReviews,
      totalSales: vendor.totalSales,
      badges: vendor.badges,
      isOnline: vendor.isOnline,
      lastSeen: vendor.lastSeen,
      city: vendor.city,
      country: vendor.country,
      phone: vendor.phone,
      whatsapp: vendor.whatsapp,
      socialLinks: vendor.socialLinks,
      acceptedPayments: vendor.acceptedPayments,
      userId: vendor.user?._id || vendor.user
    },
    products: products.map(p => ({ ...p, id: p._id })),
    page: parseInt(page),
    pages: Math.ceil(total / parseInt(limit)),
    total
  };
};

// @desc    Get public vendor shop by slug
// @route   GET /api/vendors/shop/:slug
// @access  Public
const getVendorShop = asyncHandler(async (req, res) => {
  const vendor = await Vendor.findOne({ slug: req.params.slug, status: 'APPROVED' })
    .populate('user', 'fullName');

  if (!vendor) {
    res.status(404);
    throw new Error('Boutique non trouvée');
  }

  const payload = await buildPublicShopPayload(vendor, req.query);
  res.json(payload);
});

// @desc    Get public vendor shop by custom domain
// @route   GET /api/vendors/by-domain/:domain
// @access  Public
const getVendorShopByDomain = asyncHandler(async (req, res) => {
  const cleanDomain = String(req.params.domain || '')
    .toLowerCase()
    .replace(/^www\./, '')
    .trim();

  const vendor = await Vendor.findOne({
    customDomain: { $in: [cleanDomain, `www.${cleanDomain}`] },
    status: 'APPROVED'
  }).populate('user', 'fullName');

  if (!vendor) {
    res.status(404);
    throw new Error('Aucune boutique connectée à ce domaine');
  }

  const payload = await buildPublicShopPayload(vendor, req.query);
  res.json(payload);
});

// @desc    Get all vendors (public listing)
// @route   GET /api/vendors
// @access  Public
const getVendors = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, search, city } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  let query = { status: 'APPROVED' };

  if (search) {
    query.$or = [
      { shopName: { $regex: search, $options: 'i' } },
      { description: { $regex: search, $options: 'i' } }
    ];
  }
  if (city) {
    query.city = { $regex: city, $options: 'i' };
  }

  const vendors = await Vendor.find(query)
    .populate('user', 'fullName')
    .sort({ visibilityScore: -1, rating: -1 })
    .skip(skip)
    .limit(parseInt(limit))
    .lean();

  const total = await Vendor.countDocuments(query);

  res.json({
    vendors: vendors.map(v => ({ ...v, id: v._id })),
    page: parseInt(page),
    pages: Math.ceil(total / parseInt(limit)),
    total
  });
});

// @desc    Get vendor dashboard stats
// @route   GET /api/vendors/me/stats
// @access  Private/Vendor
const getVendorStats = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  const totalProducts = await Product.countDocuments({ vendor: vendor._id });
  const physicalProducts = await Product.countDocuments({ vendor: vendor._id, productType: 'PHYSICAL' });
  const digitalProducts = await Product.countDocuments({ vendor: vendor._id, productType: 'DIGITAL' });
  
  // Commandes contenant des produits de ce vendeur
  const orders = await Order.find({ 'items.vendor': vendor._id });
  const totalOrders = orders.length;
  
  let totalRevenue = 0;
  let totalCommission = 0;
  let physicalRevenue = 0;
  let digitalRevenue = 0;
  let physicalSales = 0;
  let digitalSales = 0;

  orders.forEach(order => {
    order.items.forEach(item => {
      if (item.vendor && item.vendor.toString() === vendor._id.toString()) {
        const itemTotal = item.price * item.quantity;
        totalRevenue += itemTotal;
        totalCommission += item.commissionAmount || 0;

        if (item.productType === 'DIGITAL') {
          digitalRevenue += itemTotal;
          digitalSales += item.quantity;
        } else {
          physicalRevenue += itemTotal;
          physicalSales += item.quantity;
        }
      }
    });
  });

  const pendingOrders = orders.filter(o => ['PENDING', 'AWAITING_VENDOR_CONFIRMATION'].includes(o.status)).length;
  const deliveredOrders = orders.filter(o => ['DELIVERED', 'DELIVERED_PAID', 'COMPLETED'].includes(o.status)).length;
  const localCodOrdersCount = orders.filter(o => !o.isInternationalOrder && !o.isDigitalOnly).length;
  const localCodPendingVendorCount = orders.filter(o => ['AWAITING_VENDOR_CONFIRMATION', 'PENDING', 'CONFIRMED', 'PREPARING'].includes(o.status) && !o.isInternationalOrder && !o.isDigitalOnly).length;
  const internationalOrdersCount = orders.filter(o => Boolean(o.isInternationalOrder)).length;

  const [ownDriversCount, couponsCount] = await Promise.all([
    User.countDocuments({ role: 'DELIVERY_AGENT', 'deliveryProfile.ownerVendor': vendor._id }),
    Coupon.countDocuments({ vendor: vendor._id })
  ]);

  // Abonnement actif
  const subscription = await UserSubscription.findOne({
    vendor: vendor._id,
    status: 'ACTIVE'
  }).populate('plan');

  res.json({
    totalProducts,
    physicalProducts,
    digitalProducts,
    totalOrders,
    totalRevenue,
    totalCommission,
    netRevenue: totalRevenue - totalCommission,
    physicalRevenue,
    digitalRevenue,
    physicalSales,
    digitalSales,
    pendingOrders,
    deliveredOrders,
    localCodOrdersCount,
    localCodPendingVendorCount,
    internationalOrdersCount,
    ownDriversCount,
    couponsCount,
    rating: vendor.rating,
    totalReviews: vendor.totalReviews,
    kycStatus: vendor.kycStatus || 'NOT_SUBMITTED',
    payoutsBlocked: vendor.payoutsBlocked !== false,
    kycRejectionReason: vendor.kycRejectionReason || '',
    subscription: subscription ? {
      planName: subscription.planSnapshot.name,
      price: subscription.planSnapshot.price ?? 0,
      endDate: subscription.endDate,
      commission: subscription.planSnapshot.commission,
      maxProducts: subscription.planSnapshot.maxProducts
    } : null
  });
});

// @desc    Get vendor orders
// @route   GET /api/vendors/me/orders
// @access  Private/Vendor
const getVendorOrders = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  const { status, page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  let query = { 'items.vendor': vendor._id };
  if (status) query.status = status;

  const orders = await Order.find(query)
    .populate('user', 'fullName email phone country')
    .populate('items.product', 'name images price slug originCountry productType')
    .populate('shipmentFolder', 'folderNumber status selectedWarehouse vendorPreparation actualWeightKg deliveryConfirmationCode')
    .populate('forwarder', 'companyName phone email')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit))
    .lean();

  const total = await Order.countDocuments(query);

  // Filtrer pour ne montrer que les items du vendeur
  const vendorOrders = orders.map(order => ({
    ...order,
    id: order._id,
    items: order.items.filter(item => 
      item.vendor && item.vendor.toString() === vendor._id.toString()
    )
  }));

  res.json({
    orders: vendorOrders,
    page: parseInt(page),
    pages: Math.ceil(total / parseInt(limit)),
    total
  });
});

// ===== ADMIN ENDPOINTS =====

// @desc    Get all vendors (admin)
// @route   GET /api/vendors/admin/all
// @access  Private/Admin
const getAllVendorsAdmin = asyncHandler(async (req, res) => {
  const { status, page = 1, limit = 20, search } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  let query = {};
  if (status) query.status = status;
  if (search) {
    query.$or = [
      { shopName: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } }
    ];
  }

  const vendors = await Vendor.find(query)
    .populate('user', 'fullName email')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit))
    .lean();

  const total = await Vendor.countDocuments(query);

  // Pour chaque vendeur, récupérer le nombre de produits et l'abonnement
  const vendorsWithDetails = await Promise.all(vendors.map(async (v) => {
    const productCount = await Product.countDocuments({ vendor: v._id });
    const subscription = await UserSubscription.findOne({
      vendor: v._id,
      status: 'ACTIVE'
    }).populate('plan', 'name');

    return {
      ...v,
      id: v._id,
      productCount,
      currentPlan: subscription ? subscription.planSnapshot.name : 'Aucun'
    };
  }));

  res.json({
    vendors: vendorsWithDetails,
    page: parseInt(page),
    pages: Math.ceil(total / parseInt(limit)),
    total
  });
});

// @desc    Update vendor status (admin)
// @route   PUT /api/vendors/admin/:id/status
// @access  Private/Admin
const updateVendorStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  const validStatuses = ['PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED'];

  if (!validStatuses.includes(status)) {
    res.status(400);
    throw new Error('Statut invalide');
  }

  const vendor = await Vendor.findById(req.params.id);
  if (!vendor) {
    res.status(404);
    throw new Error('Vendeur non trouvé');
  }

  vendor.status = status;
  if (status === 'APPROVED' && !vendor.badges.includes('VERIFIED')) {
    vendor.badges.push('VERIFIED');
  }
  await vendor.save();

  // Notifier le vendeur via WebSocket
  const io = req.app.get('io');
  if (io) {
    io.to(`user_${vendor.user}`).emit('vendorStatusUpdated', { status });
  }

  res.json({ ...vendor.toObject(), id: vendor._id });
});

// @desc    Update vendor commission override (admin)
// @route   PUT /api/vendors/admin/:id/commission
// @access  Private/Admin
const updateVendorCommission = asyncHandler(async (req, res) => {
  const { commission } = req.body;

  const vendor = await Vendor.findById(req.params.id);
  if (!vendor) {
    res.status(404);
    throw new Error('Vendeur non trouvé');
  }

  vendor.commissionOverride = commission !== null ? commission : null;
  await vendor.save();

  res.json({ ...vendor.toObject(), id: vendor._id });
});

// @desc    Get top vendors (public – homepage)
// @route   GET /api/vendors/top
// @access  Public
const getTopVendors = asyncHandler(async (req, res) => {
  const limit = parseInt(req.query.limit) || 8;

  const vendors = await Vendor.find({ status: 'APPROVED' })
    .populate('user', 'fullName')
    .sort({ rating: -1, totalSales: -1, totalReviews: -1 })
    .limit(limit)
    .lean();

  // Ajouter le nombre de produits pour chaque vendeur
  const vendorsWithCount = await Promise.all(vendors.map(async (v) => {
    const productCount = await Product.countDocuments({ vendor: v._id });
    return { ...v, id: v._id, productCount };
  }));

  res.json(vendorsWithCount);
});

// @desc    Submit KYC documents (CNI + Selfie)
// @route   POST /api/vendors/kyc
// @access  Private/Vendor
const submitKYC = asyncHandler(async (req, res) => {
  const {
    kycIdDocument,
    idDocument,
    kycSelfie,
    selfie,
    kycBusinessDocument,
    kycAddressProof,
    kycDocuments,
    notes,
    kycNotes,
    businessType
  } = req.body;

  const finalIdDoc = (kycIdDocument || idDocument || '').trim();
  const finalSelfie = (kycSelfie || selfie || '').trim();

  if (!finalIdDoc || !finalSelfie) {
    res.status(400);
    throw new Error('Veuillez fournir la pièce d\'identité (CNI/Passeport) et le selfie');
  }

  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  const isForeign = Boolean(vendor.isForeignVendor || (vendor.originCountry && vendor.originCountry.toLowerCase() !== 'cameroun'));
  if (isForeign && (!(kycBusinessDocument || vendor.kycBusinessDocument) || !(kycAddressProof || vendor.kycAddressProof))) {
    res.status(400);
    throw new Error('Vendeur international : veuillez fournir le registre de commerce (ou justificatif d\'entreprise) et le justificatif de domicile en plus de la pièce d\'identité et du selfie.');
  }

  vendor.idDocument = finalIdDoc;
  vendor.kycIdDocument = finalIdDoc;
  vendor.kycSelfie = finalSelfie;
  if (kycBusinessDocument !== undefined) vendor.kycBusinessDocument = kycBusinessDocument;
  if (kycAddressProof !== undefined) vendor.kycAddressProof = kycAddressProof;
  if (notes !== undefined || kycNotes !== undefined) vendor.kycNotes = (kycNotes || notes || '').trim();
  if (businessType) vendor.businessType = businessType;

  // Construire la liste consolidée de tous les documents soumis pour l'examen admin
  const consolidatedDocs = [];
  consolidatedDocs.push({ label: 'Pièce d\'identité (CNI / Passeport)', url: finalIdDoc, uploadedAt: new Date() });
  consolidatedDocs.push({ label: 'Photo Selfie avec pièce', url: finalSelfie, uploadedAt: new Date() });
  if (vendor.kycBusinessDocument) {
    consolidatedDocs.push({ label: 'Registre de commerce / Justificatif d\'activité', url: vendor.kycBusinessDocument, uploadedAt: new Date() });
  }
  if (vendor.kycAddressProof) {
    consolidatedDocs.push({ label: 'Justificatif de domicile', url: vendor.kycAddressProof, uploadedAt: new Date() });
  }
  if (Array.isArray(kycDocuments)) {
    kycDocuments.forEach((doc, idx) => {
      const docUrl = typeof doc === 'string' ? doc : doc?.url;
      if (docUrl && !consolidatedDocs.some(d => d.url === docUrl)) {
        consolidatedDocs.push({
          label: doc?.label || `Document complémentaire #${idx + 1}`,
          url: docUrl,
          fileName: doc?.fileName || '',
          uploadedAt: new Date()
        });
      }
    });
  }
  vendor.kycDocuments = consolidatedDocs;

  vendor.kycStatus = 'PENDING';
  vendor.kycSubmittedAt = new Date();
  vendor.payoutsBlocked = true; // Reste bloqué jusqu'à approbation admin
  vendor.kycRejectionReason = '';

  await vendor.save();

  res.json({
    success: true,
    message: 'Dossier KYC soumis avec succès. L\'administrateur va examiner tous vos documents sous 24-48h.',
    kycStatus: vendor.kycStatus,
    kycSubmittedAt: vendor.kycSubmittedAt,
    kycDocuments: vendor.kycDocuments,
    payoutsBlocked: vendor.payoutsBlocked
  });
});

// @desc    Get vendor KYC status
// @route   GET /api/vendors/kyc
// @access  Private/Vendor
const getKYCStatus = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  res.json({
    kycStatus: vendor.kycStatus || 'NOT_SUBMITTED',
    kycIdDocument: vendor.kycIdDocument || vendor.idDocument || '',
    kycSelfie: vendor.kycSelfie || '',
    kycBusinessDocument: vendor.kycBusinessDocument || '',
    kycAddressProof: vendor.kycAddressProof || '',
    kycDocuments: vendor.kycDocuments || [],
    kycNotes: vendor.kycNotes || '',
    kycSubmittedAt: vendor.kycSubmittedAt,
    kycVerifiedAt: vendor.kycVerifiedAt,
    kycRejectionReason: vendor.kycRejectionReason || '',
    payoutsBlocked: vendor.payoutsBlocked !== false
  });
});

// @desc    Admin update vendor KYC status (Approve / Reject) or toggle payout block
// @route   PUT /api/vendors/admin/:id/kyc
// @access  Private/Admin
const adminUpdateKYC = asyncHandler(async (req, res) => {
  const { status, kycStatus, payoutsBlocked, rejectionReason } = req.body;
  const targetKycStatus = status || kycStatus;
  const vendor = await Vendor.findById(req.params.id);

  if (!vendor) {
    res.status(404);
    throw new Error('Vendeur non trouvé');
  }

  // Permettre uniquement de bloquer/débloquer les retraits sans changer le statut KYC
  if (!targetKycStatus && payoutsBlocked !== undefined) {
    vendor.payoutsBlocked = Boolean(payoutsBlocked);
    await vendor.save();
    return res.json({
      success: true,
      message: vendor.payoutsBlocked ? 'Retraits vendeur bloqués' : 'Retraits vendeur débloqués',
      vendor: {
        id: vendor._id,
        shopName: vendor.shopName,
        kycStatus: vendor.kycStatus,
        payoutsBlocked: vendor.payoutsBlocked,
        kycRejectionReason: vendor.kycRejectionReason
      }
    });
  }

  if (targetKycStatus === 'VERIFIED') {
    vendor.kycStatus = 'VERIFIED';
    vendor.isVerified = true;
    vendor.payoutsBlocked = false; // Débloque les retraits !
    vendor.kycVerifiedAt = new Date();
    vendor.kycRejectionReason = '';
    if (!vendor.badges.includes('VERIFIED')) {
      vendor.badges.push('VERIFIED');
    }
  } else if (targetKycStatus === 'REJECTED') {
    vendor.kycStatus = 'REJECTED';
    vendor.isVerified = false;
    vendor.payoutsBlocked = true;
    vendor.kycRejectionReason = rejectionReason || 'Documents non conformes ou illisibles';
    vendor.badges = vendor.badges.filter(b => b !== 'VERIFIED');
  } else {
    res.status(400);
    throw new Error('Statut KYC invalide (doit être VERIFIED ou REJECTED)');
  }

  await vendor.save();

  // Synchroniser le statut KYC sur toutes les boutiques appartenant au même vendeur
  if (vendor.user) {
    await Vendor.updateMany(
      { user: vendor.user, _id: { $ne: vendor._id } },
      {
        $set: {
          kycStatus: vendor.kycStatus,
          isVerified: vendor.isVerified,
          payoutsBlocked: vendor.payoutsBlocked,
          kycVerifiedAt: vendor.kycVerifiedAt,
          kycRejectionReason: vendor.kycRejectionReason
        }
      }
    );
  }

  res.json({
    success: true,
    message: targetKycStatus === 'VERIFIED' ? 'KYC validé, retraits débloqués' : 'KYC rejeté',
    vendor: {
      id: vendor._id,
      shopName: vendor.shopName,
      kycStatus: vendor.kycStatus,
      payoutsBlocked: vendor.payoutsBlocked,
      kycRejectionReason: vendor.kycRejectionReason
    }
  });
});

// ===== MULTI-BOUTIQUES & DOMAINE PERSONNALISÉ =====

// @desc    Get all shops belonging to the logged-in vendor
// @route   GET /api/vendors/shops
// @access  Private/Vendor
const getMyShops = asyncHandler(async (req, res) => {
  const [shops, settings] = await Promise.all([
    Vendor.find({ user: req.user._id }).sort({ createdAt: 1 }).lean(),
    Settings.findById('main').select('maxShopsPerVendor').lean()
  ]);

  const activeVendor = await resolveActiveVendor(req.user);
  const maxShops = settings?.maxShopsPerVendor || 3;

  res.json({
    shops: shops.map(s => ({ ...s, id: s._id })),
    activeVendorId: activeVendor?._id || null,
    maxShopsPerVendor: maxShops,
    canCreateMore: shops.length < maxShops
  });
});

// @desc    Create an additional shop for the logged-in vendor
// @route   POST /api/vendors/shops
// @access  Private/Vendor
const createAdditionalShop = asyncHandler(async (req, res) => {
  const { shopName, phone, whatsapp, city, country, description, tagline, accentColor } = req.body;

  if (!shopName || !shopName.trim()) {
    res.status(400);
    throw new Error('Le nom de la boutique est requis');
  }

  const [existingCount, settings, existingVerifiedShop] = await Promise.all([
    Vendor.countDocuments({ user: req.user._id }),
    Settings.findById('main').select('maxShopsPerVendor').lean(),
    Vendor.findOne({ user: req.user._id, kycStatus: 'VERIFIED' }).lean()
  ]);

  const maxShops = settings?.maxShopsPerVendor || 3;
  if (existingCount >= maxShops) {
    res.status(400);
    throw new Error(`Limite atteinte : un vendeur peut créer au maximum ${maxShops} boutique(s) selon les paramètres de l'administrateur.`);
  }

  const cleanName = shopName.trim();
  const nameTaken = await Vendor.findOne({ shopName: cleanName });
  if (nameTaken) {
    res.status(400);
    throw new Error('Ce nom de boutique est déjà utilisé');
  }

  let baseSlug = generateSlug(cleanName);
  let slug = baseSlug;
  let counter = 1;
  while (await Vendor.findOne({ slug })) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  const primaryShop = await Vendor.findOne({ user: req.user._id }).sort({ createdAt: 1 }).lean();

  const newShop = await Vendor.create({
    user: req.user._id,
    shopName: cleanName,
    slug,
    description: description || '',
    tagline: tagline || '',
    accentColor: accentColor || '#f97316',
    phone: phone || primaryShop?.phone || req.user.phone || '000000000',
    whatsapp: whatsapp || phone || primaryShop?.whatsapp || '',
    email: req.user.email,
    city: city || primaryShop?.city || '',
    country: country || primaryShop?.country || 'Cameroun',
    businessType: primaryShop?.businessType || 'individual',
    status: 'APPROVED',
    // Hériter du KYC s'il a déjà été validé sur le compte vendeur
    kycStatus: existingVerifiedShop ? 'VERIFIED' : 'NOT_SUBMITTED',
    isVerified: Boolean(existingVerifiedShop),
    payoutsBlocked: !existingVerifiedShop,
    kycIdDocument: existingVerifiedShop?.kycIdDocument || '',
    kycSelfie: existingVerifiedShop?.kycSelfie || '',
    kycVerifiedAt: existingVerifiedShop?.kycVerifiedAt || undefined,
    badges: existingVerifiedShop ? ['VERIFIED'] : []
  });

  // Assigner le plan gratuit par défaut sur la nouvelle boutique
  const freePlan = await SubscriptionPlan.findOne({ isFree: true, isActive: true });
  if (freePlan) {
    const startDate = new Date();
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(startDate);
    endDate.setFullYear(endDate.getFullYear() + 10);

    await UserSubscription.create({
      vendor: newShop._id,
      plan: freePlan._id,
      planSnapshot: {
        name: freePlan.name,
        price: 0,
        commission: freePlan.commission,
        maxProducts: freePlan.maxProducts,
        visibilityLevel: freePlan.visibilityLevel,
        chatPriority: freePlan.chatPriority,
        supportPremium: freePlan.supportPremium
      },
      status: 'ACTIVE',
      startDate,
      endDate,
      paymentMethod: 'free',
      amountPaid: 0
    });
  }

  // Basculer sur la nouvelle boutique comme boutique active
  await User.findByIdAndUpdate(req.user._id, { vendor: newShop._id });

  res.status(201).json({
    message: `Boutique "${newShop.shopName}" créée avec succès`,
    shop: { ...newShop.toObject(), id: newShop._id }
  });
});

// @desc    Switch active shop for logged-in vendor
// @route   PUT /api/vendors/shops/:id/switch
// @access  Private/Vendor
const switchActiveShop = asyncHandler(async (req, res) => {
  const shop = await Vendor.findOne({ _id: req.params.id, user: req.user._id });
  if (!shop) {
    res.status(404);
    throw new Error('Boutique introuvable ou non autorisée');
  }

  await User.findByIdAndUpdate(req.user._id, { vendor: shop._id });

  res.json({
    message: `Boutique active changée vers "${shop.shopName}"`,
    activeVendorId: shop._id,
    shop: { ...shop.toObject(), id: shop._id }
  });
});

// @desc    Connect or remove a custom domain for active shop
// @route   PUT /api/vendors/me/domain
// @access  Private/Vendor
const updateCustomDomain = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  const raw = String(req.body.customDomain || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');

  if (!raw) {
    vendor.customDomain = '';
    vendor.customDomainStatus = 'NONE';
    vendor.customDomainVerifiedAt = undefined;
    await vendor.save();
    return res.json({
      message: 'Nom de domaine personnalisé déconnecté',
      customDomain: '',
      customDomainStatus: 'NONE'
    });
  }

  const domainRegex = /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/;
  if (!domainRegex.test(raw)) {
    res.status(400);
    throw new Error('Format de nom de domaine invalide (ex: boutique.monsite.com ou maboutique.com)');
  }

  const taken = await Vendor.findOne({ customDomain: raw, _id: { $ne: vendor._id } });
  if (taken) {
    res.status(400);
    throw new Error('Ce nom de domaine est déjà connecté à une autre boutique');
  }

  vendor.customDomain = raw;
  vendor.customDomainStatus = 'PENDING_DNS';
  vendor.customDomainVerifiedAt = undefined;
  await vendor.save();

  res.json({
    message: 'Domaine enregistré ! Configurez vos enregistrements DNS puis cliquez sur Vérifier le domaine.',
    customDomain: vendor.customDomain,
    customDomainStatus: vendor.customDomainStatus
  });
});

// @desc    Verify DNS pointing for active shop custom domain
// @route   POST /api/vendors/me/domain/verify
// @access  Private/Vendor
const verifyCustomDomain = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);
  if (!vendor || !vendor.customDomain) {
    res.status(400);
    throw new Error('Aucun nom de domaine configuré pour cette boutique');
  }

  let verified = false;
  let details = '';

  try {
    const cnames = await dns.resolveCname(vendor.customDomain).catch(() => []);
    const ips = await dns.resolve4(vendor.customDomain).catch(() => []);
    if (cnames.some(c => /vercel|marketivo|onrender/i.test(c)) || ips.includes('76.76.21.21')) {
      verified = true;
      details = cnames.length ? `CNAME -> ${cnames.join(', ')}` : `A -> ${ips.join(', ')}`;
    } else if (cnames.length > 0 || ips.length > 0) {
      details = `DNS actuel détecté (${cnames[0] || ips[0]}). Pointez vers cname.vercel-dns.com ou 76.76.21.21.`;
    } else {
      details = 'Aucun enregistrement DNS CNAME/A détecté pour le moment.';
    }
  } catch (e) {
    details = 'Impossible de résoudre ce domaine pour le moment.';
  }

  if (verified) {
    vendor.customDomainStatus = 'VERIFIED';
    vendor.customDomainVerifiedAt = new Date();
    await vendor.save();
  }

  res.json({
    verified,
    customDomain: vendor.customDomain,
    customDomainStatus: vendor.customDomainStatus,
    details,
    message: verified
      ? `Domaine ${vendor.customDomain} vérifié et connecté !`
      : details
  });
});

// @desc    Admin update vendor progressive monthly sales cap (Section 15.1)
// @route   PUT /api/vendors/admin/:id/sales-cap
// @access  Private/Admin
const updateVendorSalesCap = asyncHandler(async (req, res) => {
  const { monthlySalesCap } = req.body;
  const vendor = await Vendor.findById(req.params.id);
  if (!vendor) {
    res.status(404);
    throw new Error('Vendeur non trouvé');
  }
  vendor.monthlySalesCap = Math.max(0, Number(monthlySalesCap) || 0);
  await vendor.save();
  res.json({ success: true, monthlySalesCap: vendor.monthlySalesCap, vendor: { ...vendor.toObject(), id: vendor._id } });
});

module.exports = {
  registerVendor,
  getMyVendorProfile,
  updateVendorProfile,
  getVendorShop,
  getVendorShopByDomain,
  getVendors,
  getTopVendors,
  getVendorStats,
  getVendorOrders,
  getAllVendorsAdmin,
  updateVendorStatus,
  updateVendorCommission,
  updateVendorSalesCap,
  submitKYC,
  getKYCStatus,
  adminUpdateKYC,
  getMyShops,
  createAdditionalShop,
  switchActiveShop,
  updateCustomDomain,
  verifyCustomDomain
};
