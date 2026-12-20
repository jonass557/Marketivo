const asyncHandler = require('express-async-handler');
const axios = require('axios');
const Vendor = require('../models/Vendor');
const Settings = require('../models/Settings');
const Withdrawal = require('../models/Withdrawal');
const WithdrawalFeeRule = require('../models/WithdrawalFeeRule');
const WalletTransaction = require('../models/WalletTransaction');
const resolveActiveVendor = require('../utils/resolveActiveVendor');
const {
  ensureAdminWallet,
  creditAdminWallet,
  computeWithdrawalFee
} = require('../services/walletService');

const IKEEPAY_BASE_URL = 'https://api.ikeepay.com';

// ===== RÈGLES DE POURCENTAGE DE RETRAIT =====

// @desc    Get active withdrawal fee rules
// @route   GET /api/wallet/fee-rules/active
// @access  Private
const getActiveFeeRules = asyncHandler(async (req, res) => {
  const rules = await WithdrawalFeeRule.find({ isActive: true }).sort({ createdAt: -1 }).lean();
  res.json(rules.map(r => ({ ...r, id: r._id })));
});

// @desc    Preview withdrawal fee calculation
// @route   POST /api/wallet/fee-preview
// @access  Private
const previewWithdrawalFee = asyncHandler(async (req, res) => {
  const { amount, operator = 'ALL', targetRole = 'VENDOR' } = req.body;
  const calc = await computeWithdrawalFee(amount, targetRole, operator);
  res.json(calc);
});

// @desc    Get all withdrawal fee rules (Admin)
// @route   GET /api/wallet/admin/fee-rules
// @access  Private/Admin
const getAllFeeRulesAdmin = asyncHandler(async (req, res) => {
  const rules = await WithdrawalFeeRule.find().sort({ createdAt: -1 }).lean();
  res.json(rules.map(r => ({ ...r, id: r._id })));
});

// @desc    Create withdrawal fee rule (Admin)
// @route   POST /api/wallet/admin/fee-rules
// @access  Private/Admin
const createFeeRule = asyncHandler(async (req, res) => {
  const {
    name,
    targetRole = 'VENDOR',
    method = 'ALL',
    percentage,
    fixedFee = 0,
    minAmount = 500,
    maxAmount = 0,
    description = '',
    isActive = true
  } = req.body;

  if (!name || percentage === undefined || Number(percentage) < 0 || Number(percentage) > 100) {
    res.status(400);
    throw new Error('Nom et pourcentage valide (0 à 100%) sont requis');
  }

  const rule = await WithdrawalFeeRule.create({
    name: name.trim(),
    targetRole,
    method,
    percentage: Number(percentage),
    fixedFee: Number(fixedFee) || 0,
    minAmount: Number(minAmount) || 500,
    maxAmount: Number(maxAmount) || 0,
    description: description.trim(),
    isActive: isActive !== false
  });

  res.status(201).json({ ...rule.toObject(), id: rule._id });
});

// @desc    Update withdrawal fee rule (Admin)
// @route   PUT /api/wallet/admin/fee-rules/:id
// @access  Private/Admin
const updateFeeRule = asyncHandler(async (req, res) => {
  const rule = await WithdrawalFeeRule.findById(req.params.id);
  if (!rule) {
    res.status(404);
    throw new Error('Règle de frais de retrait introuvable');
  }

  const fields = ['name', 'targetRole', 'method', 'percentage', 'fixedFee', 'minAmount', 'maxAmount', 'description', 'isActive'];
  fields.forEach((f) => {
    if (req.body[f] !== undefined) {
      rule[f] = req.body[f];
    }
  });

  await rule.save();
  res.json({ ...rule.toObject(), id: rule._id });
});

