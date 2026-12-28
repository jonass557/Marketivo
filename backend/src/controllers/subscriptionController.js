const asyncHandler = require('express-async-handler');
const axios = require('axios');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const UserSubscription = require('../models/UserSubscription');
const PlanPayment = require('../models/PlanPayment');
const Settings = require('../models/Settings');
const Vendor = require('../models/Vendor');
const Product = require('../models/Product');
const { creditAdminWallet } = require('../services/walletService');
const resolveActiveVendor = require('../utils/resolveActiveVendor');
const {
  formatIkeepayPhone,
  resolveIkeepayCurrency,
  extractIkeepayTxStatus,
  extractIkeepayProviderRef,
  extractIkeepayPaymentLink
} = require('../utils/ikeepayHelper');

const IKEEPAY_BASE_URL = 'https://api.ikeepay.com';

// ===== PUBLIC ENDPOINTS =====

const ensureDefaultRolePlans = async () => {
  // Initialiser des plans par défaut pour Transitaire et Livreur s'il n'en existe aucun pour ces rôles
  const fwdCount = await SubscriptionPlan.countDocuments({ targetRole: 'FORWARDER' });
  if (fwdCount === 0) {
    await SubscriptionPlan.insertMany([
      {
        name: 'Transitaire Standard',
        slug: 'transitaire-standard',
        targetRole: 'FORWARDER',
        description: 'Accès complet au Hub Transitaire, publication de tarifs aériens/maritimes et réception de dossiers internationaux.',
        price: 15000,
        currency: 'XAF',
        duration: 30,
        commission: 5,
        maxProducts: 0,
        visibilityLevel: 2,
        advantages: ['Badge Transitaire Partenaire', 'Gestion des entrepôts & devis PDF', 'Portefeuille & retraits directs', 'Chat acheteur/vendeur'],
        priority: 10,
        isFree: false,
        isRecommended: true,
        isActive: true,
        color: '#2563eb',
        icon: 'rocket'
      },
      {
        name: 'Transitaire Entreprise Pro',
        slug: 'transitaire-entreprise-pro',
        targetRole: 'FORWARDER',
        description: 'Priorité dans le sélecteur Checkout international, commission réduite et gestion d\'équipe d\'agents.',
        price: 35000,
        currency: 'XAF',
        duration: 30,
        commission: 3,
        maxProducts: 0,
        visibilityLevel: 4,
        advantages: ['Priorité Checkout Acheteur', 'Multi-entrepôts & Équipe d\'agents', 'Commission plateforme réduite (3%)', 'Support prioritaire'],
        priority: 11,
        isFree: false,
        isRecommended: false,
        isActive: true,
        color: '#4f46e5',
        icon: 'trophy'
      }
    ]).catch(() => {});
  }

  const drvCount = await SubscriptionPlan.countDocuments({ targetRole: 'DELIVERY_AGENT' });
  if (drvCount === 0) {
    await SubscriptionPlan.insertMany([
      {
        name: 'Livreur Partenaire Standard',
        slug: 'livreur-partenaire-standard',
        targetRole: 'DELIVERY_AGENT',
        description: 'Recevez les missions locales de livraison dans votre ville et encaissez vos commissions.',
        price: 2000,
        currency: 'XAF',
        duration: 30,
        commission: 5,
        maxProducts: 0,
        visibilityLevel: 2,
        advantages: ['Réception missions COD locales', 'Portefeuille & retraits Mobile Money', 'Chat direct Administrateur & Client'],
        priority: 20,
        isFree: false,
        isRecommended: true,
        isActive: true,
        color: '#10b981',
        icon: 'flame'
      },
      {
        name: 'Livreur Express VIP',
        slug: 'livreur-express-vip',
        targetRole: 'DELIVERY_AGENT',
        description: 'Priorité sur les courses express et frais de retrait réduits.',
        price: 5000,
        currency: 'XAF',
        duration: 30,
        commission: 2,
        maxProducts: 0,
        visibilityLevel: 4,
        advantages: ['Priorité missions Express', 'Commission réduite', 'Badge Livreur Vérifié VIP'],
        priority: 21,
        isFree: false,
        isRecommended: false,
        isActive: true,
        color: '#059669',
        icon: 'trophy'
      }
    ]).catch(() => {});
  }
};

