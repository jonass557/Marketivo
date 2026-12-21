const mongoose = require('mongoose');
const Coupon = require('../models/Coupon');
const Product = require('../models/Product');
const resolveActiveVendor = require('../utils/resolveActiveVendor');

const isCouponValidNow = (coupon) => {
  if (!coupon || !coupon.isActive) return { ok: false, message: 'Code promo invalide ou expiré' };
  const now = new Date();
  if (coupon.startDate && now < new Date(coupon.startDate)) {
    return { ok: false, message: 'Ce code promo n\'est pas encore actif' };
  }
  if (coupon.expiryDate && now > new Date(coupon.expiryDate)) {
    return { ok: false, message: 'Ce code promo a expiré' };
  }
  if (coupon.usageLimit > 0 && coupon.usageCount >= coupon.usageLimit) {
    return { ok: false, message: 'Ce code promo a atteint sa limite d\'utilisateurs' };
  }
  return { ok: true };
};

// Récupérer les codes promo publics actifs d'un produit spécifique (physique ou digital)
exports.getProductCoupons = async (req, res) => {
  try {
    const { productId } = req.params;
    let resolvedId = productId;
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      const prod = await Product.findOne({ slug: productId }).select('_id').lean();
      if (!prod) return res.json([]);
      resolvedId = prod._id;
    }

    const now = new Date();
    const coupons = await Coupon.find({
      product: resolvedId,
      isActive: true,
      $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }]
    })
      .select('code discountType discountValue usageLimit usageCount expiryDate description')
      .sort({ createdAt: -1 })
      .lean();

    const available = coupons.filter(
      (c) => !c.usageLimit || c.usageLimit <= 0 || (c.usageCount || 0) < c.usageLimit
    ).map((c) => ({
      ...c,
      id: c._id,
      remainingUses: c.usageLimit > 0 ? Math.max(0, c.usageLimit - (c.usageCount || 0)) : null
    }));

    res.json(available);
  } catch (error) {
    console.error('Erreur chargement codes promo produit:', error);
    res.status(500).json({ message: 'Erreur lors du chargement des codes promo' });
  }
};

// Valider un code promo (Utilisé par le client au panier / checkout)
exports.validateCoupon = async (req, res) => {
  try {
    const { code, cartTotal, orderAmount, items, productIds } = req.body;
    if (!code) {
      return res.status(400).json({ message: 'Veuillez saisir un code promo' });
    }

    const cleanCode = String(code).trim().toUpperCase();
    const coupon = await Coupon.findOne({ code: cleanCode });

    const check = isCouponValidNow(coupon);
    if (!check.ok) {
      if (coupon && coupon.usageLimit > 0 && coupon.usageCount >= coupon.usageLimit && coupon.isActive) {
        coupon.isActive = false;
        await coupon.save();
      }
      return res.status(coupon ? 400 : 404).json({ message: check.message });
    }

    const userKey = req.user?._id?.toString() || '';
    if (userKey && Array.isArray(coupon.usedBy) && coupon.usedBy.includes(userKey)) {
      return res.status(400).json({ message: 'Vous avez déjà utilisé ce code promo' });
    }

    const baseTotal = parseFloat(cartTotal ?? orderAmount) || 0;
    let eligibleTotal = baseTotal;

    // Si le code promo est ciblé sur un produit spécifique ou une boutique vendeur
    if (coupon.product) {
      if (Array.isArray(items) && items.length > 0) {
        const targetProdId = coupon.product.toString();
        const matchingItems = items.filter((it) => {
          const id = (it.productId || it.id || it._id || '').toString();
          return id === targetProdId;
        });
        if (matchingItems.length === 0) {
          return res.status(400).json({ message: 'Ce code promo n\'est valable que pour un produit spécifique qui n\'est pas dans votre panier' });
        }
        eligibleTotal = matchingItems.reduce((sum, it) => sum + ((Number(it.price) || 0) * (Number(it.quantity) || 1)), 0);
      } else if (Array.isArray(productIds) && productIds.length > 0) {
        const targetProdId = coupon.product.toString();
        if (!productIds.map(String).includes(targetProdId)) {
          return res.status(400).json({ message: 'Ce code promo ne s\'applique pas aux articles de votre panier' });
        }
      }
    } else if (coupon.vendor && Array.isArray(items) && items.length > 0) {
      const targetVendorId = coupon.vendor.toString();
      const matchingItems = items.filter((it) => {
        const vId = (it.vendor?._id || it.vendor?.id || it.vendor || '').toString();
        return vId === targetVendorId;
      });
      if (matchingItems.length > 0) {
        eligibleTotal = matchingItems.reduce((sum, it) => sum + ((Number(it.price) || 0) * (Number(it.quantity) || 1)), 0);
      }
    }

    if (coupon.minOrderAmount > 0 && eligibleTotal < coupon.minOrderAmount) {
      return res.status(400).json({
        message: `Montant minimum d'achat requis de ${coupon.minOrderAmount.toLocaleString('fr-FR')} FCFA pour utiliser ce code`
      });
    }

    // Calcul de la remise
    let discountAmount = 0;
    if (coupon.discountType === 'PERCENTAGE') {
      discountAmount = Math.round((eligibleTotal * coupon.discountValue) / 100);
      if (coupon.maxDiscountAmount && discountAmount > coupon.maxDiscountAmount) {
        discountAmount = coupon.maxDiscountAmount;
      }
    } else {
      discountAmount = Math.min(coupon.discountValue, eligibleTotal);
    }

    const couponPayload = {
      id: coupon._id,
      code: coupon.code,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      discountAmount,
      productId: coupon.product || null,
      vendorId: coupon.vendor || null
    };

    res.json({
      valid: true,
      ...couponPayload,
      coupon: couponPayload,
      newTotal: Math.max(0, baseTotal - discountAmount),
      message: `Code ${coupon.code} appliqué : -${discountAmount.toLocaleString('fr-FR')} FCFA`
    });
  } catch (error) {
    console.error('Erreur validation coupon:', error);
    res.status(500).json({ message: 'Erreur lors de la validation du code promo' });
  }
};

