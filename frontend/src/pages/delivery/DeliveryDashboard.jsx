import React, { useState, useEffect, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Inbox, ListOrdered, Package, Truck, CheckCircle, XCircle,
  RotateCcw, Banknote, ArrowLeftRight, Wallet, MessageCircle, Bell, Award,
  User, Settings as SettingsIcon, LogOut, RefreshCw, ShieldCheck, AlertTriangle,
  Menu, X, Plane, KeyRound
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import DeliveryMissionCard from './DeliveryMissionCard';
import DeliverySecondaryTabs from './DeliverySecondaryTabs';

const SIDEBAR_ITEMS = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'new_missions', label: 'Nouvelles missions', icon: Inbox, badgeKey: 'newMissions' },
  { id: 'all_deliveries', label: 'Mes livraisons', icon: ListOrdered, badgeKey: 'totalAssigned' },
  { id: 'to_pickup', label: 'Colis à récupérer', icon: Package, badgeKey: 'toPickup' },
  { id: 'in_progress', label: 'Livraisons en cours', icon: Truck, badgeKey: 'inProgress' },
  { id: 'completed', label: 'Livraisons terminées', icon: CheckCircle, badgeKey: 'completedMissions' },
  { id: 'failed', label: 'Livraisons échouées', icon: XCircle, badgeKey: 'failedMissions' },
  { id: 'returns', label: 'Retours de colis', icon: RotateCcw, badgeKey: 'returnedCount' },
  { id: 'collections', label: 'Encaissements COD', icon: Banknote },
  { id: 'remittances', label: 'Reversements', icon: ArrowLeftRight },
  { id: 'earnings', label: 'Mes revenus', icon: Wallet },
  { id: 'messages', label: 'Messagerie', icon: MessageCircle },
  { id: 'notifications', label: 'Notifications', icon: Bell, badgeKey: 'unreadNotificationsCount' },
  { id: 'performance', label: 'Évaluations et performances', icon: Award },
  { id: 'profile', label: 'Mon profil', icon: User },
  { id: 'settings', label: 'Paramètres', icon: SettingsIcon }
];

