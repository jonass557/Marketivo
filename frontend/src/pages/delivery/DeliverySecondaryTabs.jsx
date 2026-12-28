import React, { useState, useEffect } from 'react';
import {
  Wallet, Send, CheckCircle, AlertTriangle, MessageCircle, Bell, Star, User,
  Settings as SettingsIcon, Camera, ShieldCheck, Phone, Image as ImageIcon, Lock,
  MapPin, Award, Clock, FileText, RefreshCw
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';

const DeliverySecondaryTabs = ({
  section,
  dashboard,
  formatPrice,
  token,
  toast,
  onReload,
  uploadFile,
  activeChatConv,
  setActiveChatConv
}) => {
  const k = dashboard?.kpis || {};
  const perf = dashboard?.performance || {};
  const remun = dashboard?.remunerationConfig || {};
  const transactions = dashboard?.transactions || [];
  const remittanceHistory = dashboard?.remittanceHistory || [];
  const payoutHistory = dashboard?.payoutHistory || [];
  const ratingsHistory = dashboard?.ratingsHistory || [];
  const notifications = dashboard?.notifications || [];
  const driverUser = dashboard?.driverUser || {};
  const dp = dashboard?.driverProfile || {};
  const cfg = { headers: { Authorization: `Bearer ${token}` } };

  // Portefeuille & Retrait Livreur
  const [driverWalletData, setDriverWalletData] = useState({ wallet: { balance: 0, totalEarned: 0, totalWithdrawn: 0 }, withdrawals: [], approvalStatus: dp.approvalStatus || 'PENDING' });
  const [withdrawForm, setWithdrawForm] = useState({ amount: '', operator: 'MTN', phoneNumber: driverUser.phone || dp.payoutAccount?.accountNumber || '', notes: '' });
  const [withdrawFeePreview, setWithdrawFeePreview] = useState(null);
  const [withdrawing, setWithdrawing] = useState(false);

  const loadDriverWallet = async () => {
    if (!token) return;
    try {
      const { data } = await axios.get(`${API_URL}/api/wallet/driver`, cfg);
      setDriverWalletData(data || {});
    } catch (_) {}
  };

  useEffect(() => {
    if (section === 'earnings') {
      loadDriverWallet();
    }
  }, [section]);

  useEffect(() => {
    const amt = Number(withdrawForm.amount || 0);
    if (!token || amt < 500) {
      setWithdrawFeePreview(null);
      return;
    }
    const timer = setTimeout(() => {
      axios.post(`${API_URL}/api/wallet/fee-preview`, {
        amount: amt,
        operator: withdrawForm.operator,
        targetRole: 'DELIVERY_AGENT'
      }, cfg).then(({ data }) => setWithdrawFeePreview(data)).catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [withdrawForm.amount, withdrawForm.operator, token]);

  const handleRequestDriverWithdrawal = async (e) => {
    e.preventDefault();
    try {
      setWithdrawing(true);
      await axios.post(`${API_URL}/api/wallet/driver/withdraw`, withdrawForm, cfg);
      toast.success('Demande de retrait livreur enregistrée !');
      setWithdrawForm((p) => ({ ...p, amount: '', notes: '' }));
      await loadDriverWallet();
      onReload();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la demande de retrait');
    } finally {
      setWithdrawing(false);
    }
  };

  // Reversements state
  const [remitSelectedIds, setRemitSelectedIds] = useState([]);
  const [remitRef, setRemitRef] = useState('');
  const [remitProofUrl, setRemitProofUrl] = useState('');

  // Messagerie intégrée state
  const [conversations, setConversations] = useState([]);
  const [convMessages, setConvMessages] = useState([]);
  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Profil & Paramètres state
  const [profileForm, setProfileForm] = useState({
    fullName: driverUser.fullName || '',
    phone: driverUser.phone || '',
    address: driverUser.address || '',
    avatar: driverUser.avatar || '',
    availabilityStatus: dp.availabilityStatus || 'AVAILABLE',
    city: dp.city || 'Douala',
    quarter: dp.quarter || '',
    coverageZones: (dp.coverageZones || []).join(', '),
    vehicleType: dp.vehicleType || 'MOTO',
    vehiclePlateNumber: dp.vehiclePlateNumber || '',
    availabilitySchedule: dp.availabilitySchedule || '',
    idDocumentNumber: dp.idDocumentNumber || '',
    idDocumentUrl: dp.idDocumentUrl || '',
    driverLicenseUrl: dp.driverLicenseUrl || '',
    vehicleDocsUrl: dp.vehicleDocsUrl || '',
    vehiclePhotoUrl: dp.vehiclePhotoUrl || '',
    payoutChannel: dp.payoutAccount?.channel || 'MTN_MOMO',
    payoutAccountNumber: dp.payoutAccount?.accountNumber || '',
    payoutAccountName: dp.payoutAccount?.accountName || '',
    notifDashboard: dp.notificationPrefs?.dashboard !== false,
    notifEmail: dp.notificationPrefs?.email !== false,
    notifSms: Boolean(dp.notificationPrefs?.sms),
    notifPush: dp.notificationPrefs?.push !== false,
    geolocationEnabled: Boolean(dp.geolocationEnabled),
    currentPassword: '',
    newPassword: ''
  });

  useEffect(() => {
    if (driverUser?._id) {
      setProfileForm((prev) => ({
        ...prev,
        fullName: driverUser.fullName || '',
        phone: driverUser.phone || '',
        address: driverUser.address || '',
        avatar: driverUser.avatar || '',
        availabilityStatus: dp.availabilityStatus || 'AVAILABLE',
        city: dp.city || 'Douala',
        quarter: dp.quarter || '',
        coverageZones: (dp.coverageZones || []).join(', '),
        vehicleType: dp.vehicleType || 'MOTO',
        vehiclePlateNumber: dp.vehiclePlateNumber || '',
        availabilitySchedule: dp.availabilitySchedule || '',
        idDocumentNumber: dp.idDocumentNumber || '',
        idDocumentUrl: dp.idDocumentUrl || '',
        driverLicenseUrl: dp.driverLicenseUrl || '',
        vehicleDocsUrl: dp.vehicleDocsUrl || '',
        vehiclePhotoUrl: dp.vehiclePhotoUrl || '',
        payoutChannel: dp.payoutAccount?.channel || 'MTN_MOMO',
        payoutAccountNumber: dp.payoutAccount?.accountNumber || '',
        payoutAccountName: dp.payoutAccount?.accountName || '',
        notifDashboard: dp.notificationPrefs?.dashboard !== false,
        notifEmail: dp.notificationPrefs?.email !== false,
        notifSms: Boolean(dp.notificationPrefs?.sms),
        notifPush: dp.notificationPrefs?.push !== false,
        geolocationEnabled: Boolean(dp.geolocationEnabled)
      }));
    }
  }, [driverUser?._id, dp.availabilityStatus]);

  const loadConversations = async () => {
    if (!token) return;
    try {
      const { data } = await axios.get(`${API_URL}/api/chat/conversations`, cfg);
      setConversations(Array.isArray(data) ? data : []);
    } catch {}
  };

  const loadConvMessages = async (convId) => {
    if (!token || !convId) return;
    try {
      const { data } = await axios.get(`${API_URL}/api/chat/conversations/${convId}/messages`, cfg);
      setConvMessages(data?.messages || []);
    } catch {}
  };

  useEffect(() => {
    if (section === 'messages') {
      loadConversations();
    }
  }, [section]);

  useEffect(() => {
    if (activeChatConv?._id) {
      loadConvMessages(activeChatConv._id);
    }
  }, [activeChatConv?._id]);

  const handleSendChat = async (e, attachmentUrl = null) => {
    if (e) e.preventDefault();
    if (!activeChatConv?._id || sendingMsg) return;
    if (!attachmentUrl && !msgText.trim()) return;
    try {
      setSendingMsg(true);
      const { data } = await axios.post(`${API_URL}/api/chat/conversations/${activeChatConv._id}/messages`, {
        text: msgText.trim(),
        type: attachmentUrl ? 'image' : 'text',
        attachment: attachmentUrl ? { url: attachmentUrl, type: 'image' } : null
      }, cfg);
      setConvMessages((p) => [...p, data]);
      setMsgText('');
      loadConversations();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur envoi message');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleContactAdmin = async () => {
    try {
      const { data } = await axios.post(`${API_URL}/api/chat/conversations`, { recipientRole: 'ADMIN' }, cfg);
      setActiveChatConv(data);
      loadConversations();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible de joindre l\'administration');
    }
  };

  const handleDeclareRemit = async (e) => {
    e.preventDefault();
    if (remitSelectedIds.length === 0) {
      toast.error('Sélectionnez au moins un encaissement COD à reverser');
      return;
    }
    try {
      const { data } = await axios.post(`${API_URL}/api/local-cod/driver/remit`, {
        orderIds: remitSelectedIds,
        reference: remitRef,
        proofUrl: remitProofUrl
      }, cfg);
      toast.success(`Reversement de ${formatPrice(data.totalRemitted)} déclaré !`);
      setRemitSelectedIds([]);
      setRemitRef('');
      setRemitProofUrl('');
      onReload();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur déclaration reversement');
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      await axios.put(`${API_URL}/api/local-cod/driver/profile`, {
        fullName: profileForm.fullName,
        phone: profileForm.phone,
        address: profileForm.address,
        avatar: profileForm.avatar,
        availabilityStatus: profileForm.availabilityStatus,
        city: profileForm.city,
        quarter: profileForm.quarter,
        coverageZones: profileForm.coverageZones,
        vehicleType: profileForm.vehicleType,
        vehiclePlateNumber: profileForm.vehiclePlateNumber,
        availabilitySchedule: profileForm.availabilitySchedule,
        idDocumentNumber: profileForm.idDocumentNumber,
        idDocumentUrl: profileForm.idDocumentUrl,
        driverLicenseUrl: profileForm.driverLicenseUrl,
        vehicleDocsUrl: profileForm.vehicleDocsUrl,
        vehiclePhotoUrl: profileForm.vehiclePhotoUrl,
        payoutAccount: {
          channel: profileForm.payoutChannel,
          accountNumber: profileForm.payoutAccountNumber,
          accountName: profileForm.payoutAccountName
        },
        notificationPrefs: {
          dashboard: profileForm.notifDashboard,
          email: profileForm.notifEmail,
          sms: profileForm.notifSms,
          push: profileForm.notifPush
        },
        geolocationEnabled: profileForm.geolocationEnabled,
        currentPassword: profileForm.currentPassword || undefined,
        newPassword: profileForm.newPassword || undefined
      }, cfg);
      toast.success('Profil et paramètres livreur mis à jour !');
      setProfileForm((p) => ({ ...p, currentPassword: '', newPassword: '' }));
      onReload();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur sauvegarde profil');
    }
  };

  const markNotifRead = async (id) => {
    try {
      await axios.put(`${API_URL}/api/notifications/my/${id}/read`, {}, cfg);
      onReload();
    } catch {}
  };

  const markAllNotifsRead = async () => {
    try {
      await axios.put(`${API_URL}/api/notifications/my/read-all`, {}, cfg);
      toast.success('Toutes les notifications marquées comme lues');
      onReload();
    } catch {}
  };

  // SECTION 9 & 13 : ENCAISSEMENTS COD
  if (section === 'collections') {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Total COD encaissé</p><p className="text-lg font-black mt-1">{formatPrice(k.collectedTotalXaf || 0)}</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Espèces encaissées</p><p className="text-lg font-black text-amber-700 mt-1">{formatPrice(k.cashCollectedXaf || 0)}</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Mobile Money vérifiés</p><p className="text-lg font-black text-indigo-700 mt-1">{formatPrice(k.momoCollectedXaf || 0)}</p></div>
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-amber-800">Déclarés non rapprochés</p><p className="text-lg font-black text-amber-700 mt-1">{formatPrice(k.declaredPendingReconcileXaf || 0)}</p></div>
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-red-700">Reste à encaisser (actifs)</p><p className="text-lg font-black text-red-700 mt-1">{formatPrice(k.toCollectXaf || 0)}</p></div>
        </div>

        <div className="bg-white border rounded-2xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b text-slate-500">
              <tr>
                <th className="p-3 text-left">Commande</th>
                <th className="p-3 text-left">Date</th>
                <th className="p-3 text-left">Moyen</th>
                <th className="p-3 text-left">Référence</th>
                <th className="p-3 text-right">Encaissé</th>
                <th className="p-3 text-right">Net à reverser</th>
                <th className="p-3 text-left">Rapprochement</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {transactions.map((t) => (
                <tr key={t.orderId}>
                  <td className="p-3 font-mono font-bold">#{t.orderNumber}</td>
                  <td className="p-3 text-slate-500">{new Date(t.collectedAt).toLocaleDateString('fr-FR')}</td>
                  <td className="p-3 font-semibold">{t.channel} {t.ikeepayVerified ? '✓' : ''}</td>
                  <td className="p-3 font-mono text-[11px]">{t.transactionRef || '—'}</td>
                  <td className="p-3 text-right font-bold">{formatPrice(t.amount)}</td>
                  <td className="p-3 text-right font-bold text-red-700">{formatPrice(t.dueToRemit)}</td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      t.remittanceStatus === 'SETTLED' ? 'bg-emerald-100 text-emerald-700' :
                      t.remittanceStatus === 'DECLARED_REMITTED' ? 'bg-amber-100 text-amber-800' :
                      'bg-red-100 text-red-700'
                    }`}>{t.remittanceStatus}</span>
                  </td>
                </tr>
              ))}
              {transactions.length === 0 && (
                <tr><td colSpan="7" className="p-8 text-center text-slate-400">Aucun encaissement enregistré pour le moment.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // SECTION 13 : REVERSEMENTS COD (Circuit A & Circuit B)
  if (section === 'remittances') {
    const eligible = transactions.filter((t) => t.remittanceStatus === 'COLLECTED_PENDING_REMITTANCE');
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-red-700">Restant à reverser</p><p className="text-lg font-black text-red-700 mt-1">{formatPrice(k.remainingToRemitXaf || 0)}</p></div>
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-amber-800">Déclarés en attente validation</p><p className="text-lg font-black text-amber-700 mt-1">{formatPrice(k.declaredPendingReconcileXaf || 0)}</p></div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-emerald-700">Effectivement reversés (Validés)</p><p className="text-lg font-black text-emerald-700 mt-1">{formatPrice(k.remittedXaf || 0)}</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Écarts de caisse signalés</p><p className="text-lg font-black text-slate-800 mt-1">{formatPrice(k.cashDiscrepancyXaf || 0)}</p></div>
        </div>

        <form onSubmit={handleDeclareRemit} className="bg-white border rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
              <Wallet size={16} className="text-emerald-600" /> Déclarer un reversement (Circuit A Marketplace ou Circuit B Direct Vendeur)
            </h3>
            <span className="text-[11px] text-slate-500">Une somme déclarée n'est considérée reversée qu'après validation.</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input type="text" placeholder="Référence bordereau / transfert MoMo..." value={remitRef} onChange={(e) => setRemitRef(e.target.value)} className="px-3 py-2 border rounded-xl" />
            <label className="px-3 py-2 border border-dashed rounded-xl cursor-pointer font-semibold text-center bg-slate-50">
              {remitProofUrl ? '✓ Justificatif joint' : 'Joindre justificatif (reçu / capture)'}
              <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], setRemitProofUrl)} />
            </label>
            <button type="submit" disabled={remitSelectedIds.length === 0} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold flex items-center justify-center gap-1.5">
              <Send size={14} /> Déclarer ({remitSelectedIds.length} commande(s))
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="p-2 text-left">Sélection</th>
                  <th className="p-2 text-left">Commande</th>
                  <th className="p-2 text-left">Circuit</th>
                  <th className="p-2 text-right">Encaissé</th>
                  <th className="p-2 text-right">Part livreur</th>
                  <th className="p-2 text-right">Net à reverser</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {eligible.map((t) => (
                  <tr key={t.orderId}>
                    <td className="p-2">
                      <input type="checkbox" checked={remitSelectedIds.includes(t.orderId)} onChange={(e) => setRemitSelectedIds((p) => e.target.checked ? [...p, t.orderId] : p.filter((x) => x !== t.orderId))} />
                    </td>
                    <td className="p-2 font-mono font-bold">#{t.orderNumber}</td>
                    <td className="p-2">{t.circuit === 'DIRECT_TO_VENDOR' ? 'Direct Vendeur (B)' : 'Marketplace (A)'}</td>
                    <td className="p-2 text-right font-bold">{formatPrice(t.amount)}</td>
                    <td className="p-2 text-right text-emerald-700">{formatPrice(t.driverFee)}</td>
                    <td className="p-2 text-right font-bold text-red-700">{formatPrice(t.dueToRemit)}</td>
                  </tr>
                ))}
                {eligible.length === 0 && (
                  <tr><td colSpan="6" className="p-6 text-center text-slate-400">Aucune somme en attente de déclaration de reversement.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </form>

        <div className="bg-white border rounded-2xl p-5 space-y-3 text-xs">
          <h3 className="font-extrabold text-sm text-slate-900">Historique des reversements ({remittanceHistory.length})</h3>
          {remittanceHistory.map((r) => (
            <div key={r.orderId} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border">
              <div>
                <p className="font-mono font-bold">#{r.orderNumber} — Réf : {r.driverRemittanceRef || 'N/A'}</p>
                <p className="text-slate-500">Déclaré le {new Date(r.driverRemittedAt).toLocaleString('fr-FR')} • {r.circuit === 'DIRECT_TO_VENDOR' ? 'Circuit B' : 'Circuit A'}</p>
              </div>
              <div className="flex items-center gap-3">
                {r.driverRemittanceProofUrl && <a href={r.driverRemittanceProofUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline font-bold">Justificatif</a>}
                <span className="font-black text-slate-800">{formatPrice(r.dueToRemit || r.amount)}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${r.remittanceStatus === 'SETTLED' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
                  {r.remittanceStatus === 'SETTLED' ? 'Validé' : 'En attente validation'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // SECTION 12 : MES REVENUS
  if (section === 'earnings') {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Revenus du jour</p><p className="text-xl font-black text-emerald-700 mt-1">{formatPrice(k.earningsTodayXaf || 0)}</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Revenus 7 jours</p><p className="text-xl font-black text-teal-700 mt-1">{formatPrice(k.earningsWeekXaf || 0)}</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Revenus du mois</p><p className="text-xl font-black text-blue-700 mt-1">{formatPrice(k.earningsMonthXaf || 0)}</p></div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-emerald-800">Revenus totaux nets</p><p className="text-xl font-black text-emerald-700 mt-1">{formatPrice(k.driverEarningsXaf || 0)}</p></div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Montants disponibles</p><p className="text-lg font-black text-emerald-600 mt-1">{formatPrice(k.driverAvailableEarningsXaf || 0)}</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">En attente de validation</p><p className="text-lg font-black text-amber-600 mt-1">{formatPrice(k.driverPendingValidationEarningsXaf || 0)}</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Bonus reçus</p><p className="text-lg font-black text-indigo-600 mt-1">{formatPrice(k.driverBonusesXaf || 0)}</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Commissions / frais déduits</p><p className="text-lg font-black text-slate-700 mt-1">{formatPrice(k.driverCommissionsXaf || 0)}</p></div>
        </div>

        <div className="bg-slate-900 text-white rounded-2xl p-5 text-xs flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-black text-sm">Barème de rémunération configuré par l'administration</p>
            <p className="text-slate-300 mt-1">
              Mode : <strong>{remun.feeType}</strong> • Valeur : <strong>{remun.feeValue}{remun.feeType === 'PERCENTAGE_OF_SHIPPING' ? '%' : ' FCFA'}</strong> • Commission : <strong>{remun.commissionPct || 0}%</strong> • Bonus tous les {remun.bonusThreshold || 10} livraisons : <strong>{formatPrice(remun.bonusAmountXaf || 0)}</strong>
            </p>
          </div>
          <span className="px-3 py-1 bg-white/15 rounded-full font-bold">Fréquence paiement : {remun.payoutFrequency || 'WEEKLY'}</span>
        </div>

        {/* PORTEFEUILLE & DEMANDE DE RETRAIT LIVREUR */}
        <div className="bg-white border border-emerald-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            <div>
              <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <Wallet size={16} className="text-emerald-600" /> Mon Portefeuille &amp; Retraits Mobile Money
              </h3>
              <p className="text-xs text-slate-500">Retirez vos gains de livraison vers MTN MoMo, Orange Money ou virement.</p>
            </div>
            <div className="flex gap-3 text-xs">
              <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200">
                <span className="text-emerald-800 block text-[10px] font-bold">Solde retirable</span>
                <strong className="text-base text-emerald-700">{formatPrice(driverWalletData?.wallet?.balance || 0)}</strong>
              </div>
              <div className="px-3 py-2 rounded-xl bg-slate-50 border">
                <span className="text-slate-500 block text-[10px] font-bold">Déjà retiré</span>
                <strong className="text-base text-slate-800">{formatPrice(driverWalletData?.wallet?.totalWithdrawn || 0)}</strong>
              </div>
            </div>
          </div>

          {dp.approvalStatus !== 'APPROVED' ? (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 font-semibold">
              ⚠️ Votre compte et vos documents KYC doivent être validés par l&apos;administrateur avant de pouvoir effectuer un retrait.
            </div>
          ) : (
            <form onSubmit={handleRequestDriverWithdrawal} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs items-end">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Montant (FCFA, min 500)</label>
                <input
                  type="number"
                  min="500"
                  required
                  value={withdrawForm.amount}
                  onChange={(e) => setWithdrawForm((p) => ({ ...p, amount: e.target.value }))}
                  placeholder="Ex: 5000"
                  className="w-full px-3 py-2 border rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Opérateur</label>
                <select
                  value={withdrawForm.operator}
                  onChange={(e) => setWithdrawForm((p) => ({ ...p, operator: e.target.value }))}
                  className="w-full px-3 py-2 border rounded-xl bg-white font-semibold"
                >
                  <option value="MTN">MTN Mobile Money</option>
                  <option value="ORANGE">Orange Money</option>
                  <option value="WAVE">Wave</option>
                  <option value="MOOV">Moov Money</option>
                  <option value="BANK_TRANSFER">Virement bancaire</option>
                  <option value="IKEECARD">💳 Carte Virtuelle (iKeeCard)</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Numéro de réception *</label>
                <input
                  type="text"
                  required
                  value={withdrawForm.phoneNumber}
                  onChange={(e) => setWithdrawForm((p) => ({ ...p, phoneNumber: e.target.value }))}
                  placeholder="Ex: 6XXXXXXXX"
                  className="w-full px-3 py-2 border rounded-xl"
                />
              </div>
              <button
                type="submit"
                disabled={withdrawing || Number(withdrawForm.amount || 0) < 500}
                className="py-2 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold disabled:opacity-50"
              >
                {withdrawing ? 'Envoi...' : 'Retirer mes gains'}
              </button>
              {withdrawFeePreview && (
                <div className="sm:col-span-4 text-[11px] bg-slate-50 border rounded-lg px-3 py-2 text-slate-700">
                  Commission plateforme sur retrait ({withdrawFeePreview.feePercentage}%) : <strong>{formatPrice(withdrawFeePreview.feeAmount)}</strong> • Montant net reçu : <strong className="text-emerald-700">{formatPrice(withdrawFeePreview.netAmount)}</strong>
                </div>
              )}
            </form>
          )}

          {(driverWalletData?.withdrawals || []).length > 0 && (
            <div className="space-y-1.5 pt-2">
              <p className="text-[11px] font-bold text-slate-500 uppercase">Demandes de retrait récentes</p>
              {driverWalletData.withdrawals.slice(0, 6).map((w) => (
                <div key={w._id || w.id} className="flex items-center justify-between text-xs p-2.5 bg-slate-50 rounded-xl border">
                  <span><strong>{formatPrice(w.amount)}</strong> via {w.operator} ({w.phoneNumber}) • Commission : {formatPrice(w.feeAmount || 0)}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    w.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700' : w.status === 'REJECTED' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                  }`}>{w.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border rounded-2xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b text-slate-500">
              <tr>
                <th className="p-3 text-left">Commande</th>
                <th className="p-3 text-left">Date</th>
                <th className="p-3 text-right">Rémunération brute</th>
                <th className="p-3 text-right">Bonus</th>
                <th className="p-3 text-right">Commission</th>
                <th className="p-3 text-right">Gain net</th>
                <th className="p-3 text-left">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {payoutHistory.map((p) => (
                <tr key={p.orderId}>
                  <td className="p-3 font-mono font-bold">#{p.orderNumber}</td>
                  <td className="p-3 text-slate-500">{new Date(p.date).toLocaleDateString('fr-FR')}</td>
                  <td className="p-3 text-right">{formatPrice(p.grossFee)}</td>
                  <td className="p-3 text-right text-indigo-700">{formatPrice(p.bonus)}</td>
                  <td className="p-3 text-right text-red-600">-{formatPrice(p.commission)}</td>
                  <td className="p-3 text-right font-black text-emerald-700">{formatPrice(p.netEarning)}</td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-slate-100 font-bold text-[10px]">{p.status}</span></td>
                </tr>
              ))}
              {payoutHistory.length === 0 && (
                <tr><td colSpan="7" className="p-8 text-center text-slate-400">Aucune rémunération enregistrée.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // SECTION 17 : MESSAGERIE INTÉGRÉE
  if (section === 'messages') {
    return (
      <div className="bg-white border rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-3 min-h-[520px]">
        <div className="border-r flex flex-col">
          <div className="p-3 border-b bg-slate-50 flex items-center justify-between gap-2">
            <span className="font-black text-xs text-slate-800">Conversations ({conversations.length})</span>
            <button type="button" onClick={handleContactAdmin} className="px-2.5 py-1 bg-slate-900 text-white rounded-lg text-[11px] font-bold">
              + Admin Support
            </button>
          </div>
          <div className="flex-1 overflow-y-auto divide-y">
            {conversations.map((c) => {
              const other = c.otherParticipant || c.participants?.find((p) => p._id !== driverUser._id);
              const active = activeChatConv?._id === c._id;
              return (
                <button
                  key={c._id}
                  type="button"
                  onClick={() => setActiveChatConv(c)}
                  className={`w-full text-left p-3 hover:bg-slate-50 transition ${active ? 'bg-emerald-50 border-l-4 border-emerald-600' : ''}`}
                >
                  <div className="flex justify-between items-center gap-2">
                    <span className="font-bold text-xs text-slate-900 truncate">{other?.fullName || c.vendor?.shopName || 'Interlocuteur'}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{other?.role || 'USER'}</span>
                  </div>
                  {c.orderNumber && <p className="text-[10px] font-mono text-emerald-700 font-bold">Commande #{c.orderNumber}</p>}
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{c.lastMessage?.text || 'Démarrer la discussion'}</p>
                </button>
              );
            })}
            {conversations.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-400">
                Aucune conversation. Cliquez sur « + Admin Support » ou « Discuter » sur une mission.
              </div>
            )}
          </div>
        </div>

        <div className="md:col-span-2 flex flex-col">
          {activeChatConv ? (
            <>
              <div className="p-3 border-b bg-slate-50 flex items-center justify-between">
                <div>
                  <p className="font-black text-xs text-slate-900">
                    {activeChatConv.otherParticipant?.fullName || activeChatConv.participants?.find((p) => p._id !== driverUser._id)?.fullName || 'Discussion'}
                  </p>
                  {activeChatConv.orderNumber && <p className="text-[10px] text-emerald-700 font-bold">Associé à #{activeChatConv.orderNumber}</p>}
                </div>
                {(activeChatConv.otherParticipant?.phone || activeChatConv.participants?.find((p) => p._id !== driverUser._id)?.phone) && (
                  <a href={`tel:${activeChatConv.otherParticipant?.phone || activeChatConv.participants?.find((p) => p._id !== driverUser._id)?.phone}`} className="px-3 py-1 bg-white border rounded-lg text-xs font-bold text-blue-600 flex items-center gap-1">
                    <Phone size={12} /> Appeler
                  </a>
                )}
              </div>
              <div className="flex-1 p-4 space-y-2.5 overflow-y-auto max-h-[380px] bg-slate-50/40">
                {convMessages.map((msg) => {
                  const mine = (msg.sender?._id || msg.sender) === driverUser._id;
                  return (
                    <div key={msg._id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-xs ${mine ? 'bg-emerald-600 text-white' : 'bg-white border text-slate-800'}`}>
                        {msg.attachment?.url && (
                          <a href={msg.attachment.url} target="_blank" rel="noopener noreferrer" className="block mb-1.5">
                            <img src={msg.attachment.url} alt="Pièce jointe" className="max-h-40 rounded-lg object-cover" />
                          </a>
                        )}
                        {msg.text && <p>{msg.text}</p>}
                        <p className={`text-[9px] mt-1 ${mine ? 'text-emerald-100' : 'text-slate-400'}`}>
                          {new Date(msg.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <form onSubmit={(e) => handleSendChat(e)} className="p-3 border-t flex items-center gap-2">
                <label className="p-2 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer text-slate-600" title="Envoyer photo">
                  <ImageIcon size={16} />
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (url) => handleSendChat(null, url))} />
                </label>
                <input
                  type="text"
                  placeholder="Écrire un message..."
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  className="flex-1 px-3 py-2 border rounded-xl text-xs"
                />
                <button type="submit" disabled={sendingMsg} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1">
                  <Send size={13} /> Envoyer
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 text-xs">
              <MessageCircle size={32} className="mb-2 opacity-40" />
              Sélectionnez une conversation ou contactez le support administrateur.
            </div>
          )}
        </div>
      </div>
    );
  }

  // SECTION 16 : NOTIFICATIONS
  if (section === 'notifications') {
    return (
      <div className="bg-white border rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
            <Bell size={16} className="text-orange-500" /> Centre de notifications ({notifications.length})
          </h3>
          <button type="button" onClick={markAllNotifsRead} className="px-3 py-1.5 bg-slate-900 text-white rounded-xl text-xs font-bold">
            Tout marquer comme lu
          </button>
        </div>
        <div className="space-y-2">
          {notifications.map((n) => (
            <div key={n._id} className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${n.read ? 'bg-white' : 'bg-orange-50 border-orange-200'}`}>
              <div>
                <p className="font-bold text-slate-900">{n.title}</p>
                <p className="text-slate-600 mt-0.5">{n.message}</p>
                <p className="text-[10px] text-slate-400 mt-1">{new Date(n.createdAt).toLocaleString('fr-FR')}</p>
              </div>
              {!n.read && (
                <button type="button" onClick={() => markNotifRead(n._id)} className="px-2.5 py-1 bg-white border rounded-lg text-[11px] font-bold text-slate-700">
                  Marquer lu
                </button>
              )}
            </div>
          ))}
          {notifications.length === 0 && <p className="text-center text-xs text-slate-400 py-8">Aucune notification récente.</p>}
        </div>
      </div>
    );
  }

  // SECTION 18 : ÉVALUATIONS ET PERFORMANCES
  if (section === 'performance') {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Total livraisons</p><p className="text-lg font-black mt-1">{perf.totalHandled || 0}</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Réussies</p><p className="text-lg font-black text-emerald-700 mt-1">{perf.completedMissions || 0}</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Échouées</p><p className="text-lg font-black text-red-600 mt-1">{perf.failedMissions || 0}</p></div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-emerald-700">Taux de réussite</p><p className="text-lg font-black text-emerald-700 mt-1">{perf.successRatePct ?? 100}%</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Temps moyen</p><p className="text-lg font-black text-blue-700 mt-1">{perf.avgDeliveryMinutes || 28} min</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Retards / Litiges</p><p className="text-lg font-black text-amber-700 mt-1">{perf.delaysCount || 0} / {perf.disputesCount || 0}</p></div>
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-amber-800">Note moyenne</p><p className="text-lg font-black text-amber-600 mt-1">{(perf.rating || 5).toFixed(1)} ★</p></div>
        </div>

        <div className="bg-white border rounded-2xl p-5 space-y-3 text-xs">
          <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5"><Award size={16} className="text-amber-500" /> Avis des acheteurs ({ratingsHistory.length})</h3>
          {ratingsHistory.map((r, i) => (
            <div key={i} className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex justify-between items-center gap-2">
              <div>
                <p className="font-bold text-slate-900">{r.buyerName} (#{r.orderNumber})</p>
                <p className="text-slate-600 mt-0.5">{r.comment || 'Aucun commentaire'}</p>
              </div>
              <span className="text-amber-500 font-black whitespace-nowrap">{'★'.repeat(r.rating)}</span>
            </div>
          ))}
          {ratingsHistory.length === 0 && <p className="text-slate-400">Aucune évaluation client reçue pour le moment.</p>}
        </div>
      </div>
    );
  }

  // SECTION 19 : MON PROFIL & PARAMÈTRES
  if (section === 'profile' || section === 'settings') {
    return (
      <form onSubmit={handleSaveProfile} className="space-y-5 text-xs">
        <div className="bg-white border rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
            <div className="flex items-center gap-3">
              {profileForm.avatar ? (
                <img src={profileForm.avatar} alt={profileForm.fullName} className="w-14 h-14 rounded-full object-cover border" />
              ) : (
                <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-black text-lg">
                  {String(profileForm.fullName || 'L')[0]}
                </div>
              )}
              <div>
                <h3 className="font-black text-base text-slate-900">{driverUser.fullName}</h3>
                <p className="text-slate-500">
                  {dp.driverCategory === 'VENDOR_ATTACHED' ? `Livreur rattaché boutique (${dp.companyOrShopName || dp.ownerVendor?.shopName || 'Boutique'})` : 'Livreur Indépendant Marketplace'} • Statut compte : <strong>{dp.approvalStatus || 'PENDING'}</strong>
                </p>
              </div>
            </div>
            <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold cursor-pointer flex items-center gap-1.5">
              <Camera size={14} /> Changer photo
              <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (url) => setProfileForm((p) => ({ ...p, avatar: url })))} />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Statut de disponibilité</label>
              <select value={profileForm.availabilityStatus} onChange={(e) => setProfileForm((p) => ({ ...p, availabilityStatus: e.target.value }))} className="w-full px-3 py-2 border rounded-xl bg-white font-bold">
                <option value="AVAILABLE">🟢 Disponible (reçoit les missions)</option>
                <option value="ON_BREAK">🟡 En pause</option>
                <option value="UNAVAILABLE">🔴 Indisponible</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Nom complet</label>
              <input type="text" value={profileForm.fullName} onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Téléphone</label>
              <input type="tel" value={profileForm.phone} onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Ville</label>
              <input type="text" value={profileForm.city} onChange={(e) => setProfileForm((p) => ({ ...p, city: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Quartier principal</label>
              <input type="text" value={profileForm.quarter} onChange={(e) => setProfileForm((p) => ({ ...p, quarter: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Horaires de disponibilité</label>
              <input type="text" value={profileForm.availabilitySchedule} onChange={(e) => setProfileForm((p) => ({ ...p, availabilitySchedule: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700 block mb-1">Zones de livraison (séparées par virgule)</label>
              <input type="text" value={profileForm.coverageZones} onChange={(e) => setProfileForm((p) => ({ ...p, coverageZones: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Adresse</label>
              <input type="text" value={profileForm.address} onChange={(e) => setProfileForm((p) => ({ ...p, address: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
          </div>
        </div>

        <div className="bg-white border rounded-2xl p-6 space-y-4">
          <h4 className="font-black text-sm text-slate-900 flex items-center gap-1.5"><FileText size={15} className="text-indigo-600" /> Véhicule &amp; Documents KYC</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Moyen de transport</label>
              <select value={profileForm.vehicleType} onChange={(e) => setProfileForm((p) => ({ ...p, vehicleType: e.target.value }))} className="w-full px-3 py-2 border rounded-xl bg-white">
                <option value="MOTO">Moto</option>
                <option value="VOITURE">Voiture</option>
                <option value="VELO">Vélo</option>
                <option value="CAMIONNETTE">Camionnette</option>
                <option value="AUTRE">Autre</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Immatriculation</label>
              <input type="text" value={profileForm.vehiclePlateNumber} onChange={(e) => setProfileForm((p) => ({ ...p, vehiclePlateNumber: e.target.value }))} className="w-full px-3 py-2 border rounded-xl uppercase" />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Numéro CNI / Passeport</label>
              <input type="text" value={profileForm.idDocumentNumber} onChange={(e) => setProfileForm((p) => ({ ...p, idDocumentNumber: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { key: 'idDocumentUrl', label: 'Pièce d\'identité' },
              { key: 'driverLicenseUrl', label: 'Permis conduire' },
              { key: 'vehicleDocsUrl', label: 'Docs véhicule' },
              { key: 'vehiclePhotoUrl', label: 'Photo véhicule' }
            ].map((d) => (
              <div key={d.key} className="border rounded-xl p-3 bg-slate-50 space-y-1.5">
                <p className="font-bold text-slate-700">{d.label}</p>
                {profileForm[d.key] ? (
                  <a href={profileForm[d.key]} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline block truncate">Voir document</a>
                ) : <span className="text-slate-400 block">Non fourni</span>}
                <label className="inline-block px-2.5 py-1 bg-white border rounded-lg cursor-pointer font-bold text-slate-700">
                  Téléverser
                  <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (url) => setProfileForm((p) => ({ ...p, [d.key]: url })))} />
                </label>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border rounded-2xl p-6 space-y-4">
          <h4 className="font-black text-sm text-slate-900 flex items-center gap-1.5"><Lock size={15} className="text-emerald-600" /> Paiement, Notifications, GPS &amp; Sécurité</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Canal versement revenus</label>
              <select value={profileForm.payoutChannel} onChange={(e) => setProfileForm((p) => ({ ...p, payoutChannel: e.target.value }))} className="w-full px-3 py-2 border rounded-xl bg-white">
                <option value="MTN_MOMO">MTN Mobile Money</option>
                <option value="ORANGE_MONEY">Orange Money</option>
                <option value="BANK">Virement Bancaire</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Numéro compte / MoMo</label>
              <input type="text" value={profileForm.payoutAccountNumber} onChange={(e) => setProfileForm((p) => ({ ...p, payoutAccountNumber: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Nom titulaire</label>
              <input type="text" value={profileForm.payoutAccountName} onChange={(e) => setProfileForm((p) => ({ ...p, payoutAccountName: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-2">
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={profileForm.notifDashboard} onChange={(e) => setProfileForm((p) => ({ ...p, notifDashboard: e.target.checked }))} /> Alertes dashboard</label>
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={profileForm.notifEmail} onChange={(e) => setProfileForm((p) => ({ ...p, notifEmail: e.target.checked }))} /> Notifications e-mail</label>
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={profileForm.notifSms} onChange={(e) => setProfileForm((p) => ({ ...p, notifSms: e.target.checked }))} /> Alertes SMS</label>
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={profileForm.notifPush} onChange={(e) => setProfileForm((p) => ({ ...p, notifPush: e.target.checked }))} /> Notifications push</label>
            <label className="flex items-center gap-2 font-bold text-blue-700"><input type="checkbox" checked={profileForm.geolocationEnabled} onChange={(e) => setProfileForm((p) => ({ ...p, geolocationEnabled: e.target.checked }))} /> Autoriser géolocalisation uniquement en livraison active</label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Mot de passe actuel (si modification)</label>
              <input type="password" value={profileForm.currentPassword} onChange={(e) => setProfileForm((p) => ({ ...p, currentPassword: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Nouveau mot de passe</label>
              <input type="password" value={profileForm.newPassword} onChange={(e) => setProfileForm((p) => ({ ...p, newPassword: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
          </div>

          <button type="submit" className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black">
            Enregistrer mon profil et mes paramètres
          </button>
        </div>
      </form>
    );
  }

  return null;
};

export default DeliverySecondaryTabs;
