const asyncHandler = require('express-async-handler');
const crypto = require('crypto');
const Settings = require('../models/Settings');
const Order = require('../models/Order');
const Vendor = require('../models/Vendor');
const Withdrawal = require('../models/Withdrawal');
const PlanPayment = require('../models/PlanPayment');
const ShipmentFolder = require('../models/ShipmentFolder');
const { createNotification } = require('./notificationController');
const {
  creditOrderWallets,
  creditInternationalOrderOnPayment
} = require('../services/walletService');
const { sendPaymentConfirmationEmails } = require('../services/notificationService');
const { processIkeecardWebhookEvent } = require('../services/ikeecardService');
const resolveActiveVendor = require('../utils/resolveActiveVendor');
const {
  formatIkeepayPhone,
  resolveIkeepayCurrency,
  extractIkeepayTxStatus,
  extractIkeepayProviderRef,
  extractIkeepayPaymentLink
} = require('../utils/ikeepayHelper');
const axios = require('axios');

// ============================================
// STRIPE INTEGRATION
// https://stripe.com/docs/api
// ============================================

// @desc    Create Stripe payment intent
// @route   POST /api/payments/stripe/create-intent
// @access  Private
const createStripePaymentIntent = asyncHandler(async (req, res) => {
  const { amount, orderId } = req.body;

  const settings = await Settings.findOne({ _id: 'main' });
  
  if (!settings?.enableStripe || !settings?.stripeSecretKey) {
    res.status(400);
    throw new Error('Stripe n\'est pas configuré');
  }

  const stripe = require('stripe')(settings.stripeSecretKey);

  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(amount), // Stripe utilise les centimes
    currency: settings.currency.toLowerCase(),
    metadata: {
      orderId: orderId,
      userId: req.user.id
    }
  });

  res.json({
    clientSecret: paymentIntent.client_secret,
    paymentIntentId: paymentIntent.id
  });
});

// ============================================
// HELPER PAIEMENT CONFIRMÉ & SÉQUESTRE (LOCAL vs INTERNATIONAL - ÉTAPE 4)
// ============================================
const finalizePaidOrderSideEffects = async (order, io) => {
  if (!order) return;

  if (order.isInternationalOrder) {
    // Dès confirmation du paiement : le vendeur reçoit immédiatement le montant du produit,
    // le transitaire reçoit les frais de transit appliqués, et l'admin reçoit ses commissions.
    try {
      await creditInternationalOrderOnPayment(order);
    } catch (wErr) {
      console.error('Erreur crédit portefeuilles commande internationale:', wErr);
    }

    // Mettre à jour le dossier d'expédition lié et notifier vendeur + transitaire
    try {
      const shipment = await ShipmentFolder.findOne({ order: order._id }).populate('forwarder', 'user companyName');
      if (shipment) {
        if (shipment.forwarder?.user) {
          await createNotification(
            'SHIPMENT',
            `Paiement validé pour le dossier international ${shipment.folderNumber}`,
            `Commande #${order.orderNumber} payée et frais de transit crédités dans votre portefeuille. Préparation vendeur attendue.`,
            shipment._id,
            shipment.forwarder.user
          );
          if (io) io.to(`user_${shipment.forwarder.user}`).emit('shipmentUpdated', shipment);
        }
      }
      // Notifier chaque vendeur de la commande internationale
      const vIds = [...new Set((order.items || []).map(i => i.vendor?.toString()).filter(Boolean))];
      for (const vId of vIds) {
        const vDoc = await Vendor.findById(vId).select('user shopName').lean();
        if (vDoc?.user) {
          await createNotification(
            'ORDER',
            `Commande internationale payée #${order.orderNumber}`,
            `Veuillez préparer et emballer la marchandise puis cliquer sur « Marchandise prête pour expédition ».`,
            order._id,
            vDoc.user
          );
          if (io) io.to(`user_${vDoc.user}`).emit('orderUpdated', { ...order.toObject(), id: order._id });
        }
      }
    } catch (sErr) {
      console.error('Erreur notification vendeur/transitaire post-paiement:', sErr);
    }
  } else {
    try {
      await creditOrderWallets(order, { digitalOnly: false });
    } catch (wErr) {
      console.error('Erreur crédit portefeuille commande locale/digitale:', wErr);
    }
  }

  // Envoyer les notifications par email à l'acheteur, au(x) vendeur(s), au transitaire (si international) et à l'admin
  sendPaymentConfirmationEmails({ order }).catch((e) =>
    console.error('Erreur envoi emails post-paiement:', e?.message || e)
  );
};

