const asyncHandler = require('express-async-handler');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Order = require('../models/Order');
const Review = require('../models/Review');
const AdminRequest = require('../models/AdminRequest');
const Vendor = require('../models/Vendor');
const {
  detectCountryFromRequest,
  normalizeCountryName,
  areSameCountries,
  isDemoAccountUser
} = require('../utils/geoCountry');

// @desc    Get all users
// @route   GET /api/users
// @access  Private/Admin
const getUsers = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  
  const { page = 1, limit = 20, search = '', role = '' } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  let query = {};
  
  if (search) {
    query.$or = [
      { fullName: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
      { phone: { $regex: search, $options: 'i' } }
    ];
  }

  if (role && role !== 'ALL') {
    query.role = role;
  }

  const [users, total] = await Promise.all([
    User.find(query)
      .select('email fullName role phone address isBanned bannedReason bannedAt createdAt')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    User.countDocuments(query)
  ]);

  // Add order count
  const usersWithCount = await Promise.all(users.map(async (user) => {
    const orderCount = await Order.countDocuments({ user: user._id });
    return { ...user, id: user._id, _count: { orders: orderCount } };
  }));

  res.json({
    users: usersWithCount,
    total,
    page: parseInt(page),
    pages: Math.ceil(total / parseInt(limit))
  });
});

// @desc    Get user by ID
// @route   GET /api/users/:id
// @access  Private/Admin
const getUserById = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id)
    .select('email fullName role phone address isBanned bannedReason bannedAt createdAt')
    .lean();

  if (!user) {
    res.status(404);
    throw new Error('Utilisateur non trouvé');
  }

  const orders = await Order.find({ user: user._id })
    .select('totalAmount status createdAt')
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();

  const [orderCount, reviewCount] = await Promise.all([
    Order.countDocuments({ user: user._id }),
    Review.countDocuments({ user: user._id })
  ]);

  res.json({
    ...user,
    id: user._id,
    orders: orders.map(o => ({ ...o, id: o._id })),
    _count: { orders: orderCount, reviews: reviewCount }
  });
});

// @desc    Update user role (Admin only)
// @route   PUT /api/users/:id/role
// @access  Private/Admin
const updateUserRole = asyncHandler(async (req, res) => {
  const { role } = req.body;
  const { id } = req.params;

  const validRoles = ['USER', 'VENDOR', 'DELIVERY_AGENT', 'FORWARDER', 'ADMIN'];
  if (!validRoles.includes(role)) {
    res.status(400);
    throw new Error('Rôle invalide. Les rôles autorisés sont: USER, VENDOR, DELIVERY_AGENT, FORWARDER, ADMIN');
  }

  const user = await User.findById(id);

  if (!user) {
    res.status(404);
    throw new Error('Utilisateur non trouvé');
  }

  if (user._id.toString() === req.user._id.toString()) {
    res.status(403);
    throw new Error('Vous ne pouvez pas modifier votre propre rôle');
  }

  user.role = role;
  await user.save();

  const roleLabels = {
    ADMIN: 'Administrateur',
    VENDOR: 'Vendeur',
    DELIVERY_AGENT: 'Livreur',
    FORWARDER: 'Transitaire',
    USER: 'Client'
  };

  res.json({
    message: `Le rôle de ${user.fullName} a été changé en ${roleLabels[role] || role}`,
    user: { id: user._id, email: user.email, fullName: user.fullName, role: user.role }
  });
});

// @desc    Ban / Unban user (Admin only)
// @route   PUT /api/users/:id/ban
// @access  Private/Admin
const toggleBanUser = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { isBanned, reason } = req.body;

  const user = await User.findById(id);

  if (!user) {
    res.status(404);
    throw new Error('Utilisateur non trouvé');
  }

  if (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') {
    res.status(403);
    throw new Error('Impossible de bannir un administrateur');
  }

  if (user._id.toString() === req.user._id.toString()) {
    res.status(403);
    throw new Error('Vous ne pouvez pas vous bannir vous-même');
  }

  const nextBanned = typeof isBanned === 'boolean' ? isBanned : !user.isBanned;
  user.isBanned = nextBanned;
  user.bannedReason = nextBanned ? (reason || 'Violation des conditions d\'utilisation') : '';
  user.bannedAt = nextBanned ? new Date() : null;
  await user.save();

  res.json({
    message: nextBanned
      ? `L'utilisateur ${user.fullName} a été banni`
      : `L'utilisateur ${user.fullName} a été réactivé`,
    user: {
      id: user._id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isBanned: user.isBanned,
      bannedReason: user.bannedReason,
      bannedAt: user.bannedAt
    }
  });
});

