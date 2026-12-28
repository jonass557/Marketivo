const AdminWallet = require('../models/AdminWallet');
const Vendor = require('../models/Vendor');
const Forwarder = require('../models/Forwarder');
const User = require('../models/User');
const WalletTransaction = require('../models/WalletTransaction');
const WithdrawalFeeRule = require('../models/WithdrawalFeeRule');
const Settings = require('../models/Settings');
const Order = require('../models/Order');
const ShipmentFolder = require('../models/ShipmentFolder');
const { sendTransactionEmailNotification } = require('./notificationService');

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

  // Notifier l'administrateur par email de chaque transaction créditée sur son portefeuille
  Settings.findById('main').select('adminEmail').lean().then((s) => {
    const adminTo = s?.adminEmail || process.env.EMAIL_USER;
    if (adminTo) {
      sendTransactionEmailNotification({
        to: adminTo,
        recipientName: 'Administrateur',
        roleLabel: 'Admin',
        txType: type,
        direction: 'CREDIT',
        amount: numericAmount,
        feeAmount: 0,
        netAmount: numericAmount,
        balanceAfter: wallet.balance,
        reference,
        description
      }).catch(() => {});
    }
  }).catch(() => {});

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
    // Règle plateforme : 0% commission sur les achats (les commissions s'appliquent uniquement aux retraits)
    const commission = 0;
    const net = Math.max(0, gross);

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

    User.findById(vendor.user).select('email fullName').lean().then((u) => {
      const to = vendor.email || u?.email;
      if (to) {
        sendTransactionEmailNotification({
          to,
          recipientName: vendor.shopName || u?.fullName || 'Vendeur',
          roleLabel: 'Vendeur',
          txType: 'SALE_DIGITAL',
          direction: 'CREDIT',
          amount: netAmt,
          feeAmount: 0,
          netAmount: netAmt,
          balanceAfter: vendor.wallet.balance,
          reference: order.orderNumber || order._id.toString(),
          description: `Crédit vente produit digital — Commande #${order.orderNumber || order._id.toString().slice(-6)}`
        }).catch(() => {});
      }
    }).catch(() => {});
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

    User.findById(vendor.user).select('email fullName').lean().then((u) => {
      const to = vendor.email || u?.email;
      if (to) {
        sendTransactionEmailNotification({
          to,
          recipientName: vendor.shopName || u?.fullName || 'Vendeur',
          roleLabel: 'Vendeur',
          txType: 'SALE_PHYSICAL',
          direction: 'CREDIT',
          amount: netAmt,
          feeAmount: 0,
          netAmount: netAmt,
          balanceAfter: vendor.wallet.balance,
          reference: order.orderNumber || order._id.toString(),
          description: `Crédit vente produit physique — Commande #${order.orderNumber || order._id.toString().slice(-6)}`
        }).catch(() => {});
      }
    }).catch(() => {});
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

/**
 * Crédite immédiatement au paiement d'une commande internationale :
 * - le vendeur (montant net produit)
 * - le transitaire (frais de transit appliqués, hors commission plateforme)
 * - le portefeuille administrateur (commissions produit + commission transit)
 * Tout en conservant le dossier d'expédition pour le suivi de la marchandise jusqu'à réception.
 */