// @desc    Confirm Stripe payment
// @route   POST /api/payments/stripe/confirm
// @access  Private
const confirmStripePayment = asyncHandler(async (req, res) => {
  const { paymentIntentId, orderId } = req.body;

  const settings = await Settings.findOne({ _id: 'main' });
  const stripe = require('stripe')(settings.stripeSecretKey);

  const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

  if (paymentIntent.status === 'succeeded') {
    // Mettre à jour la commande
    const updatedOrder = await Order.findByIdAndUpdate(orderId, {
      paymentStatus: 'PAID',
      paymentMethod: 'STRIPE',
      paymentId: paymentIntentId
    }, { new: true });

    if (updatedOrder) {
      await finalizePaidOrderSideEffects(updatedOrder, req.app.get('io'));
    }

    res.json({ success: true, message: 'Paiement confirmé' });
  } else {
    res.status(400);
    throw new Error('Le paiement n\'a pas été complété');
  }
});

// @desc    Stripe webhook handler
// @route   POST /api/payments/stripe/webhook
// @access  Public
const stripeWebhook = asyncHandler(async (req, res) => {
  const settings = await Settings.findOne({ _id: 'main' });
  const stripe = require('stripe')(settings.stripeSecretKey);
  
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.rawBody, sig, settings.stripeWebhookSecret);
  } catch (err) {
    res.status(400).send(`Webhook Error: ${err.message}`);
    return;
  }

  if (event.type === 'payment_intent.succeeded') {
    const paymentIntent = event.data.object;
    const orderId = paymentIntent.metadata.orderId;

    const updatedOrder = await Order.findByIdAndUpdate(orderId, {
      paymentStatus: 'PAID',
      paymentMethod: 'STRIPE',
      paymentId: paymentIntent.id
    }, { new: true });

    if (updatedOrder) {
      await finalizePaidOrderSideEffects(updatedOrder, req.app.get('io'));
    }
  }

  res.json({ received: true });
});

// ============================================
// PAYPAL INTEGRATION
// https://developer.paypal.com/docs/api/orders/v2/
// ============================================

const getPayPalAccessToken = async (settings) => {
  const auth = Buffer.from(`${settings.paypalClientId}:${settings.paypalClientSecret}`).toString('base64');
  const baseUrl = settings.paypalMode === 'live' 
    ? 'https://api-m.paypal.com' 
    : 'https://api-m.sandbox.paypal.com';

  const response = await axios.post(
    `${baseUrl}/v1/oauth2/token`,
    'grant_type=client_credentials',
    {
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    }
  );

  return response.data.access_token;
};

// @desc    Create PayPal order
// @route   POST /api/payments/paypal/create-order
// @access  Private
const createPayPalOrder = asyncHandler(async (req, res) => {
  const { amount, orderId } = req.body;

  const settings = await Settings.findOne({ _id: 'main' });
  
  if (!settings?.enablePaypal || !settings?.paypalClientId) {
    res.status(400);
    throw new Error('PayPal n\'est pas configuré');
  }

  const accessToken = await getPayPalAccessToken(settings);
  const baseUrl = settings.paypalMode === 'live' 
    ? 'https://api-m.paypal.com' 
    : 'https://api-m.sandbox.paypal.com';

  // Convertir en devise supportée par PayPal si nécessaire
  let currency = settings.currency;
  let finalAmount = amount;
  
  // PayPal ne supporte pas XAF directement, conversion en EUR
  if (currency === 'XAF' || currency === 'XOF') {
    currency = 'EUR';
    finalAmount = (amount / 655.957).toFixed(2); // Taux fixe FCFA/EUR
  }

  const response = await axios.post(
    `${baseUrl}/v2/checkout/orders`,
    {
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: orderId,
        amount: {
          currency_code: currency,
          value: finalAmount.toString()
        }
      }],
      application_context: {
        return_url: `${process.env.FRONTEND_URL}/checkout/success`,
        cancel_url: `${process.env.FRONTEND_URL}/checkout/cancel`
      }
    },
    {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      }
    }
  );

  res.json({
    orderId: response.data.id,
    approvalUrl: response.data.links.find(l => l.rel === 'approve')?.href
  });
});

