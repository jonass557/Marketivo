const AdminWallet = require('../models/AdminWallet');
const Vendor = require('../models/Vendor');
const WalletTransaction = require('../models/WalletTransaction');
const WithdrawalFeeRule = require('../models/WithdrawalFeeRule');
const Settings = require('../models/Settings');
const Order = require('../models/Order');

/**
 * Récupère ou initialise le portefeuille administrateur singleton.
 */
const ensureAdminWallet = async () => {
  let wallet = await AdminWallet.findById('main');
  if (!wallet) {
    wallet = await AdminWallet.create({ _id: 'main' });
  }
  return wallet;
};

/**
 * Crédite le portefeuille administrateur (abonnements, frais de retrait, commissions).
 */
const creditAdminWallet = async ({
  type,
  amount,
  reference = '',
  orderId = null,
  withdrawalId = null,
  description = ''
}) => {
  const numericAmount = Math.round(Number(amount) || 0);
  if (numericAmount <= 0) return null;

  const wallet = await ensureAdminWallet();
  wallet.balance = (wallet.balance || 0) + numericAmount;
  wallet.totalEarned = (wallet.totalEarned || 0) + numericAmount;

  if (type === 'SUBSCRIPTION_REVENUE') {
    wallet.subscriptionsRevenue = (wallet.subscriptionsRevenue || 0) + numericAmount;
  } else if (type === 'WITHDRAWAL_FEE') {
    wallet.withdrawalFeesRevenue = (wallet.withdrawalFeesRevenue || 0) + numericAmount;
  } else if (type === 'COMMISSION_REVENUE') {
    wallet.commissionsRevenue = (wallet.commissionsRevenue || 0) + numericAmount;
  }

  await wallet.save();

  await WalletTransaction.create({
    ownerType: 'ADMIN',
    type,
    direction: 'CREDIT',
    amount: numericAmount,
    feeAmount: 0,
    netAmount: numericAmount,
    balanceAfter: wallet.balance,
    reference,
    order: orderId,
    withdrawal: withdrawalId,
    description
  });

  return wallet;
};

/**
 * Calcule les frais de retrait selon les règles configurées par l'administrateur.
 */
const computeWithdrawalFee = async (amount, targetRole = 'VENDOR', method = 'ALL') => {
  const numericAmount = Math.round(Number(amount) || 0);
  const cleanMethod = (method || 'ALL').toUpperCase();

  const rules = await WithdrawalFeeRule.find({
    isActive: true,
    targetRole: { $in: [targetRole, 'ALL'] },
    method: { $in: [cleanMethod, 'ALL'] }
  }).sort({ createdAt: -1 }).lean();

  // Prioriser la règle la plus spécifique (rôle + méthode exacte > rôle + ALL > ALL + ALL)
  let matchedRule = null;
  if (rules.length > 0) {
    rules.sort((a, b) => {
      const scoreA = (a.targetRole === targetRole ? 2 : 0) + (a.method === cleanMethod ? 1 : 0);
      const scoreB = (b.targetRole === targetRole ? 2 : 0) + (b.method === cleanMethod ? 1 : 0);
      return scoreB - scoreA;
    });
    matchedRule = rules.find((r) => {
      const minOk = !r.minAmount || numericAmount >= r.minAmount;
      const maxOk = !r.maxAmount || r.maxAmount === 0 || numericAmount <= r.maxAmount;
      return minOk && maxOk;
    }) || rules[0];
  }

  let feePercentage = matchedRule ? Number(matchedRule.percentage || 0) : 0;
  let fixedFee = matchedRule ? Number(matchedRule.fixedFee || 0) : 0;

  if (!matchedRule && (targetRole === 'VENDOR' || targetRole === 'ALL')) {
    const settings = await Settings.findById('main').lean();
    if (settings) {
      feePercentage = Number(settings.vendorWithdrawalFeePercentage || 0);
      fixedFee = Number(settings.vendorWithdrawalFixedFee || 0);
    }
  }

  const feeAmount = Math.round((numericAmount * feePercentage) / 100 + fixedFee);
  const netAmount = Math.max(0, numericAmount - feeAmount);

  return {
    rule: matchedRule,
    feePercentage,
    fixedFee,
    feeAmount,
    netAmount
  };
};

/**
 * Ajoute les montants physiques en attente (séquestre) au portefeuille vendeur lors de la création de commande.
 */
const addPendingEscrowToVendors = async (order) => {
  if (!order || !Array.isArray(order.items)) return;

  const pendingByVendor = {};
  for (const item of order.items) {
    if (!item.vendor || item.productType === 'DIGITAL') continue;
    const vId = item.vendor.toString();
    const net = Math.max(0, (item.price * item.quantity) - (item.commissionAmount || 0));
    pendingByVendor[vId] = (pendingByVendor[vId] || 0) + net;
  }

  for (const [vId, amount] of Object.entries(pendingByVendor)) {
    if (amount > 0) {
      await Vendor.findByIdAndUpdate(vId, {
        $inc: { 'wallet.pendingBalance': Math.round(amount) }
      });
    }
  }
};

/**
 * Crédite les portefeuilles vendeurs (ventes digitales et/ou physiques) et les commissions admin de manière idempotente.
 */
