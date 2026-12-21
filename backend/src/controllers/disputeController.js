const asyncHandler = require('express-async-handler');
const Dispute = require('../models/Dispute');
const Order = require('../models/Order');
const Vendor = require('../models/Vendor');
const Product = require('../models/Product');
const FraudReport = require('../models/FraudReport');
const User = require('../models/User');
const { creditOrderWallets } = require('../services/walletService');

// @desc    Créer un litige (Acheteur)
// @route   POST /api/disputes
// @access  Private
const createDispute = asyncHandler(async (req, res) => {
  const { orderId, shipmentId, reason, description, attachments } = req.body;

  if (!orderId || !reason || !description) {
    res.status(400);
    throw new Error('Commande, motif et description requis');
  }

  const order = await Order.findById(orderId);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }

  const userIdStr = req.user._id.toString();
  const isAdmin = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';
  const isBuyer = order.user && order.user.toString() === userIdStr;
  const isVendor = req.user.role === 'VENDOR' && req.user.vendor && order.items?.some(i => i.vendor && i.vendor.toString() === req.user.vendor.toString());
  const isForwarder = req.user.role === 'FORWARDER' && req.user.forwarder && order.forwarder && order.forwarder.toString() === req.user.forwarder.toString();

  if (!isBuyer && !isVendor && !isForwarder && !isAdmin) {
    res.status(403);
    throw new Error('Vous n\'êtes pas autorisé à ouvrir un litige sur cette commande');
  }

  const existing = await Dispute.findOne({
    order: order._id,
    status: { $in: ['OPEN', 'UNDER_REVIEW'] }
  });
  if (existing) {
    res.status(400);
    throw new Error('Un litige est déjà ouvert pour cette commande');
  }

  let vendorId = order.subOrders?.[0]?.vendor || order.items?.find(i => i.vendor)?.vendor;
  if (!vendorId) {
    const fallbackVendor = await Vendor.findOne().select('_id').lean();
    if (!fallbackVendor) {
      res.status(400);
      throw new Error('Aucun vendeur associé trouvé pour cette commande');
    }
    vendorId = fallbackVendor._id;
  }

  const openedRole = isAdmin ? 'ADMIN' : (isForwarder ? 'FORWARDER' : (isVendor ? 'VENDOR' : 'BUYER'));
  const cleanAttachments = Array.isArray(attachments) ? attachments.filter(Boolean) : [];

  const dispute = await Dispute.create({
    order: order._id,
    shipmentFolder: shipmentId || order.shipmentFolder || null,
    buyer: order.user || req.user._id,
    vendor: vendorId,
    forwarder: order.forwarder || null,
    openedBy: req.user._id,
    openedByRole: openedRole,
    payoutFrozen: true,
    reason,
    description: description.trim(),
    attachments: cleanAttachments,
    evidencePhotos: cleanAttachments,
    isCrossBorder: Boolean(order.isInternationalOrder),
    mediationMessages: [{
      sender: req.user._id,
      senderRole: openedRole,
      senderName: req.user.fullName || openedRole,
      text: description.trim(),
      attachments: cleanAttachments
    }],
    status: 'OPEN'
  });

  // Geler immédiatement les reversements pendant l'examen administratif (Étape 12)
  order.payoutFrozen = true;
  if (order.escrowStatus === 'HELD') {
    order.escrowStatus = 'DISPUTED';
  }
  await order.save();

  const populated = await Dispute.findById(dispute._id)
    .populate('order', 'orderNumber totalAmount status paymentStatus escrowStatus')
    .populate('buyer', 'fullName email phone')
    .populate('vendor', 'shopName');

  const io = req.app.get('io');
  if (io) {
    io.to('admin').emit('newDispute', populated);
  }

  res.status(201).json({
    message: 'Litige ouvert avec succès. Notre équipe va examiner votre dossier.',
    dispute: populated
  });
});

// @desc    Mes litiges (Acheteur)
// @route   GET /api/disputes/my-disputes
// @access  Private
const getMyDisputes = asyncHandler(async (req, res) => {
  const disputes = await Dispute.find({ buyer: req.user._id })
    .populate('order', 'orderNumber totalAmount status paymentStatus escrowStatus')
    .populate('vendor', 'shopName')
    .sort({ createdAt: -1 })
    .lean();

  res.json(disputes);
});