// @desc    Capture PayPal payment
// @route   POST /api/payments/paypal/capture
// @access  Private
const capturePayPalPayment = asyncHandler(async (req, res) => {
  const { paypalOrderId, orderId } = req.body;

  const settings = await Settings.findOne({ _id: 'main' });
  const accessToken = await getPayPalAccessToken(settings);
  const baseUrl = settings.paypalMode === 'live' 
    ? 'https://api-m.paypal.com' 
    : 'https://api-m.sandbox.paypal.com';

  const response = await axios.post(
    `${baseUrl}/v2/checkout/orders/${paypalOrderId}/capture`,
    {},
    {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      }
    }
  );

  if (response.data.status === 'COMPLETED') {
    const updatedOrder = await Order.findByIdAndUpdate(orderId, {
      paymentStatus: 'PAID',
      paymentMethod: 'PAYPAL',
      paymentId: paypalOrderId
    }, { new: true });

    if (updatedOrder) {
      await finalizePaidOrderSideEffects(updatedOrder, req.app.get('io'));
    }

    res.json({ success: true, message: 'Paiement PayPal confirmé' });
  } else {
    res.status(400);
    throw new Error('Le paiement PayPal n\'a pas été complété');
  }
});

// ============================================
// CINETPAY INTEGRATION
// https://docs.cinetpay.com/
// ============================================

// @desc    Initialize CinetPay payment
// @route   POST /api/payments/cinetpay/initialize
// @access  Private
const initializeCinetPayPayment = asyncHandler(async (req, res) => {
  const { amount, orderId } = req.body;

  const settings = await Settings.findOne({ _id: 'main' });
  
  if (!settings?.enableCinetpay || !settings?.cinetpayApiKey) {
    res.status(400);
    throw new Error('CinetPay n\'est pas configuré');
  }

  const order = await Order.findById(orderId).populate('user');

  if (!order) {
    res.status(404);
    throw new Error('Commande non trouvée');
  }

  const transactionId = `TXN_${Date.now()}_${orderId.slice(0, 8)}`;

  const response = await axios.post(
    'https://api-checkout.cinetpay.com/v2/payment',
    {
      apikey: settings.cinetpayApiKey,
      site_id: settings.cinetpaySiteId,
      transaction_id: transactionId,
      amount: Math.round(amount),
      currency: settings.currency === 'XOF' ? 'XOF' : 'XAF',
      description: `Commande ${orderId}`,
      customer_name: order.user.fullName || 'Client',
      customer_email: order.user.email,
      customer_phone_number: order.shippingPhone || '',
      customer_address: order.shippingAddress || '',
      customer_city: order.shippingCity || '',
      customer_country: 'CM',
      notify_url: `${process.env.BACKEND_URL}/api/payments/cinetpay/notify`,
      return_url: `${process.env.FRONTEND_URL}/checkout/success?orderId=${orderId}`,
      channels: 'ALL',
      metadata: JSON.stringify({ orderId, userId: req.user.id })
    },
    {
      headers: { 'Content-Type': 'application/json' }
    }
  );

  if (response.data.code === '201') {
    // Sauvegarder le transactionId
    await Order.findByIdAndUpdate(orderId, { paymentId: transactionId });

    res.json({
      paymentUrl: response.data.data.payment_url,
      transactionId: transactionId
    });
  } else {
    res.status(400);
    throw new Error(response.data.message || 'Erreur lors de l\'initialisation du paiement');
  }
});

// @desc    CinetPay notification (webhook)
// @route   POST /api/payments/cinetpay/notify
// @access  Public
const cinetPayNotify = asyncHandler(async (req, res) => {
  const { cpm_trans_id, cpm_site_id } = req.body;

  const settings = await Settings.findOne({ _id: 'main' });

  // Vérifier le statut de la transaction
  const response = await axios.post(
    'https://api-checkout.cinetpay.com/v2/payment/check',
    {
      apikey: settings.cinetpayApiKey,
      site_id: settings.cinetpaySiteId,
      transaction_id: cpm_trans_id
    }
  );

  const { status, metadata } = response.data.data;

  if (status === 'ACCEPTED') {
    const parsedMetadata = JSON.parse(metadata);
    
    const updatedOrder = await Order.findByIdAndUpdate(parsedMetadata.orderId, {
      paymentStatus: 'PAID',
      paymentMethod: 'CINETPAY'
    }, { new: true });

    if (updatedOrder) {
      await finalizePaidOrderSideEffects(updatedOrder, req.app.get('io'));
    }
  }

  res.json({ success: true });
});

// @desc    Check CinetPay payment status
// @route   POST /api/payments/cinetpay/check
// @access  Private
const checkCinetPayStatus = asyncHandler(async (req, res) => {
  const { transactionId } = req.body;

  const settings = await Settings.findOne({ _id: 'main' });

  const response = await axios.post(
    'https://api-checkout.cinetpay.com/v2/payment/check',
    {
      apikey: settings.cinetpayApiKey,
      site_id: settings.cinetpaySiteId,
      transaction_id: transactionId
    }
  );

  const { status, amount, currency, payment_method } = response.data.data;

  res.json({
    status,
    amount,
    currency,
    paymentMethod: payment_method
  });
});

