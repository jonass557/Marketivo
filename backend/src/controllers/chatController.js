const asyncHandler = require('express-async-handler');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const User = require('../models/User');
const Vendor = require('../models/Vendor');
const Forwarder = require('../models/Forwarder');
const Order = require('../models/Order');
const { createNotification } = require('./notificationController');

// File d'attente de signalisation WebRTC en mémoire (fallback HTTP si WebSocket bloqué ou en reconnexion)
// userId -> Array<{ id, event, payload, createdAt }>
const callSignalQueues = new Map();
const SIGNAL_TTL_MS = 90 * 1000;

const pushCallSignal = (toUserId, event, payload) => {
  const key = String(toUserId);
  const now = Date.now();
  const list = (callSignalQueues.get(key) || []).filter((item) => now - item.createdAt < SIGNAL_TTL_MS);
  list.push({
    id: `${now}_${Math.random().toString(36).slice(2, 8)}`,
    event,
    payload,
    createdAt: now
  });
  callSignalQueues.set(key, list.slice(-60));
};

// @desc    Get or create conversation with another user (vendor, buyer, forwarder, driver, admin)
// @route   POST /api/chat/conversations
// @access  Private
const getOrCreateConversation = asyncHandler(async (req, res) => {
  let targetUserId = req.body.recipientId || req.body.vendorUserId;
  const { vendorId, forwarderId, productId, recipientRole, orderId, orderNumber } = req.body;

  // Résoudre si un ID de boutique Vendor ou de Transitaire Forwarder a été fourni
  if (!targetUserId && vendorId) {
    const vDoc = await Vendor.findById(vendorId).select('user').lean();
    if (vDoc?.user) targetUserId = vDoc.user;
  }
  if (!targetUserId && forwarderId) {
    const fDoc = await Forwarder.findById(forwarderId).select('user').lean();
    if (fDoc?.user) targetUserId = fDoc.user;
  }

  if (!targetUserId && recipientRole === 'ADMIN') {
    const adminUser = await User.findOne({ role: { $in: ['ADMIN', 'SUPER_ADMIN'] }, isBanned: { $ne: true } }).select('_id');
    if (adminUser) targetUserId = adminUser._id;
  }

  if (!targetUserId) {
    res.status(400);
    throw new Error('Identifiant du destinataire requis');
  }

  // Vérifier que le destinataire existe (fallback automatique si un ID Vendor ou Forwarder a été passé dans recipientId)
  let targetUser = await User.findById(targetUserId);
  if (!targetUser) {
    const vFallback = await Vendor.findById(targetUserId).select('user').lean().catch(() => null);
    if (vFallback?.user) {
      targetUserId = vFallback.user;
      targetUser = await User.findById(targetUserId);
    }
  }
  if (!targetUser) {
    const fFallback = await Forwarder.findById(targetUserId).select('user').lean().catch(() => null);
    if (fFallback?.user) {
      targetUserId = fFallback.user;
      targetUser = await User.findById(targetUserId);
    }
  }

  if (!targetUser) {
    res.status(404);
    throw new Error('Destinataire non trouvé');
  }

  if (targetUser._id.toString() === req.user._id.toString()) {
    res.status(400);
    throw new Error('Vous ne pouvez pas démarrer une conversation avec votre propre compte');
  }

  const vendor = targetUser.role === 'VENDOR'
    ? await Vendor.findOne({ user: targetUser._id })
    : (req.user.role === 'VENDOR' ? await Vendor.findOne({ user: req.user._id }) : null);

  // Chercher une conversation existante entre ces deux utilisateurs
  const convQuery = {
    participants: { $all: [req.user._id, targetUser._id] },
    status: { $ne: 'BLOCKED' }
  };
  if (orderId) convQuery.order = orderId;

  let conversation = await Conversation.findOne(convQuery)
    .populate('participants', 'fullName avatar role phone email')
    .populate('vendor', 'shopName slug logo isOnline phone')
    .populate('product', 'name images price slug');

  if (!conversation) {
    conversation = await Conversation.create({
      participants: [req.user._id, targetUser._id],
      vendor: vendor ? vendor._id : null,
      product: productId || null,
      order: orderId || null,
      orderNumber: orderNumber || '',
      unreadCount: new Map([[targetUser._id.toString(), 0], [req.user._id.toString(), 0]])
    });

    conversation = await Conversation.findById(conversation._id)
      .populate('participants', 'fullName avatar role phone email')
      .populate('vendor', 'shopName slug logo isOnline phone')
      .populate('product', 'name images price slug');
  } else if (conversation.status === 'ARCHIVED') {
    conversation.status = 'ACTIVE';
    await conversation.save();
  }

  const convObj = conversation.toObject();
  const otherParticipant = (convObj.participants || []).find(
    (p) => p._id.toString() !== req.user._id.toString()
  );

  res.json({
    ...convObj,
    id: conversation._id,
    otherParticipant
  });
});