const creditOrderWallets = async (orderOrId, { digitalOnly = false } = {}) => {
  const order = typeof orderOrId === 'string' || !orderOrId.items
    ? await Order.findById(orderOrId)
    : orderOrId;

  if (!order || !Array.isArray(order.items)) return;

  if (digitalOnly && order.digitalWalletCredited) return;
  if (!digitalOnly && order.walletCredited) return;

  const vendorDigitalTotals = {};
  const vendorPhysicalTotals = {};
  let adminCommissionTotal = 0;

  for (const item of order.items) {
    const isDigital = item.productType === 'DIGITAL';

    // Si digitalOnly=true, ne traiter que les produits digitaux
    if (digitalOnly && !isDigital) continue;

    // Si digitalOnly=false et que les produits digitaux ont déjà été crédités au paiement, ne pas les re-créditer
    if (!digitalOnly && isDigital && order.digitalWalletCredited) continue;

    const gross = (item.price || 0) * (item.quantity || 1);
    const commission = item.commissionAmount || 0;
    const net = Math.max(0, gross - commission);

    adminCommissionTotal += commission;

    if (item.vendor) {
      const vId = item.vendor.toString();
      if (isDigital) {
        if (!vendorDigitalTotals[vId]) vendorDigitalTotals[vId] = { net: 0, gross: 0, count: 0 };
        vendorDigitalTotals[vId].net += net;
        vendorDigitalTotals[vId].gross += gross;
        vendorDigitalTotals[vId].count += item.quantity || 1;
      } else {
        if (!vendorPhysicalTotals[vId]) vendorPhysicalTotals[vId] = { net: 0, gross: 0, count: 0 };
        vendorPhysicalTotals[vId].net += net;
        vendorPhysicalTotals[vId].gross += gross;
        vendorPhysicalTotals[vId].count += item.quantity || 1;
      }
    }
  }

  // Créditer ventes digitales
  for (const [vId, info] of Object.entries(vendorDigitalTotals)) {
    const netAmt = Math.round(info.net);
    const vendor = await Vendor.findById(vId);
    if (!vendor) continue;
    if (!vendor.wallet) vendor.wallet = { balance: 0, pendingBalance: 0, digitalEarnings: 0, physicalEarnings: 0, totalEarned: 0, totalWithdrawn: 0 };

    vendor.wallet.balance = (vendor.wallet.balance || 0) + netAmt;
    vendor.wallet.digitalEarnings = (vendor.wallet.digitalEarnings || 0) + netAmt;
    vendor.wallet.totalEarned = (vendor.wallet.totalEarned || 0) + netAmt;
    vendor.digitalSales = (vendor.digitalSales || 0) + info.count;
    vendor.digitalRevenue = (vendor.digitalRevenue || 0) + Math.round(info.gross);
    await vendor.save();

    await WalletTransaction.create({
      ownerType: 'VENDOR',
      vendor: vendor._id,
      user: vendor.user,
      type: 'SALE_DIGITAL',
      direction: 'CREDIT',
      amount: netAmt,
      feeAmount: Math.round(info.gross - netAmt),
      netAmount: netAmt,
      balanceAfter: vendor.wallet.balance,
      reference: order.orderNumber || order._id.toString(),
      order: order._id,
      description: `Vente produit digital - Commande #${order.orderNumber || order._id.toString().slice(-6)}`
    });
  }

  // Créditer ventes physiques
  for (const [vId, info] of Object.entries(vendorPhysicalTotals)) {
    const netAmt = Math.round(info.net);
    const vendor = await Vendor.findById(vId);
    if (!vendor) continue;
    if (!vendor.wallet) vendor.wallet = { balance: 0, pendingBalance: 0, digitalEarnings: 0, physicalEarnings: 0, totalEarned: 0, totalWithdrawn: 0 };

    vendor.wallet.balance = (vendor.wallet.balance || 0) + netAmt;
    vendor.wallet.pendingBalance = Math.max(0, (vendor.wallet.pendingBalance || 0) - netAmt);
    vendor.wallet.physicalEarnings = (vendor.wallet.physicalEarnings || 0) + netAmt;
    vendor.wallet.totalEarned = (vendor.wallet.totalEarned || 0) + netAmt;
    vendor.physicalSales = (vendor.physicalSales || 0) + info.count;
    vendor.physicalRevenue = (vendor.physicalRevenue || 0) + Math.round(info.gross);
    await vendor.save();

    await WalletTransaction.create({
      ownerType: 'VENDOR',
      vendor: vendor._id,
      user: vendor.user,
      type: 'SALE_PHYSICAL',
      direction: 'CREDIT',
      amount: netAmt,
      feeAmount: Math.round(info.gross - netAmt),
      netAmount: netAmt,
      balanceAfter: vendor.wallet.balance,
      reference: order.orderNumber || order._id.toString(),
      order: order._id,
      description: `Vente produit physique livrée - Commande #${order.orderNumber || order._id.toString().slice(-6)}`
    });
  }

  // Créditer commissions plateforme dans le portefeuille admin
  if (adminCommissionTotal > 0) {
    await creditAdminWallet({
      type: 'COMMISSION_REVENUE',
      amount: Math.round(adminCommissionTotal),
      reference: order.orderNumber || order._id.toString(),
      orderId: order._id,
      description: `Commission commande #${order.orderNumber || order._id.toString().slice(-6)}`
    });
  }

  if (digitalOnly) {
    order.digitalWalletCredited = true;
    if (order.isDigitalOnly) {
      order.walletCredited = true;
    }
  } else {
    order.digitalWalletCredited = true;
    order.walletCredited = true;
  }

  await order.save();
};

module.exports = {
  ensureAdminWallet,
  creditAdminWallet,
  computeWithdrawalFee,
  addPendingEscrowToVendors,
  creditOrderWallets
};