// ============================================
// IKEEPAY INTEGRATION (Mobile Money H2H)
// https://api.ikeepay.com
// ============================================

const IKEEPAY_BASE_URL = 'https://api.ikeepay.com';

const findOrderByIkeepayRef = async (externalRef, providerRef) => {
  const conditions = [];
  if (externalRef) conditions.push({ paymentReference: externalRef });
  if (providerRef) conditions.push({ providerReference: providerRef });
  if (externalRef) conditions.push({ providerReference: externalRef });

  let order = conditions.length > 0 ? await Order.findOne({ $or: conditions }) : null;

  if (!order && externalRef && externalRef.includes('_')) {
    const parts = externalRef.split('_');
    const suffix = parts[parts.length - 1];
    if (suffix && suffix.length === 6 && /^[0-9a-fA-F]{6}$/.test(suffix)) {
      order = await Order.findOne({ _id: { $regex: suffix + '$' } });
    }
  }
  return order;
};

const applyIkeepayOrderStatus = async (order, txStatus, providerReference, io) => {
  if (!order) return;
  const normalized = (txStatus || '').toLowerCase();

  if ((normalized === 'completed' || normalized === 'paid' || normalized === 'successful') && order.paymentStatus !== 'PAID') {
    order.paymentStatus = 'PAID';
    if (order.status === 'PENDING') {
      order.status = 'CONFIRMED';
    }
    order.paymentMethod = 'ikeepay';
    if (providerReference) {
      order.providerReference = providerReference;
    }
    await order.save();

    // Protéger les fonds en séquestre à l'international ou créditer les ventes locales/digitales
    await finalizePaidOrderSideEffects(order, io);

    if (io) {
      const orderData = { ...order.toObject(), id: order._id };
      if (order.user) io.to(`user_${order.user}`).emit('orderUpdated', orderData);
      io.to('admin').emit('orderUpdated', orderData);
    }

    if (order.user) {
      await createNotification(
        'ORDER',
        'Paiement Mobile Money confirmé !',
        `Votre paiement pour la commande #${order.orderNumber || order._id.toString().slice(-8).toUpperCase()} a été validé.`,
        order._id,
        order.user
      );
    }
  } else if (normalized === 'failed' && order.paymentStatus !== 'PAID') {
    order.paymentStatus = 'FAILED';
    if (providerReference) {
      order.providerReference = providerReference;
    }
    await order.save();

    if (io) {
      const orderData = { ...order.toObject(), id: order._id };
      if (order.user) io.to(`user_${order.user}`).emit('orderUpdated', orderData);
      io.to('admin').emit('orderUpdated', orderData);
    }
  }
};

const applyIkeepayPayoutStatus = async (externalRef, providerRef, txStatus) => {
  const conditions = [];
  if (externalRef) conditions.push({ externalReference: externalRef });
  if (providerRef) conditions.push({ providerReference: providerRef });
  if (conditions.length === 0) return null;

  const withdrawal = await Withdrawal.findOne({ $or: conditions });
  if (!withdrawal) return null;

  const normalized = (txStatus || '').toLowerCase();
  if (normalized === 'completed' || normalized === 'paid' || normalized === 'successful') {
    withdrawal.status = 'COMPLETED';
    withdrawal.processedAt = withdrawal.processedAt || new Date();
  } else if (normalized === 'failed') {
    withdrawal.status = 'FAILED';
  } else if (normalized === 'pending') {
    withdrawal.status = 'PROCESSING';
  }
  if (providerRef) {
    withdrawal.providerReference = providerRef;
  }
  await withdrawal.save();
  return withdrawal;
};