// @desc    Get my conversations
// @route   GET /api/chat/conversations
// @access  Private
const getMyConversations = asyncHandler(async (req, res) => {
  const conversations = await Conversation.find({
    participants: req.user._id,
    status: { $ne: 'BLOCKED' }
  })
    .populate('participants', 'fullName avatar role phone email')
    .populate('vendor', 'shopName slug logo isOnline phone')
    .populate('product', 'name images price slug')
    .sort({ updatedAt: -1 })
    .lean();

  const result = conversations.map((conv) => ({
    ...conv,
    id: conv._id,
    unreadCount: conv.unreadCount ? (conv.unreadCount[req.user._id.toString()] || 0) : 0,
    otherParticipant: (conv.participants || []).find((p) => p._id.toString() !== req.user._id.toString())
  }));

  res.json(result);
});

// @desc    Get available contacts for starting a new conversation (all roles)
// @route   GET /api/chat/contacts
// @access  Private
const getChatContacts = asyncHandler(async (req, res) => {
  const myId = req.user._id.toString();
  const contactsMap = new Map();

  const addContact = (u, extra = {}) => {
    if (!u || !u._id) return;
    const uid = u._id.toString();
    if (uid === myId) return;
    if (!contactsMap.has(uid)) {
      contactsMap.set(uid, {
        userId: uid,
        fullName: extra.displayName || u.fullName || 'Utilisateur',
        role: u.role || 'USER',
        roleLabel: extra.roleLabel || u.role || 'Utilisateur',
        subtitle: extra.subtitle || u.email || '',
        phone: u.phone || extra.phone || '',
        avatar: extra.avatar || u.avatar || ''
      });
    }
  };

  // 1. Support / Admin
  const admins = await User.find({ role: { $in: ['ADMIN', 'SUPER_ADMIN'] }, isBanned: { $ne: true } })
    .select('fullName email phone avatar role')
    .limit(3)
    .lean();
  admins.forEach((a) => addContact(a, { roleLabel: 'Administrateur', subtitle: 'Support & Administration' }));

  // 2. Vendeurs approuvés
  const vendors = await Vendor.find({ status: 'APPROVED' })
    .populate('user', 'fullName email phone avatar role')
    .limit(30)
    .lean();
  vendors.forEach((v) => {
    if (v.user) {
      addContact(v.user, {
        displayName: v.shopName || v.user.fullName,
        roleLabel: 'Vendeur',
        subtitle: `${v.user.fullName} • ${v.originCountry || 'Cameroun'}`,
        avatar: v.logo || v.user.avatar,
        phone: v.phone || v.user.phone
      });
    }
  });

  // 3. Transitaires actifs
  const forwarders = await Forwarder.find({ status: { $in: ['APPROVED', 'ACTIVE'] } })
    .populate('user', 'fullName email phone avatar role')
    .limit(20)
    .lean();
  forwarders.forEach((f) => {
    if (f.user) {
      addContact(f.user, {
        displayName: f.companyName || f.user.fullName,
        roleLabel: 'Transitaire',
        subtitle: `${f.user.fullName} • Logistique internationale`,
        avatar: f.logo || f.user.avatar,
        phone: f.phone || f.user.phone
      });
    }
  });

  // 4. Livreurs approuvés
  const drivers = await User.find({ role: 'DELIVERY_AGENT', isBanned: { $ne: true } })
    .select('fullName email phone avatar role deliveryProfile.city')
    .limit(20)
    .lean();
  drivers.forEach((d) => {
    addContact(d, {
      roleLabel: 'Livreur',
      subtitle: d.deliveryProfile?.city ? `Livreur • ${d.deliveryProfile.city}` : 'Livreur local'
    });
  });

  // 5. Clients / utilisateurs liés aux commandes (utile pour vendeurs, livreurs, transitaires, admin)
  if (req.user.role !== 'USER') {
    const recentOrders = await Order.find({})
      .populate('user', 'fullName email phone avatar role')
      .sort({ createdAt: -1 })
      .limit(25)
      .lean();
    recentOrders.forEach((o) => {
      if (o.user) {
        addContact(o.user, {
          roleLabel: 'Acheteur',
          subtitle: `Commande #${o.orderNumber || String(o._id).slice(-6)}`
        });
      }
    });
  }

  res.json(Array.from(contactsMap.values()));
});