const DeliveryDashboard = () => {
  const { user, logout } = useContext(AuthContext);
  const { formatPrice } = useSettings();
  const toast = useToast();
  const navigate = useNavigate();

  const [section, setSection] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dashboard, setDashboard] = useState(null);
  const [intlOrders, setIntlOrders] = useState([]);
  const [intlOtps, setIntlOtps] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [activeChatConv, setActiveChatConv] = useState(null);
  const [deliveryFilter, setDeliveryFilter] = useState('ALL');

  const allowedRoles = ['DELIVERY_AGENT', 'FORWARDER', 'ADMIN', 'SUPER_ADMIN'];
  const isAuthorized = user && allowedRoles.includes(user.role);
  const cfg = { headers: { Authorization: `Bearer ${user?.token}` } };

  const loadAll = async () => {
    if (!user?.token || !isAuthorized) return;
    try {
      setLoading(true);
      const [dashRes, intlRes] = await Promise.all([
        axios.get(`${API_URL}/api/local-cod/driver/dashboard`, cfg),
        axios.get(`${API_URL}/api/orders/delivery/list`, { params: { scope: 'INTERNATIONAL' }, ...cfg }).catch(() => ({ data: [] }))
      ]);
      setDashboard(dashRes.data);
      setIntlOrders(Array.isArray(intlRes.data) ? intlRes.data : []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement espace livreur');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [user?.token]);

  const uploadFile = async (file, onDone) => {
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await axios.post(`${API_URL}/api/upload/file`, fd, {
        headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'multipart/form-data' }
      });
      if (data?.url) {
        onDone(data.url);
        toast.success('Document téléversé');
      }
    } catch {
      toast.error('Erreur téléversement fichier');
    }
  };

  const handleAvailabilityChange = async (availabilityStatus) => {
    try {
      await axios.put(`${API_URL}/api/local-cod/driver/profile`, { availabilityStatus }, cfg);
      toast.success(
        availabilityStatus === 'AVAILABLE' ? 'Statut : Disponible pour de nouvelles missions' :
        availabilityStatus === 'ON_BREAK' ? 'Statut : En pause' : 'Statut : Indisponible'
      );
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour statut');
    }
  };

  const handleRespondMission = async (id, action, reason = '') => {
    try {
      setBusyId(id);
      const { data } = await axios.put(`${API_URL}/api/local-cod/driver/missions/${id}/respond`, { action, reason }, cfg);
      toast.success(
        action === 'ACCEPT'
          ? 'Mission acceptée ! Rendez-vous chez le vendeur.'
          : (data.reassignedTo ? 'Mission refusée et proposée à un autre livreur.' : 'Mission refusée.')
      );
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action impossible');
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmPickup = async (id, payload) => {
    try {
      setBusyId(id);
      await axios.put(`${API_URL}/api/local-cod/driver/missions/${id}/pickup`, {
        verifiedOrderRef: true,
        verifiedRecipient: true,
        orderMatchVerified: true,
        ...payload
      }, cfg);
      toast.success('Récupération confirmée !');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur confirmation récupération');
    } finally {
      setBusyId('');
    }
  };

  const handleUpdateTransit = async (id, status) => {
    let note = '';
    if (status === 'DELAY_ALERT') {
      note = window.prompt('Précisez le retard ou la difficulté rencontrée :') || '';
      if (!note.trim()) return;
    }
    try {
      setBusyId(id);
      await axios.put(`${API_URL}/api/local-cod/driver/missions/${id}/status`, { status, note }, cfg);
      toast.success(status === 'DELAY_ALERT' ? 'Alerte retard envoyée' : 'Statut livraison mis à jour');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour statut');
    } finally {
      setBusyId('');
    }
  };

  const handleInitiateMomo = async (order, cs, setCs) => {
    const id = order._id;
    const operator = cs.paymentChannel === 'ORANGE_MONEY' ? 'ORANGE' : 'MTN';
    try {
      setBusyId(id);
      const { data } = await axios.post(`${API_URL}/api/local-cod/driver/missions/${id}/initiate-momo`, {
        operator,
        phoneNumber: cs.phoneNumber || order.phone,
        country: 'CM'
      }, cfg);
      setCs((p) => ({ ...p, transactionRef: data.external_reference || '' }));
      toast.success(`Push ${operator} initié (${data.external_reference}). Vérifiez le téléphone client puis validez.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur initiation Mobile Money');
    } finally {
      setBusyId('');
    }
  };

  const handleRecordPayment = async (order, cs) => {
    try {
      setBusyId(order._id);
      await axios.post(`${API_URL}/api/local-cod/driver/missions/${order._id}/record-payment`, {
        paymentChannel: cs.paymentChannel || 'CASH',
        transactionRef: cs.transactionRef || '',
        observation: cs.observation || ''
      }, cfg);
      toast.success('Paiement enregistré ! Saisissez maintenant le code OTP remis par l\'acheteur.');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur enregistrement paiement');
    } finally {
      setBusyId('');
    }
  };

  const handleCollectAndDeliver = async (order, cs) => {
    try {
      setBusyId(order._id);
      await axios.post(`${API_URL}/api/local-cod/driver/missions/${order._id}/collect-and-deliver`, {
        paymentChannel: order.isPrepaidOnline ? 'PREPAID_ONLINE' : (cs.paymentChannel || 'CASH'),
        transactionRef: cs.transactionRef || '',
        deliveryCode: cs.deliveryCode || '',
        observation: cs.observation || '',
        proofPhotoUrl: cs.proofPhotoUrl || '',
        deliveryType: cs.deliveryType || 'HOME'
      }, cfg);
      toast.success('Livraison confirmée par OTP et enregistrée !');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Échec validation OTP / paiement');
    } finally {
      setBusyId('');
    }
  };

  const handleResendOtp = async (id) => {
    try {
      setBusyId(id);
      await axios.post(`${API_URL}/api/local-cod/driver/missions/${id}/otp/resend`, {}, cfg);
      toast.success('Nouveau code OTP envoyé à l\'acheteur');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur renvoi OTP');
    } finally {
      setBusyId('');
    }
  };

  const handleFailDelivery = async (id, fs) => {
    try {
      setBusyId(id);
      await axios.post(`${API_URL}/api/local-cod/driver/missions/${id}/fail`, fs, cfg);
      toast.success(fs.returnToVendor ? 'Retour au vendeur déclenché' : 'Échec de livraison enregistré');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur signalement échec');
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmReturn = async (id, form) => {
    try {
      setBusyId(id);
      await axios.post(`${API_URL}/api/local-cod/driver/missions/${id}/confirm-return`, form, cfg);
      toast.success('Retour au vendeur confirmé !');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur confirmation retour');
    } finally {
      setBusyId('');
    }
  };

  const handleShareLocation = (id) => {
    if (!navigator.geolocation) {
      toast.error('Géolocalisation non prise en charge sur cet appareil');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await axios.put(`${API_URL}/api/local-cod/driver/missions/${id}/location`, {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude
          }, cfg);
          toast.success('Position GPS partagée avec la commande active');
        } catch (err) {
          toast.error(err.response?.data?.message || 'Impossible de mettre à jour la position');
        }
      },
      () => toast.error('Accès GPS refusé par le navigateur')
    );
  };

  const handleOpenChat = async (recipientId, mission, recipientRole = null) => {
    try {
      const { data } = await axios.post(`${API_URL}/api/chat/conversations`, {
        recipientId,
        recipientRole,
        orderId: mission?._id,
        orderNumber: mission?.orderNumber
      }, cfg);
      setActiveChatConv(data);
      setSection('messages');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible d\'ouvrir la messagerie');
    }
  };

  const handleIntlOtp = async (order, code) => {
    if (!code || !order.shipmentFolder?._id) {
      toast.error('Code OTP international requis');
      return;
    }
    try {
      setBusyId(order._id);
      await axios.post(`${API_URL}/api/shipments/${order.shipmentFolder._id}/otp/verify`, { code }, cfg);
      toast.success('Remise internationale confirmée par OTP !');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Code OTP invalide');
    } finally {
      setBusyId('');
    }
  };

  if (!isAuthorized) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-sm border p-8 text-center space-y-4">
          <ShieldCheck size={40} className="mx-auto text-emerald-600" />
          <h1 className="text-xl font-bold text-gray-900">Espace Livreur Partenaire</h1>
          <p className="text-sm text-gray-500">Connectez-vous avec votre compte livreur ou déposez votre dossier d'inscription.</p>
          <div className="flex flex-col gap-2">
            <Link to="/login" className="px-6 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-bold">Se connecter</Link>
            <Link to="/delivery/register" className="px-6 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-bold">Devenir Livreur</Link>
          </div>
        </div>
      </div>
    );
  }

  const k = dashboard?.kpis || {};
  const perf = dashboard?.performance || {};
  const dp = dashboard?.driverProfile || {};
  const alerts = dashboard?.alerts || [];
  const missions = dashboard?.missions || [];
  const notifications = dashboard?.notifications || [];

  const getFilteredMissions = () => {
    if (section === 'new_missions') return missions.filter((m) => m.status === 'DRIVER_ASSIGNED');
    if (section === 'to_pickup') return missions.filter((m) => ['DRIVER_ACCEPTED', 'EN_ROUTE_TO_VENDOR', 'ARRIVED_AT_VENDOR'].includes(m.status));
    if (section === 'in_progress') return missions.filter((m) => ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DRIVER_ARRIVED', 'PAYMENT_PENDING', 'PAYMENT_DECLARED', 'PAYMENT_VERIFIED'].includes(m.status));
    if (section === 'completed') return missions.filter((m) => ['DELIVERED_PAID', 'DELIVERED', 'COMPLETED'].includes(m.status) && m.paymentStatus === 'PAID');
    if (section === 'failed') return missions.filter((m) => ['DELIVERY_FAILED', 'REFUSED'].includes(m.status));
    if (section === 'returns') return missions.filter((m) => ['RETURN_REQUESTED', 'RETURNING_TO_VENDOR', 'RETURN_CONFIRMED', 'RETURNED_TO_VENDOR'].includes(m.status));
    if (section === 'all_deliveries') {
      if (deliveryFilter === 'NEW') return missions.filter((m) => m.status === 'DRIVER_ASSIGNED');
      if (deliveryFilter === 'PICKUP') return missions.filter((m) => ['DRIVER_ACCEPTED', 'EN_ROUTE_TO_VENDOR', 'ARRIVED_AT_VENDOR'].includes(m.status));
      if (deliveryFilter === 'IN_PROGRESS') return missions.filter((m) => ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DRIVER_ARRIVED', 'PAYMENT_PENDING', 'PAYMENT_DECLARED', 'PAYMENT_VERIFIED'].includes(m.status));
      if (deliveryFilter === 'COMPLETED') return missions.filter((m) => ['DELIVERED_PAID', 'DELIVERED', 'COMPLETED'].includes(m.status) && m.paymentStatus === 'PAID');
      if (deliveryFilter === 'FAILED') return missions.filter((m) => ['DELIVERY_FAILED', 'REFUSED'].includes(m.status));
      if (deliveryFilter === 'RETURNED') return missions.filter((m) => ['RETURN_REQUESTED', 'RETURNING_TO_VENDOR', 'RETURN_CONFIRMED', 'RETURNED_TO_VENDOR'].includes(m.status));
      return missions;
    }
    return [];
  };

  const badgeCounts = {
    newMissions: k.newMissions || 0,
    totalAssigned: k.totalAssigned || 0,
    toPickup: k.toPickup || 0,
    inProgress: k.inProgress || 0,
    completedMissions: k.completedMissions || 0,
    failedMissions: k.failedMissions || 0,
    returnedCount: k.returnedCount || 0,
    unreadNotificationsCount: dashboard?.unreadNotificationsCount || 0
  };

  const isMissionSection = ['new_missions', 'all_deliveries', 'to_pickup', 'in_progress', 'completed', 'failed', 'returns'].includes(section);
  const currentList = getFilteredMissions();

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Overlay mobile */}
      {sidebarOpen && (
        <div onClick={() => setSidebarOpen(false)} className="fixed inset-0 bg-black/40 z-40 lg:hidden" />
      )}

      {/* MENU LATÉRAL 16 RUBRIQUES (Section 23) */}
      <aside className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-slate-900 text-slate-100 flex flex-col transition-transform ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-600 text-white"><Truck size={18} /></div>
            <div>
              <p className="font-black text-sm leading-tight">Espace Livreur</p>
              <p className="text-[10px] text-slate-400 truncate max-w-[140px]">{user.fullName}</p>
            </div>
          </div>
          <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 text-slate-400"><X size={18} /></button>
        </div>

        <nav className="flex-1 overflow-y-auto p-2 space-y-0.5 text-xs">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            const bVal = item.badgeKey ? badgeCounts[item.badgeKey] : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => { setSection(item.id); setSidebarOpen(false); }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl font-semibold transition ${
                  active ? 'bg-emerald-600 text-white font-bold' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon size={15} className="flex-shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {bVal > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${active ? 'bg-white text-emerald-700' : 'bg-slate-700 text-slate-100'}`}>
                    {bVal}
                  </span>
                )}
              </button>
            );
          })}

          {intlOrders.length > 0 && (
            <button
              type="button"
              onClick={() => { setSection('intl'); setSidebarOpen(false); }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl font-semibold mt-2 border-t border-slate-800 pt-3 ${
                section === 'intl' ? 'bg-indigo-600 text-white font-bold' : 'text-indigo-300 hover:bg-slate-800'
              }`}
            >
              <span className="flex items-center gap-2.5"><Plane size={15} /> Remises Transitaire</span>
              <span className="px-1.5 py-0.5 rounded-full bg-indigo-500 text-white text-[10px] font-black">{intlOrders.length}</span>
            </button>
          )}
        </nav>

        <div className="p-3 border-t border-slate-800">
          <button type="button" onClick={() => { logout(); navigate('/'); }} className="w-full py-2 bg-red-600/20 hover:bg-red-600/30 text-red-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5">
            <LogOut size={14} /> Déconnexion
          </button>
        </div>
      </aside>

      {/* CONTENU PRINCIPAL */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* TOPBAR RESPONSIVE */}
        <header className="bg-white border-b px-4 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 rounded-xl bg-slate-100 text-slate-700">
              <Menu size={18} />
            </button>
            <div>
              <h1 className="font-black text-slate-900 text-sm sm:text-base">
                {SIDEBAR_ITEMS.find((i) => i.id === section)?.label || 'Remises Transitaire'}
              </h1>
              <p className="text-[11px] text-slate-500">
                {dp.driverCategory === 'VENDOR_ATTACHED' ? `Livreur boutique (${dp.companyOrShopName || dp.ownerVendor?.shopName || 'Interne'})` : 'Livreur Indépendant'} • {dp.city || 'Cameroun'} {dp.quarter ? `(${dp.quarter})` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={dp.availabilityStatus || 'AVAILABLE'}
              onChange={(e) => handleAvailabilityChange(e.target.value)}
              className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${
                (dp.availabilityStatus || 'AVAILABLE') === 'AVAILABLE' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' :
                dp.availabilityStatus === 'ON_BREAK' ? 'bg-amber-50 border-amber-200 text-amber-800' :
                'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <option value="AVAILABLE">🟢 Disponible</option>
              <option value="ON_BREAK">🟡 En pause</option>
              <option value="UNAVAILABLE">🔴 Indisponible</option>
            </select>

            <button type="button" onClick={loadAll} className="px-3 py-1.5 border rounded-xl font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Actualiser
            </button>
          </div>
        </header>

        <main className="p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-6">
          {/* ALERTE STATUT COMPTE SI NON VALIDÉ (Section 2) */}
          {dp.approvalStatus && dp.approvalStatus !== 'APPROVED' && (
            <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={18} className="text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-black">Compte livreur en statut : {dp.approvalStatus}</p>
                  <p>Vous ne recevrez aucune nouvelle mission tant que l'administrateur n'a pas validé vos documents dans « Mon profil ».</p>
                </div>
              </div>
              <button type="button" onClick={() => setSection('profile')} className="px-3.5 py-1.5 bg-amber-600 text-white rounded-xl font-bold">
                Compléter mes documents
              </button>
            </div>
          )}

          {/* RUBRIQUE 1 : TABLEAU DE BORD PRINCIPAL (Section 3) */}
          {section === 'dashboard' && (
            <div className="space-y-6">
              {/* Alertes importantes */}
              {alerts.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {alerts.map((al, i) => (
                    <div key={i} className={`rounded-2xl border p-3.5 text-xs flex items-start gap-2.5 ${
                      al.level === 'danger' ? 'bg-red-50 border-red-200 text-red-900' :
                      al.level === 'warning' ? 'bg-amber-50 border-amber-200 text-amber-900' :
                      'bg-sky-50 border-sky-200 text-sky-900'
                    }`}>
                      <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-black">{al.title}</p>
                        <p className="opacity-85 mt-0.5">{al.message}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 14 Statistiques en temps réel */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
                <div className="bg-white border rounded-2xl p-3.5"><p className="text-[11px] font-bold text-slate-500">Nouvelles missions</p><p className="text-xl font-black text-sky-600 mt-1">{k.newMissions || 0}</p></div>
                <div className="bg-white border rounded-2xl p-3.5"><p className="text-[11px] font-bold text-slate-500">En attente accept.</p><p className="text-xl font-black text-amber-600 mt-1">{k.pendingAcceptance || 0}</p></div>
                <div className="bg-white border rounded-2xl p-3.5"><p className="text-[11px] font-bold text-slate-500">Acceptées</p><p className="text-xl font-black text-teal-600 mt-1">{k.acceptedMissions || 0}</p></div>
                <div className="bg-white border rounded-2xl p-3.5"><p className="text-[11px] font-bold text-slate-500">À récupérer</p><p className="text-xl font-black text-indigo-600 mt-1">{k.toPickup || 0}</p></div>
                <div className="bg-white border rounded-2xl p-3.5"><p className="text-[11px] font-bold text-slate-500">Colis récupérés</p><p className="text-xl font-black text-purple-600 mt-1">{k.pickedUpCount || 0}</p></div>
                <div className="bg-white border rounded-2xl p-3.5"><p className="text-[11px] font-bold text-slate-500">En cours</p><p className="text-xl font-black text-orange-600 mt-1">{k.inProgress || 0}</p></div>
                <div className="bg-white border rounded-2xl p-3.5"><p className="text-[11px] font-bold text-slate-500">Terminées</p><p className="text-xl font-black text-emerald-600 mt-1">{k.completedMissions || 0}</p></div>
                <div className="bg-white border rounded-2xl p-3.5"><p className="text-[11px] font-bold text-slate-500">Échouées</p><p className="text-xl font-black text-red-600 mt-1">{k.failedMissions || 0}</p></div>
                <div className="bg-white border rounded-2xl p-3.5"><p className="text-[11px] font-bold text-slate-500">Retournées vendeur</p><p className="text-xl font-black text-rose-600 mt-1">{k.returnedCount || 0}</p></div>
                <div className="bg-orange-50 border border-orange-200 rounded-2xl p-3.5"><p className="text-[11px] font-bold text-orange-700">COD à encaisser</p><p className="text-sm font-black text-orange-700 mt-1">{formatPrice(k.toCollectXaf || 0)}</p></div>
                <div className="bg-white border rounded-2xl p-3.5"><p className="text-[11px] font-bold text-slate-500">Déjà encaissés</p><p className="text-sm font-black text-slate-800 mt-1">{formatPrice(k.collectedTotalXaf || 0)}</p></div>
                <div className="bg-red-50 border border-red-200 rounded-2xl p-3.5"><p className="text-[11px] font-bold text-red-700">À reverser</p><p className="text-sm font-black text-red-700 mt-1">{formatPrice(k.remainingToRemitXaf || 0)}</p></div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5"><p className="text-[11px] font-bold text-emerald-700">Revenus générés</p><p className="text-sm font-black text-emerald-700 mt-1">{formatPrice(k.driverEarningsXaf || 0)}</p></div>
                <div className="bg-white border rounded-2xl p-3.5"><p className="text-[11px] font-bold text-slate-500">Commissions / frais</p><p className="text-sm font-black text-slate-700 mt-1">{formatPrice(k.driverCommissionsXaf || 0)}</p></div>
              </div>

              {/* Résumé Revenus & Performances */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border rounded-2xl p-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="font-black text-sm text-slate-900">Résumé des revenus</h3>
                    <button type="button" onClick={() => setSection('earnings')} className="text-emerald-700 font-bold hover:underline">Voir détails →</button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-slate-50 rounded-xl p-3"><p className="text-slate-500">Aujourd'hui</p><p className="font-black text-base text-emerald-700 mt-0.5">{formatPrice(k.earningsTodayXaf || 0)}</p></div>
                    <div className="bg-slate-50 rounded-xl p-3"><p className="text-slate-500">Ce mois</p><p className="font-black text-base text-blue-700 mt-0.5">{formatPrice(k.earningsMonthXaf || 0)}</p></div>
                    <div className="bg-slate-50 rounded-xl p-3"><p className="text-slate-500">Disponible</p><p className="font-black text-base text-slate-900 mt-0.5">{formatPrice(k.driverAvailableEarningsXaf || 0)}</p></div>
                  </div>
                </div>

                <div className="bg-white border rounded-2xl p-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="font-black text-sm text-slate-900">Performances livreur</h3>
                    <button type="button" onClick={() => setSection('performance')} className="text-amber-700 font-bold hover:underline">Voir avis →</button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-amber-50 rounded-xl p-3"><p className="text-amber-800">Note moyenne</p><p className="font-black text-base text-amber-600 mt-0.5">{(perf.rating || 5).toFixed(1)} ★</p></div>
                    <div className="bg-emerald-50 rounded-xl p-3"><p className="text-emerald-800">Taux réussite</p><p className="font-black text-base text-emerald-700 mt-0.5">{perf.successRatePct ?? 100}%</p></div>
                    <div className="bg-slate-50 rounded-xl p-3"><p className="text-slate-500">Temps moyen</p><p className="font-black text-base text-slate-800 mt-0.5">{perf.avgDeliveryMinutes || 28} min</p></div>
                  </div>
                </div>
              </div>

              {/* Prochaines livraisons / Dernières missions & Notifications */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border rounded-2xl p-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="font-black text-sm text-slate-900">Prochaines livraisons &amp; Dernières missions</h3>
                    <button type="button" onClick={() => setSection('all_deliveries')} className="text-orange-600 font-bold hover:underline">Tout voir →</button>
                  </div>
                  {missions.slice(0, 5).map((m) => (
                    <div key={m._id} className="p-3 rounded-xl bg-slate-50 border flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold text-slate-900">#{m.orderNumber} — {m.status}</p>
                        <p className="text-slate-500">{m.city}{m.quarter ? ` (${m.quarter})` : ''} • {m.user?.fullName || 'Client'}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSection(m.status === 'DRIVER_ASSIGNED' ? 'new_missions' : 'all_deliveries')}
                        className="px-3 py-1 bg-slate-900 text-white rounded-lg font-bold"
                      >
                        Ouvrir
                      </button>
                    </div>
                  ))}
                  {missions.length === 0 && <p className="text-slate-400">Aucune mission attribuée pour le moment.</p>}
                </div>

                <div className="bg-white border rounded-2xl p-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="font-black text-sm text-slate-900">Dernières notifications</h3>
                    <button type="button" onClick={() => setSection('notifications')} className="text-blue-600 font-bold hover:underline">Tout voir →</button>
                  </div>
                  {notifications.slice(0, 5).map((n) => (
                    <div key={n._id} className={`p-3 rounded-xl border ${n.read ? 'bg-slate-50' : 'bg-orange-50 border-orange-200'}`}>
                      <p className="font-bold text-slate-900">{n.title}</p>
                      <p className="text-slate-600 line-clamp-1">{n.message}</p>
                    </div>
                  ))}
                  {notifications.length === 0 && <p className="text-slate-400">Aucune notification récente.</p>}
                </div>
              </div>
            </div>
          )}

          {/* RUBRIQUES 2 à 8 : MISSIONS & LIVRAISONS */}
          {isMissionSection && (
            <div className="space-y-4">
              {section === 'all_deliveries' && (
                <div className="flex flex-wrap gap-1.5 bg-white border rounded-2xl p-2 text-xs">
                  {[
                    { id: 'ALL', label: `Toutes (${missions.length})` },
                    { id: 'NEW', label: `Nouvelles (${k.newMissions || 0})` },
                    { id: 'PICKUP', label: `À récupérer (${k.toPickup || 0})` },
                    { id: 'IN_PROGRESS', label: `En cours (${k.inProgress || 0})` },
                    { id: 'COMPLETED', label: `Terminées (${k.completedMissions || 0})` },
                    { id: 'FAILED', label: `Échouées (${k.failedMissions || 0})` },
                    { id: 'RETURNED', label: `Retournées (${k.returnedCount || 0})` }
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setDeliveryFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl font-bold ${deliveryFilter === f.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}

              {currentList.map((m) => (
                <DeliveryMissionCard
                  key={m._id}
                  mission={m}
                  formatPrice={formatPrice}
                  busyId={busyId}
                  driverProfile={dp}
                  onRespond={handleRespondMission}
                  onConfirmPickup={handleConfirmPickup}
                  onUpdateTransit={handleUpdateTransit}
                  onInitiateMomo={handleInitiateMomo}
                  onRecordPayment={handleRecordPayment}
                  onCollectAndDeliver={handleCollectAndDeliver}
                  onResendOtp={handleResendOtp}
                  onFailDelivery={handleFailDelivery}
                  onConfirmReturn={handleConfirmReturn}
                  onShareLocation={handleShareLocation}
                  onOpenChat={handleOpenChat}
                  uploadFile={uploadFile}
                />
              ))}

              {currentList.length === 0 && (
                <div className="bg-white border rounded-2xl p-10 text-center text-sm text-slate-400">
                  Aucune livraison dans cette rubrique pour le moment.
                </div>
              )}
            </div>
          )}

          {/* RUBRIQUES 9 à 16 : FINANCES, MESSAGERIE, NOTIFS, PERFS, PROFIL & PARAMÈTRES */}
          <DeliverySecondaryTabs
            section={section}
            dashboard={dashboard}
            formatPrice={formatPrice}
            token={user.token}
            toast={toast}
            onReload={loadAll}
            uploadFile={uploadFile}
            activeChatConv={activeChatConv}
            setActiveChatConv={setActiveChatConv}
          />

          {/* REMISES INTERNATIONALES TRANSITAIRES */}
          {section === 'intl' && (
            <div className="space-y-3">
              {intlOrders.map((o) => (
                <div key={o._id} className="bg-white border rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-sm flex items-center gap-1.5"><Plane size={14} className="text-indigo-600" /> #{o.orderNumber} ({o.shipmentFolder?.folderNumber})</p>
                    <p className="text-slate-500">{o.user?.fullName} • {o.shippingAddress} ({o.city})</p>
                  </div>
                  {o.shipmentFolder?._id && !['DELIVERED', 'COMPLETED'].includes(o.status) && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        placeholder="OTP 6 chiffres"
                        value={intlOtps[o._id] || ''}
                        onChange={(e) => setIntlOtps((p) => ({ ...p, [o._id]: e.target.value }))}
                        className="px-3 py-1.5 border rounded-lg font-mono w-32 text-center"
                      />
                      <button type="button" onClick={() => handleIntlOtp(o, intlOtps[o._id] || '')} className="px-4 py-1.5 bg-indigo-600 text-white rounded-lg font-bold flex items-center gap-1">
                        <KeyRound size={12} /> Valider OTP Transitaire
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default DeliveryDashboard;