// @desc    Delete user (Admin only)
// @route   DELETE /api/users/:id
// @access  Private/Admin
const deleteUser = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const user = await User.findById(id);

  if (!user) {
    res.status(404);
    throw new Error('Utilisateur non trouvé');
  }

  if (user.role === 'SUPER_ADMIN') {
    res.status(403);
    throw new Error('Impossible de supprimer le Super Administrateur');
  }

  if (user._id.toString() === req.user._id.toString()) {
    res.status(403);
    throw new Error('Vous ne pouvez pas supprimer votre propre compte');
  }

  // Supprimer les données associées
  await Review.deleteMany({ user: id });
  await Order.deleteMany({ user: id });
  await AdminRequest.deleteMany({ user: id });
  if (user.vendor) {
    await Vendor.findByIdAndDelete(user.vendor);
  }
  await Vendor.deleteMany({ user: id });
  await User.findByIdAndDelete(id);

  res.json({
    message: `L'utilisateur ${user.fullName} a été supprimé avec succès`
  });
});

// @desc    Get user statistics
// @route   GET /api/users/stats
// @access  Private/Admin
const getUserStats = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  
  const [totalUsers, admins, clients, vendors, deliveryAgents, bannedUsers] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ role: { $in: ['ADMIN', 'SUPER_ADMIN'] } }),
    User.countDocuments({ role: 'USER' }),
    User.countDocuments({ role: 'VENDOR' }),
    User.countDocuments({ role: 'DELIVERY_AGENT' }),
    User.countDocuments({ isBanned: true })
  ]);

  res.json({
    total: totalUsers,
    admins,
    clients,
    vendors,
    deliveryAgents,
    bannedUsers
  });
});

// @desc    Get current user profile
// @route   GET /api/users/profile
// @access  Private
const getProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id).select('-password').lean();

  if (!user) {
    res.status(404);
    throw new Error('Utilisateur non trouvé');
  }

  const response = {
    id: user._id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone || '',
    address: user.address || '',
    country: user.country || user.originCountry || 'Cameroun',
    originCountry: user.originCountry || user.country || 'Cameroun',
    detectedIpCountry: user.detectedIpCountry || '',
    countryVerifiedAt: user.countryVerifiedAt || null,
    isDemoAccount: isDemoAccountUser(user),
    role: user.role
  };

  // Ajouter les infos vendeur si applicable
  if (user.role === 'VENDOR' && user.vendor) {
    const vendor = await Vendor.findById(user.vendor).lean();
    if (vendor) {
      response.vendor = {
        id: vendor._id,
        shopName: vendor.shopName,
        slug: vendor.slug,
        status: vendor.status
      };
    }
  }

  res.json(response);
});

// @desc    Update user profile
// @route   PUT /api/users/profile
// @access  Private
const updateProfile = asyncHandler(async (req, res) => {
  const { fullName, phone, address, country, originCountry } = req.body;

  const user = await User.findById(req.user.id);

  if (!user) {
    res.status(404);
    throw new Error('Utilisateur non trouvé');
  }

  const requestedCountryRaw = originCountry !== undefined ? originCountry : country;
  if (requestedCountryRaw !== undefined && String(requestedCountryRaw).trim()) {
    const requestedCountry = normalizeCountryName(requestedCountryRaw);
    const currentCountry = user.country || user.originCountry || 'Cameroun';
    if (!areSameCountries(currentCountry, requestedCountry)) {
      if (isDemoAccountUser(user)) {
        user.country = requestedCountry;
        user.originCountry = requestedCountry;
      } else {
        const geo = await detectCountryFromRequest(req);
        if (!geo.detected) {
          res.status(403);
          throw new Error('Changement de pays bloqué : impossible de confirmer un déplacement réel vers ce pays depuis votre adresse IP actuelle.');
        }
        if (!areSameCountries(geo.countryName, requestedCountry)) {
          res.status(403);
          throw new Error(`Changement refusé : le système détecte actuellement votre position en/au ${geo.countryName}, pas en/au ${requestedCountry}.`);
        }
        user.country = geo.countryName;
        user.originCountry = geo.countryName;
        user.detectedIpCountry = geo.countryName;
        user.countryVerifiedAt = new Date();
      }
    }
  }

  if (fullName !== undefined) user.fullName = fullName;
  if (phone !== undefined) user.phone = phone;
  if (address !== undefined) user.address = address;

  await user.save();

  res.json({
    id: user._id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    address: user.address,
    country: user.country,
    originCountry: user.originCountry,
    detectedIpCountry: user.detectedIpCountry || '',
    isDemoAccount: isDemoAccountUser(user),
    role: user.role,
    message: 'Profil mis à jour avec succès'
  });
});

