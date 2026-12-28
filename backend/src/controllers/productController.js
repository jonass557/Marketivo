const asyncHandler = require('express-async-handler');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Review = require('../models/Review');
const Vendor = require('../models/Vendor');
const Settings = require('../models/Settings');
const UserSubscription = require('../models/UserSubscription');
const resolveActiveVendor = require('../utils/resolveActiveVendor');
const { convertAmount } = require('../services/fxService');
const { calculateVolumetricWeight, checkProhibitedForCountry } = require('../services/shippingCustomsService');
const { translateProductContent } = require('../services/translationService');

// Fonction pour générer un slug
const generateSlug = (name) => {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
};

// @desc    Suggestions de recherche avec autocomplétion (Cahier des charges 4.4)
// @route   GET /api/products/search/suggestions
// @access  Public
const getSearchSuggestions = asyncHandler(async (req, res) => {
  const { q } = req.query;
  if (!q || q.trim().length < 2) {
    return res.json({ suggestions: [], products: [], categories: [] });
  }

  const queryRegex = new RegExp(q.trim(), 'i');

  const [products, categories] = await Promise.all([
    Product.find({
      $or: [{ name: queryRegex }, { description: queryRegex }],
      moderationStatus: { $ne: 'REJECTED' }
    })
      .select('name slug price images productType digitalType category')
      .populate('category', 'name slug')
      .limit(6)
      .lean(),
    Category.find({ name: queryRegex })
      .select('name slug')
      .limit(4)
      .lean()
  ]);

  const suggestions = [
    ...products.map(p => ({
      type: 'product',
      id: p._id,
      title: p.name,
      slug: p.slug,
      price: p.price,
      image: p.images?.[0] || '',
      productType: p.productType,
      digitalType: p.digitalType,
      categoryName: p.category?.name || ''
    })),
    ...categories.map(c => ({
      type: 'category',
      title: c.name,
      slug: c.slug
    }))
  ];

  res.json({ suggestions, products, categories });
});