// @desc    Get all active subscription plans
// @route   GET /api/subscriptions/plans
// @access  Public
const getActivePlans = asyncHandler(async (req, res) => {
  await ensureDefaultRolePlans();
  const query = { isActive: true };
  if (req.query.role) {
    const cleanRole = String(req.query.role).toUpperCase();
    if (cleanRole === 'VENDOR') {
      query.$or = [{ targetRole: 'VENDOR' }, { targetRole: { $exists: false } }, { targetRole: null }];
    } else if (['FORWARDER', 'DELIVERY_AGENT'].includes(cleanRole)) {
      query.targetRole = cleanRole;
    }
  }
  const plans = await SubscriptionPlan.find(query)
    .sort({ priority: 1, price: 1 })
    .lean();

  res.json(plans.map(p => ({ ...p, targetRole: p.targetRole || 'VENDOR', id: p._id })));
});

// ===== VENDOR ENDPOINTS =====

// @desc    Get my current subscription
// @route   GET /api/subscriptions/me
// @access  Private/Vendor
const getMySubscription = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  const subscription = await UserSubscription.findOne({
    vendor: vendor._id,
    status: 'ACTIVE'
  }).populate('plan');

  const history = await UserSubscription.find({ vendor: vendor._id })
    .populate('plan', 'name price')
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();

  res.json({
    current: subscription ? { ...subscription.toObject(), id: subscription._id } : null,
    history: history.map(h => ({ ...h, id: h._id }))
  });
});

// @desc    Subscribe to a plan
// @route   POST /api/subscriptions/subscribe
// @access  Private/Vendor
const subscribeToPlan = asyncHandler(async (req, res) => {
  const { planId, paymentMethod, paymentReference, duration } = req.body;

  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  if (vendor.status !== 'APPROVED') {
    res.status(400);
    throw new Error('Votre boutique doit être approuvée avant de souscrire à un abonnement');
  }

  const plan = await SubscriptionPlan.findById(planId);
  if (!plan) {
    res.status(404);
    throw new Error('Plan non trouvé');
  }

  if (!plan.isActive) {
    res.status(400);
    throw new Error('Ce plan n\'est plus disponible');
  }

  if (plan.isFree) {
    res.status(400);
    throw new Error('Vous avez déjà le plan gratuit par défaut');
  }

  // Désactiver l'abonnement actuel
  await UserSubscription.updateMany(
    { vendor: vendor._id, status: 'ACTIVE' },
    { status: 'EXPIRED' }
  );

  // Calculer la durée
  const durationDays = duration === 'quarterly' ? 90 : plan.duration;
  const price = duration === 'quarterly' ? plan.price * 3 * 0.9 : plan.price; // 10% de réduction trimestriel

  const startDate = new Date();
  const endDate = new Date();
  endDate.setDate(endDate.getDate() + durationDays);

  const subscription = await UserSubscription.create({
    vendor: vendor._id,
    plan: plan._id,
    planSnapshot: {
      name: plan.name,
      price: plan.price,
      commission: plan.commission,
      maxProducts: plan.maxProducts,
      visibilityLevel: plan.visibilityLevel,
      chatPriority: plan.chatPriority,
      supportPremium: plan.supportPremium
    },
    status: 'ACTIVE',
    startDate,
    endDate,
    paymentMethod: paymentMethod || 'mobile_money',
    paymentReference: paymentReference || '',
    amountPaid: price,
    currency: plan.currency
  });

  // Mettre à jour le score de visibilité du vendeur
  vendor.visibilityScore = plan.visibilityLevel * 25;
  await vendor.save();

  // Mettre à jour la visibilité des produits du vendeur
  await Product.updateMany(
    { vendor: vendor._id },
    { visibilityScore: plan.visibilityLevel * 25 }
  );

  // Créditer le portefeuille administrateur avec le montant de la souscription vendeur
  if (price > 0) {
    await creditAdminWallet({
      type: 'SUBSCRIPTION_REVENUE',
      amount: price,
      reference: paymentReference || subscription._id.toString(),
      description: `Abonnement vendeur "${plan.name}" (${duration === 'quarterly' ? 'Trimestriel' : 'Mensuel'}) - ${vendor.shopName}`
    });
  }

  const populated = await UserSubscription.findById(subscription._id).populate('plan');

  res.status(201).json({ ...populated.toObject(), id: populated._id });
});

// ===== ADMIN ENDPOINTS =====

