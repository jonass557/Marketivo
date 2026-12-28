const nodemailer = require('nodemailer');

// Configuration email (SMTP générique ou Gmail avec fallback non-bloquant si non configuré)
const isEmailConfigured = Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS);
const transporter = isEmailConfigured
  ? nodemailer.createTransport(
      process.env.EMAIL_HOST
        ? {
            host: process.env.EMAIL_HOST,
            port: Number(process.env.EMAIL_PORT) || 587,
            secure: Number(process.env.EMAIL_PORT) === 465,
            auth: {
              user: process.env.EMAIL_USER,
              pass: process.env.EMAIL_PASS
            }
          }
        : {
            service: 'gmail',
            auth: {
              user: process.env.EMAIL_USER,
              pass: process.env.EMAIL_PASS
            }
          }
    )
  : null;

const sendGenericEmailNotification = async ({ to, subject, title, htmlBody, textBody }) => {
  if (!to || !String(to).includes('@')) {
    return { success: false, skipped: true, reason: 'Email destinataire manquant' };
  }
  const safeHtml = htmlBody || `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #f97316, #ea580c); padding: 20px; color: white;">
        <h2 style="margin: 0;">${title || subject}</h2>
      </div>
      <div style="padding: 20px; color: #1f2937; line-height: 1.6;">
        ${(textBody || '').replace(/\n/g, '<br/>')}
      </div>
      <div style="background: #f9fafb; padding: 12px 20px; color: #6b7280; font-size: 12px;">
        Marketivo Marketplace Internationale
      </div>
    </div>
  `;

  if (!transporter) {
    console.log(`[EMAIL LOG - SMTP non configuré] À: ${to} | Sujet: ${subject}`);
    return { success: true, simulated: true };
  }

  try {
    await transporter.sendMail({
      from: `"Marketivo" <${process.env.EMAIL_USER}>`,
      to,
      subject,
      text: textBody || title || subject,
      html: safeHtml
    });
    return { success: true };
  } catch (error) {
    console.error('❌ Erreur envoi email:', error.message);
    return { success: false, error: error.message };
  }
};

// Formater le prix en XAF
const formatPrice = (price) => {
  return new Intl.NumberFormat('fr-CM', { style: 'decimal' }).format(price) + ' XAF';
};