const creditInternationalOrderOnPayment = async (orderOrId) => {
  const order = typeof orderOrId === 'string' || !orderOrId.items
    ? await Order.findById(orderOrId)
    : orderOrId;
  if (!order) return null;

  // 1. Créditer immédiatement le(s) vendeur(s) + commission produit Admin (idempotent via walletCredited)
  if (!order.walletCredited) {
    await creditOrderWallets(order, { digitalOnly: false });
    order.escrowStatus = 'RELEASED';
    (order.subOrders || []).forEach((s) => { s.escrowStatus = 'RELEASED'; });
    await order.save();
  }

  // 2. Créditer immédiatement le transitaire + commission transit Admin (idempotent via forwarderWalletCredited)
  if (order.forwarder && !order.forwarderWalletCredited) {
    const forwarder = await Forwarder.findById(order.forwarder);
    const settings = await Settings.findById('main').lean();
    if (forwarder) {
      const shipment = await ShipmentFolder.findOne({ order: order._id });
      const grossTransit = Number(
        order.internationalBreakdown?.internationalShippingFee ||
        order.shippingCost ||
        shipment?.quote?.finalAmount ||
        shipment?.quote?.initialEstimate ||
        0
      ) + Number(order.internationalBreakdown?.insuranceFee || 0);

      // Règle plateforme : 0% commission sur les achats / transit (uniquement sur les retraits)
      const platformTransitComm = 0;
      const netForwarderAmt = Number(order.internationalBreakdown?.forwarderFeeNet) > 0
        ? Math.round(order.internationalBreakdown.forwarderFeeNet)
        : Math.max(0, Math.round(grossTransit));

      if (netForwarderAmt > 0) {
        forwarder.walletBalance = (forwarder.walletBalance || 0) + netForwarderAmt;
        forwarder.totalEarned = (forwarder.totalEarned || 0) + netForwarderAmt;
        await forwarder.save();

        await WalletTransaction.create({
          ownerType: 'FORWARDER',
          user: forwarder.user,
          type: 'TRANSIT_EARNING',
          direction: 'CREDIT',
          amount: netForwarderAmt,
          feeAmount: platformTransitComm,
          netAmount: netForwarderAmt,
          balanceAfter: forwarder.walletBalance,
          reference: order.orderNumber || order._id.toString(),
          order: order._id,
          description: `Frais de transit reçus - Commande #${order.orderNumber || order._id.toString().slice(-6)}`
        });

        User.findById(forwarder.user).select('email fullName').lean().then((u) => {
          const to = forwarder.email || u?.email;
          if (to) {
            sendTransactionEmailNotification({
              to,
              recipientName: forwarder.companyName || u?.fullName || 'Transitaire',
              roleLabel: 'Transitaire',
              txType: 'TRANSIT_EARNING',
              direction: 'CREDIT',
              amount: netForwarderAmt,
              feeAmount: 0,
              netAmount: netForwarderAmt,
              balanceAfter: forwarder.walletBalance,
              reference: order.orderNumber || order._id.toString(),
              description: `Frais de transit crédités — Commande internationale #${order.orderNumber || order._id.toString().slice(-6)}`
            }).catch(() => {});
          }
        }).catch(() => {});
      }

      if (platformTransitComm > 0) {
        await creditAdminWallet({
          type: 'COMMISSION_REVENUE',
          amount: platformTransitComm,
          reference: order.orderNumber || order._id.toString(),
          orderId: order._id,
          description: `Commission transit (${forwarder.companyName}) - Commande #${order.orderNumber || order._id.toString().slice(-6)}`
        });
      }

      if (shipment && shipment.transitPaymentStatus !== 'RELEASED_TO_FORWARDER') {
        shipment.transitPaymentStatus = 'RELEASED_TO_FORWARDER';
        shipment.trackingUpdates.push({
          status: shipment.status,
          location: shipment.selectedWarehouse?.city || order.originCountry || 'Origine',
          note: `Paiement confirmé : vendeur crédité et frais de transit (${netForwarderAmt.toLocaleString('fr-FR')} FCFA) crédités au transitaire. Suivi logistique actif jusqu'à réception.`,
          actorRole: 'SYSTEM',
          timestamp: new Date()
        });
        await shipment.save();
      }

      order.forwarderWalletCredited = true;
      await order.save();
    }
  }

  return order;
};

/**
 * Crédite le portefeuille d'un livreur (idempotent) lors d'une livraison terminée & réglée.
 */
const creditDriverDeliveryEarning = async (orderOrId) => {
  const order = typeof orderOrId === 'string' || !orderOrId.localCod
    ? await Order.findById(orderOrId)
    : orderOrId;
  if (!order || !order.localDeliveryAgent) return null;

  const s = order.localCod?.codSettlement || {};
  if (s.driverPayoutCredited) return null;

  const netDriver = Math.round(Number(s.netDriverEarningXaf || s.driverFeeXaf || 0));
  if (netDriver <= 0) return null;

  const driver = await User.findById(order.localDeliveryAgent);
  if (!driver) return null;
  if (!driver.deliveryProfile) driver.deliveryProfile = {};

  driver.deliveryProfile.walletBalance = (driver.deliveryProfile.walletBalance || 0) + netDriver;
  driver.deliveryProfile.totalEarned = (driver.deliveryProfile.totalEarned || 0) + netDriver;
  await driver.save();

  order.localCod.codSettlement.driverPayoutCredited = true;
  await order.save();

  await WalletTransaction.create({
    ownerType: 'DELIVERY_AGENT',
    user: driver._id,
    type: 'DELIVERY_EARNING',
    direction: 'CREDIT',
    amount: netDriver,
    feeAmount: Math.round(Number(s.driverCommissionXaf || 0)),
    netAmount: netDriver,
    balanceAfter: driver.deliveryProfile.walletBalance,
    reference: order.orderNumber || order._id.toString(),
    order: order._id,
    description: `Rémunération livraison locale - Commande #${order.orderNumber || order._id.toString().slice(-6)}`
  });

  if (driver.email) {
    sendTransactionEmailNotification({
      to: driver.email,
      recipientName: driver.fullName || 'Livreur',
      roleLabel: 'Livreur',
      txType: 'DELIVERY_EARNING',
      direction: 'CREDIT',
      amount: netDriver,
      feeAmount: 0,
      netAmount: netDriver,
      balanceAfter: driver.deliveryProfile.walletBalance,
      reference: order.orderNumber || order._id.toString(),
      description: `Rémunération livraison locale créditée — Commande #${order.orderNumber || order._id.toString().slice(-6)}`
    }).catch(() => {});
  }

  return driver;
};

module.exports = {
  ensureAdminWallet,
  creditAdminWallet,
  computeWithdrawalFee,
  addPendingEscrowToVendors,
  creditOrderWallets,
  creditInternationalOrderOnPayment,
  creditDriverDeliveryEarning
};
