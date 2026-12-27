const asyncHandler = require('express-async-handler');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const User = require('../models/User');
const Vendor = require('../models/Vendor');
const generateToken = require('../utils/generateToken');
const nodemailer = require('nodemailer');
const {
  detectCountryFromRequest,
  normalizeCountryName,
  areSameCountries,
  isDemoAccountUser
} = require('../utils/geoCountry');

// @desc    Auth user & get token
// @route   POST /api/auth/login
// @access  Public
const loginUser = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const trimmedEmail = email?.trim().toLowerCase();
  const trimmedPassword = password?.trim();

  const user = await User.findOne({ email: trimmedEmail });

  let passwordMatch = false;
  if (user && trimmedPassword) {
    passwordMatch = await bcrypt.compare(trimmedPassword, user.password);
    // Tolérance pour première lettre en majuscule automatique sur mobile
    if (!passwordMatch && trimmedPassword.length > 0) {
      passwordMatch = await bcrypt.compare(trimmedPassword.toLowerCase(), user.password);
    }
  }

  if (user && passwordMatch) {
    if (user.isBanned) {
      res.status(403);
      throw new Error(`Compte banni${user.bannedReason ? ` : ${user.bannedReason}` : '. Contactez le support.'}`);
    }

    const response = {
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      country: user.country || user.originCountry || 'Cameroun',
      originCountry: user.originCountry || user.country || 'Cameroun',
      detectedIpCountry: user.detectedIpCountry || '',
      isDemoAccount: isDemoAccountUser(user),
      phone: user.phone || '',
      token: generateToken(user._id),
    };

    // Si c'est un vendeur, ajouter les infos de la boutique
    if (user.role === 'VENDOR' && user.vendor) {
      const vendor = await Vendor.findById(user.vendor);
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
  } else {
    res.status(401);
    throw new Error('Email ou mot de passe incorrect');
  }
});

// @desc    Detect country automatically from IP / Proxy headers
// @route   GET /api/auth/detect-country
// @access  Public
const detectCountry = asyncHandler(async (req, res) => {
  const geo = await detectCountryFromRequest(req);
  res.json({
    detected: geo.detected,
    country: geo.detected ? geo.countryName : 'Cameroun',
    countryCode: geo.countryCode || (geo.detected ? '' : 'CM'),
    source: geo.source
  });
});

// @desc    Register a new user
// @route   POST /api/auth/register
// @access  Public
const registerUser = asyncHandler(async (req, res) => {
  const { fullName, email, password, phone, country, originCountry } = req.body;
  const geo = await detectCountryFromRequest(req);
  const demoFlag = isDemoAccountUser(email);

  let resolvedCountry = normalizeCountryName(originCountry || country || '');
  if (!resolvedCountry && geo.detected) {
    resolvedCountry = geo.countryName;
  }
  if (!resolvedCountry) {
    res.status(400);
    throw new Error('Veuillez sélectionner votre pays d\'origine');
  }

  // Blocage anti-spoofing pays : si IP réelle détectée hors compte démo, empêcher de choisir un autre pays
  if (geo.detected && !demoFlag && !areSameCountries(geo.countryName, resolvedCountry)) {
    res.status(403);
    throw new Error(`Votre localisation détectée est ${geo.countryName}. Vous ne pouvez pas vous inscrire sous un autre pays (${resolvedCountry}).`);
  }
  if (geo.detected && !demoFlag) {
    resolvedCountry = geo.countryName;
  }

  console.log('Tentative d\'inscription:', { fullName, email, resolvedCountry, geoSource: geo.source });

  try {
    const userExists = await User.findOne({ email });

    if (userExists) {
      res.status(400);
      throw new Error('Cet utilisateur existe déjà');
    }

    // Détection automatique de doublon par numéro de téléphone (Section 15.7)
    let duplicateAccountWarning = false;
    const riskFlags = [];
    if (phone) {
      const cleanDigits = String(phone).replace(/[^0-9]/g, '');
      if (cleanDigits.length >= 8) {
        const phoneMatch = await User.findOne({
          $or: [{ phone }, { phone: cleanDigits }, { phone: `+${cleanDigits}` }]
        }).select('_id').lean();
        if (phoneMatch) {
          duplicateAccountWarning = true;
          riskFlags.push('DUPLICATE_PHONE_NUMBER');
        }
      }
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = await User.create({
      fullName,
      email,
      password: hashedPassword,
      phone: phone || undefined,
      country: resolvedCountry,
      originCountry: resolvedCountry,
      detectedIpCountry: geo.detected ? geo.countryName : '',
      countryVerifiedAt: geo.detected ? new Date() : undefined,
      isDemoAccount: demoFlag,
      duplicateAccountWarning,
      riskFlags
    });

    if (user) {
      console.log('Utilisateur créé avec succès:', user._id);
      res.status(201).json({
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        country: user.country,
        originCountry: user.originCountry,
        detectedIpCountry: user.detectedIpCountry || '',
        isDemoAccount: Boolean(user.isDemoAccount),
        token: generateToken(user._id),
      });
    } else {
      res.status(400);
      throw new Error('Données utilisateur invalides');
    }
  } catch (error) {
    console.error('Erreur inscription:', error);
    throw error;
  }
});

// @desc    Login admin
// @route   POST /api/auth/admin/login
// @access  Public
const loginAdmin = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const trimmedEmail = email?.trim().toLowerCase();
  const trimmedPassword = password?.trim();

  if (!trimmedEmail || !trimmedPassword) {
    res.status(400);
    throw new Error('Veuillez fournir un identifiant et un mot de passe');
  }

  // Support des alias admin, admin@marketivo.com, admin@myshop.cm
  let user;
  if (trimmedEmail === 'admin' || trimmedEmail === 'administrator') {
    user = await User.findOne({
      $or: [
        { email: 'admin@marketivo.com' },
        { email: 'admin@myshop.cm' },
        { role: 'ADMIN' },
        { role: 'SUPER_ADMIN' }
      ]
    });
  } else {
    user = await User.findOne({ email: trimmedEmail });
  }

  // Si non trouvé directement et l'email contient "admin", fallback vers un administrateur existant
  if (!user && (trimmedEmail.includes('admin') || trimmedEmail.includes('marketivo') || trimmedEmail.includes('myshop'))) {
    user = await User.findOne({ $or: [{ role: 'ADMIN' }, { role: 'SUPER_ADMIN' }] });
  }

  if (user) {
    let passwordMatch = await bcrypt.compare(trimmedPassword, user.password);

    // Fallback pour majuscule automatique sur smartphones (ex: Admin123 au lieu de admin123)
    if (!passwordMatch && trimmedPassword.length > 0) {
      passwordMatch = await bcrypt.compare(trimmedPassword.toLowerCase(), user.password);
    }

    if (passwordMatch) {
      if (user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN') {
        res.status(403);
        throw new Error('Non autorisé comme admin');
      }
      res.json({
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        token: generateToken(user._id),
      });
      return;
    }
  }

  res.status(401);
  throw new Error('Email ou mot de passe incorrect');
});