// @desc    Liste des litiges (Admin)
// @route   GET /api/disputes
// @access  Private/Admin
const getAllDisputes = asyncHandler(async (req, res) => {
  const { status = 'ALL' } = req.query;
  const query = {};
  if (status && status !== 'ALL') {
    query.status = status;
  }

  const disputes = await Dispute.find(query)
    .populate('order', 'orderNumber totalAmount status paymentStatus escrowStatus deliveryCode refund subOrders items')
    .populate('buyer', 'fullName email phone')
    .populate('vendor', 'shopName phone email')
    .populate('resolution.resolvedBy', 'fullName email')
    .sort({ createdAt: -1 })
    .lean();

  res.json(disputes);
});

// @desc    Résoudre un litige et déclencher remboursement / libération des fonds (Admin)
// @route   PUT /api/disputes/:id/resolve
// @access  Private/Admin
const resolveDispute = asyncHandler(async (req, res) => {
  const { decision, refundAmount, note } = req.body;
  const validDecisions = ['REFUND_FULL', 'REFUND_PARTIAL', 'RELEASE_FUNDS', 'DISMISSED'];

  if (!validDecisions.includes(decision)) {
    res.status(400);
    throw new Error('Décision invalide');
  }

  const dispute = await Dispute.findById(req.params.id);
  if (!dispute) {
    res.status(404);
    throw new Error('Litige introuvable');
  }

  const order = await Order.findById(dispute.order);
  let actualRefundAmount = 0;

  if (decision === 'REFUND_FULL' || decision === 'REFUND_PARTIAL') {
    if (order) {
      actualRefundAmount = decision === 'REFUND_FULL'
        ? order.totalAmount
        : Math.min(order.totalAmount, Math.max(0, Number(refundAmount) || 0));

      order.refund = {
        isRefunded: true,
        amount: actualRefundAmount,
        reason: note || `Résolution du litige (${decision})`,
        refundedAt: new Date(),
        refundedBy: req.user._id
      };

      if (decision === 'REFUND_FULL') {
        order.status = 'CANCELLED';
      }
      order.payoutFrozen = false;
      order.escrowStatus = 'REFUNDED';
      (order.subOrders || []).forEach((sub) => {
        sub.escrowStatus = 'REFUNDED';
        if (decision === 'REFUND_FULL') sub.status = 'CANCELLED';
      });
      await order.save();

      // Libérer le pendingBalance des vendeurs concernés si non encore crédité
      if (!order.walletCredited && Array.isArray(order.items)) {
        const decByVendor = {};
        for (const item of order.items) {
          if (!item.vendor || item.productType === 'DIGITAL') continue;
          const vId = item.vendor.toString();
          const net = Math.max(0, (item.price * item.quantity) - (item.commissionAmount || 0));
          decByVendor[vId] = (decByVendor[vId] || 0) + net;
        }
        for (const [vId, amt] of Object.entries(decByVendor)) {
          const v = await Vendor.findById(vId);
          if (v && v.wallet) {
            v.wallet.pendingBalance = Math.max(0, (v.wallet.pendingBalance || 0) - Math.round(amt));
            await v.save();
          }
        }
      }
    }
    dispute.status = 'RESOLVED_BUYER_REFUNDED';
  } else if (decision === 'RELEASE_FUNDS') {
    if (order) {
      order.status = 'DELIVERED';
      order.payoutFrozen = false;
      order.escrowStatus = 'RELEASED';
      order.paymentStatus = 'PAID';
      (order.subOrders || []).forEach((sub) => {
        sub.status = 'DELIVERED';
        sub.escrowStatus = 'RELEASED';
      });
      await order.save();
      try {
        await creditOrderWallets(order, { digitalOnly: false });
      } catch (e) {
        console.error('Erreur libération fonds litige:', e);
      }
    }
    dispute.status = 'RESOLVED_VENDOR_PAID';
  } else {
    dispute.status = 'REJECTED';
  }

  dispute.resolution = {
    decision,
    refundAmount: actualRefundAmount,
    note: note || '',
    resolvedBy: req.user._id,
    resolvedAt: new Date()
  };
  await dispute.save();

  const updated = await Dispute.findById(dispute._id)
    .populate('order', 'orderNumber totalAmount status paymentStatus escrowStatus refund')
    .populate('buyer', 'fullName email phone')
    .populate('vendor', 'shopName')
    .populate('resolution.resolvedBy', 'fullName email');

  res.json({
    message: 'Litige traité avec succès',
    dispute: updated
  });
});

// @desc    Mettre un litige en cours d'examen (Admin)
// @route   PUT /api/disputes/:id/status
// @access  Private/Admin
const updateDisputeStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  const dispute = await Dispute.findById(req.params.id);
  if (!dispute) {
    res.status(404);
    throw new Error('Litige introuvable');
  }
  dispute.status = status;
  await dispute.save();
  res.json(dispute);
});