// Récupérer la liste des codes promo (Admin / Vendeur)
exports.getCoupons = async (req, res) => {
  try {
    let filter = {};
    if (req.user.role === 'VENDOR') {
      const vendor = await resolveActiveVendor(req.user);
      filter = { vendor: vendor?._id };
    }

    const coupons = await Coupon.find(filter)
      .populate('product', 'name slug productType price images')
      .sort({ createdAt: -1 })
      .lean();

    res.json(coupons.map((c) => {
      const isExhausted = c.usageLimit > 0 && (c.usageCount || 0) >= c.usageLimit;
      const isTimeExpired = Boolean(c.expiryDate && new Date() > new Date(c.expiryDate));
      return {
        ...c,
        id: c._id,
        isExpired: !c.isActive || isExhausted || isTimeExpired
      };
    }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Créer un code promo (Admin ou Vendeur pour un produit spécifique ou toute la boutique)
exports.createCoupon = async (req, res) => {
  try {
    const {
      code,
      description,
      discountType,
      discountValue,
      minOrderAmount,
      maxDiscountAmount,
      startDate,
      expiryDate,
      usageLimit,
      productId
    } = req.body;

    if (!code || discountValue === undefined || Number(discountValue) <= 0) {
      return res.status(400).json({ message: 'Code et pourcentage de réduction valide requis' });
    }

    const effectiveType = discountType || 'PERCENTAGE';
    if (effectiveType === 'PERCENTAGE' && (Number(discountValue) <= 0 || Number(discountValue) > 100)) {
      return res.status(400).json({ message: 'Le pourcentage de réduction doit être compris entre 1 et 100%' });
    }

    const cleanCode = String(code).trim().toUpperCase();
    const existing = await Coupon.findOne({ code: cleanCode });
    if (existing) {
      return res.status(400).json({ message: 'Ce code promo existe déjà' });
    }

    let vendorId = null;
    if (req.user.role === 'VENDOR') {
      const vendor = await resolveActiveVendor(req.user);
      if (!vendor) return res.status(403).json({ message: 'Boutique vendeur non trouvée' });
      vendorId = vendor._id;
    }

    let resolvedProductId = null;
    if (productId) {
      if (!mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({ message: 'Identifiant produit invalide' });
      }
      const productDoc = await Product.findById(productId);
      if (!productDoc) {
        return res.status(404).json({ message: 'Produit introuvable' });
      }
      if (req.user.role === 'VENDOR' && (!productDoc.vendor || productDoc.vendor.toString() !== vendorId.toString())) {
        return res.status(403).json({ message: 'Vous ne pouvez créer un code promo que pour vos propres produits' });
      }
      resolvedProductId = productDoc._id;
      if (!vendorId && productDoc.vendor) {
        vendorId = productDoc.vendor;
      }
    }

    const coupon = new Coupon({
      code: cleanCode,
      description: description || '',
      discountType: effectiveType,
      discountValue: parseFloat(discountValue),
      minOrderAmount: parseFloat(minOrderAmount) || 0,
      maxDiscountAmount: maxDiscountAmount ? parseFloat(maxDiscountAmount) : null,
      startDate: startDate || new Date(),
      expiryDate: expiryDate || null,
      usageLimit: parseInt(usageLimit, 10) || 0,
      vendor: vendorId,
      product: resolvedProductId
    });

    await coupon.save();
    const populated = await Coupon.findById(coupon._id).populate('product', 'name slug productType price images').lean();
    res.status(201).json({ ...populated, id: populated._id });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Supprimer un code promo (le retire immédiatement de la page produit)
exports.deleteCoupon = async (req, res) => {
  try {
    const coupon = await Coupon.findById(req.params.id);
    if (!coupon) {
      return res.status(404).json({ message: 'Code promo non trouvé' });
    }

    if (req.user.role === 'VENDOR') {
      const vendor = await resolveActiveVendor(req.user);
      if (!coupon.vendor || coupon.vendor.toString() !== vendor?._id?.toString()) {
        return res.status(403).json({ message: 'Non autorisé' });
      }
    }

    await Coupon.findByIdAndDelete(req.params.id);
    res.json({ message: 'Code promo supprimé avec succès' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