// @desc    Verify real country change from current IP geolocation
// @route   POST /api/users/verify-country-change
// @access  Private
const verifyCountryChange = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) {
    res.status(404);
    throw new Error('Utilisateur non trouvé');
  }

  const requestedCountry = req.body?.country ? normalizeCountryName(req.body.country) : '';
  const geo = await detectCountryFromRequest(req);

  if (isDemoAccountUser(user)) {
    const nextCountry = requestedCountry || (geo.detected ? geo.countryName : user.country || 'Cameroun');
    user.country = nextCountry;
    user.originCountry = nextCountry;
    user.countryVerifiedAt = new Date();
    await user.save();
    return res.json({
      verified: true,
      changed: true,
      country: nextCountry,
      isDemoAccount: true,
      message: `Pays mis à jour pour ce compte démo : ${nextCountry}`
    });
  }

  if (!geo.detected) {
    return res.status(400).json({
      verified: false,
      changed: false,
      country: user.country || 'Cameroun',
      message: 'Impossible de déterminer votre nouveau pays depuis votre adresse IP actuelle.'
    });
  }

  if (requestedCountry && !areSameCountries(geo.countryName, requestedCountry)) {
    return res.status(403).json({
      verified: false,
      changed: false,
      detectedCountry: geo.countryName,
      country: user.country || 'Cameroun',
      message: `Vérification refusée : votre IP actuelle est localisée en/au ${geo.countryName}, pas en/au ${requestedCountry}.`
    });
  }

  const previous = user.country || user.originCountry || 'Cameroun';
  const changed = !areSameCountries(previous, geo.countryName);
  user.country = geo.countryName;
  user.originCountry = geo.countryName;
  user.detectedIpCountry = geo.countryName;
  user.countryVerifiedAt = new Date();
  await user.save();

  res.json({
    verified: true,
    changed,
    detectedCountry: geo.countryName,
    country: user.country,
    message: changed
      ? `Changement de pays confirmé ! Votre compte est maintenant localisé en/au ${user.country}.`
      : `Votre position confirmée reste : ${user.country}.`
  });
});

// @desc    Update user password
// @route   PUT /api/users/password
// @access  Private
const updatePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    res.status(400);
    throw new Error('Veuillez fournir le mot de passe actuel et le nouveau mot de passe');
  }

  if (newPassword.length < 6) {
    res.status(400);
    throw new Error('Le nouveau mot de passe doit contenir au moins 6 caractères');
  }

  const user = await User.findById(req.user.id);

  if (!user) {
    res.status(404);
    throw new Error('Utilisateur non trouvé');
  }

  const isMatch = await bcrypt.compare(currentPassword, user.password);

  if (!isMatch) {
    res.status(400);
    throw new Error('Mot de passe actuel incorrect');
  }

  const salt = await bcrypt.genSalt(10);
  user.password = await bcrypt.hash(newPassword, salt);
  await user.save();

  res.json({ message: 'Mot de passe mis à jour avec succès' });
});

module.exports = {
  getUsers,
  getUserById,
  updateUserRole,
  toggleBanUser,
  deleteUser,
  getUserStats,
  getProfile,
  updateProfile,
  verifyCountryChange,
  updatePassword
};