// @desc    Get all products avec filtres avancés (Cahier des charges 4.4)
// @route   GET /api/products
// @access  Public
const getProducts = asyncHandler(async (req, res) => {
  const {
    category,
    subcategory,
    search,
    minPrice,
    maxPrice,
    sort,
    page = 1,
    limit = 20,
    productType,
    type,
    digitalType,
    city,
    inStock,
    minRating
  } = req.query;

  let query = {};

  // Filtre par type de produit (Physique / Jumia ou Digital / Chariow)
  const requestedType = (productType || type || '').toUpperCase();
  if (requestedType === 'PHYSICAL' || requestedType === 'DIGITAL') {
    query.productType = requestedType;
  }

  // Filtre par type digital spécifique (Ebook, Formation, Coaching, etc.)
  if (digitalType) {
    query.digitalType = digitalType.toUpperCase();
  }

  // Filtre par catégorie
  if (category) {
    const cat = await Category.findOne({ slug: category });
    if (cat) {
      query.category = cat._id;
    }
  }

  // Filtre par sous-catégorie
  if (subcategory) {
    query.subcategory = { $regex: `^${subcategory.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' };
  }

  // Filtre par recherche
  if (search) {
    query.$or = [
      { name: { $regex: search, $options: 'i' } },
      { description: { $regex: search, $options: 'i' } },
      { sku: { $regex: search, $options: 'i' } }
    ];
  }

  // Filtre par prix
  if (minPrice || maxPrice) {
    query.price = {};
    if (minPrice) query.price.$gte = parseFloat(minPrice);
    if (maxPrice) query.price.$lte = parseFloat(maxPrice);
  }

  // Filtre par disponibilité
  if (inStock === 'true' || inStock === true) {
    query.$or = [
      { productType: 'DIGITAL' },
      { stock: { $gt: 0 } }
    ];
  }

  // Filtre par vendeur
  if (req.query.vendor) {
    query.vendor = req.query.vendor;
  }

  // Filtre par ville
  if (city) {
    const vendorsInCity = await Vendor.find({ city: { $regex: city, $options: 'i' } }).select('_id');
    const vendorIds = vendorsInCity.map(v => v._id);
    query.vendor = { $in: vendorIds };
  }

  // Filtre par pays d'origine ou pays de destination autorisé (Section 15.8 & 15.5)
  if (req.query.originCountry) {
    query.originCountry = { $regex: `^${String(req.query.originCountry).trim()}$`, $options: 'i' };
  }
  if (req.query.destinationCountry) {
    const dest = String(req.query.destinationCountry).trim();
    query.$and = [
      ...(query.$and || []),
      {
        $or: [
          { shippingCountries: { $size: 0 } },
          { shippingCountries: dest }
        ]
      }
    ];
  }
  // Filtre par devise d'origine et langue disponible (Section 15.8)
  if (req.query.currency) {
    query.originalCurrency = String(req.query.currency).toUpperCase().trim();
  }
  if (req.query.language && ['fr', 'en', 'zh', 'ar', 'es', 'pt'].includes(String(req.query.language).toLowerCase())) {
    const langKey = String(req.query.language).toLowerCase();
    if (langKey !== 'fr') {
      query.$and = [
        ...(query.$and || []),
        {
          $or: [
            { [`translations.${langKey}.name`]: { $exists: true, $ne: '' } },
            { productType: { $in: ['PHYSICAL', 'DIGITAL'] } }
          ]
        }
      ];
    }
  }

  // Options de tri
  let sortOption = { createdAt: -1 };
  if (sort === 'price-low') sortOption = { price: 1 };
  else if (sort === 'price-high') sortOption = { price: -1 };
  else if (sort === 'name') sortOption = { name: 1 };
  else if (sort === 'popular') sortOption = { isPopular: -1, visibilityScore: -1 };
  else if (sort === 'newest') sortOption = { createdAt: -1 };

  const skip = (parseInt(page) - 1) * parseInt(limit);

  const products = await Product.find(query)
    .populate('category')
    .populate('vendor', 'shopName slug logo rating isOnline city country physicalDeliveryConfig')
    .sort(sortOption)
    .skip(skip)
    .limit(parseInt(limit))
    .lean();

  const settingsDoc = await Settings.findById('main').select('exchangeRates').lean();
  const exchangeRates = settingsDoc?.exchangeRates || {};

  // Calculer la note moyenne pour chaque produit & normaliser le prix XAF si devise étrangère
  let productsWithRating = await Promise.all(products.map(async (product) => {
    const reviews = await Review.find({ product: product._id });
    const reviewCount = reviews.length;
    const rating = reviewCount > 0
      ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount
      : 0;

    const origCurr = String(product.originalCurrency || 'XAF').toUpperCase();
    const origPrice = Number(product.originalPrice ?? product.price ?? 0);
    let resolvedPrice = Number(product.price || 0);
    if (origCurr !== 'XAF' && origPrice > 0 && resolvedPrice === origPrice) {
      resolvedPrice = convertAmount(origPrice, origCurr, 'XAF', exchangeRates, 0);
    }

    return {
      ...product,
      id: product._id,
      price: resolvedPrice,
      originalCurrency: origCurr,
      originalPrice: origPrice,
      rating: Math.round(rating * 10) / 10,
      reviewCount
    };
  }));

  // Filtre par note minimum si spécifié
  if (minRating) {
    const targetRating = parseFloat(minRating);
    productsWithRating = productsWithRating.filter(p => p.rating >= targetRating);
  }

  const total = await Product.countDocuments(query);

  res.json({
    products: productsWithRating,
    page: parseInt(page),
    pages: Math.ceil(total / parseInt(limit)),
    total
  });
});

// @desc    Get single product
// @route   GET /api/products/:id
// @access  Public
const getProductById = asyncHandler(async (req, res) => {
  const { id } = req.params;

  let product = null;

  // Recherche par slug ou par ObjectId
  if (id.match(/^[0-9a-fA-F]{24}$/)) {
    product = await Product.findById(id)
      .populate('category')
      .populate('vendor', 'shopName slug logo rating isOnline phone whatsapp description city country banner accentColor physicalDeliveryConfig')
      .lean();
  }

  if (!product) {
    product = await Product.findOne({ slug: id })
      .populate('category')
      .populate('vendor', 'shopName slug logo rating isOnline phone whatsapp description city country banner accentColor physicalDeliveryConfig')
      .lean();
  }

  if (!product) {
    res.status(404);
    throw new Error('Produit non trouvé');
  }

  // Calcul de la note
  const reviews = await Review.find({ product: product._id }).populate('user', 'fullName').lean();
  const reviewCount = reviews.length;
  const rating = reviewCount > 0
    ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount
    : 0;

  // Normalisation XAF automatique pour fiche produit étrangère
  const settingsDoc = await Settings.findById('main').select('exchangeRates').lean();
  const origCurr = String(product.originalCurrency || 'XAF').toUpperCase();
  const origPrice = Number(product.originalPrice ?? product.price ?? 0);
  if (origCurr !== 'XAF' && origPrice > 0 && Number(product.price) === origPrice) {
    product.price = convertAmount(origPrice, origCurr, 'XAF', settingsDoc?.exchangeRates || {}, 0);
  }

  // Produits similaires dans la même catégorie
  const similarProducts = await Product.find({
    category: product.category?._id || product.category,
    _id: { $ne: product._id }
  })
    .limit(4)
    .populate('vendor', 'shopName slug')
    .lean();

  res.json({
    ...product,
    id: product._id,
    rating: Math.round(rating * 10) / 10,
    reviewCount,
    reviews,
    similarProducts
  });
});

// @desc    Create product (avec tous les types du Cahier des charges 4.3)
// @route   POST /api/products
// @access  Private (Admin ou Vendeur)
const createProduct = asyncHandler(async (req, res) => {
  const {
    name,
    description,
    price,
    oldPrice,
    brand,
    size,
    sku,
    stock,
    categoryId,
    subcategory,
    images,
    videoUrl,
    weight,
    dimensions,
    variants,
    isPopular,
    isAffiliate,
    affiliateUrl,
    productType = 'PHYSICAL',
    digitalType = 'EBOOK',
    digitalFileUrl = '',
    digitalFileName = '',
    digitalFileSize = '',
    digitalAccessLink = '',
    digitalInstructions = '',
    downloadLimit = 0,
    courseModules = [],
    coachingDetails = {},
    externalProduct = {},
    originalCurrency = 'XAF',
    originalPrice = null,
    originCountry = '',
    shippingCountries = [],
    customsDeclarationMode = 'DAP',
    customsTariffEstimate = 0,
    translations = {},
    autoTranslate = false,
    shopLocation = null
  } = req.body;

  if (!name || !description || !price || !categoryId) {
    res.status(400);
    throw new Error('Veuillez remplir tous les champs obligatoires (nom, description, prix, catégorie)');
  }

  const category = await Category.findById(categoryId);
  if (!category) {
    res.status(400);
    throw new Error('Catégorie sélectionnée introuvable');
  }

  let vendorId = null;
  let visibilityScore = 0;

  if (req.user.role === 'VENDOR') {
    const vendor = await resolveActiveVendor(req.user);
    if (!vendor) {
      res.status(400);
      throw new Error('Profil vendeur non trouvé');
    }
    if (vendor.status !== 'APPROVED') {
      res.status(400);
      throw new Error('Votre boutique doit être approuvée par l\'administrateur avant de publier');
    }
    vendorId = vendor._id;
    visibilityScore = vendor.visibilityScore || 0;

    // Vérifier la limite de produits de l'abonnement (les produits digitaux sont publiables sans limite)
    if (productType !== 'DIGITAL') {
      const subscription = await UserSubscription.findOne({ vendor: vendor._id, status: 'ACTIVE' });
      if (subscription && subscription.planSnapshot.maxProducts > 0) {
        const currentCount = await Product.countDocuments({
          vendor: vendor._id,
          productType: { $ne: 'DIGITAL' }
        });
        if (currentCount >= subscription.planSnapshot.maxProducts) {
          res.status(400);
          throw new Error(`Limite de ${subscription.planSnapshot.maxProducts} produits physiques atteinte. Veuillez mettre à niveau votre plan.`);
        }
      }
    }
  }

  // Modération, contrôles import & conversion multi-devises (Sections 15.2, 15.4, 15.5, 15.6)
  const settings = await Settings.findById('main');
  const requireModeration = settings?.productModeration && req.user.role === 'VENDOR';

  const prohibitedCheck = checkProhibitedForCountry(
    { name, description, categoryName: category.name },
    'ALL',
    settings
  );
  if (!prohibitedCheck.allowed) {
    res.status(400);
    throw new Error(`Produit interdit à la publication/importation : ${prohibitedCheck.blockedKeywords.join(', ')}`);
  }

  const cleanOrigCurr = String(originalCurrency || 'XAF').toUpperCase().trim();
  const parsedOrigPrice = originalPrice !== null && originalPrice !== undefined && originalPrice !== ''
    ? parseFloat(originalPrice)
    : parseFloat(price);
  const priceInXaf = cleanOrigCurr !== 'XAF'
    ? convertAmount(parsedOrigPrice, cleanOrigCurr, 'XAF', settings?.exchangeRates || {}, 0)
    : parseFloat(price);
  const parsedOldPrice = oldPrice ? parseFloat(oldPrice) : null;
  const oldPriceInXaf = parsedOldPrice && cleanOrigCurr !== 'XAF'
    ? convertAmount(parsedOldPrice, cleanOrigCurr, 'XAF', settings?.exchangeRates || {}, 0)
    : parsedOldPrice;

  const computedVolumetric = calculateVolumetricWeight(dimensions || {});
  const resolvedOriginCountry = originCountry || (req.user.role === 'VENDOR' ? (await resolveActiveVendor(req.user))?.originCountry : '') || 'Cameroun';

  let finalTranslations = (translations && typeof translations === 'object') ? { ...translations } : {};
  if (autoTranslate && settings?.translationApiEnabled !== false && Object.keys(finalTranslations).length === 0) {
    finalTranslations = await translateProductContent({
      name,
      description,
      targetLanguages: ['fr', 'en', 'zh', 'ar', 'es', 'pt']
    });
  }

  // Slug unique
  const baseSlug = generateSlug(name);
  let slug = baseSlug;
  let counter = 1;
  while (await Product.findOne({ slug })) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  const isDigital = productType === 'DIGITAL';
  const effectiveStock = isDigital ? 999999 : (parseInt(stock) || 0);

  const product = await Product.create({
    name,
    slug,
    description,
    price: priceInXaf,
    originalCurrency: cleanOrigCurr,
    originalPrice: parsedOrigPrice,
    oldPrice: oldPriceInXaf,
    brand: brand || null,
    size: size || null,
    sku: sku || `SKU-${Date.now().toString().slice(-6)}`,
    stock: effectiveStock,
    category: categoryId,
    subcategory: subcategory || '',
    images: images || [],
    videoUrl: videoUrl || '',
    weight: parseFloat(weight) || 0,
    dimensions: dimensions || { length: 0, width: 0, height: 0 },
    volumetricWeight: computedVolumetric,
    originCountry: resolvedOriginCountry,
    requiresForwarder: !isDigital && resolvedOriginCountry.toLowerCase() !== 'cameroun',
    shippingCountries: Array.isArray(shippingCountries) ? shippingCountries : [],
    customsDeclarationMode: customsDeclarationMode === 'DDP' ? 'DDP' : 'DAP',
    customsTariffEstimate: Number(customsTariffEstimate) || 0,
    translations: finalTranslations,
    variants: variants || [],
    isPopular: isPopular || false,
    isAffiliate: isAffiliate || false,
    affiliateUrl: affiliateUrl || null,
    productType: isDigital ? 'DIGITAL' : 'PHYSICAL',
    digitalType: digitalType || 'EBOOK',
    digitalFileUrl: digitalFileUrl || '',
    digitalFileName: digitalFileName || '',
    digitalFileSize: digitalFileSize || '',
    digitalAccessLink: digitalAccessLink || '',
    digitalInstructions: digitalInstructions || '',
    downloadLimit: parseInt(downloadLimit) || 0,
    courseModules: courseModules || [],
    coachingDetails: coachingDetails || {},
    externalProduct: externalProduct || {},
    vendor: vendorId,
    shopLocation: (shopLocation && typeof shopLocation === 'object' && shopLocation.enabled && shopLocation.lat != null && shopLocation.lng != null)
      ? {
          enabled: true,
          lat: Number(shopLocation.lat),
          lng: Number(shopLocation.lng),
          placeName: String(shopLocation.placeName || '').trim(),
          address: String(shopLocation.address || '').trim(),
          city: String(shopLocation.city || '').trim(),
          country: String(shopLocation.country || resolvedOriginCountry || '').trim(),
          mapView: shopLocation.mapView === 'street' ? 'street' : 'satellite'
        }
      : { enabled: false, lat: null, lng: null, placeName: '', address: '', city: '', country: '', mapView: 'satellite' },
    visibilityScore,
    moderationStatus: requireModeration ? 'PENDING' : 'APPROVED',
    isApproved: !requireModeration
  });

  const populatedProduct = await Product.findById(product._id).populate('category').populate('vendor', 'shopName slug');
  res.status(201).json({ ...populatedProduct.toObject(), id: populatedProduct._id });
});

// @desc    Update product
// @route   PUT /api/products/:id
// @access  Private (Admin ou Vendeur propriétaire)
const updateProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existingProduct = await Product.findById(id);

  if (!existingProduct) {
    res.status(404);
    throw new Error('Produit non trouvé');
  }

  if (req.user.role === 'VENDOR') {
    const vendor = await resolveActiveVendor(req.user);
    if (!vendor || !existingProduct.vendor || existingProduct.vendor.toString() !== vendor._id.toString()) {
      res.status(403);
      throw new Error('Vous ne pouvez modifier que vos propres produits');
    }
  }

  const updateData = { ...req.body };
  const settings = await Settings.findById('main').lean();

  if (updateData.categoryId && !updateData.category) {
    updateData.category = updateData.categoryId;
  }

  // Toujours recalculer le prix XAF si devise étrangère / prix modifié
  const effectiveOrigCurr = String(
    updateData.originalCurrency || existingProduct.originalCurrency || 'XAF'
  ).toUpperCase().trim();

  if (
    updateData.originalPrice !== undefined ||
    updateData.price !== undefined ||
    updateData.originalCurrency !== undefined
  ) {
    const rawOrigPrice =
      updateData.originalPrice !== undefined && updateData.originalPrice !== null && updateData.originalPrice !== ''
        ? parseFloat(updateData.originalPrice)
        : (updateData.price !== undefined
            ? parseFloat(updateData.price)
            : (existingProduct.originalPrice ?? existingProduct.price));

    updateData.originalCurrency = effectiveOrigCurr;
    updateData.originalPrice = rawOrigPrice;
    updateData.price = effectiveOrigCurr !== 'XAF'
      ? convertAmount(rawOrigPrice, effectiveOrigCurr, 'XAF', settings?.exchangeRates || {}, 0)
      : rawOrigPrice;
  }

  if (updateData.oldPrice !== undefined && updateData.oldPrice !== null && updateData.oldPrice !== '') {
    const rawOld = parseFloat(updateData.oldPrice);
    updateData.oldPrice = effectiveOrigCurr !== 'XAF'
      ? convertAmount(rawOld, effectiveOrigCurr, 'XAF', settings?.exchangeRates || {}, 0)
      : rawOld;
  }

  if (updateData.originCountry !== undefined || updateData.productType !== undefined) {
    const finalType = updateData.productType || existingProduct.productType;
    const finalOrigin = String(updateData.originCountry ?? existingProduct.originCountry ?? 'Cameroun').trim();
    updateData.requiresForwarder = finalType !== 'DIGITAL' && finalOrigin.toLowerCase() !== 'cameroun';
  }

  if (updateData.shopLocation && typeof updateData.shopLocation === 'object') {
    updateData.shopLocation = updateData.shopLocation.enabled && updateData.shopLocation.lat != null && updateData.shopLocation.lng != null
      ? {
          enabled: true,
          lat: Number(updateData.shopLocation.lat),
          lng: Number(updateData.shopLocation.lng),
          placeName: String(updateData.shopLocation.placeName || '').trim(),
          address: String(updateData.shopLocation.address || '').trim(),
          city: String(updateData.shopLocation.city || '').trim(),
          country: String(updateData.shopLocation.country || updateData.originCountry || existingProduct.originCountry || '').trim(),
          mapView: updateData.shopLocation.mapView === 'street' ? 'street' : 'satellite'
        }
      : { enabled: false, lat: null, lng: null, placeName: '', address: '', city: '', country: '', mapView: 'satellite' };
  }

  if (updateData.name && updateData.name !== existingProduct.name) {
    let slug = generateSlug(updateData.name);
    const slugExists = await Product.findOne({ slug, _id: { $ne: id } });
    if (slugExists) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }
    updateData.slug = slug;
  }

  if (updateData.productType === 'DIGITAL') {
    updateData.stock = 999999;
  }

  const updatedProduct = await Product.findByIdAndUpdate(
    id,
    { $set: updateData },
    { new: true, runValidators: true }
  ).populate('category');

  res.json({ ...updatedProduct.toObject(), id: updatedProduct._id });
});

// @desc    Admin modération de produit (Cahier des charges 4.3)
// @route   PUT /api/products/admin/:id/moderate
// @access  Private/Admin
const moderateProduct = asyncHandler(async (req, res) => {
  const { status, rejectionReason } = req.body;
  if (!['APPROVED', 'REJECTED', 'PENDING'].includes(status)) {
    res.status(400);
    throw new Error('Statut de modération invalide');
  }

  const product = await Product.findByIdAndUpdate(
    req.params.id,
    {
      moderationStatus: status,
      isApproved: status === 'APPROVED',
      rejectionReason: rejectionReason || ''
    },
    { new: true }
  );

  if (!product) {
    res.status(404);
    throw new Error('Produit non trouvé');
  }

  // Traduction automatique multilingue de fiche produit (Section 15.6)
  // POST /api/products/translate
  res.json({ message: `Produit ${status}`, product });
});

const translateProductEndpoint = asyncHandler(async (req, res) => {
  const { name = '', description = '', targetLanguages, sourceLang = 'auto' } = req.body;
  if (!name && !description) {
    res.status(400);
    throw new Error('Nom ou description requis pour la traduction');
  }
  const translations = await translateProductContent({
    name,
    description,
    targetLanguages: Array.isArray(targetLanguages) && targetLanguages.length > 0
      ? targetLanguages
      : ['fr', 'en', 'zh', 'ar', 'es', 'pt'],
    sourceLang
  });
  res.json({ success: true, translations });
});

// @desc    Delete product
// @route   DELETE /api/products/:id
// @access  Private/Admin
const deleteProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const product = await Product.findById(id);

  if (!product) {
    res.status(404);
    throw new Error('Produit non trouvé');
  }

  if (req.user.role === 'VENDOR') {
    const vendor = await resolveActiveVendor(req.user);
    if (!vendor || !product.vendor || product.vendor.toString() !== vendor._id.toString()) {
      res.status(403);
      throw new Error('Vous ne pouvez supprimer que vos propres produits');
    }
  }

  await Review.deleteMany({ product: id });
  await Product.findByIdAndDelete(id);

  res.json({ message: 'Produit supprimé avec succès' });
});

// @desc    Toggle product popular status
// @route   PUT /api/products/:id/popular
// @access  Private/Admin
const togglePopular = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const product = await Product.findById(id);

  if (!product) {
    res.status(404);
    throw new Error('Produit non trouvé');
  }

  product.isPopular = !product.isPopular;
  await product.save();

  const updatedProduct = await Product.findById(id).populate('category');
  res.json({ ...updatedProduct.toObject(), id: updatedProduct._id });
});

// @desc    Import products from CSV
// @route   POST /api/products/import
// @access  Private/Admin
const importProducts = asyncHandler(async (req, res) => {
  const { products } = req.body;
  if (!products || !Array.isArray(products) || products.length === 0) {
    res.status(400);
    throw new Error('Aucun produit à importer');
  }

  let imported = 0;
  let errors = [];

  for (const productData of products) {
    try {
      let category = await Category.findOne({
        name: { $regex: new RegExp(`^${productData.categoryName}$`, 'i') }
      });

      if (!category) {
        const categorySlug = generateSlug(productData.categoryName || 'sans-categorie');
        category = await Category.create({
          name: productData.categoryName || 'Sans catégorie',
          slug: categorySlug + '-' + Date.now()
        });
      }

      const baseSlug = generateSlug(productData.name);
      let slug = baseSlug;
      let counter = 1;
      while (await Product.findOne({ slug })) {
        slug = `${baseSlug}-${counter}`;
        counter++;
      }

      await Product.create({
        name: productData.name,
        slug,
        description: productData.description || '',
        price: productData.price || 0,
        oldPrice: productData.oldPrice || null,
        stock: productData.stock || 0,
        brand: productData.brand || null,
        size: productData.size || null,
        isPopular: productData.isPopular || false,
        category: category._id,
        images: []
      });

      imported++;
    } catch (error) {
      errors.push(`${productData.name}: ${error.message}`);
    }
  }

  res.json({
    message: `${imported} produit(s) importé(s) avec succès`,
    imported,
    errors: errors.length > 0 ? errors : undefined
  });
});

// @desc    Serve HTML with Open Graph tags (og:image) for social sharing & redirect browsers to SPA
// @route   GET /api/products/share/:id
// @access  Public
const shareProductOg = asyncHandler(async (req, res) => {
  const { id } = req.params;
  let product = null;

  if (id && id.match(/^[0-9a-fA-F]{24}$/)) {
    product = await Product.findById(id).populate('vendor', 'shopName logo').lean();
  }
  if (!product && id) {
    product = await Product.findOne({ slug: id }).populate('vendor', 'shopName logo').lean();
  }

  const frontendBase = (process.env.FRONTEND_URL || 'https://marketivo.vercel.app').replace(/\/$/, '');
  const escapeHtml = (str) => String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  if (!product) {
    return res.redirect(302, `${frontendBase}/shop`);
  }

  const targetUrl = `${frontendBase}/product/${encodeURIComponent(product.slug || product._id.toString())}`;
  const rawImg = (Array.isArray(product.images) && product.images.find(u => /^https?:\/\//i.test(String(u || ''))))
    || product.vendor?.logo
    || `${frontendBase}/og-image.jpg`;
  const priceText = `${new Intl.NumberFormat('fr-CM').format(product.price || 0)} FCFA`;
  const title = `${product.name} — ${priceText} | Marketivo`;
  const description = (product.description || '').slice(0, 180) || `Commandez ${product.name} sur Marketivo.`;

  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta property="og:type" content="product" />
  <meta property="og:site_name" content="Marketivo" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(targetUrl)}" />
  <meta property="og:image" content="${escapeHtml(rawImg)}" />
  <meta property="og:image:secure_url" content="${escapeHtml(rawImg)}" />
  <meta property="og:image:alt" content="${escapeHtml(product.name)}" />
  <meta property="product:price:amount" content="${escapeHtml(product.price || 0)}" />
  <meta property="product:price:currency" content="${escapeHtml(product.originalCurrency || 'XAF')}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(rawImg)}" />
  <meta http-equiv="refresh" content="0;url=${escapeHtml(targetUrl)}" />
  <script>window.location.replace(${JSON.stringify(targetUrl)});</script>
</head>
<body style="font-family:sans-serif;text-align:center;padding:40px;">
  <img src="${escapeHtml(rawImg)}" alt="${escapeHtml(product.name)}" style="max-width:320px;border-radius:12px;" />
  <h1>${escapeHtml(product.name)}</h1>
  <p>${escapeHtml(priceText)}</p>
  <p><a href="${escapeHtml(targetUrl)}">Voir le produit sur Marketivo</a></p>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(200).send(html);
});

module.exports = {
  getSearchSuggestions,
  getProducts,
  getProductById,
  shareProductOg,
  createProduct,
  updateProduct,
  moderateProduct,
  deleteProduct,
  togglePopular,
  importProducts,
  translateProductEndpoint
};