// @desc    Initiate iKeepay payin (encaissement)
// @route   POST /api/payments/ikeepay/payin
// @access  Public / Private (optionalProtect)
const initiateIkeepayPayment = asyncHandler(async (req, res) => {
  const {
    orderId,
    amount,
    currency,
    country,
    phoneNumber,
    operator,
    otp
  } = req.body;

  if (!orderId || !phoneNumber || !operator) {
    res.status(400);
    throw new Error('Champs requis manquants (orderId, phoneNumber, operator)');
  }

  const settings = await Settings.findById('main');
  if (!settings?.enableIkeepay || !settings?.ikeepaySecretKey) {
    res.status(400);
    throw new Error('Le paiement iKeepay Mobile Money n\'est pas activé ou configuré par l\'administrateur');
  }

  const order = await Order.findById(orderId).populate('user', 'email fullName');
  if (!order) {
    res.status(404);
    throw new Error('Commande non trouvée');
  }

  // Nettoyage et formatage international (ex: 656102843 + CM => 237656102843)
  const cleanCountry = (country || 'CM').toUpperCase().trim();
  const cleanPhone = formatIkeepayPhone(phoneNumber, cleanCountry);
  const cleanOperator = String(operator).toUpperCase().trim();
  const payCurrency = resolveIkeepayCurrency(cleanCountry, currency || settings.currency || 'XAF');
  const payAmount = Number(amount || order.totalAmount);

  if (!cleanPhone || cleanPhone.length < 8) {
    res.status(400);
    throw new Error('Numéro Mobile Money invalide. Veuillez vérifier le numéro saisi.');
  }

  if (!Number.isFinite(payAmount) || payAmount <= 0) {
    res.status(400);
    throw new Error('Montant de paiement invalide');
  }

  // Règle documentation iKeepay : montant multiple de 100 pour le Burkina Faso uniquement
  if (cleanCountry === 'BF' && payAmount % 100 !== 0) {
    res.status(400);
    throw new Error('Pour le Burkina Faso (BF), le montant doit être un multiple de 100.');
  }
  
  // Référence unique de transaction
  const externalReference = `REF_${Date.now()}_${order._id.toString().slice(-6)}`;

  const payload = {
    amount: payAmount,
    currency: payCurrency,
    country: cleanCountry,
    phoneNumber: cleanPhone,
    operator: cleanOperator,
    external_reference: externalReference,
    customer_email: req.user?.email || order.user?.email || order.guestCheckout?.email || 'customer@marketivo.com'
  };

  if (otp && String(otp).trim()) {
    payload.otp = String(otp).trim();
  }

  try {
    const response = await axios.post(`${IKEEPAY_BASE_URL}/h2h-payin`, payload, {
      headers: {
        'x-api-key': settings.ikeepaySecretKey,
        'Content-Type': 'application/json'
      },
      timeout: 30000
    });

    const responseData = response.data;
    const providerRef = extractIkeepayProviderRef(responseData) || null;
    const paymentLink = extractIkeepayPaymentLink(responseData) || null;
    const txStatus = extractIkeepayTxStatus(responseData);

    if (txStatus === 'failed') {
      const failMsg = responseData?.data?.message || responseData?.message || 'La demande Mobile Money a été rejetée par l\'opérateur. Vérifiez votre numéro et votre solde.';
      res.status(400);
      throw new Error(failMsg);
    }

    // Enregistrer la référence dans la commande (reste PENDING jusqu'à confirmation réelle)
    order.paymentMethod = 'ikeepay';
    order.paymentReference = externalReference;
    if (order.paymentStatus !== 'PAID') {
      order.paymentStatus = 'PENDING';
    }
    if (providerRef) {
      order.providerReference = providerRef;
    }
    await order.save();

    if (txStatus === 'completed') {
      await applyIkeepayOrderStatus(order, txStatus, providerRef, req.app.get('io'));
    }

    res.json({
      success: true,
      external_reference: externalReference,
      provider_reference: providerRef,
      payment_link: paymentLink,
      formattedPhone: cleanPhone,
      status: txStatus,
      isPaid: txStatus === 'completed',
      message: responseData?.message || 'Demande de débit envoyée sur votre téléphone. Veuillez confirmer avec votre code secret Mobile Money.',
      data: responseData
    });
  } catch (error) {
    console.error('Erreur iKeepay Payin:', error.response?.data || error.message);
    const errorMsg = error.response?.data?.message || error.response?.data?.error || error.message || 'Échec de l\'initialisation iKeepay';
    res.status(error.response?.status || (res.statusCode && res.statusCode !== 200 ? res.statusCode : 500));
    throw new Error(errorMsg);
  }
});