// Générer le contenu de la notification
const generateOrderContent = (order, customer, items) => {
  const itemsList = items.map(item => 
    `• ${item.name} x${item.quantity} - ${formatPrice(item.price * item.quantity)}`
  ).join('\n');

  const content = {
    subject: `🛒 Nouvelle commande #${order.id} sur MyShop`,
    text: `
═══════════════════════════════════
🛒 NOUVELLE COMMANDE #${order.id}
═══════════════════════════════════

📅 Date: ${new Date(order.createdAt).toLocaleString('fr-FR')}

👤 INFORMATIONS CLIENT
───────────────────────────────────
Nom: ${customer.fullName}
Email: ${customer.email}
Téléphone: ${customer.phone || 'Non renseigné'}
Adresse: ${order.shippingAddress || 'Non renseignée'}

📦 PRODUITS COMMANDÉS
───────────────────────────────────
${itemsList}

💰 RÉCAPITULATIF
───────────────────────────────────
Sous-total: ${formatPrice(order.subtotal || order.total)}
Livraison: ${formatPrice(order.shippingCost || 0)}
TOTAL: ${formatPrice(order.total)}

💳 Mode de paiement: ${order.paymentMethod || 'Paiement à la livraison'}

═══════════════════════════════════
    `,
    html: `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <div style="background: linear-gradient(135deg, #f97316, #ea580c); padding: 20px; text-align: center;">
        <h1 style="color: white; margin: 0;">🛒 Nouvelle Commande</h1>
        <p style="color: white; margin: 10px 0 0;">Commande #${order.id}</p>
      </div>
      
      <div style="padding: 20px; background: #f9fafb;">
        <div style="background: white; border-radius: 8px; padding: 20px; margin-bottom: 15px;">
          <h2 style="color: #1f2937; border-bottom: 2px solid #f97316; padding-bottom: 10px;">👤 Informations Client</h2>
          <table style="width: 100%;">
            <tr><td style="padding: 8px 0; color: #6b7280;">Nom:</td><td style="padding: 8px 0; font-weight: bold;">${customer.fullName}</td></tr>
            <tr><td style="padding: 8px 0; color: #6b7280;">Email:</td><td style="padding: 8px 0;">${customer.email}</td></tr>
            <tr><td style="padding: 8px 0; color: #6b7280;">Téléphone:</td><td style="padding: 8px 0;">${customer.phone || 'Non renseigné'}</td></tr>
            <tr><td style="padding: 8px 0; color: #6b7280;">Adresse:</td><td style="padding: 8px 0;">${order.shippingAddress || 'Non renseignée'}</td></tr>
          </table>
        </div>
        
        <div style="background: white; border-radius: 8px; padding: 20px; margin-bottom: 15px;">
          <h2 style="color: #1f2937; border-bottom: 2px solid #f97316; padding-bottom: 10px;">📦 Produits Commandés</h2>
          <table style="width: 100%; border-collapse: collapse;">
            <thead>
              <tr style="background: #f3f4f6;">
                <th style="padding: 10px; text-align: left;">Produit</th>
                <th style="padding: 10px; text-align: center;">Qté</th>
                <th style="padding: 10px; text-align: right;">Prix</th>
              </tr>
            </thead>
            <tbody>
              ${items.map(item => `
                <tr style="border-bottom: 1px solid #e5e7eb;">
                  <td style="padding: 10px;">${item.name}</td>
                  <td style="padding: 10px; text-align: center;">${item.quantity}</td>
                  <td style="padding: 10px; text-align: right;">${formatPrice(item.price * item.quantity)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        
        <div style="background: #f97316; border-radius: 8px; padding: 20px; color: white;">
          <h2 style="margin: 0 0 15px;">💰 Total: ${formatPrice(order.total)}</h2>
          <p style="margin: 0;">Mode de paiement: ${order.paymentMethod || 'Paiement à la livraison'}</p>
        </div>
      </div>
      
      <div style="text-align: center; padding: 20px; color: #6b7280; font-size: 12px;">
        <p>© ${new Date().getFullYear()} MyShop - Tous droits réservés</p>
      </div>
    </div>
    `
  };

  return content;
};

// Envoyer notification par Email
const sendEmailNotification = async (adminEmail, order, customer, items) => {
  try {
    const content = generateOrderContent(order, customer, items);
    return await sendGenericEmailNotification({
      to: adminEmail,
      subject: content.subject,
      title: content.subject,
      htmlBody: content.html,
      textBody: content.text
    });
  } catch (error) {
    console.error('❌ Erreur email:', error.message);
    return { success: false, method: 'email', error: error.message };
  }
};

// Générer le lien WhatsApp pour notification admin
const generateWhatsAppLink = (adminPhone, order, customer, items) => {
  const itemsList = items.map(item => 
    `• ${item.name} x${item.quantity} - ${formatPrice(item.price * item.quantity)}`
  ).join('\n');

  const message = `🛒 *NOUVELLE COMMANDE #${order.id}*

📅 ${new Date(order.createdAt).toLocaleString('fr-FR')}

👤 *CLIENT*
Nom: ${customer.fullName}
Email: ${customer.email}
Tél: ${customer.phone || 'Non renseigné'}
Adresse: ${order.shippingAddress || 'Non renseignée'}

📦 *PRODUITS*
${itemsList}

💰 *TOTAL: ${formatPrice(order.total)}*
💳 ${order.paymentMethod || 'Paiement à la livraison'}`;

  // Nettoyer le numéro de téléphone (enlever les espaces, +, etc.)
  const cleanPhone = adminPhone.replace(/[\s+\-()]/g, '');
  
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
};

// Envoyer toutes les notifications
const sendOrderNotifications = async (order, customer, items, adminConfig) => {
  const results = [];

  // Envoyer par email
  if (adminConfig.email) {
    const emailResult = await sendEmailNotification(adminConfig.email, order, customer, items);
    results.push(emailResult);
  }

  // Générer le lien WhatsApp (l'envoi automatique n'est pas possible sans API Business)
  if (adminConfig.whatsapp) {
    const whatsappLink = generateWhatsAppLink(adminConfig.whatsapp, order, customer, items);
    results.push({ 
      success: true, 
      method: 'whatsapp', 
      link: whatsappLink,
      note: 'Lien WhatsApp généré - Cliquez pour envoyer'
    });
  }

  return results;
};

// Notification email transactionnelle générique (crédit, retrait, abonnement, transit, carte virtuelle, remboursement)
const sendTransactionEmailNotification = async ({
  to,
  recipientName = 'Utilisateur',
  roleLabel = '',
  txType = 'TRANSACTION',
  direction = 'CREDIT',
  amount = 0,
  feeAmount = 0,
  netAmount = null,
  balanceAfter = null,
  reference = '',
  description = '',
  currency = 'XAF'
}) => {
  if (!to || !String(to).includes('@')) {
    return { success: false, skipped: true, reason: 'Email destinataire manquant' };
  }
  const fmt = (val) => `${new Intl.NumberFormat('fr-CM', { style: 'decimal' }).format(Math.round(Number(val) || 0))} ${currency}`;
  const isCredit = String(direction).toUpperCase() === 'CREDIT';
  const netVal = netAmount !== null && netAmount !== undefined ? netAmount : Math.max(0, (Number(amount) || 0) - (Number(feeAmount) || 0));
  const badgeColor = isCredit ? '#10b981' : '#f97316';
  const sign = isCredit ? '+' : '-';

  const typeLabels = {
    SALE_DIGITAL: 'Vente produit digital',
    SALE_PHYSICAL: 'Vente produit physique',
    TRANSIT_EARNING: 'Frais de transit reçus',
    DELIVERY_EARNING: 'Rémunération livraison locale',
    WITHDRAWAL_REQUEST: 'Demande de retrait initiée',
    WITHDRAWAL_PAID: 'Retrait effectué avec succès',
    WITHDRAWAL_REJECTED: 'Demande de retrait rejetée',
    SUBSCRIPTION_REVENUE: 'Paiement d\'abonnement',
    WITHDRAWAL_FEE: 'Commission sur retrait',
    VIRTUAL_CARD_TX: 'Transaction Carte Virtuelle iKeeCard',
    REFUND: 'Remboursement',
    ORDER_PAYMENT: 'Paiement de commande confirmé'
  };
  const label = typeLabels[txType] || description || 'Notification de transaction';
  const subject = `💳 Marketivo — ${label} (${sign}${fmt(netVal)})`;

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, ${badgeColor}, #1e293b); padding: 20px; color: white;">
        <h2 style="margin: 0; font-size: 18px;">💳 ${label}</h2>
        <p style="margin: 6px 0 0; opacity: 0.9; font-size: 13px;">Bonjour ${recipientName}${roleLabel ? ` (${roleLabel})` : ''}</p>
      </div>
      <div style="padding: 20px; color: #1f2937; line-height: 1.6; background: #ffffff;">
        <p style="margin-top: 0;">${description || 'Une nouvelle opération financière vient d\'être enregistrée sur votre compte Marketivo.'}</p>
        <table style="width: 100%; border-collapse: collapse; margin: 14px 0; background: #f8fafc; border-radius: 8px; overflow: hidden;">
          <tr><td style="padding: 10px 14px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Type d'opération</td><td style="padding: 10px 14px; font-weight: bold; text-align: right; border-bottom: 1px solid #e2e8f0;">${label}</td></tr>
          <tr><td style="padding: 10px 14px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Montant brut</td><td style="padding: 10px 14px; font-weight: bold; text-align: right; border-bottom: 1px solid #e2e8f0;">${fmt(amount)}</td></tr>
          ${Number(feeAmount) > 0 ? `<tr><td style="padding: 10px 14px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Frais appliqués</td><td style="padding: 10px 14px; font-weight: bold; color: #dc2626; text-align: right; border-bottom: 1px solid #e2e8f0;">-${fmt(feeAmount)}</td></tr>` : ''}
          <tr><td style="padding: 10px 14px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Montant net</td><td style="padding: 10px 14px; font-weight: bold; color: ${badgeColor}; font-size: 16px; text-align: right; border-bottom: 1px solid #e2e8f0;">${sign}${fmt(netVal)}</td></tr>
          ${balanceAfter !== null && balanceAfter !== undefined ? `<tr><td style="padding: 10px 14px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Nouveau solde portefeuille</td><td style="padding: 10px 14px; font-weight: bold; text-align: right; border-bottom: 1px solid #e2e8f0;">${fmt(balanceAfter)}</td></tr>` : ''}
          ${reference ? `<tr><td style="padding: 10px 14px; color: #64748b;">Référence</td><td style="padding: 10px 14px; font-family: monospace; text-align: right;">${reference}</td></tr>` : ''}
        </table>
        <p style="font-size: 12px; color: #64748b; margin-bottom: 0;">Date : ${new Date().toLocaleString('fr-FR')}</p>
      </div>
      <div style="background: #f9fafb; padding: 12px 20px; color: #6b7280; font-size: 12px; text-align: center;">
        Marketivo Marketplace Internationale — Notification automatique de transaction
      </div>
    </div>
  `;

  const textBody = `${label}\nBonjour ${recipientName},\n${description}\nMontant: ${sign}${fmt(netVal)}\nRéférence: ${reference || '-'}\nDate: ${new Date().toLocaleString('fr-FR')}`;

  return sendGenericEmailNotification({
    to,
    subject,
    title: label,
    htmlBody,
    textBody
  });
};

// Notifications email complètes après paiement d'une commande : Acheteur + Vendeur(s) + Transitaire + Admin
const sendPaymentConfirmationEmails = async ({ order, shipment = null, extraNote = '' }) => {
  if (!order) return [];
  const results = [];
  const User = require('../models/User');
  const Vendor = require('../models/Vendor');
  const Forwarder = require('../models/Forwarder');
  const ShipmentFolder = require('../models/ShipmentFolder');
  const Settings = require('../models/Settings');

  const orderNum = order.orderNumber || String(order._id).slice(-6);
  const totalAmt = Number(order.totalAmount ?? order.total ?? 0);
  const items = Array.isArray(order.items) ? order.items : [];
  const itemsText = items.map(i => `• ${i.name} x${i.quantity} (${formatPrice((i.price || 0) * (i.quantity || 1))})`).join('\n');
  const itemsRowsHtml = items.map(i => `
    <tr style="border-bottom: 1px solid #e5e7eb;">
      <td style="padding: 8px;">${i.name}${i.productType === 'DIGITAL' ? ' <em>(Digital)</em>' : ''}</td>
      <td style="padding: 8px; text-align: center;">${i.quantity}</td>
      <td style="padding: 8px; text-align: right;">${formatPrice((i.price || 0) * (i.quantity || 1))}</td>
    </tr>
  `).join('');

  let resolvedShipment = shipment;
  if (!resolvedShipment && order.isInternationalOrder) {
    resolvedShipment = await ShipmentFolder.findOne({ order: order._id })
      .populate('forwarder', 'companyName email phone user')
      .lean()
      .catch(() => null);
  }

  // 1. Email ACHETEUR
  let buyerEmail = order.customerEmail || order.guestEmail || '';
  let buyerName = order.customerName || order.guestName || 'Client';
  if (!buyerEmail && order.user) {
    const buyerUser = await User.findById(order.user).select('email fullName').lean().catch(() => null);
    if (buyerUser) {
      buyerEmail = buyerUser.email || '';
      buyerName = buyerUser.fullName || buyerName;
    }
  }
  if (buyerEmail) {
    const isDigitalOnly = order.isDigitalOnly || order.orderScope === 'DIGITAL';
    const nextStepText = isDigitalOnly
      ? 'Vos fichiers et accès digitaux sont disponibles immédiatement dans votre espace « Mes achats ».'
      : order.isInternationalOrder
        ? `Votre commande internationale est prise en charge${resolvedShipment?.folderNumber ? ` (Dossier ${resolvedShipment.folderNumber})` : ''}. Le vendeur prépare votre marchandise et votre transitaire organise l'expédition.`
        : 'Le vendeur a été notifié pour préparer votre colis.';

    results.push(await sendGenericEmailNotification({
      to: buyerEmail,
      subject: `✅ Paiement confirmé — Commande #${orderNum} (${formatPrice(totalAmt)})`,
      title: `Paiement confirmé — Commande #${orderNum}`,
      textBody: `Bonjour ${buyerName},\n\nVotre paiement de ${formatPrice(totalAmt)} pour la commande #${orderNum} a été validé.\n\nProduits :\n${itemsText}\n\n${nextStepText}${extraNote ? `\n${extraNote}` : ''}`,
      htmlBody: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
          <div style="background: linear-gradient(135deg, #10b981, #059669); padding: 20px; color: white;">
            <h2 style="margin: 0;">✅ Paiement confirmé — Commande #${orderNum}</h2>
            <p style="margin: 6px 0 0; opacity: 0.9;">Merci pour votre confiance, ${buyerName} !</p>
          </div>
          <div style="padding: 20px; color: #1f2937;">
            <p>${nextStepText}</p>
            <table style="width: 100%; border-collapse: collapse; margin: 14px 0;">
              <thead><tr style="background: #f3f4f6;"><th style="padding: 8px; text-align: left;">Produit</th><th style="padding: 8px; text-align: center;">Qté</th><th style="padding: 8px; text-align: right;">Montant</th></tr></thead>
              <tbody>${itemsRowsHtml}</tbody>
            </table>
            <p style="font-size: 16px; font-weight: bold; color: #059669;">Total payé : ${formatPrice(totalAmt)} (${order.paymentMethod || 'En ligne'})</p>
            ${extraNote ? `<p style="font-size: 13px; color: #4b5563;">${extraNote}</p>` : ''}
          </div>
          <div style="background: #f9fafb; padding: 12px 20px; color: #6b7280; font-size: 12px; text-align: center;">Marketivo Marketplace Internationale</div>
        </div>
      `
    }).catch((e) => ({ success: false, role: 'BUYER', error: e.message })));
  }

  // 2. Email VENDEUR(S)
  const itemsByVendor = {};
  for (const it of items) {
    if (!it.vendor) continue;
    const vId = String(it.vendor?._id || it.vendor);
    if (!itemsByVendor[vId]) itemsByVendor[vId] = [];
    itemsByVendor[vId].push(it);
  }
  for (const [vId, vItems] of Object.entries(itemsByVendor)) {
    try {
      const vDoc = await Vendor.findById(vId).populate('user', 'email fullName').lean();
      if (!vDoc) continue;
      const vendorEmail = vDoc.email || vDoc.user?.email;
      const vendorName = vDoc.shopName || vDoc.user?.fullName || 'Vendeur';
      const vTotal = vItems.reduce((sum, i) => sum + ((Number(i.price) || 0) * (Number(i.quantity) || 1)), 0);
      const vItemsText = vItems.map(i => `• ${i.name} x${i.quantity} — ${formatPrice((i.price || 0) * (i.quantity || 1))}`).join('\n');
      const vAction = order.isDigitalOnly
        ? 'Livraison digitale automatique effectuée. 100 % du montant de la vente est crédité dans votre portefeuille vendeur.'
        : order.isInternationalOrder
          ? 'Commande INTERNATIONALE payée : veuillez préparer et emballer la marchandise puis cliquer sur « Marchandise prête pour expédition » dans votre dashboard vendeur afin que le transitaire prenne le relais.'
          : 'Commande LOCALE payée : veuillez préparer la marchandise dans votre dashboard vendeur pour la remise au livreur.';

      if (vendorEmail) {
        results.push(await sendGenericEmailNotification({
          to: vendorEmail,
          subject: `💰 Paiement reçu — Commande #${orderNum} (${formatPrice(vTotal)})`,
          title: `Nouveau paiement reçu — Commande #${orderNum}`,
          textBody: `Bonjour ${vendorName},\n\nLe client ${buyerName} vient de payer sa commande #${orderNum}.\n\nArticles concernés :\n${vItemsText}\n\nMontant crédité (0 % commission sur achat) : ${formatPrice(vTotal)}\nPays de destination : ${order.shippingCountry || order.destinationCountry || 'Cameroun'}\n\nAction attendue : ${vAction}`,
          htmlBody: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
              <div style="background: linear-gradient(135deg, #f97316, #ea580c); padding: 20px; color: white;">
                <h2 style="margin: 0;">💰 Paiement reçu — Commande #${orderNum}</h2>
                <p style="margin: 6px 0 0; opacity: 0.9;">Boutique : ${vendorName}</p>
              </div>
              <div style="padding: 20px; color: #1f2937;">
                <p>Le client <strong>${buyerName}</strong> vient de régler sa commande.</p>
                <p style="background: #ecfdf5; border: 1px solid #a7f3d0; padding: 12px; border-radius: 8px; color: #065f46; font-weight: bold;">
                  Montant crédité sur votre portefeuille : ${formatPrice(vTotal)} (0 % commission sur les achats)
                </p>
                <p><strong>Produits vendus :</strong></p>
                <pre style="background: #f8fafc; padding: 12px; border-radius: 8px; font-family: Arial, sans-serif; white-space: pre-wrap;">${vItemsText}</pre>
                <p><strong>Destination :</strong> ${order.shippingCity || ''}, ${order.shippingCountry || order.destinationCountry || 'Cameroun'}</p>
                <p><strong>Prochaine étape :</strong> ${vAction}</p>
              </div>
              <div style="background: #f9fafb; padding: 12px 20px; color: #6b7280; font-size: 12px; text-align: center;">Marketivo Marketplace — Espace Vendeur</div>
            </div>
          `
        }).catch((e) => ({ success: false, role: 'VENDOR', error: e.message })));
      }
    } catch (_) {}
  }

  // 3. Email TRANSITAIRE (si commande internationale / dossier d'expédition)
  const forwarderId = order.forwarder?._id || order.forwarder || resolvedShipment?.forwarder?._id || resolvedShipment?.forwarder;
  if (forwarderId) {
    try {
      const fDoc = await Forwarder.findById(forwarderId).populate('user', 'email fullName').lean();
      if (fDoc) {
        const fwdEmail = fDoc.email || fDoc.user?.email;
        const transitFee = Number(
          order.internationalBreakdown?.forwarderFeeNet ||
          order.internationalBreakdown?.internationalShippingFee ||
          order.shippingCost ||
          resolvedShipment?.quote?.finalAmount ||
          resolvedShipment?.quote?.initialEstimate ||
          0
        );
        if (fwdEmail) {
          results.push(await sendGenericEmailNotification({
            to: fwdEmail,
            subject: `✈️ Commande internationale payée — ${resolvedShipment?.folderNumber || `#${orderNum}`} (${formatPrice(transitFee)})`,
            title: `Nouveau dossier payé — ${resolvedShipment?.folderNumber || `#${orderNum}`}`,
            textBody: `Bonjour ${fDoc.companyName},\n\nLe client ${buyerName} a effectué le paiement de la commande internationale #${orderNum}.\nDossier d'expédition : ${resolvedShipment?.folderNumber || 'En cours'}\nTrajet : ${order.originCountry || 'Étranger'} → ${order.destinationCountry || order.shippingCountry || 'Cameroun'}\nFrais de transit crédités dans votre portefeuille : ${formatPrice(transitFee)}\n\nProduits :\n${itemsText}\n\nConnectez-vous à votre Dashboard Transitaire pour suivre la préparation vendeur et planifier la récupération du colis.`,
            htmlBody: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
                <div style="background: linear-gradient(135deg, #2563eb, #4f46e5); padding: 20px; color: white;">
                  <h2 style="margin: 0;">✈️ Paiement confirmé — Dossier ${resolvedShipment?.folderNumber || `#${orderNum}`}</h2>
                  <p style="margin: 6px 0 0; opacity: 0.9;">Transitaire : ${fDoc.companyName}</p>
                </div>
                <div style="padding: 20px; color: #1f2937;">
                  <p>La commande internationale <strong>#${orderNum}</strong> de <strong>${buyerName}</strong> vient d'être réglée.</p>
                  <p style="background: #eff6ff; border: 1px solid #bfdbfe; padding: 12px; border-radius: 8px; color: #1e40af; font-weight: bold;">
                    Frais de transit crédités : ${formatPrice(transitFee)} (0 % commission sur achat)
                  </p>
                  <p><strong>Trajet :</strong> ${order.originCountry || 'Étranger'} ➔ ${order.destinationCountry || order.shippingCountry || 'Cameroun'}</p>
                  <p><strong>Contact acheteur :</strong> ${buyerName} — ${order.customerPhone || order.guestPhone || ''}</p>
                  <p><strong>Marchandise :</strong></p>
                  <pre style="background: #f8fafc; padding: 12px; border-radius: 8px; font-family: Arial, sans-serif; white-space: pre-wrap;">${itemsText}</pre>
                  <p>Connectez-vous à votre <strong>Dashboard Transitaire</strong> pour coordonner la récupération chez le vendeur et le suivi jusqu'à la livraison finale.</p>
                </div>
                <div style="background: #f9fafb; padding: 12px 20px; color: #6b7280; font-size: 12px; text-align: center;">Marketivo Marketplace — Espace Transitaire</div>
              </div>
            `
          }).catch((e) => ({ success: false, role: 'FORWARDER', error: e.message })));
        }
      }
    } catch (_) {}
  }

  // 4. Email ADMIN (suivi transactionnel)
  try {
    const settings = await Settings.findById('main').select('adminEmail').lean();
    const adminEmail = settings?.adminEmail || process.env.EMAIL_USER;
    if (adminEmail && adminEmail !== buyerEmail) {
      results.push(await sendTransactionEmailNotification({
        to: adminEmail,
        recipientName: 'Administrateur',
        roleLabel: 'Admin',
        txType: 'ORDER_PAYMENT',
        direction: 'CREDIT',
        amount: totalAmt,
        feeAmount: 0,
        netAmount: totalAmt,
        reference: orderNum,
        description: `Commande #${orderNum} payée par ${buyerName} (${order.paymentMethod || 'En ligne'}).`
      }).catch(() => ({ success: false, role: 'ADMIN' })));
    }
  } catch (_) {}

  return results;
};

module.exports = {
  sendEmailNotification,
  sendGenericEmailNotification,
  sendTransactionEmailNotification,
  sendPaymentConfirmationEmails,
  generateWhatsAppLink,
  sendOrderNotifications,
  generateOrderContent
};