// @desc    Get all plans (admin, including inactive)
// @route   GET /api/subscriptions/admin/plans
// @access  Private/Admin
const getAllPlansAdmin = asyncHandler(async (req, res) => {
  await ensureDefaultRolePlans();
  const query = {};
  if (req.query.role && req.query.role !== 'ALL') {
    const cleanRole = String(req.query.role).toUpperCase();
    if (cleanRole === 'VENDOR') {
      query.$or = [{ targetRole: 'VENDOR' }, { targetRole: { $exists: false } }, { targetRole: null }];
    } else if (['FORWARDER', 'DELIVERY_AGENT'].includes(cleanRole)) {
      query.targetRole = cleanRole;
    }
  }
  const plans = await SubscriptionPlan.find(query)
    .sort({ priority: 1, createdAt: 1 })
    .lean();

  // Pour chaque plan, compter les abonnés actifs
  const plansWithStats = await Promise.all(plans.map(async (plan) => {
    const activeSubscribers = await UserSubscription.countDocuments({
      plan: plan._id,
      status: 'ACTIVE'
    });
    return { ...plan, targetRole: plan.targetRole || 'VENDOR', id: plan._id, activeSubscribers };
  }));

  res.json(plansWithStats);
});

// @desc    Create a subscription plan (admin)
// @route   POST /api/subscriptions/admin/plans
// @access  Private/Admin
const createPlan = asyncHandler(async (req, res) => {
  const {
    name, description, price, currency, duration, commission,
    maxProducts, visibilityLevel, advantages, priority,
    chatIncluded, chatPriority, supportPremium,
    isFree, isRecommended, color, icon, targetRole = 'VENDOR'
  } = req.body;

  const normalizedRole = ['VENDOR', 'FORWARDER', 'DELIVERY_AGENT'].includes(String(targetRole).toUpperCase())
    ? String(targetRole).toUpperCase()
    : 'VENDOR';

  if (!name || price === undefined || commission === undefined) {
    res.status(400);
    throw new Error('Nom, prix et commission sont requis');
  }

  // Générer slug
  const slug = name.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

  const existingSlug = await SubscriptionPlan.findOne({ slug });
  if (existingSlug) {
    res.status(400);
    throw new Error('Un plan avec ce nom existe déjà');
  }

  if (isRecommended) {
    await SubscriptionPlan.updateMany({ targetRole: normalizedRole }, { isRecommended: false });
  }

  const plan = await SubscriptionPlan.create({
    name,
    slug,
    targetRole: normalizedRole,
    description: description || '',
    price: parseFloat(price),
    currency: currency || 'XAF',
    duration: parseInt(duration) || 30,
    commission: parseFloat(commission),
    maxProducts: parseInt(maxProducts) || 0,
    visibilityLevel: parseInt(visibilityLevel) || 1,
    advantages: advantages || [],
    priority: parseInt(priority) || 0,
    chatIncluded: chatIncluded !== false,
    chatPriority: chatPriority || false,
    supportPremium: supportPremium || false,
    isFree: isFree || false,
    isRecommended: isRecommended || false,
    color: color || '#6b7280',
    icon: icon || ''
  });

  res.status(201).json({ ...plan.toObject(), id: plan._id });
});

// @desc    Update a subscription plan (admin)
// @route   PUT /api/subscriptions/admin/plans/:id
// @access  Private/Admin
const updatePlan = asyncHandler(async (req, res) => {
  const plan = await SubscriptionPlan.findById(req.params.id);
  if (!plan) {
    res.status(404);
    throw new Error('Plan non trouvé');
  }

  const fields = [
    'name', 'description', 'price', 'currency', 'duration', 'commission',
    'maxProducts', 'visibilityLevel', 'advantages', 'priority',
    'chatIncluded', 'chatPriority', 'supportPremium',
    'isActive', 'isFree', 'isRecommended', 'color', 'icon', 'targetRole'
  ];

  // Si on change le nom, vérifier l'unicité et mettre à jour le slug
  if (req.body.name && req.body.name.trim() !== plan.name) {
    const newSlug = req.body.name.toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const slugConflict = await SubscriptionPlan.findOne({ slug: newSlug, _id: { $ne: plan._id } });
    if (slugConflict) {
      res.status(400);
      throw new Error('Un autre plan avec ce nom existe déjà');
    }
    plan.slug = newSlug;
  }

  if (req.body.isRecommended === true) {
    await SubscriptionPlan.updateMany({ _id: { $ne: plan._id } }, { isRecommended: false });
  }

  fields.forEach(field => {
    if (req.body[field] !== undefined) {
      plan[field] = req.body[field];
    }
  });

  await plan.save();

  res.json({ ...plan.toObject(), id: plan._id });
});