// @desc    Verify iKeepay transaction
// @route   GET /api/payments/ikeepay/verify/:reference
// @access  Public / Private (optionalProtect)
const verifyIkeepayPayment = asyncHandler(async (req, res) => {
  const { reference } = req.params;

  const settings = await Settings.findById('main');
  if (!settings?.enableIkeepay || !settings?.ikeepaySecretKey) {
    res.status(400);
    throw new Error('iKeepay n\'est pas activé ou configuré');
  }

  try {
    const response = await axios.get(`${IKEEPAY_BASE_URL}/h2h-verify/${encodeURIComponent(reference)}`, {
      headers: {
        'x-api-key': settings.ikeepaySecretKey
      },
      timeout: 15000
    });

    const result = response.data;
    const txData = (result?.data && typeof result.data === 'object') ? result.data : {};
    const txStatus = extractIkeepayTxStatus(result);
    const txType = (txData?.type || 'payin').toLowerCase();
    const providerRef = extractIkeepayProviderRef(result) || null;
    const externalRef = txData?.external_reference || reference;

    let order = null;
    let planPayment = null;
    if (txType === 'payout') {
      await applyIkeepayPayoutStatus(externalRef, providerRef, txStatus);
    } else if ((externalRef || '').startsWith('PLAN_PAY_')) {
      planPayment = await PlanPayment.findOne({
        $or: [
          { externalReference: externalRef },
          ...(providerRef ? [{ providerReference: providerRef }] : [{ providerReference: reference }])
        ]
      });
      if (planPayment) {
        if (txStatus === 'completed') {
          planPayment.status = 'PAID';
          planPayment.paidAt = planPayment.paidAt || new Date();
        } else if (txStatus === 'failed') {
          planPayment.status = 'FAILED';
        }
        if (providerRef) planPayment.providerReference = providerRef;
        await planPayment.save();
      }
    } else {
      order = await findOrderByIkeepayRef(externalRef, providerRef || reference);
      await applyIkeepayOrderStatus(order, txStatus, providerRef, req.app.get('io'));
    }

    res.json({
      success: true,
      status: txStatus,
      type: txType,
      data: txData,
      isPaid: txStatus === 'completed',
      orderId: order?._id,
      planPaymentRef: planPayment?.externalReference
    });
  } catch (error) {
    console.error('Erreur iKeepay Verify:', error.response?.data || error.message);
    const errorMsg = error.response?.data?.message || error.message || 'Erreur lors de la vérification iKeepay';
    res.status(error.response?.status || 500);
    throw new Error(errorMsg);
  }
});

// @desc    Webhook for iKeepay async notifications (avec vérification HMAC SHA-256 X-Ikeepay-Signature)
// @route   POST /api/payments/ikeepay/webhook
// @access  Public
const ikeepayWebhook = asyncHandler(async (req, res) => {
  const settings = await Settings.findById('main');
  if (!settings?.ikeepaySecretKey) {
    return res.status(401).send('Passerelle iKeepay non configurée');
  }

  const signature = req.headers['x-ikeepay-signature'];
  const rawBody = Buffer.isBuffer(req.body) ? req.body : req.rawBody;

  if (!signature || !rawBody) {
    console.warn('⚠️ Webhook iKeepay rejeté : en-tête X-Ikeepay-Signature ou corps brut manquant');
    return res.status(401).send('Signature invalide');
  }

  // Calculer le HMAC SHA-256 avec la clé secrète iKeepay
  const expectedSignature = crypto
    .createHmac('sha256', settings.ikeepaySecretKey)
    .update(rawBody)
    .digest('hex');

  const sigBuffer = Buffer.from(String(signature).trim(), 'utf8');
  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');

  if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
    console.warn('⚠️ Webhook iKeepay rejeté : signature HMAC SHA-256 invalide');
    return res.status(401).send('Signature invalide');
  }

  let eventData;
  try {
    eventData = Buffer.isBuffer(req.body)
      ? JSON.parse(rawBody.toString('utf8'))
      : (req.body || {});
  } catch (parseErr) {
    return res.status(400).send('Payload JSON invalide');
  }

  console.log('🔔 Webhook iKeepay vérifié (HMAC OK):', JSON.stringify(eventData));
  const { event, data } = eventData || {};

  if (!data) {
    return res.status(200).json({ received: true, ignored: true });
  }

  // Routage automatique des événements iKeeCard (card.created, card.updated, transaction.created, card.frozen)
  if (
    ['card.created', 'card.updated', 'card.frozen'].includes(String(event || '').toLowerCase()) ||
    (String(event || '').toLowerCase() === 'transaction.created' && data.ikeepay_card_id)
  ) {
    const cardRes = await processIkeecardWebhookEvent(event, data, req.app.get('io'));
    return res.status(200).json({ received: true, status: 'ok', ikeecard: cardRes });
  }

  const {
    type,
    external_reference,
    provider_reference,
    status
  } = data;

  const normalizedType = (type || 'payin').toLowerCase();
  const normalizedStatus = (status || '').toLowerCase();

  if (normalizedType === 'payin') {
    if ((external_reference || '').startsWith('PLAN_PAY_')) {
      const planPay = await PlanPayment.findOne({
        $or: [
          ...(external_reference ? [{ externalReference: external_reference }] : []),
          ...(provider_reference ? [{ providerReference: provider_reference }] : [])
        ]
      });
      if (planPay) {
        if (normalizedStatus === 'completed' || normalizedStatus === 'paid' || normalizedStatus === 'successful') {
          planPay.status = 'PAID';
          planPay.paidAt = planPay.paidAt || new Date();
        } else if (normalizedStatus === 'failed') {
          planPay.status = 'FAILED';
        }
        if (provider_reference) planPay.providerReference = provider_reference;
        await planPay.save();
        console.log(`✅ Paiement plan vendeur ${planPay.externalReference} mis à jour (${normalizedStatus}) via Webhook iKeepay`);
      }
    } else {
      const order = await findOrderByIkeepayRef(external_reference, provider_reference);
      if (order) {
        await applyIkeepayOrderStatus(order, normalizedStatus, provider_reference, req.app.get('io'));
        console.log(`✅ Commande ${order._id} mise à jour (${normalizedStatus}) via Webhook iKeepay (${event})`);
      } else {
        console.warn(`⚠️ Commande non trouvée pour la référence ${external_reference}`);
      }
    }
  } else if (normalizedType === 'payout') {
    await applyIkeepayPayoutStatus(external_reference, provider_reference, normalizedStatus);
    console.log(`✅ Payout ${external_reference} mis à jour (${normalizedStatus}) via Webhook iKeepay`);
  }

  res.status(200).json({ received: true, status: 'ok' });
});