// @desc    Delete withdrawal fee rule (Admin)
// @route   DELETE /api/wallet/admin/fee-rules/:id
// @access  Private/Admin
const deleteFeeRule = asyncHandler(async (req, res) => {
  const rule = await WithdrawalFeeRule.findByIdAndDelete(req.params.id);
  if (!rule) {
    res.status(404);
    throw new Error('Règle de frais de retrait introuvable');
  }
  res.json({ message: 'Règle de pourcentage de retrait supprimée' });
});

// ===== PORTEFEUILLE VENDEUR =====

// @desc    Get vendor wallet, transactions & withdrawals
// @route   GET /api/wallet/vendor
// @access  Private/Vendor
const getVendorWallet = asyncHandler(async (req, res) => {
  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  if (!vendor.wallet) {
    vendor.wallet = { balance: 0, pendingBalance: 0, digitalEarnings: 0, physicalEarnings: 0, totalEarned: 0, totalWithdrawn: 0 };
    await vendor.save();
  }

  const [transactions, withdrawals, activeFeeRules] = await Promise.all([
    WalletTransaction.find({ ownerType: 'VENDOR', vendor: vendor._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    Withdrawal.find({ ownerType: 'VENDOR', vendor: vendor._id })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean(),
    WithdrawalFeeRule.find({ isActive: true, targetRole: { $in: ['VENDOR', 'ALL'] } }).lean()
  ]);

  res.json({
    wallet: vendor.wallet,
    kycStatus: vendor.kycStatus || 'NOT_SUBMITTED',
    payoutsBlocked: vendor.payoutsBlocked !== false,
    transactions: transactions.map(t => ({ ...t, id: t._id })),
    withdrawals: withdrawals.map(w => ({ ...w, id: w._id })),
    feeRules: activeFeeRules.map(r => ({ ...r, id: r._id }))
  });
});

// @desc    Request / execute vendor withdrawal
// @route   POST /api/wallet/vendor/withdraw
// @access  Private/Vendor
const requestVendorWithdrawal = asyncHandler(async (req, res) => {
  const { amount, operator, phoneNumber, country = 'CM', useIkeepay = true, notes = '' } = req.body;

  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  const hasSubmittedKycDocs = Boolean((vendor.kycIdDocument || vendor.idDocument) && vendor.kycSelfie);
  if (!hasSubmittedKycDocs || vendor.kycStatus !== 'VERIFIED' || vendor.payoutsBlocked) {
    res.status(403);
    throw new Error('Retraits bloqués : vous devez d\'abord soumettre vos documents KYC (pièce d\'identité + selfie) et obtenir la validation de l\'administrateur.');
  }

  const reqAmount = Math.round(Number(amount) || 0);
  if (reqAmount < 500) {
    res.status(400);
    throw new Error('Le montant minimum de retrait est de 500 FCFA');
  }

  if (!operator || !phoneNumber) {
    res.status(400);
    throw new Error('Opérateur et numéro de téléphone requis');
  }

  const currentBalance = vendor.wallet?.balance || 0;
  if (reqAmount > currentBalance) {
    res.status(400);
    throw new Error(`Solde insuffisant. Solde disponible : ${currentBalance.toLocaleString('fr-FR')} FCFA`);
  }

  const cleanOperator = String(operator).toUpperCase().trim();
  const cleanCountry = String(country || 'CM').toUpperCase().trim();
  const cleanPhone = String(phoneNumber).replace(/[^0-9]/g, '');

  const feeCalc = await computeWithdrawalFee(reqAmount, 'VENDOR', cleanOperator);
  const externalReference = `PAYOUT_VND_${Date.now()}_${vendor._id.toString().slice(-4)}`;

  if (cleanCountry === 'BF' && feeCalc.netAmount % 100 !== 0) {
    res.status(400);
    throw new Error('Pour le Burkina Faso (BF), le montant net versé doit être un multiple de 100.');
  }

  // Débiter le solde vendeur
  vendor.wallet.balance = currentBalance - reqAmount;
  vendor.wallet.totalWithdrawn = (vendor.wallet.totalWithdrawn || 0) + reqAmount;
  await vendor.save();

  let status = 'PENDING';
  let providerReference = '';

  const settings = await Settings.findById('main');

  // Si iKeepay actif & mode Mobile Money -> tenter payout H2H automatique
  if (useIkeepay && cleanOperator !== 'BANK_TRANSFER' && settings?.enableIkeepay && settings?.ikeepaySecretKey) {
    try {
      const resp = await axios.post(`${IKEEPAY_BASE_URL}/h2h-payout`, {
        amount: feeCalc.netAmount,
        currency: (settings.currency || 'XAF').toUpperCase(),
        country: cleanCountry,
        phoneNumber: cleanPhone,
        operator: cleanOperator,
        external_reference: externalReference
      }, {
        headers: {
          'x-api-key': settings.ikeepaySecretKey,
          'Content-Type': 'application/json'
        },
        timeout: 30000
      });

      const txStatus = (resp.data?.data?.status || resp.data?.status || 'pending').toLowerCase();
      providerReference = resp.data?.data?.provider_reference || resp.data?.provider_reference || '';
      status = (txStatus === 'completed' || txStatus === 'success') ? 'COMPLETED' : 'PROCESSING';
    } catch (err) {
      // Rembourser le solde vendeur si l'appel iKeepay échoue immédiatement
      vendor.wallet.balance += reqAmount;
      vendor.wallet.totalWithdrawn = Math.max(0, vendor.wallet.totalWithdrawn - reqAmount);
      await vendor.save();
      res.status(err.response?.status || 500);
      throw new Error(err.response?.data?.message || err.message || 'Échec du retrait via iKeepay');
    }
  }

  const withdrawal = await Withdrawal.create({
    ownerType: 'VENDOR',
    user: req.user._id,
    vendor: vendor._id,
    amount: reqAmount,
    feePercentage: feeCalc.feePercentage,
    feeAmount: feeCalc.feeAmount,
    netAmount: feeCalc.netAmount,
    currency: settings?.currency || 'XAF',
    country: cleanCountry,
    operator: cleanOperator,
    phoneNumber: cleanPhone,
    status,
    externalReference,
    providerReference,
    notes,
    processedAt: status === 'COMPLETED' ? new Date() : undefined
  });

  await WalletTransaction.create({
    ownerType: 'VENDOR',
    vendor: vendor._id,
    user: req.user._id,
    type: 'WITHDRAWAL',
    direction: 'DEBIT',
    amount: reqAmount,
    feeAmount: feeCalc.feeAmount,
    netAmount: feeCalc.netAmount,
    balanceAfter: vendor.wallet.balance,
    reference: externalReference,
    withdrawal: withdrawal._id,
    description: `Retrait ${cleanOperator} (${cleanPhone}) - Frais ${feeCalc.feePercentage}% (${feeCalc.feeAmount} FCFA)`
  });

  // Créditer le portefeuille administrateur avec le pourcentage de frais de retrait
  if (feeCalc.feeAmount > 0) {
    await creditAdminWallet({
      type: 'WITHDRAWAL_FEE',
      amount: feeCalc.feeAmount,
      reference: externalReference,
      withdrawalId: withdrawal._id,
      description: `Frais de retrait (${feeCalc.feePercentage}%) - Vendeur ${vendor.shopName}`
    });
  }

  res.status(201).json({
    success: true,
    message: status === 'PENDING'
      ? 'Demande de retrait enregistrée (en attente de validation admin).'
      : 'Retrait envoyé avec succès !',
    withdrawal,
    wallet: vendor.wallet
  });
});

// ===== PORTEFEUILLE ADMINISTRATEUR =====

// @desc    Get admin wallet, revenue breakdown, transactions & withdrawals
// @route   GET /api/wallet/admin
// @access  Private/Admin
const getAdminWallet = asyncHandler(async (req, res) => {
  const wallet = await ensureAdminWallet();

  const [transactions, withdrawals, feeRules] = await Promise.all([
    WalletTransaction.find({ ownerType: 'ADMIN' })
      .sort({ createdAt: -1 })
      .limit(60)
      .lean(),
    Withdrawal.find()
      .populate('vendor', 'shopName slug phone')
      .populate('user', 'fullName email')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    WithdrawalFeeRule.find().sort({ createdAt: -1 }).lean()
  ]);

  res.json({
    wallet,
    transactions: transactions.map(t => ({ ...t, id: t._id })),
    withdrawals: withdrawals.map(w => ({ ...w, id: w._id })),
    feeRules: feeRules.map(r => ({ ...r, id: r._id }))
  });
});

// @desc    Admin withdraws from AdminWallet
// @route   POST /api/wallet/admin/withdraw
// @access  Private/Admin
const adminWithdraw = asyncHandler(async (req, res) => {
  const { amount, operator, phoneNumber, country = 'CM', useIkeepay = true, notes = '' } = req.body;

  const wallet = await ensureAdminWallet();
  const reqAmount = Math.round(Number(amount) || 0);

  if (reqAmount < 500) {
    res.status(400);
    throw new Error('Le montant minimum de retrait est de 500 FCFA');
  }
  if (!operator || !phoneNumber) {
    res.status(400);
    throw new Error('Opérateur et numéro de téléphone requis');
  }
  if (reqAmount > (wallet.balance || 0)) {
    res.status(400);
    throw new Error(`Solde admin insuffisant. Disponible : ${(wallet.balance || 0).toLocaleString('fr-FR')} FCFA`);
  }

  const cleanOperator = String(operator).toUpperCase().trim();
  const cleanCountry = String(country || 'CM').toUpperCase().trim();
  const cleanPhone = String(phoneNumber).replace(/[^0-9]/g, '');
  const externalReference = `PAYOUT_ADM_${Date.now()}`;

  if (cleanCountry === 'BF' && reqAmount % 100 !== 0) {
    res.status(400);
    throw new Error('Pour le Burkina Faso (BF), le montant doit être un multiple de 100.');
  }

  const settings = await Settings.findById('main');
  let status = 'COMPLETED';
  let providerReference = '';

  if (useIkeepay && cleanOperator !== 'BANK_TRANSFER' && settings?.enableIkeepay && settings?.ikeepaySecretKey) {
    const resp = await axios.post(`${IKEEPAY_BASE_URL}/h2h-payout`, {
      amount: reqAmount,
      currency: (settings.currency || 'XAF').toUpperCase(),
      country: cleanCountry,
      phoneNumber: cleanPhone,
      operator: cleanOperator,
      external_reference: externalReference
    }, {
      headers: {
        'x-api-key': settings.ikeepaySecretKey,
        'Content-Type': 'application/json'
      },
      timeout: 30000
    });

    const txStatus = (resp.data?.data?.status || resp.data?.status || 'completed').toLowerCase();
    providerReference = resp.data?.data?.provider_reference || resp.data?.provider_reference || '';
    status = (txStatus === 'completed' || txStatus === 'success') ? 'COMPLETED' : 'PROCESSING';
  }

  wallet.balance = (wallet.balance || 0) - reqAmount;
  wallet.totalWithdrawn = (wallet.totalWithdrawn || 0) + reqAmount;
  await wallet.save();

  const withdrawal = await Withdrawal.create({
    ownerType: 'ADMIN',
    user: req.user._id,
    amount: reqAmount,
    feePercentage: 0,
    feeAmount: 0,
    netAmount: reqAmount,
    currency: settings?.currency || 'XAF',
    country: cleanCountry,
    operator: cleanOperator,
    phoneNumber: cleanPhone,
    status,
    externalReference,
    providerReference,
    notes,
    processedBy: req.user._id,
    processedAt: new Date()
  });

  await WalletTransaction.create({
    ownerType: 'ADMIN',
    user: req.user._id,
    type: 'WITHDRAWAL',
    direction: 'DEBIT',
    amount: reqAmount,
    feeAmount: 0,
    netAmount: reqAmount,
    balanceAfter: wallet.balance,
    reference: externalReference,
    withdrawal: withdrawal._id,
    description: `Retrait Admin via ${cleanOperator} (${cleanPhone})`
  });

  res.status(201).json({
    success: true,
    message: 'Retrait administrateur enregistré avec succès',
    withdrawal,
    wallet
  });
});

// @desc    Admin approve / reject a pending withdrawal
// @route   PUT /api/wallet/admin/withdrawals/:id
// @access  Private/Admin
const adminProcessWithdrawal = asyncHandler(async (req, res) => {
  const { status, rejectionReason = '', payViaIkeepay = false } = req.body;
  const withdrawal = await Withdrawal.findById(req.params.id);

  if (!withdrawal) {
    res.status(404);
    throw new Error('Demande de retrait introuvable');
  }

  if (status === 'REJECTED') {
    if (withdrawal.status === 'REJECTED') {
      return res.json(withdrawal);
    }
    // Rembourser le solde du vendeur
    if (withdrawal.ownerType === 'VENDOR' && withdrawal.vendor) {
      const vendor = await Vendor.findById(withdrawal.vendor);
      if (vendor) {
        vendor.wallet.balance = (vendor.wallet.balance || 0) + withdrawal.amount;
        vendor.wallet.totalWithdrawn = Math.max(0, (vendor.wallet.totalWithdrawn || 0) - withdrawal.amount);
        await vendor.save();
      }
    }
    withdrawal.status = 'REJECTED';
    withdrawal.rejectionReason = rejectionReason || 'Demande refusée par l\'administrateur';
    withdrawal.processedBy = req.user._id;
    withdrawal.processedAt = new Date();
    await withdrawal.save();
    return res.json({ success: true, message: 'Retrait refusé et solde remboursé au vendeur', withdrawal });
  }

  if (status === 'COMPLETED' || status === 'APPROVED') {
    if (payViaIkeepay && withdrawal.operator !== 'BANK_TRANSFER') {
      const settings = await Settings.findById('main');
      if (!settings?.enableIkeepay || !settings?.ikeepaySecretKey) {
        res.status(400);
        throw new Error('iKeepay n\'est pas configuré pour effectuer le paiement automatique');
      }
      const resp = await axios.post(`${IKEEPAY_BASE_URL}/h2h-payout`, {
        amount: withdrawal.netAmount || withdrawal.amount,
        currency: withdrawal.currency || settings.currency || 'XAF',
        country: withdrawal.country || 'CM',
        phoneNumber: withdrawal.phoneNumber,
        operator: withdrawal.operator,
        external_reference: withdrawal.externalReference || `PAYOUT_${withdrawal._id}`
      }, {
        headers: {
          'x-api-key': settings.ikeepaySecretKey,
          'Content-Type': 'application/json'
        },
        timeout: 30000
      });
      withdrawal.providerReference = resp.data?.data?.provider_reference || resp.data?.provider_reference || '';
    }

    withdrawal.status = 'COMPLETED';
    withdrawal.processedBy = req.user._id;
    withdrawal.processedAt = new Date();
    await withdrawal.save();
    return res.json({ success: true, message: 'Retrait validé et marqué comme payé', withdrawal });
  }

  res.status(400);
  throw new Error('Statut invalide');
});

module.exports = {
  getActiveFeeRules,
  previewWithdrawalFee,
  getAllFeeRulesAdmin,
  createFeeRule,
  updateFeeRule,
  deleteFeeRule,
  getVendorWallet,
  requestVendorWithdrawal,
  getAdminWallet,
  adminWithdraw,
  adminProcessWithdrawal
};