// @desc    Toggle plan active status (admin) - autorisé pour TOUT plan (gratuit ou payant)
// @route   PUT /api/subscriptions/admin/plans/:id/toggle
// @access  Private/Admin
const togglePlanStatus = asyncHandler(async (req, res) => {
  const plan = await SubscriptionPlan.findById(req.params.id);
  if (!plan) {
    res.status(404);
    throw new Error('Plan non trouvé');
  }

  plan.isActive = !plan.isActive;
  await plan.save();

  res.json({
    ...plan.toObject(),
    id: plan._id,
    message: plan.isActive
      ? `Plan "${plan.name}" réactivé et visible sur le site`
      : `Plan "${plan.name}" désactivé et retiré de l'accueil`
  });
});

// @desc    Set plan as recommended (admin)
// @route   PUT /api/subscriptions/admin/plans/:id/recommend
// @access  Private/Admin
const setRecommended = asyncHandler(async (req, res) => {
  // Retirer "recommandé" de tous les plans
  await SubscriptionPlan.updateMany({}, { isRecommended: false });

  const plan = await SubscriptionPlan.findById(req.params.id);
  if (!plan) {
    res.status(404);
    throw new Error('Plan non trouvé');
  }

  plan.isRecommended = true;
  await plan.save();

  res.json({ ...plan.toObject(), id: plan._id });
});

// @desc    Delete/archive a plan (admin)
// @route   DELETE /api/subscriptions/admin/plans/:id
// @access  Private/Admin
const deletePlan = asyncHandler(async (req, res) => {
  const plan = await SubscriptionPlan.findById(req.params.id);
  if (!plan) {
    res.status(404);
    throw new Error('Plan non trouvé');
  }

  if (plan.isFree) {
    res.status(400);
    throw new Error('Le plan gratuit ne peut pas être supprimé');
  }

  // Vérifier s'il y a des abonnés actifs
  const activeSubscribers = await UserSubscription.countDocuments({
    plan: plan._id,
    status: 'ACTIVE'
  });

  if (activeSubscribers > 0) {
    // Archiver au lieu de supprimer
    plan.isActive = false;
    await plan.save();
    res.json({ message: 'Plan archivé (des abonnés actifs existent)', archived: true });
  } else {
    await SubscriptionPlan.findByIdAndDelete(req.params.id);
    res.json({ message: 'Plan supprimé' });
  }
});

// @desc    Get all subscriptions (admin)
// @route   GET /api/subscriptions/admin/subscriptions
// @access  Private/Admin
const getAllSubscriptions = asyncHandler(async (req, res) => {
  const { status, planId, page = 1, limit = 50 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  let query = {};
  if (status && status !== 'ALL') query.status = status;
  if (planId && planId !== 'ALL') query.plan = planId;

  const subscriptions = await UserSubscription.find(query)
    .populate('vendor', 'shopName slug email phone city')
    .populate('plan', 'name price duration commission color')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit))
    .lean();

  const total = await UserSubscription.countDocuments(query);

  res.json({
    subscriptions: subscriptions.map(s => ({ ...s, id: s._id })),
    page: parseInt(page),
    pages: Math.ceil(total / parseInt(limit)),
    total
  });
});

// @desc    Check and expire subscriptions (cron job / admin trigger)
// @route   POST /api/subscriptions/admin/check-expiry
// @access  Private/Admin
const checkExpiredSubscriptions = asyncHandler(async (req, res) => {
  const now = new Date();

  // Trouver les abonnements expirés
  const expired = await UserSubscription.find({
    status: 'ACTIVE',
    endDate: { $lt: now }
  }).populate('vendor');

  let count = 0;

  for (const sub of expired) {
    sub.status = 'EXPIRED';
    await sub.save();

    // Rétrograder le vendeur vers le plan gratuit
    const freePlan = await SubscriptionPlan.findOne({ isFree: true, isActive: true });
    if (freePlan && sub.vendor) {
      const endDate = new Date();
      endDate.setFullYear(endDate.getFullYear() + 10);

      await UserSubscription.create({
        vendor: sub.vendor._id,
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
        startDate: new Date(),
        endDate,
        paymentMethod: 'free',
        amountPaid: 0
      });

      // Mettre à jour la visibilité
      sub.vendor.visibilityScore = freePlan.visibilityLevel * 25;
      await sub.vendor.save();

      await Product.updateMany(
        { vendor: sub.vendor._id },
        { visibilityScore: freePlan.visibilityLevel * 25 }
      );
    }

    count++;
  }

  res.json({ message: `${count} abonnement(s) expiré(s) traité(s)` });
});