// @desc    Initiate iKeepay payout (retrait)
// @route   POST /api/payments/ikeepay/payout
// @access  Private (Admin, Verified Vendor, Forwarder)
const initiateIkeepayPayout = asyncHandler(async (req, res) => {
  const { amount, currency, country, phoneNumber, operator, reference } = req.body;

  const role = req.user?.role;
  const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN';
  let vendorDoc = null;

  if (!isAdmin && role !== 'VENDOR' && role !== 'FORWARDER') {
    res.status(403);
    throw new Error('Non autorisé à initier un retrait');
  }

  // Si c'est un vendeur qui demande un retrait, vérification KYC obligatoire
  if (role === 'VENDOR') {
    vendorDoc = await resolveActiveVendor(req.user);
    const hasDocs = Boolean(vendorDoc && (vendorDoc.kycIdDocument || vendorDoc.idDocument) && vendorDoc.kycSelfie);
    if (!vendorDoc || !hasDocs || vendorDoc.kycStatus !== 'VERIFIED' || vendorDoc.payoutsBlocked) {
      res.status(403);
      throw new Error('Retraits bloqués : Votre identité (KYC) doit être vérifiée et approuvée par l\'administrateur avant de pouvoir retirer des fonds.');
    }
  }

  if (!amount || !phoneNumber || !operator) {
    res.status(400);
    throw new Error('Champs requis manquants (amount, phoneNumber, operator)');
  }

  const settings = await Settings.findById('main');
  if (!settings?.enableIkeepay || !settings?.ikeepaySecretKey) {
    res.status(400);
    throw new Error('iKeepay n\'est pas activé ou configuré');
  }

  const cleanCountry = (country || 'CM').toUpperCase().trim();
  const payoutAmount = Number(amount);

  if (!Number.isFinite(payoutAmount) || payoutAmount <= 0) {
    res.status(400);
    throw new Error('Montant de retrait invalide');
  }

  if (cleanCountry === 'BF' && payoutAmount % 100 !== 0) {
    res.status(400);
    throw new Error('Pour le Burkina Faso (BF), le montant doit être un multiple de 100.');
  }

  const cleanOperator = String(operator).toUpperCase().trim();
  const cleanCurrency = resolveIkeepayCurrency(cleanCountry, currency || settings.currency || 'XAF');
  const cleanPhone = formatIkeepayPhone(phoneNumber, cleanCountry);
  const externalReference = reference || `PAYOUT_${Date.now()}`;

  const payload = {
    amount: payoutAmount,
    currency: cleanCurrency,
    country: cleanCountry,
    phoneNumber: cleanPhone,
    operator: cleanOperator,
    external_reference: externalReference
  };

  try {
    const response = await axios.post(`${IKEEPAY_BASE_URL}/h2h-payout`, payload, {
      headers: {
        'x-api-key': settings.ikeepaySecretKey,
        'Content-Type': 'application/json'
      },
      timeout: 30000
    });

    const respData = response.data;
    const providerRef = extractIkeepayProviderRef(respData);
    const txStatus = extractIkeepayTxStatus(respData);

    if (vendorDoc) {
      await Withdrawal.create({
        vendor: vendorDoc._id,
        amount: payoutAmount,
        currency: cleanCurrency,
        operator: cleanOperator,
        phoneNumber: cleanPhone,
        status: txStatus === 'completed' ? 'COMPLETED' : (txStatus === 'failed' ? 'FAILED' : 'PROCESSING'),
        externalReference,
        providerReference: providerRef,
        processedBy: req.user._id,
        processedAt: txStatus === 'completed' ? new Date() : undefined
      });
    }

    res.json({
      success: true,
      external_reference: externalReference,
      provider_reference: providerRef || null,
      data: respData
    });
  } catch (error) {
    console.error('Erreur iKeepay Payout:', error.response?.data || error.message);
    res.status(error.response?.status || 500);
    throw new Error(error.response?.data?.message || error.response?.data?.error || error.message || 'Échec du retrait iKeepay');
  }
});