// @desc    Ajouter un message ou preuve photo dans la médiation d'un litige (Section 15.7)
// @route   POST /api/disputes/:id/messages
// @access  Private (Acheteur, Vendeur, Admin)
const addDisputeMessage = asyncHandler(async (req, res) => {
  const { text, attachments = [] } = req.body;
  const dispute = await Dispute.findById(req.params.id);
  if (!dispute) {
    res.status(404);
    throw new Error('Litige introuvable');
  }
  const role = (req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN')
    ? 'SUPPORT'
    : (req.user.role === 'FORWARDER' ? 'FORWARDER' : (req.user.role === 'DELIVERY_AGENT' ? 'DELIVERY_AGENT' : (req.user.role === 'VENDOR' ? 'VENDOR' : 'BUYER')));

  const msg = {
    sender: req.user._id,
    senderRole: role,
    senderName: req.user.fullName || role,
    text: String(text || '').trim() || 'Pièce justificative ajoutée',
    attachments: Array.isArray(attachments) ? attachments : [],
    createdAt: new Date()
  };

  dispute.mediationMessages = dispute.mediationMessages || [];
  dispute.mediationMessages.push(msg);
  if (Array.isArray(attachments) && attachments.length > 0) {
    dispute.evidencePhotos = [...new Set([...(dispute.evidencePhotos || []), ...attachments])];
  }
  await dispute.save();
  res.status(201).json({ success: true, message: msg, dispute });
});

// @desc    Signaler une contrefaçon ou fraude produit (Section 15.7)
// @route   POST /api/disputes/fraud-report
// @access  Private
const createFraudReport = asyncHandler(async (req, res) => {
  const { productId, reportType = 'COUNTERFEIT', reason, description, evidenceUrls = [] } = req.body;
  if (!reason || !description) {
    res.status(400);
    throw new Error('Motif et description requis pour le signalement');
  }
  let vendorId = null;
  if (productId) {
    const prod = await Product.findById(productId).select('vendor').lean();
    if (prod?.vendor) vendorId = prod.vendor;
  }
  const report = await FraudReport.create({
    reportType,
    product: productId || null,
    vendor: vendorId,
    reporter: req.user._id,
    reason,
    description: String(description).trim(),
    evidenceUrls: Array.isArray(evidenceUrls) ? evidenceUrls : []
  });
  res.status(201).json({ success: true, message: 'Signalement anti-fraude enregistré', report });
});

// @desc    Lister les signalements de contrefaçons & risques fraude / doublons (Admin - Section 15.7)
// @route   GET /api/disputes/fraud-reports
// @access  Private/Admin
const getFraudReportsAdmin = asyncHandler(async (req, res) => {
  const [reports, flaggedOrders, duplicateUsers] = await Promise.all([
    FraudReport.find()
      .populate('product', 'name slug images')
      .populate('vendor', 'shopName slug')
      .populate('reporter', 'fullName email')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    Order.find({ fraudReviewRequired: true })
      .select('orderNumber totalAmount destinationCountry fraudRiskScore fraudFlags createdAt paymentStatus')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
    User.find({ duplicateAccountWarning: true })
      .select('fullName email phone country duplicateAccountWarning createdAt')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean()
  ]);

  res.json({ reports, flaggedOrders, duplicateUsers });
});

// @desc    Traiter un signalement de contrefaçon (Admin)
// @route   PUT /api/disputes/fraud-reports/:id
// @access  Private/Admin
const updateFraudReportAdmin = asyncHandler(async (req, res) => {
  const { status, adminNote = '', rejectProduct = false } = req.body;
  const report = await FraudReport.findById(req.params.id);
  if (!report) {
    res.status(404);
    throw new Error('Signalement introuvable');
  }
  if (status) report.status = status;
  if (adminNote) report.adminNote = adminNote;
  report.reviewedBy = req.user._id;
  report.reviewedAt = new Date();
  await report.save();

  if (rejectProduct && report.product) {
    await Product.findByIdAndUpdate(report.product, {
      moderationStatus: 'REJECTED',
      isApproved: false,
      rejectionReason: adminNote || 'Contrefaçon ou produit non conforme signalé'
    });
  }
  res.json({ success: true, report });
});

module.exports = {
  createDispute,
  getMyDisputes,
  getAllDisputes,
  resolveDispute,
  updateDisputeStatus,
  addDisputeMessage,
  createFraudReport,
  getFraudReportsAdmin,
  updateFraudReportAdmin
};