// @desc    Get messages for a conversation (filters out messages deleted for the requesting user)
// @route   GET /api/chat/conversations/:id/messages
// @access  Private
const getMessages = asyncHandler(async (req, res) => {
  const { page = 1, limit = 80 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const conversation = await Conversation.findById(req.params.id);
  if (!conversation) {
    res.status(404);
    throw new Error('Conversation non trouvée');
  }

  // Vérifier que l'utilisateur fait partie de la conversation
  const isParticipant = conversation.participants.some(
    (p) => p.toString() === req.user._id.toString()
  );
  const isAdmin = req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN';

  if (!isParticipant && !isAdmin) {
    res.status(403);
    throw new Error('Accès non autorisé à cette conversation');
  }

  const msgFilter = {
    conversation: req.params.id,
    isDeleted: false,
    deletedFor: { $ne: req.user._id }
  };

  const messages = await Message.find(msgFilter)
    .populate('sender', 'fullName avatar role')
    .populate('productRef', 'name images price slug')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit))
    .lean();

  const total = await Message.countDocuments(msgFilter);

  // Marquer les messages comme lus
  await Message.updateMany(
    {
      conversation: req.params.id,
      sender: { $ne: req.user._id },
      readBy: { $ne: req.user._id }
    },
    { $addToSet: { readBy: req.user._id } }
  );

  // Réinitialiser le compteur de non-lus
  if (conversation.unreadCount && typeof conversation.unreadCount.set === 'function') {
    conversation.unreadCount.set(req.user._id.toString(), 0);
    await conversation.save();
  }

  res.json({
    messages: messages.reverse().map((m) => ({ ...m, id: m._id })),
    page: parseInt(page),
    pages: Math.ceil(total / parseInt(limit)),
    total
  });
});

