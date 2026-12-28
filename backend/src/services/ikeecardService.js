const axios = require('axios');
const crypto = require('crypto');
const Settings = require('../models/Settings');
const VirtualCard = require('../models/VirtualCard');
const { createNotification } = require('../controllers/notificationController');

const IKEECARD_LIVE_URL = 'https://api.ikeepay.com/ikeecard';
const IKEECARD_SANDBOX_URL = 'https://api.ikeepay.com/ikeecard-sandbox';

const getIkeecardConfig = async () => {
  const settings = await Settings.findById('main').lean();
  const enabled = settings?.enableIkeecard !== false;
  const mode = settings?.ikeecardMode === 'sandbox' ? 'sandbox' : 'live';
  const endpoint = mode === 'sandbox' ? IKEECARD_SANDBOX_URL : IKEECARD_LIVE_URL;
  const secretKey = String(settings?.ikeecardSecretKey || settings?.ikeepaySecretKey || '').trim();
  const creationFeeUsd = Number(settings?.ikeecardCreationFeeUsd ?? 2.0);
  const usdRate = Number(settings?.exchangeRates?.USD || 618);
  return {
    enabled,
    mode,
    isSandbox: mode === 'sandbox',
    endpoint,
    secretKey,
    creationFeeUsd,
    usdRate: usdRate > 0 ? usdRate : 618,
    settings
  };
};

const xafToUsdCents = (amountXaf, usdRate = 618) => {
  const safeRate = Number(usdRate) > 0 ? Number(usdRate) : 618;
  const usd = (Number(amountXaf) || 0) / safeRate;
  return Math.max(1, Math.round(usd * 100));
};

const usdToXaf = (amountUsd, usdRate = 618) => {
  const safeRate = Number(usdRate) > 0 ? Number(usdRate) : 618;
  return Math.round((Number(amountUsd) || 0) * safeRate);
};

// Appel générique exact à l'API iKeeCard (Header: x-ikeepay-api-key: SECRET_KEY)
const callIkeecardApi = async (action, payload) => {
  const config = await getIkeecardConfig();
  if (!config.enabled) {
    const err = new Error('Le module Cartes Virtuelles Visa/Mastercard (iKeeCard) est désactivé par l\'administrateur.');
    err.statusCode = 400;
    throw err;
  }
  if (!config.secretKey) {
    const err = new Error('La clé API secrète iKeeCard / iKeepay n\'est pas configurée dans les paramètres administrateur.');
    err.statusCode = 400;
    throw err;
  }

  try {
    const response = await axios.post(
      config.endpoint,
      { action, payload },
      {
        headers: {
          'x-ikeepay-api-key': config.secretKey,
          'Content-Type': 'application/json'
        },
        timeout: 30000
      }
    );
    return {
      raw: response.data,
      data: response.data?.data || response.data || {},
      config
    };
  } catch (error) {
    const providerMsg =
      error.response?.data?.message ||
      error.response?.data?.error ||
      (typeof error.response?.data === 'string' ? error.response.data : '') ||
      error.message ||
      'Erreur lors de l\'appel API iKeeCard';
    const err = new Error(providerMsg);
    err.statusCode = error.response?.status || 502;
    err.providerData = error.response?.data;
    throw err;
  }
};

// 1. Création de Carte (action: "create-card")
const createVirtualCardApi = async (payload) => {
  return callIkeecardApi('create-card', payload);
};

// 2. Récupérer les Détails (action: "get-details")
const getVirtualCardDetailsApi = async (cardId) => {
  return callIkeecardApi('get-details', { cardId });
};

// 3. Recharge & Retrait (action: "fund-withdraw", type: "fund" | "withdraw")
const fundOrWithdrawCardApi = async (cardId, amountCents, type) => {
  const cleanType = type === 'withdraw' ? 'withdraw' : 'fund';
  const cleanCents = Math.round(Number(amountCents) || 0);
  if (cleanCents <= 0) {
    const err = new Error('Le montant en centimes (amountCents) doit être supérieur à 0.');
    err.statusCode = 400;
    throw err;
  }
  return callIkeecardApi('fund-withdraw', {
    cardId,
    amountCents: cleanCents,
    type: cleanType
  });
};

// 4. Gel / Suppression (action: "delete-card")
const deleteVirtualCardApi = async (cardId) => {
  return callIkeecardApi('delete-card', { cardId });
};