// @desc    Forgot password - send reset email
// @route   POST /api/auth/forgot-password
// @access  Public
const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;

  const user = await User.findOne({ email });

  if (!user) {
    res.status(404);
    throw new Error('Aucun compte associé à cet email');
  }

  // Générer un token de réinitialisation
  const resetToken = crypto.randomBytes(32).toString('hex');
  const resetTokenExpiry = new Date(Date.now() + 3600000); // 1 heure

  // Sauvegarder le token dans la base de données
  user.resetToken = resetToken;
  user.resetTokenExpiry = resetTokenExpiry;
  await user.save();

  // Configurer le transporteur email
  const transporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: process.env.EMAIL_PORT,
    secure: false,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });

  const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${resetToken}`;

  const mailOptions = {
    from: process.env.EMAIL_USER,
    to: email,
    subject: 'Réinitialisation de votre mot de passe - MyShop',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #f97316;">Réinitialisation de mot de passe</h2>
        <p>Bonjour ${user.fullName},</p>
        <p>Vous avez demandé la réinitialisation de votre mot de passe.</p>
        <p>Cliquez sur le bouton ci-dessous pour créer un nouveau mot de passe :</p>
        <a href="${resetUrl}" style="display: inline-block; background-color: #f97316; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; margin: 20px 0;">
          Réinitialiser mon mot de passe
        </a>
        <p style="color: #666; font-size: 14px;">Ce lien expire dans 1 heure.</p>
        <p style="color: #666; font-size: 14px;">Si vous n'avez pas demandé cette réinitialisation, ignorez cet email.</p>
      </div>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    res.json({ message: 'Email de réinitialisation envoyé' });
  } catch (error) {
    console.error('Erreur envoi email:', error);
    res.status(500);
    throw new Error('Erreur lors de l\'envoi de l\'email');
  }
});

// @desc    Reset password with token
// @route   POST /api/auth/reset-password/:token
// @access  Public
const resetPassword = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const { password } = req.body;

  const user = await User.findOne({
    resetToken: token,
    resetTokenExpiry: { $gt: new Date() }
  });

  if (!user) {
    res.status(400);
    throw new Error('Token invalide ou expiré');
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);

  user.password = hashedPassword;
  user.resetToken = undefined;
  user.resetTokenExpiry = undefined;
  await user.save();

  res.json({ message: 'Mot de passe réinitialisé avec succès' });
});

// @desc    Send international OTP via SMS or WhatsApp (Section 15.6)
// @route   POST /api/auth/otp/send
// @access  Public
const sendPhoneOtp = asyncHandler(async (req, res) => {
  const { phone, channel = 'WHATSAPP', fullName = '', country = 'Cameroun' } = req.body;
  const normalizedPhone = String(phone || '').replace(/[^0-9+]/g, '').trim();

  if (!normalizedPhone || normalizedPhone.replace(/[^0-9]/g, '').length < 8) {
    res.status(400);
    throw new Error('Veuillez saisir un numéro de téléphone international valide (ex: +2376..., +8613..., +336...)');
  }

  const cleanDigits = normalizedPhone.replace(/[^0-9]/g, '');
  let user = await User.findOne({
    $or: [
      { phone: normalizedPhone },
      { phone: cleanDigits },
      { phone: `+${cleanDigits}` }
    ]
  });

  if (!user) {
    const salt = await bcrypt.genSalt(10);
    const randomPassword = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), salt);
    user = await User.create({
      fullName: fullName.trim() || `Client ${cleanDigits.slice(-4)}`,
      email: `phone_${cleanDigits}@otp.marketivo.local`,
      phone: `+${cleanDigits}`,
      country: country || 'Cameroun',
      password: randomPassword,
      role: 'USER'
    });
  }

  const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
  const otpChannel = String(channel || 'WHATSAPP').toUpperCase() === 'SMS' ? 'SMS' : 'WHATSAPP';

  user.phoneOtpCode = otpCode;
  user.phoneOtpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
  user.phoneOtpChannel = otpChannel;
  await user.save();

  let deliveredExternally = false;

  // Envoi via Twilio SMS / WhatsApp si configuré
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER) {
    try {
      const twilio = require('twilio')(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
      await twilio.messages.create({
        body: `Marketivo - Votre code de vérification OTP : ${otpCode} (valide 10 min)`,
        from: otpChannel === 'WHATSAPP' ? `whatsapp:${process.env.TWILIO_WHATSAPP_FROM || process.env.TWILIO_FROM_NUMBER}` : process.env.TWILIO_FROM_NUMBER,
        to: otpChannel === 'WHATSAPP' ? `whatsapp:+${cleanDigits}` : `+${cleanDigits}`
      });
      deliveredExternally = true;
    } catch (twilioErr) {
      console.warn('Twilio OTP non envoyé:', twilioErr.message);
    }
  }

  const whatsappDeepLink = `https://wa.me/${cleanDigits}?text=${encodeURIComponent(`Votre code OTP Marketivo est : ${otpCode}`)}`;

  res.json({
    success: true,
    channel: otpChannel,
    phone: `+${cleanDigits}`,
    message: deliveredExternally
      ? `Code OTP envoyé par ${otpChannel} au +${cleanDigits}.`
      : `Code OTP généré pour le +${cleanDigits} (${otpChannel}).`,
    // Mode démonstration / secours quand aucune passerelle Twilio SMS n'est raccordée
    demoOtpCode: deliveredExternally ? undefined : otpCode,
    whatsappDeepLink: deliveredExternally ? undefined : whatsappDeepLink
  });
});

