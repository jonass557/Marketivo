const asyncHandler = require('express-async-handler');
const axios = require('axios');
const Vendor = require('../models/Vendor');
const Forwarder = require('../models/Forwarder');
const User = require('../models/User');
const Order = require('../models/Order');
const Settings = require('../models/Settings');
const Withdrawal = require('../models/Withdrawal');
const WithdrawalFeeRule = require('../models/WithdrawalFeeRule');
const WalletTransaction = require('../models/WalletTransaction');
const VirtualCard = require('../models/VirtualCard');
const resolveActiveVendor = require('../utils/resolveActiveVendor');
const {
  ensureAdminWallet,
  creditAdminWallet,
  computeWithdrawalFee
} = require('../services/walletService');
const { sendTransactionEmailNotification } = require('../services/notificationService');
const { convertAmount } = require('../services/fxService');
const {
  getIkeecardConfig,
  xafToUsdCents,
  fundOrWithdrawCardApi
} = require('../services/ikeecardService');

const payoutToVirtualCard = async ({ userId, virtualCardId, netAmountXaf, description, reference }) => {
  const card = await VirtualCard.findOne({ _id: virtualCardId, user: userId });
  if (!card || card.status === 'frozen' || card.status === 'failed') {
    const err = new Error('Carte virtuelle iKeeCard introuvable ou inactive sur votre compte.');
    err.statusCode = 400;
    throw err;
  }
  const cfg = await getIkeecardConfig();
  const cents = xafToUsdCents(netAmountXaf, cfg.usdRate);
  const apiRes = await fundOrWithdrawCardApi(card.ikeepayCardId, cents, 'fund');
  const d = apiRes.data || {};
  const addedUsd = cents / 100;
  if (d.balance !== undefined) {
    card.balance = Number(d.balance);
  } else {
    card.balance = Math.round((Number(card.balance || 0) + addedUsd) * 100) / 100;
  }
  card.transactions.unshift({
    providerTxId: String(d.id || ''),
    type: 'wallet_payout',
    amountUsd: addedUsd,
    amountXaf: netAmountXaf,
    status: 'completed',
    reference: String(d.reference || reference),
    description
  });
  await card.save();
  return { card, providerReference: String(d.reference || d.id || card.ikeepayCardId) };
};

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

  if ((targetRole === 'VENDOR' || targetRole === 'ALL') && method === 'ALL' && rule.isActive) {
    await Settings.findByIdAndUpdate('main', {
      vendorWithdrawalFeePercentage: rule.percentage,
      vendorWithdrawalFixedFee: rule.fixedFee
    });
  }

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
  if ((rule.targetRole === 'VENDOR' || rule.targetRole === 'ALL') && rule.method === 'ALL' && rule.isActive) {
    await Settings.findByIdAndUpdate('main', {
      vendorWithdrawalFeePercentage: rule.percentage,
      vendorWithdrawalFixedFee: rule.fixedFee
    });
  }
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
  const {
    amount,
    operator,
    phoneNumber,
    virtualCardId = '',
    country = 'CM',
    settlementCurrency = '',
    payoutDetails = {},
    useIkeepay = true,
    notes = ''
  } = req.body;

  const vendor = await resolveActiveVendor(req.user);
  if (!vendor) {
    res.status(404);
    throw new Error('Profil vendeur non trouvé');
  }

  const hasSubmittedKycDocs = Boolean((vendor.kycIdDocument || vendor.idDocument) && vendor.kycSelfie);
  const isForeign = Boolean(vendor.isForeignVendor || (vendor.originCountry && vendor.originCountry !== 'Cameroun'));
  const hasEnhancedForeignDocs = !isForeign || Boolean(vendor.kycBusinessDocument && vendor.kycAddressProof);

  if (!hasSubmittedKycDocs || !hasEnhancedForeignDocs || vendor.kycStatus !== 'VERIFIED' || vendor.payoutsBlocked) {
    res.status(403);
    throw new Error(
      isForeign
        ? 'Retraits bloqués : vendeur international — passeport/CNI, selfie, registre de commerce et justificatif de domicile requis et validés par l\'administrateur.'
        : 'Retraits bloqués : vous devez d\'abord soumettre vos documents KYC (pièce d\'identité + selfie) et obtenir la validation de l\'administrateur.'
    );
  }

  const reqAmount = Math.round(Number(amount) || 0);
  if (reqAmount < 500) {
    res.status(400);
    throw new Error('Le montant minimum de retrait est de 500 FCFA');
  }

  if (!operator) {
    res.status(400);
    throw new Error('Méthode ou opérateur de retrait requis');
  }

  const cleanOperator = String(operator).toUpperCase().trim();
  const isIkeecardMethod = cleanOperator === 'IKEECARD';
  const isIntlMethod = ['BANK_TRANSFER', 'WISE', 'PAYONEER', 'IKEECARD'].includes(cleanOperator);
  const recipientAccount = String(
    (isIkeecardMethod ? (virtualCardId || phoneNumber) : phoneNumber) ||
    payoutDetails?.iban ||
    payoutDetails?.wiseEmail ||
    payoutDetails?.payoneerEmail ||
    ''
  ).trim();

  if (!recipientAccount) {
    res.status(400);
    throw new Error('Numéro Mobile Money, IBAN/SWIFT, email Wise ou Payoneer requis');
  }

  const currentBalance = vendor.wallet?.balance || 0;
  if (reqAmount > currentBalance) {
    res.status(400);
    throw new Error(`Solde insuffisant. Solde disponible : ${currentBalance.toLocaleString('fr-FR')} FCFA`);
  }

  const settings = await Settings.findById('main');

  // Contrôle Anti-Blanchiment (AML - Section 15.3)
  const amlDailyLimit = Number(settings?.amlDailyLimit ?? 2000000);
  let amlStatus = 'CLEAR';
  let amlReason = '';
  if (amlDailyLimit > 0) {
    const sinceYesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentWithdrawals = await Withdrawal.find({
      vendor: vendor._id,
      createdAt: { $gte: sinceYesterday },
      status: { $nin: ['REJECTED', 'FAILED'] }
    }).select('amount').lean();
    const dailyTotal = recentWithdrawals.reduce((sum, w) => sum + (w.amount || 0), 0) + reqAmount;
    if (dailyTotal > amlDailyLimit) {
      amlStatus = 'FLAGGED';
      amlReason = `Plafond journalier AML dépassé (${dailyTotal.toLocaleString('fr-FR')} / ${amlDailyLimit.toLocaleString('fr-FR')} FCFA) — revue conformité requise`;
    }
  }

  const cleanCountry = String(country || 'CM').toUpperCase().trim();
  const cleanPhone = isIntlMethod ? recipientAccount : String(recipientAccount).replace(/[^0-9]/g, '');

  const feeCalc = await computeWithdrawalFee(reqAmount, 'VENDOR', cleanOperator);
  // Frais transfrontaliers supplémentaires si virement international / Wise / Payoneer ou devise étrangère
  const targetCurrency = String(settlementCurrency || vendor.preferredSettlementCurrency || settings?.currency || 'XAF').toUpperCase().trim();
  const crossBorderPct = (isIntlMethod || targetCurrency !== 'XAF') ? Number(settings?.crossBorderFeePercentage ?? 2) : 0;
  const crossBorderFee = crossBorderPct > 0 ? Math.round((reqAmount * crossBorderPct) / 100) : 0;
  const finalNetXaf = Math.max(0, feeCalc.netAmount - crossBorderFee);
  const spreadPct = targetCurrency !== 'XAF' ? Number(settings?.fxSpreadPercentage ?? 1.5) : 0;
  const convertedNetAmount = convertAmount(finalNetXaf, 'XAF', targetCurrency, settings?.exchangeRates || {}, spreadPct);
  const ratesMap = settings?.exchangeRates || {};
  const exchangeRateApplied = targetCurrency === 'XAF' ? 1 : Number(ratesMap[targetCurrency] || 1);

  const externalReference = `PAYOUT_VND_${Date.now()}_${vendor._id.toString().slice(-4)}`;

  if (!isIntlMethod && cleanCountry === 'BF' && finalNetXaf % 100 !== 0) {
    res.status(400);
    throw new Error('Pour le Burkina Faso (BF), le montant net versé doit être un multiple de 100.');
  }

  // Débiter le solde vendeur
  vendor.wallet.balance = currentBalance - reqAmount;
  vendor.wallet.totalWithdrawn = (vendor.wallet.totalWithdrawn || 0) + reqAmount;
  await vendor.save();

  let status = 'PENDING';
  let providerReference = '';

  // Si retrait vers Carte Virtuelle iKeeCard -> créditer la carte directement via fund-withdraw (type: "fund")
  if (isIkeecardMethod && amlStatus === 'CLEAR') {
    try {
      const cardOut = await payoutToVirtualCard({
        userId: req.user._id,
        virtualCardId: virtualCardId || phoneNumber,
        netAmountXaf: finalNetXaf,
        description: `Retrait Portefeuille Vendeur (${vendor.shopName})`,
        reference: externalReference
      });
      providerReference = cardOut.providerReference;
      status = 'COMPLETED';
    } catch (err) {
      vendor.wallet.balance += reqAmount;
      vendor.wallet.totalWithdrawn = Math.max(0, vendor.wallet.totalWithdrawn - reqAmount);
      await vendor.save();
      res.status(err.statusCode || 400);
      throw err;
    }
  } else if (useIkeepay && !isIntlMethod && amlStatus === 'CLEAR' && settings?.enableIkeepay && settings?.ikeepaySecretKey) {
    try {
      const resp = await axios.post(`${IKEEPAY_BASE_URL}/h2h-payout`, {
        amount: finalNetXaf,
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
    crossBorderFee,
    netAmount: finalNetXaf,
    currency: settings?.currency || 'XAF',
    settlementCurrency: targetCurrency,
    exchangeRateApplied,
    convertedNetAmount,
    country: cleanCountry,
    operator: cleanOperator,
    phoneNumber: cleanPhone,
    payoutDetails,
    amlStatus,
    amlReason,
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
    feeAmount: feeCalc.feeAmount + crossBorderFee,
    netAmount: finalNetXaf,
    balanceAfter: vendor.wallet.balance,
    reference: externalReference,
    withdrawal: withdrawal._id,
    description: `Retrait ${cleanOperator} (${cleanPhone}) → ${convertedNetAmount} ${targetCurrency} - Frais ${feeCalc.feeAmount + crossBorderFee} FCFA`
  });

  sendTransactionEmailNotification({
    to: vendor.email || req.user.email,
    recipientName: vendor.shopName || req.user.fullName || 'Vendeur',
    roleLabel: 'Vendeur',
    txType: status === 'COMPLETED' ? 'WITHDRAWAL_PAID' : 'WITHDRAWAL_REQUEST',
    direction: 'DEBIT',
    amount: reqAmount,
    feeAmount: feeCalc.feeAmount + crossBorderFee,
    netAmount: finalNetXaf,
    balanceAfter: vendor.wallet.balance,
    reference: externalReference,
    description: `Retrait via ${cleanOperator} (${cleanPhone}) — Statut : ${status}`
  }).catch(() => {});

  // Créditer le portefeuille administrateur avec le pourcentage de frais de retrait + frais transfrontaliers
  const adminFeeTotal = feeCalc.feeAmount + crossBorderFee;
  if (adminFeeTotal > 0) {
    await creditAdminWallet({
      type: 'WITHDRAWAL_FEE',
      amount: adminFeeTotal,
      reference: externalReference,
      withdrawalId: withdrawal._id,
      description: `Frais de retrait (${feeCalc.feePercentage}%${crossBorderFee ? ' + transfrontalier' : ''}) - Vendeur ${vendor.shopName}`
    });
  }

  res.status(201).json({
    success: true,
    message: amlStatus === 'FLAGGED'
      ? 'Demande enregistrée et placée en vérification conformité AML avant exécution.'
      : status === 'PENDING'
      ? 'Demande de retrait enregistrée (traitement admin ou international sous 24-48h).'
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

  sendTransactionEmailNotification({
    to: req.user.email || process.env.EMAIL_USER,
    recipientName: req.user.fullName || 'Administrateur',
    roleLabel: 'Administrateur',
    txType: 'WITHDRAWAL_PAID',
    direction: 'DEBIT',
    amount: reqAmount,
    feeAmount: 0,
    netAmount: reqAmount,
    balanceAfter: wallet.balance,
    reference: externalReference,
    description: `Retrait Administrateur via ${cleanOperator} (${cleanPhone})`
  }).catch(() => {});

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
    // Rembourser le solde selon le type de propriétaire
    if (withdrawal.ownerType === 'VENDOR' && withdrawal.vendor) {
      const vendor = await Vendor.findById(withdrawal.vendor);
      if (vendor) {
        vendor.wallet.balance = (vendor.wallet.balance || 0) + withdrawal.amount;
        vendor.wallet.totalWithdrawn = Math.max(0, (vendor.wallet.totalWithdrawn || 0) - withdrawal.amount);
        await vendor.save();
      }
    } else if (withdrawal.ownerType === 'FORWARDER' && withdrawal.user) {
      const forwarder = await Forwarder.findOne({ user: withdrawal.user });
      if (forwarder) {
        forwarder.walletBalance = (forwarder.walletBalance || 0) + withdrawal.amount;
        forwarder.totalWithdrawn = Math.max(0, (forwarder.totalWithdrawn || 0) - withdrawal.amount);
        await forwarder.save();
      }
    } else if (withdrawal.ownerType === 'DELIVERY_AGENT' && withdrawal.user) {
      const drv = await User.findById(withdrawal.user);
      if (drv && drv.deliveryProfile) {
        drv.deliveryProfile.walletBalance = (drv.deliveryProfile.walletBalance || 0) + withdrawal.amount;
        drv.deliveryProfile.totalWithdrawn = Math.max(0, (drv.deliveryProfile.totalWithdrawn || 0) - withdrawal.amount);
        await drv.save();
      }
    }

    // Annuler la commission de retrait correspondante dans le portefeuille admin
    if (withdrawal.ownerType !== 'ADMIN') {
      const feeToRevert = (withdrawal.feeAmount || 0) + (withdrawal.crossBorderFee || 0);
      if (feeToRevert > 0) {
        const adminW = await ensureAdminWallet();
        adminW.balance = Math.max(0, (adminW.balance || 0) - feeToRevert);
        adminW.withdrawalFeesRevenue = Math.max(0, (adminW.withdrawalFeesRevenue || 0) - feeToRevert);
        adminW.totalEarned = Math.max(0, (adminW.totalEarned || 0) - feeToRevert);
        await adminW.save();
        await WalletTransaction.create({
          ownerType: 'ADMIN',
          type: 'REFUND_DEBIT',
          direction: 'DEBIT',
          amount: feeToRevert,
          feeAmount: 0,
          netAmount: feeToRevert,
          balanceAfter: adminW.balance,
          reference: withdrawal.externalReference || withdrawal._id.toString(),
          withdrawal: withdrawal._id,
          description: `Annulation frais retrait (demande refusée #${withdrawal.externalReference || withdrawal._id.toString().slice(-6)})`
        });
      }
    }
    withdrawal.status = 'REJECTED';
    withdrawal.rejectionReason = rejectionReason || 'Demande refusée par l\'administrateur';
    withdrawal.processedBy = req.user._id;
    withdrawal.processedAt = new Date();
    await withdrawal.save();
    User.findById(withdrawal.user).select('email fullName').lean().then((u) => {
      if (u?.email) {
        sendTransactionEmailNotification({
          to: u.email,
          recipientName: u.fullName || 'Utilisateur',
          roleLabel: withdrawal.ownerType,
          txType: 'WITHDRAWAL_REJECTED',
          direction: 'CREDIT',
          amount: withdrawal.amount,
          feeAmount: 0,
          netAmount: withdrawal.amount,
          reference: withdrawal.externalReference || String(withdrawal._id),
          description: `Votre demande de retrait a été refusée (${withdrawal.rejectionReason}). Le montant a été recrédité sur votre portefeuille.`
        }).catch(() => {});
      }
    }).catch(() => {});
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
    User.findById(withdrawal.user).select('email fullName').lean().then((u) => {
      if (u?.email) {
        sendTransactionEmailNotification({
          to: u.email,
          recipientName: u.fullName || 'Utilisateur',
          roleLabel: withdrawal.ownerType,
          txType: 'WITHDRAWAL_PAID',
          direction: 'DEBIT',
          amount: withdrawal.amount,
          feeAmount: (withdrawal.feeAmount || 0) + (withdrawal.crossBorderFee || 0),
          netAmount: withdrawal.netAmount || withdrawal.amount,
          reference: withdrawal.externalReference || String(withdrawal._id),
          description: `Votre retrait via ${withdrawal.operator} (${withdrawal.phoneNumber}) a été validé et payé.`
        }).catch(() => {});
      }
    }).catch(() => {});
    return res.json({ success: true, message: 'Retrait validé et marqué comme payé', withdrawal });
  }

  res.status(400);
  throw new Error('Statut invalide');
});

// ===== PORTEFEUILLE TRANSITAIRE (Section 16.6) =====

// @desc    Get forwarder wallet & withdrawals
// @route   GET /api/wallet/forwarder
// @access  Private/Forwarder
const getForwarderWallet = asyncHandler(async (req, res) => {
  const forwarder = await Forwarder.findOne({ user: req.user._id });
  if (!forwarder) {
    res.status(404);
    throw new Error('Profil transitaire introuvable');
  }
  const withdrawals = await Withdrawal.find({ ownerType: 'FORWARDER', user: req.user._id })
    .sort({ createdAt: -1 })
    .limit(30)
    .lean();

  res.json({
    wallet: {
      balance: forwarder.walletBalance || 0,
      pendingBalance: forwarder.pendingBalance || 0,
      totalEarned: forwarder.totalEarned || 0,
      totalWithdrawn: forwarder.totalWithdrawn || 0
    },
    kycStatus: forwarder.kycStatus || 'PENDING',
    withdrawals: withdrawals.map(w => ({ ...w, id: w._id }))
  });
});

// @desc    Request forwarder withdrawal
// @route   POST /api/wallet/forwarder/withdraw
// @access  Private/Forwarder
const requestForwarderWithdrawal = asyncHandler(async (req, res) => {
  const { amount, operator = 'MTN', country = 'CM', settlementCurrency = 'XAF', phoneNumber, virtualCardId = '', notes = '' } = req.body;
  const forwarder = await Forwarder.findOne({ user: req.user._id });
  if (!forwarder) {
    res.status(404);
    throw new Error('Profil transitaire introuvable');
  }
  if (forwarder.status !== 'APPROVED') {
    res.status(403);
    throw new Error('Votre compte transitaire doit être validé par l\'administrateur avant tout retrait.');
  }
  const reqAmount = Math.round(Number(amount) || 0);
  if (reqAmount < 500) {
    res.status(400);
    throw new Error('Montant minimum de retrait : 500 FCFA');
  }
  if (reqAmount > (forwarder.walletBalance || 0)) {
    res.status(400);
    throw new Error('Solde transitaire insuffisant');
  }
  const cleanOperator = String(operator).toUpperCase().trim();
  const isIkeecard = cleanOperator === 'IKEECARD';
  const resolvedPhone = isIkeecard ? String(virtualCardId || phoneNumber || '').trim() : String(phoneNumber || '').trim();
  if (!resolvedPhone) {
    res.status(400);
    throw new Error(isIkeecard ? 'Carte virtuelle iKeeCard requise' : 'Numéro ou coordonnée bancaire requis');
  }

  const feeCalc = await computeWithdrawalFee(reqAmount, 'FORWARDER', cleanOperator);
  forwarder.walletBalance = (forwarder.walletBalance || 0) - reqAmount;
  forwarder.totalWithdrawn = (forwarder.totalWithdrawn || 0) + reqAmount;
  await forwarder.save();

  const externalReference = `PAYOUT_FWD_${Date.now()}`;
  let status = 'PENDING';
  let providerReference = '';
  if (isIkeecard) {
    try {
      const cardOut = await payoutToVirtualCard({
        userId: req.user._id,
        virtualCardId: resolvedPhone,
        netAmountXaf: feeCalc.netAmount,
        description: `Retrait Portefeuille Transitaire (${forwarder.companyName})`,
        reference: externalReference
      });
      providerReference = cardOut.providerReference;
      status = 'COMPLETED';
    } catch (err) {
      forwarder.walletBalance = (forwarder.walletBalance || 0) + reqAmount;
      forwarder.totalWithdrawn = Math.max(0, (forwarder.totalWithdrawn || 0) - reqAmount);
      await forwarder.save();
      res.status(err.statusCode || 400);
      throw err;
    }
  }

  const withdrawal = await Withdrawal.create({
    ownerType: 'FORWARDER',
    user: req.user._id,
    amount: reqAmount,
    feePercentage: feeCalc.feePercentage,
    feeAmount: feeCalc.feeAmount,
    netAmount: feeCalc.netAmount,
    currency: 'XAF',
    settlementCurrency: String(settlementCurrency || 'XAF').toUpperCase(),
    convertedNetAmount: feeCalc.netAmount,
    country: String(country || 'CM').toUpperCase(),
    operator: cleanOperator,
    phoneNumber: resolvedPhone,
    status,
    externalReference,
    providerReference,
    processedAt: status === 'COMPLETED' ? new Date() : undefined,
    notes
  });

  if (feeCalc.feeAmount > 0) {
    await creditAdminWallet({
      type: 'WITHDRAWAL_FEE',
      amount: feeCalc.feeAmount,
      reference: withdrawal.externalReference,
      withdrawalId: withdrawal._id,
      description: `Frais de retrait Transitaire (${forwarder.companyName})`
    });
  }

  sendTransactionEmailNotification({
    to: forwarder.email || req.user.email,
    recipientName: forwarder.companyName || req.user.fullName || 'Transitaire',
    roleLabel: 'Transitaire',
    txType: status === 'COMPLETED' ? 'WITHDRAWAL_PAID' : 'WITHDRAWAL_REQUEST',
    direction: 'DEBIT',
    amount: reqAmount,
    feeAmount: feeCalc.feeAmount,
    netAmount: feeCalc.netAmount,
    balanceAfter: forwarder.walletBalance,
    reference: externalReference,
    description: `Retrait Transitaire via ${cleanOperator} (${resolvedPhone}) — Statut : ${status}`
  }).catch(() => {});

  res.status(201).json({
    success: true,
    message: 'Demande de retrait transitaire enregistrée',
    withdrawal,
    wallet: {
      balance: forwarder.walletBalance,
      totalEarned: forwarder.totalEarned,
      totalWithdrawn: forwarder.totalWithdrawn
    }
  });
});

// ===== PORTEFEUILLE LIVREUR LOCAL =====

// @desc    Get delivery agent wallet & withdrawals
// @route   GET /api/wallet/driver
// @access  Private/DeliveryAgent
const getDriverWallet = asyncHandler(async (req, res) => {
  const driver = await User.findById(req.user._id);
  if (!driver) {
    res.status(404);
    throw new Error('Compte livreur introuvable');
  }
  if (!driver.deliveryProfile) driver.deliveryProfile = {};

  // Synchroniser les gains livrés/réglés non encore crédités dans deliveryProfile.walletBalance
  const completedOrders = await Order.find({
    localDeliveryAgent: req.user._id,
    status: { $in: ['DELIVERED_PAID', 'DELIVERED', 'COMPLETED'] },
    paymentStatus: 'PAID',
    'localCod.codSettlement.driverPayoutCredited': { $ne: true }
  });

  let syncedDelta = 0;
  for (const ord of completedOrders) {
    const s = ord.localCod?.codSettlement || {};
    const settled = s.remittanceStatus === 'SETTLED' || s.ikeepayVerified || String(ord.paymentMethod || '').toLowerCase() !== 'cod';
    const netEarning = Math.round(Number(s.netDriverEarningXaf || s.driverFeeXaf || 0));
    if (settled && netEarning > 0) {
      syncedDelta += netEarning;
      ord.localCod.codSettlement.driverPayoutCredited = true;
      await ord.save();
    }
  }
  if (syncedDelta > 0) {
    driver.deliveryProfile.walletBalance = (driver.deliveryProfile.walletBalance || 0) + syncedDelta;
    driver.deliveryProfile.totalEarned = (driver.deliveryProfile.totalEarned || 0) + syncedDelta;
    await driver.save();
  }

  const [withdrawals, transactions] = await Promise.all([
    Withdrawal.find({ ownerType: 'DELIVERY_AGENT', user: req.user._id }).sort({ createdAt: -1 }).limit(30).lean(),
    WalletTransaction.find({ ownerType: 'DELIVERY_AGENT', user: req.user._id }).sort({ createdAt: -1 }).limit(40).lean()
  ]);

  res.json({
    wallet: {
      balance: driver.deliveryProfile.walletBalance || 0,
      totalEarned: driver.deliveryProfile.totalEarned || 0,
      totalWithdrawn: driver.deliveryProfile.totalWithdrawn || 0
    },
    approvalStatus: driver.deliveryProfile.approvalStatus || 'PENDING',
    withdrawals: withdrawals.map((w) => ({ ...w, id: w._id })),
    transactions: transactions.map((t) => ({ ...t, id: t._id }))
  });
});

// @desc    Request delivery agent withdrawal (admin withdrawal commission credited to AdminWallet)
// @route   POST /api/wallet/driver/withdraw
// @access  Private/DeliveryAgent
const requestDriverWithdrawal = asyncHandler(async (req, res) => {
  const { amount, operator = 'MTN', country = 'CM', settlementCurrency = 'XAF', phoneNumber, virtualCardId = '', notes = '' } = req.body;
  const driver = await User.findById(req.user._id);
  if (!driver) {
    res.status(404);
    throw new Error('Compte livreur introuvable');
  }
  if (driver.deliveryProfile?.approvalStatus !== 'APPROVED') {
    res.status(403);
    throw new Error('Votre compte livreur et vos documents KYC doivent être validés par l\'administrateur avant tout retrait.');
  }
  const reqAmount = Math.round(Number(amount) || 0);
  if (reqAmount < 500) {
    res.status(400);
    throw new Error('Montant minimum de retrait : 500 FCFA');
  }
  if (reqAmount > (driver.deliveryProfile?.walletBalance || 0)) {
    res.status(400);
    throw new Error('Solde livreur insuffisant');
  }
  const cleanOperator = String(operator).toUpperCase().trim();
  const isIkeecard = cleanOperator === 'IKEECARD';
  const resolvedAccount = isIkeecard ? String(virtualCardId || phoneNumber || '').trim() : String(phoneNumber || '').trim();
  if (!resolvedAccount || (!isIkeecard && resolvedAccount.length < 6)) {
    res.status(400);
    throw new Error(isIkeecard ? 'Carte virtuelle iKeeCard requise' : 'Numéro Mobile Money ou compte de réception requis');
  }

  const feeCalc = await computeWithdrawalFee(reqAmount, 'DELIVERY_AGENT', cleanOperator);
  driver.deliveryProfile.walletBalance = (driver.deliveryProfile.walletBalance || 0) - reqAmount;
  driver.deliveryProfile.totalWithdrawn = (driver.deliveryProfile.totalWithdrawn || 0) + reqAmount;
  await driver.save();

  const externalReference = `PAYOUT_DRV_${Date.now()}_${driver._id.toString().slice(-4)}`;
  let status = 'PENDING';
  let providerReference = '';
  if (isIkeecard) {
    try {
      const cardOut = await payoutToVirtualCard({
        userId: req.user._id,
        virtualCardId: resolvedAccount,
        netAmountXaf: feeCalc.netAmount,
        description: `Retrait Portefeuille Livreur (${driver.fullName})`,
        reference: externalReference
      });
      providerReference = cardOut.providerReference;
      status = 'COMPLETED';
    } catch (err) {
      driver.deliveryProfile.walletBalance = (driver.deliveryProfile.walletBalance || 0) + reqAmount;
      driver.deliveryProfile.totalWithdrawn = Math.max(0, (driver.deliveryProfile.totalWithdrawn || 0) - reqAmount);
      await driver.save();
      res.status(err.statusCode || 400);
      throw err;
    }
  }

  const withdrawal = await Withdrawal.create({
    ownerType: 'DELIVERY_AGENT',
    user: req.user._id,
    amount: reqAmount,
    feePercentage: feeCalc.feePercentage,
    feeAmount: feeCalc.feeAmount,
    netAmount: feeCalc.netAmount,
    currency: 'XAF',
    settlementCurrency: String(settlementCurrency || 'XAF').toUpperCase(),
    convertedNetAmount: feeCalc.netAmount,
    country: String(country || 'CM').toUpperCase(),
    operator: cleanOperator,
    phoneNumber: resolvedAccount,
    status,
    externalReference,
    providerReference,
    processedAt: status === 'COMPLETED' ? new Date() : undefined,
    notes
  });

  await WalletTransaction.create({
    ownerType: 'DELIVERY_AGENT',
    user: driver._id,
    type: 'WITHDRAWAL',
    direction: 'DEBIT',
    amount: reqAmount,
    feeAmount: feeCalc.feeAmount,
    netAmount: feeCalc.netAmount,
    balanceAfter: driver.deliveryProfile.walletBalance,
    reference: externalReference,
    withdrawal: withdrawal._id,
    description: `Retrait Livreur via ${operator} (${phoneNumber})`
  });

  if (feeCalc.feeAmount > 0) {
    await creditAdminWallet({
      type: 'WITHDRAWAL_FEE',
      amount: feeCalc.feeAmount,
      reference: externalReference,
      withdrawalId: withdrawal._id,
      description: `Commission retrait Livreur (${driver.fullName})`
    });
  }

  sendTransactionEmailNotification({
    to: driver.email || req.user.email,
    recipientName: driver.fullName || 'Livreur',
    roleLabel: 'Livreur',
    txType: status === 'COMPLETED' ? 'WITHDRAWAL_PAID' : 'WITHDRAWAL_REQUEST',
    direction: 'DEBIT',
    amount: reqAmount,
    feeAmount: feeCalc.feeAmount,
    netAmount: feeCalc.netAmount,
    balanceAfter: driver.deliveryProfile.walletBalance,
    reference: externalReference,
    description: `Retrait Livreur via ${cleanOperator} (${resolvedAccount}) — Statut : ${status}`
  }).catch(() => {});

  res.status(201).json({
    success: true,
    message: 'Demande de retrait livreur enregistrée !',
    withdrawal,
    wallet: {
      balance: driver.deliveryProfile.walletBalance,
      totalEarned: driver.deliveryProfile.totalEarned,
      totalWithdrawn: driver.deliveryProfile.totalWithdrawn
    }
  });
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
  getForwarderWallet,
  requestForwarderWithdrawal,
  getDriverWallet,
  requestDriverWithdrawal,
  getAdminWallet,
  adminWithdraw,
  adminProcessWithdrawal
};