// Vérification optionnelle HMAC SHA-256 pour les webhooks iKeeCard
const verifyIkeecardSignature = (rawBody, signature, config) => {
  if (!signature) return true; // Si le fournisseur n'inclut pas de signature sur certains tests sandbox
  const keys = [config.secretKey, config.settings?.ikeepaySecretKey].filter(Boolean);
  for (const key of keys) {
    const expected = crypto.createHmac('sha256', key).update(rawBody).digest('hex');
    const a = Buffer.from(String(signature).trim(), 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
};

// Traitement unifié des 4 événements Webhook iKeeCard :
// - card.created
// - card.updated
// - transaction.created
// - card.frozen
const processIkeecardWebhookEvent = async (event, data, io = null) => {
  if (!event || !data || !data.ikeepay_card_id) {
    return { handled: false };
  }

  const cardId = String(data.ikeepay_card_id).trim();
  const config = await getIkeecardConfig();
  let card = await VirtualCard.findOne({ ikeepayCardId: cardId });

  if (!card) {
    // Tenter par email si card.created arrive avant sauvegarde complète
    if (data.customer_email) {
      card = await VirtualCard.findOne({ customerEmail: String(data.customer_email).toLowerCase() }).sort({ createdAt: -1 });
      if (card && !card.ikeepayCardId) {
        card.ikeepayCardId = cardId;
      }
    }
  }

  if (!card) {
    return { handled: false, reason: 'card_not_found', cardId };
  }

  const normalizedEvent = String(event).toLowerCase().trim();

  if (normalizedEvent === 'card.created') {
    if (data.id) card.providerId = String(data.id);
    if (data.card_holder_name) card.cardHolderName = data.card_holder_name;
    if (data.customer_email) card.customerEmail = data.customer_email;
    if (data.status) card.status = String(data.status).toLowerCase();
    if (data.balance !== undefined) card.balance = Number(data.balance) || 0;
    card.isActive = card.status === 'active';
    card.lastSyncedAt = new Date();
    await card.save();

    await createNotification(
      'SYSTEM',
      'Carte Virtuelle iKeeCard créée',
      `Votre carte virtuelle ${card.brand} (${card.cardHolderName}) est en cours d'activation (solde : $${card.balance.toFixed(2)}).`,
      card._id,
      card.user
    ).catch(() => {});
  } else if (normalizedEvent === 'card.updated') {
    if (data.card_number) {
      card.cardNumber = String(data.card_number);
      card.last4 = String(data.card_number).replace(/\D/g, '').slice(-4);
    }
    if (data.cvv) card.cvv = String(data.cvv);
    if (data.expiry_date) card.expiryDate = String(data.expiry_date);
    if (data.card_holder_name) card.cardHolderName = data.card_holder_name;
    if (data.balance !== undefined) card.balance = Number(data.balance) || 0;
    if (data.brand === 'Visa' || data.brand === 'MasterCard') card.brand = data.brand;
    if (data.status) card.status = String(data.status).toLowerCase();
    if (data.is_active !== undefined) card.isActive = Boolean(data.is_active);
    else card.isActive = card.status === 'active';
    card.lastSyncedAt = new Date();
    await card.save();

    await createNotification(
      'SYSTEM',
      `Carte Virtuelle ${card.brand} active`,
      `Votre carte se terminant par ${card.last4 || '****'} est active (solde : $${card.balance.toFixed(2)}).`,
      card._id,
      card.user
    ).catch(() => {});
  } else if (normalizedEvent === 'transaction.created') {
    const txId = String(data.id || '');
    const txType = String(data.type || 'topup').toLowerCase() === 'withdrawal' ? 'withdrawal' : 'topup';
    const txAmountUsd = Number(data.amount) || 0;
    const txStatus = ['completed', 'pending', 'failed'].includes(String(data.status || '').toLowerCase())
      ? String(data.status).toLowerCase()
      : 'pending';
    const ref = String(data.reference || '');

    const existingTx = card.transactions.find(
      (t) => (txId && t.providerTxId === txId) || (ref && t.reference === ref)
    );

    if (existingTx) {
      existingTx.status = txStatus;
      if (txId) existingTx.providerTxId = txId;
    } else {
      card.transactions.unshift({
        providerTxId: txId,
        type: txType,
        amountUsd: txAmountUsd,
        amountXaf: usdToXaf(txAmountUsd, config.usdRate),
        status: txStatus,
        reference: ref,
        description: txType === 'topup' ? `Recharge carte iKeeCard (${ref || txId})` : `Retrait carte iKeeCard (${ref || txId})`,
        createdAt: data.created_at ? new Date(data.created_at) : new Date()
      });
      if (txStatus === 'completed') {
        card.balance = txType === 'topup'
          ? Math.round((Number(card.balance || 0) + txAmountUsd) * 100) / 100
          : Math.max(0, Math.round((Number(card.balance || 0) - txAmountUsd) * 100) / 100);
      }
    }
    card.lastSyncedAt = new Date();
    await card.save();
  } else if (normalizedEvent === 'card.frozen') {
    card.status = 'frozen';
    card.isActive = false;
    if (data.balance !== undefined) card.balance = Number(data.balance) || 0;
    card.deletedAt = data.deleted_at ? new Date(data.deleted_at) : new Date();
    card.lastSyncedAt = new Date();
    await card.save();

    await createNotification(
      'SYSTEM',
      'Carte Virtuelle gelée / désactivée',
      `Votre carte virtuelle ${card.brand} (${card.last4 ? `•••• ${card.last4}` : card.ikeepayCardId}) a été gelée.`,
      card._id,
      card.user
    ).catch(() => {});
  } else {
    return { handled: false, reason: 'unknown_event' };
  }

  if (io && card.user) {
    io.to(`user_${card.user}`).emit('virtualCardUpdated', {
      cardId: card._id,
      ikeepayCardId: card.ikeepayCardId,
      status: card.status,
      isActive: card.isActive,
      balance: card.balance,
      event: normalizedEvent
    });
  }

  return { handled: true, card };
};

module.exports = {
  IKEECARD_LIVE_URL,
  IKEECARD_SANDBOX_URL,
  getIkeecardConfig,
  xafToUsdCents,
  usdToXaf,
  callIkeecardApi,
  createVirtualCardApi,
  getVirtualCardDetailsApi,
  fundOrWithdrawCardApi,
  deleteVirtualCardApi,
  verifyIkeecardSignature,
  processIkeecardWebhookEvent
};