// @desc    Send a message
// @route   POST /api/chat/conversations/:id/messages
// @access  Private
const sendMessage = asyncHandler(async (req, res) => {
  const { text, type, attachment, productRef, audioDuration } = req.body;

  const conversation = await Conversation.findById(req.params.id);
  if (!conversation) {
    res.status(404);
    throw new Error('Conversation non trouvée');
  }

  // Vérifier participation
  const isParticipant = conversation.participants.some(
    (p) => p.toString() === req.user._id.toString()
  );
  if (!isParticipant) {
    res.status(403);
    throw new Error('Accès non autorisé');
  }

  if (conversation.status === 'BLOCKED') {
    res.status(400);
    throw new Error('Cette conversation est bloquée');
  }

  const msgType = type || 'text';
  // Normaliser attachment pour accepter aussi bien une URL string qu'un objet { url, type }
  let normalizedAttachment = null;
  if (attachment) {
    if (typeof attachment === 'string') {
      normalizedAttachment = { url: attachment, type: msgType };
    } else if (typeof attachment === 'object' && attachment.url) {
      normalizedAttachment = { url: String(attachment.url), type: String(attachment.type || msgType) };
    }
  }

  const message = await Message.create({
    conversation: conversation._id,
    sender: req.user._id,
    text: text || '',
    type: msgType,
    audioDuration: Number(audioDuration) || 0,
    attachment: normalizedAttachment,
    productRef: productRef || null,
    readBy: [req.user._id]
  });

  const previewText =
    text ||
    (msgType === 'audio' ? '🎤 Message vocal' :
      msgType === 'image' ? '📷 Image' :
      msgType === 'video' ? '🎥 Vidéo' :
      msgType === 'call_log' ? '📞 Appel' : '📎 Fichier');

  // Mettre à jour la conversation
  conversation.lastMessage = {
    text: previewText,
    sender: req.user._id,
    createdAt: new Date()
  };

  // Incrémenter le compteur de non-lus pour les autres participants
  if (!conversation.unreadCount || typeof conversation.unreadCount.get !== 'function') {
    conversation.unreadCount = new Map();
  }
  conversation.participants.forEach((p) => {
    const pid = p.toString();
    if (pid !== req.user._id.toString()) {
      const currentCount = conversation.unreadCount.get(pid) || 0;
      conversation.unreadCount.set(pid, currentCount + 1);
    }
  });

  await conversation.save();

  const populated = await Message.findById(message._id)
    .populate('sender', 'fullName avatar role')
    .populate('productRef', 'name images price slug')
    .lean();

  const emitPayload = {
    ...populated,
    id: populated._id,
    conversationId: conversation._id.toString()
  };

  // Émettre via Socket.io + Notification persistante
  const io = req.app.get('io');
  if (io) {
    io.to(`chat_${conversation._id}`).emit('newMessage', emitPayload);
  }
  for (const p of conversation.participants) {
    if (p.toString() !== req.user._id.toString()) {
      await createNotification(
        'CHAT',
        `Nouveau message de ${req.user.fullName}${conversation.orderNumber ? ` (#${conversation.orderNumber})` : ''}`,
        previewText.slice(0, 120),
        conversation.order || null,
        p
      ).catch(() => {});
      if (io) {
        io.to(`user_${p}`).emit('newMessage', emitPayload);
      }
    }
  }

  res.status(201).json(emitPayload);
});

// @desc    Delete message ONLY FOR ME ("Supprimer uniquement pour moi")
// @route   DELETE /api/chat/messages/:id
// @access  Private
const deleteOwnMessage = asyncHandler(async (req, res) => {
  const message = await Message.findById(req.params.id);
  if (!message) {
    res.status(404);
    throw new Error('Message introuvable');
  }

  const conversation = await Conversation.findById(message.conversation).select('participants').lean();
  const isParticipant = conversation?.participants?.some((p) => p.toString() === req.user._id.toString());
  const isSender = message.sender.toString() === req.user._id.toString();

  if (!isParticipant && !isSender) {
    res.status(403);
    throw new Error('Accès non autorisé à ce message');
  }

  // Suppression strictement locale à l'utilisateur courant (l'autre interlocuteur conserve son historique intact)
  await Message.findByIdAndUpdate(message._id, {
    $addToSet: { deletedFor: req.user._id }
  });

  res.json({
    success: true,
    deletedForMeOnly: true,
    messageId: message._id,
    message: 'Message supprimé uniquement pour vous'
  });
});

// @desc    Send WebRTC call signal (REST + Socket.IO relay for 100% reliable audio/video calls)
// @route   POST /api/chat/call-signal
// @access  Private
const sendCallSignal = asyncHandler(async (req, res) => {
  const { toUserId, event, payload = {} } = req.body;
  const allowedEvents = ['call:offer', 'call:answer', 'call:ice-candidate', 'call:reject', 'call:end'];
  if (!toUserId || !allowedEvents.includes(event)) {
    res.status(400);
    throw new Error('Destinataire et événement de signalisation valide requis');
  }

  const enrichedPayload = {
    ...payload,
    fromUserId: req.user._id.toString(),
    fromName: payload.fromName || req.user.fullName || 'Utilisateur'
  };

  // 1. Stocker dans la file HTTP de secours
  pushCallSignal(toUserId, event, enrichedPayload);

  // 2. Relayer immédiatement via Socket.IO si connecté
  const io = req.app.get('io');
  if (io) {
    io.to(`user_${toUserId}`).emit(event, enrichedPayload);
  }

  res.json({ success: true });
});

// @desc    Poll pending WebRTC call signals for current user (fallback when WebSocket unavailable)
// @route   GET /api/chat/call-signal/poll
// @access  Private
const pollCallSignals = asyncHandler(async (req, res) => {
  const key = req.user._id.toString();
  const now = Date.now();
  const items = (callSignalQueues.get(key) || []).filter((item) => now - item.createdAt < SIGNAL_TTL_MS);
  callSignalQueues.set(key, []);
  res.json({ signals: items });
});

// @desc    Get unread count
// @route   GET /api/chat/unread
// @access  Private
const getUnreadCount = asyncHandler(async (req, res) => {
  const conversations = await Conversation.find({
    participants: req.user._id,
    status: 'ACTIVE'
  });

  let totalUnread = 0;
  conversations.forEach((conv) => {
    if (conv.unreadCount && typeof conv.unreadCount.get === 'function') {
      totalUnread += conv.unreadCount.get(req.user._id.toString()) || 0;
    }
  });

  res.json({ unreadCount: totalUnread });
});

// ===== ADMIN ENDPOINTS =====

// @desc    Get all conversations (admin moderation)
// @route   GET /api/chat/admin/conversations
// @access  Private/Admin
const getAllConversationsAdmin = asyncHandler(async (req, res) => {
  const { flagged, page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  let query = {};
  if (flagged === 'true') query.isFlagged = true;

  const conversations = await Conversation.find(query)
    .populate('participants', 'fullName email role')
    .populate('vendor', 'shopName slug')
    .sort({ updatedAt: -1 })
    .skip(skip)
    .limit(parseInt(limit))
    .lean();

  const total = await Conversation.countDocuments(query);

  res.json({
    conversations: conversations.map((c) => ({ ...c, id: c._id })),
    page: parseInt(page),
    pages: Math.ceil(total / parseInt(limit)),
    total
  });
});

// @desc    Block/unblock a conversation (admin)
// @route   PUT /api/chat/admin/conversations/:id/block
// @access  Private/Admin
const toggleBlockConversation = asyncHandler(async (req, res) => {
  const conversation = await Conversation.findById(req.params.id);
  if (!conversation) {
    res.status(404);
    throw new Error('Conversation non trouvée');
  }

  conversation.status = conversation.status === 'BLOCKED' ? 'ACTIVE' : 'BLOCKED';
  if (req.body.reason) {
    conversation.isFlagged = true;
    conversation.flagReason = req.body.reason;
  }
  await conversation.save();

  res.json({ ...conversation.toObject(), id: conversation._id });
});

// @desc    Delete a message (admin moderation)
// @route   DELETE /api/chat/admin/messages/:id
// @access  Private/Admin
const deleteMessage = asyncHandler(async (req, res) => {
  const message = await Message.findById(req.params.id);
  if (!message) {
    res.status(404);
    throw new Error('Message non trouvé');
  }

  message.isDeleted = true;
  message.deletedBy = req.user._id;
  message.text = '[Message supprimé par un administrateur]';
  await message.save();

  res.json({ message: 'Message supprimé' });
});

module.exports = {
  getOrCreateConversation,
  getMyConversations,
  getChatContacts,
  getMessages,
  sendMessage,
  deleteOwnMessage,
  sendCallSignal,
  pollCallSignals,
  getUnreadCount,
  getAllConversationsAdmin,
  toggleBlockConversation,
  deleteMessage
};