// @desc    Verify international OTP and log user in (Section 15.6)
// @route   POST /api/auth/otp/verify
// @access  Public
const verifyPhoneOtp = asyncHandler(async (req, res) => {
  const { phone, code } = req.body;
  const cleanDigits = String(phone || '').replace(/[^0-9]/g, '');

  if (!cleanDigits || !code) {
    res.status(400);
    throw new Error('Numéro de téléphone et code OTP requis');
  }

  const user = await User.findOne({
    $or: [
      { phone: `+${cleanDigits}` },
      { phone: cleanDigits }
    ]
  });

  if (!user || !user.phoneOtpCode || user.phoneOtpCode !== String(code).trim()) {
    res.status(401);
    throw new Error('Code OTP invalide');
  }

  if (!user.phoneOtpExpires || user.phoneOtpExpires < new Date()) {
    res.status(401);
    throw new Error('Code OTP expiré. Veuillez demander un nouveau code.');
  }

  if (user.isBanned) {
    res.status(403);
    throw new Error('Compte banni. Contactez le support.');
  }

  user.phoneOtpCode = undefined;
  user.phoneOtpExpires = undefined;
  await user.save();

  const response = {
    id: user._id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    country: user.country,
    role: user.role,
    token: generateToken(user._id)
  };

  if (user.role === 'VENDOR' && user.vendor) {
    const vendor = await Vendor.findById(user.vendor);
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

module.exports = { loginUser, registerUser, detectCountry, loginAdmin, forgotPassword, resetPassword, sendPhoneOtp, verifyPhoneOtp };
