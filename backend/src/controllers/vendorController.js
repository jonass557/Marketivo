const asyncHandler = require('express-async-handler');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Vendor = require('../models/Vendor');
const Product = require('../models/Product');
const Order = require('../models/Order');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const UserSubscription = require('../models/UserSubscription');
const PlanPayment = require('../models/PlanPayment');
const Settings = require('../models/Settings');
const axios = require('axios');
const { creditAdminWallet } = require('../services/walletService');
const generateToken = require('../utils/generateToken');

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
    businessType, description, planId, duration, planPaymentRef, paymentReference
  } = req.body;

  if (!fullName || !email || !password || !shopName || !phone) {
    res.status(400);
    throw new Error('Veuillez remplir tous les champs requis');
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
    country: country || 'Cameroun',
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
  const vendor = await Vendor.findOne({ user: req.user._id }).populate('user', 'fullName email');

  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  // Récupérer l'abonnement actif
  const subscription = await UserSubscription.findOne({
    vendor: vendor._id,
    status: 'ACTIVE'
  }).populate('plan');

  // Compter les produits
  const productCount = await Product.countDocuments({ vendor: vendor._id });

  res.json({
    ...vendor.toObject(),
    id: vendor._id,
    subscription: subscription || null,
    productCount
  });
});

// @desc    Update vendor profile
// @route   PUT /api/vendors/me
// @access  Private/Vendor
const updateVendorProfile = asyncHandler(async (req, res) => {
  const vendor = await Vendor.findOne({ user: req.user._id });

  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  const { shopName, description, logo, banner, phone, whatsapp, address, city, country, socialLinks, acceptedPayments, accentColor, tagline, theme } = req.body;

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
  if (accentColor !== undefined) vendor.accentColor = accentColor;
  if (tagline !== undefined) vendor.tagline = tagline;
  if (theme !== undefined) vendor.theme = theme;
  if (socialLinks !== undefined) vendor.socialLinks = { ...vendor.socialLinks?.toObject?.() || {}, ...socialLinks };
  if (acceptedPayments !== undefined) vendor.acceptedPayments = acceptedPayments;

  await vendor.save();

  res.json({ ...vendor.toObject(), id: vendor._id });
});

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

  // Récupérer les produits du vendeur
  const { page = 1, limit = 20, category, sort } = req.query;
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

  res.json({
    vendor: {
      id: vendor._id,
      shopName: vendor.shopName,
      slug: vendor.slug,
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
      userId: vendor.user._id
    },
    products: products.map(p => ({ ...p, id: p._id })),
    page: parseInt(page),
    pages: Math.ceil(total / parseInt(limit)),
    total
  });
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
  const vendor = await Vendor.findOne({ user: req.user._id });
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

  const pendingOrders = orders.filter(o => o.status === 'PENDING').length;
  const deliveredOrders = orders.filter(o => o.status === 'DELIVERED').length;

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
    rating: vendor.rating,
    totalReviews: vendor.totalReviews,
    kycStatus: vendor.kycStatus || 'NOT_SUBMITTED',
    payoutsBlocked: vendor.payoutsBlocked !== false,
    kycRejectionReason: vendor.kycRejectionReason || '',
    subscription: subscription ? {
      planName: subscription.planSnapshot.name,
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
  const vendor = await Vendor.findOne({ user: req.user._id });
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  const { status, page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  let query = { 'items.vendor': vendor._id };
  if (status) query.status = status;

  const orders = await Order.find(query)
    .populate('user', 'fullName email phone')
    .populate('items.product')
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

  const vendor = await Vendor.findOne({ user: req.user._id });
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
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
  const vendor = await Vendor.findOne({ user: req.user._id });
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

module.exports = {
  registerVendor,
  getMyVendorProfile,
  updateVendorProfile,
  getVendorShop,
  getVendors,
  getTopVendors,
  getVendorStats,
  getVendorOrders,
  getAllVendorsAdmin,
  updateVendorStatus,
  updateVendorCommission,
  submitKYC,
  getKYCStatus,
  adminUpdateKYC
};