// ============================================
// GET AVAILABLE PAYMENT METHODS
// ============================================

// @desc    Get enabled payment methods (public)
// @route   GET /api/payments/methods
// @access  Public
const getPaymentMethods = asyncHandler(async (req, res) => {
  let settings = await Settings.findOne({ _id: 'main' });
  
  // Créer les settings par défaut si inexistants
  if (!settings) {
    settings = await Settings.create({ _id: 'main', enableCashOnDelivery: true });
  }

  const methods = [];

  // iKeepay Mobile Money (H2H multi-pays et multi-opérateurs)
  if (settings?.enableIkeepay && settings?.ikeepaySecretKey) {
    methods.push({ 
      id: 'ikeepay', 
      name: 'Mobile Money (Orange, MTN, Wave, Moov...)', 
      icon: '📱', 
      type: 'ikeepay',
      description: 'Paiement direct sécurisé par Mobile Money (Côte d\'Ivoire, Sénégal, Cameroun, Burkina Faso...)'
    });
  }

  // Cartes Virtuelles Visa/Mastercard (iKeeCard)
  if (settings?.enableIkeecard !== false && (settings?.ikeecardSecretKey || settings?.ikeepaySecretKey)) {
    methods.push({
      id: 'ikeecard',
      name: 'Carte Virtuelle Visa/Mastercard (iKeeCard)',
      icon: '💳',
      type: 'ikeecard',
      mode: settings?.ikeecardMode || 'live',
      description: 'Payez directement avec votre carte virtuelle Visa ou MasterCard iKeeCard (local & international)'
    });
  }

  if (settings?.enableMobileMoney) {
    methods.push({ id: 'momo', name: 'MTN Mobile Money', icon: '📱', type: 'mobile' });
  }
  if (settings?.enableOrangeMoney) {
    methods.push({ id: 'om', name: 'Orange Money', icon: '🟠', type: 'mobile' });
  }
  if (settings?.enableCashOnDelivery) {
    methods.push({ id: 'cod', name: 'Paiement à la livraison', icon: '💵', type: 'cash' });
  }
  if (settings?.enableStripe && settings?.stripePublicKey) {
    methods.push({ 
      id: 'stripe', 
      name: 'Carte bancaire (Stripe)', 
      icon: '💳', 
      type: 'card',
      publicKey: settings.stripePublicKey 
    });
  }
  if (settings?.enablePaypal && settings?.paypalClientId) {
    methods.push({ 
      id: 'paypal', 
      name: 'PayPal', 
      icon: '🅿️', 
      type: 'paypal',
      clientId: settings.paypalClientId,
      mode: settings.paypalMode
    });
  }
  if (settings?.enableCinetpay && settings?.cinetpayApiKey) {
    methods.push({ 
      id: 'cinetpay', 
      name: 'CinetPay', 
      icon: '🌍', 
      type: 'cinetpay'
    });
  }

  res.json(methods);
});

module.exports = {
  // Stripe
  createStripePaymentIntent,
  confirmStripePayment,
  stripeWebhook,
  // PayPal
  createPayPalOrder,
  capturePayPalPayment,
  // CinetPay
  initializeCinetPayPayment,
  cinetPayNotify,
  checkCinetPayStatus,
  // iKeepay
  initiateIkeepayPayment,
  verifyIkeepayPayment,
  ikeepayWebhook,
  initiateIkeepayPayout,
  // General
  getPaymentMethods
};