// ===== PRE-REGISTRATION PLAN PAYMENT (PAYER D'ABORD PUIS S'INSCRIRE) =====

// @desc    Initiate payment for a vendor subscription plan before registration
// @route   POST /api/subscriptions/plan-payment/initiate
// @access  Public
const initiatePlanPayment = asyncHandler(async (req, res) => {
  const {
    planId,
    duration = 'monthly',
    paymentMethod = 'ikeepay',
    operator = 'MTN',
    phoneNumber,
    country = 'CM',
    customerEmail,
    otp
  } = req.body;

  if (!planId) {
    res.status(400);
    throw new Error('Identifiant du plan requis');
  }

  const plan = await SubscriptionPlan.findById(planId);
  if (!plan || !plan.isActive) {
    res.status(404);
    throw new Error('Plan de souscription introuvable ou inactif');
  }

  const amount = duration === 'quarterly' && !plan.isFree
    ? Math.round(plan.price * 3 * 0.9)
    : Number(plan.price || 0);

  if (plan.isFree || amount <= 0) {
    return res.json({
      success: true,
      free: true,
      isPaid: true,
      amount: 0,
      currency: plan.currency || 'XAF',
      message: 'Ce plan est gratuit, vous pouvez créer votre boutique directement.'
    });
  }

  const settings = await Settings.findById('main');
  const currency = (plan.currency || settings?.currency || 'XAF').toUpperCase();
  const externalReference = `PLAN_PAY_${Date.now()}_${plan._id.toString().slice(-6)}`;

  if (paymentMethod === 'ikeepay') {
    if (!settings?.enableIkeepay || !settings?.ikeepaySecretKey) {
      res.status(400);
      throw new Error('La passerelle iKeepay Mobile Money n\'est pas activée ou configurée par l\'administrateur.');
    }
    if (!phoneNumber || !operator) {
      res.status(400);
      throw new Error('Numéro de téléphone et opérateur Mobile Money requis.');
    }

    const cleanCountry = String(country || 'CM').toUpperCase().trim();
    const cleanPhone = formatIkeepayPhone(phoneNumber, cleanCountry);
    const cleanOperator = String(operator).toUpperCase().trim();
    const payCurrency = resolveIkeepayCurrency(cleanCountry, currency);

    if (!cleanPhone || cleanPhone.length < 8) {
      res.status(400);
      throw new Error('Numéro Mobile Money invalide. Veuillez vérifier le numéro saisi.');
    }

    if (cleanCountry === 'BF' && amount % 100 !== 0) {
      res.status(400);
      throw new Error('Pour le Burkina Faso (BF), le montant doit être un multiple de 100.');
    }

    const payload = {
      amount,
      currency: payCurrency,
      country: cleanCountry,
      phoneNumber: cleanPhone,
      operator: cleanOperator,
      external_reference: externalReference,
      customer_email: (customerEmail || 'vendeur@marketivo.com').trim()
    };
    if (otp && String(otp).trim()) {
      payload.otp = String(otp).trim();
    }

    try {
      const response = await axios.post(`${IKEEPAY_BASE_URL}/h2h-payin`, payload, {
        headers: {
          'x-api-key': settings.ikeepaySecretKey,
          'Content-Type': 'application/json'
        },
        timeout: 30000
      });

      const respData = response.data || {};
      const providerRef = extractIkeepayProviderRef(respData);
      const paymentLink = extractIkeepayPaymentLink(respData);
      // Ne jamais confondre l'enveloppe HTTP { status: "success" } avec un paiement déjà débité ("completed")
      const txStatus = extractIkeepayTxStatus(respData);

      if (txStatus === 'failed') {
        const failMsg = respData?.data?.message || respData?.message || 'La demande de débit Mobile Money a été rejetée par l\'opérateur. Vérifiez votre numéro et votre solde.';
        res.status(400);
        throw new Error(failMsg);
      }

      const isPaidNow = txStatus === 'completed';

      await PlanPayment.create({
        plan: plan._id,
        targetRole: plan.targetRole || 'VENDOR',
        duration: duration === 'quarterly' ? 'quarterly' : 'monthly',
        amount,
        currency: payCurrency,
        paymentMethod: 'ikeepay',
        operator: cleanOperator,
        phoneNumber: cleanPhone,
        country: cleanCountry,
        customerEmail: payload.customer_email,
        externalReference,
        providerReference: providerRef,
        paymentLink,
        status: isPaidNow ? 'PAID' : 'PENDING',
        paidAt: isPaidNow ? new Date() : undefined
      });

      return res.json({
        success: true,
        external_reference: externalReference,
        provider_reference: providerRef,
        payment_link: paymentLink,
        formattedPhone: cleanPhone,
        status: isPaidNow ? 'PAID' : 'PENDING',
        isPaid: isPaidNow,
        amount,
        currency: payCurrency,
        message: respData?.message || 'Demande de débit envoyée sur votre téléphone. Veuillez confirmer avec votre code secret Mobile Money.'
      });
    } catch (error) {
      const msg = error.response?.data?.message || error.response?.data?.error || error.message || 'Échec initialisation paiement iKeepay';
      res.status(error.response?.status || (res.statusCode && res.statusCode !== 200 ? res.statusCode : 500));
      throw new Error(msg);
    }
  }

  res.status(400);
  throw new Error('Méthode de paiement non supportée pour la souscription.');
});

