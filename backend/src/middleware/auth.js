const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    try {
      token = req.headers.authorization.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

      const user = await User.findById(decoded.id).select('email role fullName vendor forwarder assignedForwarder isBanned bannedReason duplicateAccountWarning');

      if (!user) {
        return res.status(401).json({ message: 'Utilisateur non trouvé' });
      }

      if (user.isBanned) {
        return res.status(403).json({
          message: `Votre compte a été suspendu${user.bannedReason ? ` (${user.bannedReason})` : ''}.`
        });
      }

      req.user = {
        _id: user._id,
        id: user._id,
        email: user.email,
        role: user.role,
        fullName: user.fullName,
        vendor: user.vendor || null,
        forwarder: user.forwarder || null,
        assignedForwarder: user.assignedForwarder || null,
        duplicateAccountWarning: Boolean(user.duplicateAccountWarning)
      };

      return next();
    } catch (error) {
      console.error(error);
      return res.status(401).json({ message: 'Non autorisé, token invalide' });
    }
  }

  return res.status(401).json({ message: 'Non autorisé, pas de token' });
};

// Middleware d'authentification optionnelle (pour commande invité ou panier)
const optionalProtect = async (req, res, next) => {
  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    try {
      const token = req.headers.authorization.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('email role fullName vendor forwarder duplicateAccountWarning');
      if (user) {
        req.user = {
          _id: user._id,
          id: user._id,
          email: user.email,
          role: user.role,
          fullName: user.fullName,
          vendor: user.vendor || null,
          forwarder: user.forwarder || null,
          duplicateAccountWarning: Boolean(user.duplicateAccountWarning)
        };
      }
    } catch (error) {
      // Ignorer l'erreur pour laisser passer en invité
      req.user = null;
    }
  }
  return next();
};

const admin = (req, res, next) => {
  if (req.user && (req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN')) {
    next();
  } else {
    res.status(403).json({ message: 'Accès administrateur requis' });
  }
};

const vendor = (req, res, next) => {
  if (req.user && (req.user.role === 'VENDOR' || req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN')) {
    next();
  } else {
    res.status(403).json({ message: 'Accès vendeur requis' });
  }
};

const forwarder = (req, res, next) => {
  if (req.user && (req.user.role === 'FORWARDER' || req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN')) {
    next();
  } else {
    res.status(403).json({ message: 'Accès transitaire requis' });
  }
};

const deliveryAgent = (req, res, next) => {
  if (req.user && (req.user.role === 'DELIVERY_AGENT' || req.user.role === 'FORWARDER' || req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN')) {
    next();
  } else {
    res.status(403).json({ message: 'Accès livreur requis' });
  }
};

const vendorOrAdmin = (req, res, next) => {
  if (req.user && (req.user.role === 'VENDOR' || req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN')) {
    next();
  } else {
    res.status(403).json({ message: 'Accès vendeur ou administrateur requis' });
  }
};

module.exports = { protect, optionalProtect, admin, vendor, forwarder, deliveryAgent, vendorOrAdmin };