// @desc    Verify pre-registration plan payment
// @route   GET /api/subscriptions/plan-payment/verify/:reference
// @access  Public
const verifyPlanPayment = asyncHandler(async (req, res) => {
  const { reference } = req.params;
  const planPayment = await PlanPayment.findOne({
    $or: [
      { externalReference: reference },
      { providerReference: reference }
    ]
  }).populate('plan', 'name price commission duration maxProducts isFree');

  if (!planPayment) {
    res.status(404);
    throw new Error('Paiement de plan introuvable');
  }

  if (planPayment.status === 'PENDING' && planPayment.paymentMethod === 'ikeepay') {
    const settings = await Settings.findById('main');
    if (settings?.ikeepaySecretKey) {
      try {
        const resp = await axios.get(
          `${IKEEPAY_BASE_URL}/h2h-verify/${encodeURIComponent(planPayment.externalReference)}`,
          {
            headers: { 'x-api-key': settings.ikeepaySecretKey },
            timeout: 15000
          }
        );
        const txStatus = extractIkeepayTxStatus(resp.data);
        const providerRef = extractIkeepayProviderRef(resp.data);
        if (txStatus === 'completed') {
          planPayment.status = 'PAID';
          planPayment.paidAt = planPayment.paidAt || new Date();
          if (providerRef) {
            planPayment.providerReference = providerRef;
          }
          await planPayment.save();
        } else if (txStatus === 'failed') {
          planPayment.status = 'FAILED';
          if (providerRef) {
            planPayment.providerReference = providerRef;
          }
          await planPayment.save();
        }
      } catch (e) {
        // Ne pas bloquer si verify iKeepay retourne temporairement pending/404
      }
    }
  }

  res.json({
    success: true,
    externalReference: planPayment.externalReference,
    providerReference: planPayment.providerReference,
    status: planPayment.status,
    isPaid: planPayment.status === 'PAID',
    used: Boolean(planPayment.usedByVendor || planPayment.usedByForwarder || planPayment.usedByUser),
    targetRole: planPayment.targetRole || planPayment.plan?.targetRole || 'VENDOR',
    amount: planPayment.amount,
    currency: planPayment.currency,
    duration: planPayment.duration,
    plan: planPayment.plan
  });
});

module.exports = {
  getActivePlans,
  getMySubscription,
  subscribeToPlan,
  initiatePlanPayment,
  verifyPlanPayment,
  getAllPlansAdmin,
  createPlan,
  updatePlan,
  togglePlanStatus,
  setRecommended,
  deletePlan,
  getAllSubscriptions,
  checkExpiredSubscriptions
};
