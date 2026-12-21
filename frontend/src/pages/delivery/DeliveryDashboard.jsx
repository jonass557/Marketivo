import React, { useState, useEffect, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Truck, Package, CheckCircle, MapPin, Phone, User, RefreshCw, KeyRound,
  LogOut, ShieldCheck, Wallet, AlertTriangle, Clock, Camera, Navigation,
  XCircle, Send, Star, Plane, Smartphone
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';

const STATUS_BADGE = {
  DRIVER_ASSIGNED: { label: 'Nouvelle mission attribuée', cls: 'bg-sky-100 text-sky-800' },
  DRIVER_ACCEPTED: { label: 'Mission acceptée (À récupérer)', cls: 'bg-teal-100 text-teal-800' },
  PICKED_UP: { label: 'Colis récupéré', cls: 'bg-purple-100 text-purple-800' },
  OUT_FOR_DELIVERY: { label: 'En cours de livraison', cls: 'bg-orange-100 text-orange-800' },
  DRIVER_ARRIVED: { label: 'Livreur arrivé à destination', cls: 'bg-amber-200 text-amber-900' },
  PAYMENT_PENDING: { label: 'Paiement en attente', cls: 'bg-yellow-100 text-yellow-800' },
  DELIVERED_PAID: { label: 'Livré et payé', cls: 'bg-emerald-100 text-emerald-800' },
  DELIVERED: { label: 'Livrée', cls: 'bg-emerald-100 text-emerald-800' },
  COMPLETED: { label: 'Terminée', cls: 'bg-emerald-200 text-emerald-900' },
  DELIVERY_FAILED: { label: 'Livraison échouée', cls: 'bg-red-100 text-red-700' },
  RETURNED_TO_VENDOR: { label: 'Retour au vendeur', cls: 'bg-rose-100 text-rose-800' }
};

const FAIL_REASONS = [
  { value: 'BUYER_ABSENT', label: 'Acheteur absent' },
  { value: 'BUYER_UNREACHABLE', label: 'Acheteur injoignable' },
  { value: 'WRONG_ADDRESS', label: 'Mauvaise adresse' },
  { value: 'BUYER_REFUSED', label: 'Acheteur ayant refusé le produit' },
  { value: 'INSUFFICIENT_FUNDS', label: 'Acheteur ne disposant pas du montant nécessaire' },
  { value: 'PRODUCT_ISSUE', label: 'Problème avec le produit' },
  { value: 'DAMAGED_PARCEL', label: 'Colis endommagé' },
  { value: 'OTHER', label: 'Livraison impossible pour une autre raison' }
];

const DeliveryDashboard = () => {
  const { user, logout } = useContext(AuthContext);
  const { formatPrice } = useSettings();
  const toast = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState('missions'); // 'missions' | 'finances' | 'history' | 'intl'
  const [dashboard, setDashboard] = useState(null);
  const [intlOrders, setIntlOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  // États formulaires par mission
  const [pickupState, setPickupState] = useState({});
  const [collectState, setCollectState] = useState({});
  const [failState, setFailState] = useState({});
  const [remitSelectedIds, setRemitSelectedIds] = useState([]);
  const [remitRef, setRemitRef] = useState('');
  const [remitProofUrl, setRemitProofUrl] = useState('');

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

  const uploadSinglePhoto = async (file, onDone) => {
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await axios.post(`${API_URL}/api/upload`, fd, {
        headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'multipart/form-data' }
      });
      const url = data.url || data.fileUrl;
      if (url) {
        onDone(url);
        toast.success('Photo téléversée');
      }
    } catch {
      toast.error('Erreur upload photo');
    }
  };

  const handleRespondMission = async (id, action) => {
    let reason = '';
    if (action === 'DECLINE') {
      reason = window.prompt('Motif du refus de cette mission :') || 'Indisponible';
    }
    try {
      setBusyId(id);
      const { data } = await axios.put(`${API_URL}/api/local-cod/driver/missions/${id}/respond`, { action, reason }, cfg);
      toast.success(action === 'ACCEPT' ? 'Mission acceptée ! Rendez-vous chez le vendeur.' : (data.reassignedTo ? 'Mission refusée et proposée à un autre livreur.' : 'Mission refusée.'));
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action impossible');
    } finally {
      setBusyId('');
    }
  };

  const handlePickupConfirm = async (e, id) => {
    e.preventDefault();
    const p = pickupState[id] || { parcelCount: 1, packagingState: 'GOOD', photoUrl: '', observation: '', anomaly: '' };
    try {
      setBusyId(id);
      await axios.put(`${API_URL}/api/local-cod/driver/missions/${id}/pickup`, {
        verifiedOrderRef: true,
        verifiedRecipient: true,
        orderMatchVerified: true,
        ...p
      }, cfg);
      toast.success('Récupération confirmée ! Acheteur et vendeur notifiés.');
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

  const handleInitiateMomo = async (order) => {
    const id = order._id;
    const cs = collectState[id] || {};
    const operator = cs.paymentChannel === 'ORANGE_MONEY' ? 'ORANGE' : 'MTN';
    const phone = cs.momoPhone || order.phone || order.user?.phone;
    try {
      setBusyId(id);
      const { data } = await axios.post(`${API_URL}/api/local-cod/driver/missions/${id}/initiate-momo`, {
        operator,
        phoneNumber: phone
      }, cfg);
      setCollectState((p) => ({ ...p, [id]: { ...cs, transactionRef: data.external_reference } }));
      toast.success(`Demande ${operator} envoyée sur ${phone}. Réf: ${data.external_reference}`);
      if (data.payment_link) window.open(data.payment_link, '_blank');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible d\'initier Mobile Money');
    } finally {
      setBusyId('');
    }
  };

  const handleCollectAndDeliver = async (e, id) => {
    e.preventDefault();
    const cs = collectState[id] || { paymentChannel: 'CASH', transactionRef: '', deliveryCode: '', observation: '' };
    try {
      setBusyId(id);
      const { data } = await axios.post(`${API_URL}/api/local-cod/driver/missions/${id}/collect-and-deliver`, cs, cfg);
      toast.success(data.message || 'Livraison confirmée & encaissement enregistré !');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Échec validation OTP / encaissement');
    } finally {
      setBusyId('');
    }
  };

  const handleResendOtp = async (id) => {
    try {
      setBusyId(id);
      await axios.post(`${API_URL}/api/local-cod/driver/missions/${id}/otp/resend`, {}, cfg);
      toast.success('Nouveau code OTP envoyé par notification à l\'acheteur');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur renvoi OTP');
    } finally {
      setBusyId('');
    }
  };

  const handleFailDelivery = async (e, id) => {
    e.preventDefault();
    const fs = failState[id] || { reason: 'BUYER_ABSENT', observation: '', photoUrl: '', nextRetryScheduled: '', returnToVendor: false };
    try {
      setBusyId(id);
      await axios.post(`${API_URL}/api/local-cod/driver/missions/${id}/fail`, fs, cfg);
      toast.success(fs.returnToVendor ? 'Colis marqué en retour au vendeur' : 'Échec de livraison enregistré');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur signalement échec');
    } finally {
      setBusyId('');
    }
  };

  const handleDeclareRemit = async (e) => {
    e.preventDefault();
    if (remitSelectedIds.length === 0) {
      toast.error('Cochez au moins une commande encaissée à reverser');
      return;
    }
    try {
      await axios.post(`${API_URL}/api/local-cod/driver/remit`, {
        orderIds: remitSelectedIds,
        reference: remitRef,
        proofUrl: remitProofUrl
      }, cfg);
      toast.success('Déclaration de reversement enregistrée pour rapprochement');
      setRemitSelectedIds([]);
      setRemitRef('');
      setRemitProofUrl('');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur déclaration reversement');
    }
  };

  const handleIntlOtp = async (order, code) => {
    try {
      setBusyId(order._id);
      await axios.post(`${API_URL}/api/shipments/${order.shipmentFolder._id}/confirm-delivery`, { deliveryCode: code }, cfg);
      toast.success('Remise internationale OTP validée !');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Code OTP invalide');
    } finally {
      setBusyId('');
    }
  };

  if (!user) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center">
        <Truck className="w-12 h-12 text-orange-500 mb-3" />
        <h2 className="text-xl font-bold mb-2">Connexion Livreur requise</h2>
        <Link to="/login" className="px-5 py-2.5 bg-orange-600 text-white rounded-xl font-bold text-sm">Se connecter</Link>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center">
        <ShieldCheck className="w-12 h-12 text-red-500 mb-3" />
        <h2 className="text-xl font-bold mb-2">Accès réservé aux Livreurs</h2>
        <p className="text-sm text-gray-500 mb-4">Rôle actuel : {user.role}</p>
        <Link to="/" className="px-5 py-2.5 bg-gray-900 text-white rounded-xl font-bold text-sm">Retour à l&apos;accueil</Link>
      </div>
    );
  }

  const k = dashboard?.kpis || {};
  const missions = dashboard?.missions || [];
  const transactions = dashboard?.transactions || [];
  const ratingsHistory = dashboard?.ratingsHistory || [];
  const activeMissions = missions.filter((m) => !['COMPLETED', 'DELIVERED_PAID', 'DELIVERED', 'RETURNED_TO_VENDOR', 'CANCELLED', 'REFUSED'].includes(m.status));
  const historyMissions = missions.filter((m) => ['COMPLETED', 'DELIVERED_PAID', 'DELIVERED', 'DELIVERY_FAILED', 'RETURNED_TO_VENDOR', 'CANCELLED', 'REFUSED'].includes(m.status));

  return (
    <div className="min-h-screen bg-slate-50 py-6">
      <div className="max-w-7xl mx-auto px-4 space-y-6">
        {/* Header Livreur */}
        <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
          <div>
            <div className="inline-flex items-center gap-2 bg-orange-500/20 text-orange-300 text-xs font-bold px-3 py-1 rounded-full mb-2">
              <Truck size={14} /> ESPACE PERSONNEL LIVREUR
            </div>
            <h1 className="text-2xl font-black">Tableau de bord Livraisons &amp; Encaissements COD</h1>
            <p className="text-xs text-slate-300 mt-1">
              {user.fullName} ({user.phone || user.email}) • Zone : {dashboard?.driverProfile?.city || 'Cameroun'} {dashboard?.driverProfile?.quarter || ''} • Note : {(dashboard?.driverProfile?.rating || 5).toFixed(1)}★
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={loadAll} className="px-3.5 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-bold flex items-center gap-1.5">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
            </button>
            <button onClick={() => { logout(); navigate('/login'); }} className="px-3.5 py-2 bg-red-600 hover:bg-red-700 rounded-xl text-xs font-bold flex items-center gap-1.5">
              <LogOut size={14} /> Déconnexion
            </button>
          </div>
        </div>

        {/* KPIs Missions & Finances (Section 14) */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Nouvelles missions</p><p className="text-2xl font-black text-sky-600 mt-1">{k.newMissions || 0}</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">À récupérer / En cours</p><p className="text-2xl font-black text-orange-600 mt-1">{(k.toPickup || 0) + (k.inProgress || 0)}</p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Terminées / Échouées</p><p className="text-2xl font-black mt-1"><span className="text-emerald-600">{k.completedMissions || 0}</span> / <span className="text-red-500">{k.failedMissions || 0}</span></p></div>
          <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">À encaisser (COD)</p><p className="text-lg font-black text-amber-600 mt-1">{formatPrice(k.toCollectXaf || 0)}</p><p className="text-[10px] text-slate-400">Encaissé : {formatPrice(k.collectedTotalXaf || 0)}</p></div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-emerald-800">Rémunération livreur</p><p className="text-lg font-black text-emerald-700 mt-1">{formatPrice(k.driverEarningsXaf || 0)}</p><p className="text-[10px] text-red-600 font-bold">À reverser : {formatPrice(k.remainingToRemitXaf || 0)}</p></div>
        </div>

        {/* Navigation Onglets */}
        <div className="flex flex-wrap gap-2 bg-white border rounded-2xl p-2 text-xs">
          {[
            { id: 'missions', label: `Missions actives (${activeMissions.length})` },
            { id: 'finances', label: `Finances & Reversements (${formatPrice(k.remainingToRemitXaf || 0)})` },
            { id: 'history', label: `Historique & Avis (${historyMissions.length})` },
            { id: 'intl', label: `Remises Internationales (${intlOrders.length})` }
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-xl font-bold transition ${tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ONGLET 1 : MISSIONS ACTIVES */}
        {tab === 'missions' && (
          <div className="space-y-4">
            {activeMissions.map((m) => {
              const badge = STATUS_BADGE[m.status] || { label: m.status, cls: 'bg-gray-100 text-gray-800' };
              const vendor = m.items?.[0]?.vendor || m.subOrders?.[0]?.vendor;
              const expected = m.localCod?.codSettlement?.expectedAmountXaf || m.totalAmount || 0;
              const ps = pickupState[m._id] || { parcelCount: 1, packagingState: 'GOOD', photoUrl: '', observation: '', anomaly: '' };
              const cs = collectState[m._id] || { paymentChannel: 'CASH', transactionRef: '', deliveryCode: '', observation: '' };
              const fs = failState[m._id] || { reason: 'BUYER_ABSENT', observation: '', photoUrl: '', nextRetryScheduled: '', returnToVendor: false };
              const mapsQuery = encodeURIComponent(`${m.shippingAddress} ${m.quarter || ''} ${m.city || 'Cameroun'}`);

              return (
                <div key={m._id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-black text-base text-slate-900">#{m.orderNumber}</span>
                        <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${badge.cls}`}>{badge.label}</span>
                      </div>
                      <p className="text-slate-600 mt-1">
                        Vendeur (récupération) : <strong>{vendor?.shopName || 'Boutique'}</strong> ({vendor?.address || vendor?.city || ''})
                        {vendor?.phone && <> • <a href={`tel:${vendor.phone}`} className="text-blue-600 font-bold underline">Appeler vendeur</a></>}
                      </p>
                      <p className="text-slate-800 mt-0.5">
                        Acheteur : <strong>{m.user?.fullName || m.guestCheckout?.name}</strong> •{' '}
                        <a href={`tel:${m.phone || m.user?.phone}`} className="text-emerald-700 font-bold underline inline-flex items-center gap-1"><Phone size={12} /> {m.phone || m.user?.phone}</a>
                      </p>
                      <p className="text-slate-600 mt-0.5 flex items-center gap-1">
                        <MapPin size={12} className="text-red-500" /> {m.shippingAddress} {m.quarter ? `(${m.quarter})` : ''} — {m.city}
                        {m.addressDirections ? ` • Repères : ${m.addressDirections}` : ''}
                      </p>
                    </div>
                    <div className="text-right space-y-1.5">
                      <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
                        <p className="text-[10px] font-bold uppercase text-amber-800">Montant exact à encaisser (verrouillé)</p>
                        <p className="text-lg font-black text-amber-950">{formatPrice(expected)}</p>
                        <p className="text-[10px] text-amber-700">Produits: {formatPrice(m.localCod?.codSettlement?.itemsAmountXaf ?? m.subTotal)} • Livraison: {formatPrice(m.shippingCost || 0)}</p>
                      </div>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${mapsQuery}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold"
                      >
                        <Navigation size={12} /> Itinéraire carte
                      </a>
                    </div>
                  </div>

                  {/* ÉTAPE 3 : Accepter / Refuser nouvelle mission */}
                  {m.status === 'DRIVER_ASSIGNED' && (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={busyId === m._id} onClick={() => handleRespondMission(m._id, 'ACCEPT')} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1">
                        <CheckCircle size={14} /> Accepter la mission
                      </button>
                      <button type="button" disabled={busyId === m._id} onClick={() => handleRespondMission(m._id, 'DECLINE')} className="px-4 py-2 bg-red-100 hover:bg-red-200 text-red-700 rounded-xl font-bold flex items-center gap-1">
                        <XCircle size={14} /> Refuser
                      </button>
                    </div>
                  )}

                  {/* ÉTAPE 4 : Récupération chez le vendeur */}
                  {['DRIVER_ACCEPTED', 'DRIVER_ASSIGNED'].includes(m.status) && !m.localCod?.pickupVerification?.pickedUpAt && (
                    <form onSubmit={(e) => handlePickupConfirm(e, m._id)} className="p-4 bg-purple-50 border border-purple-200 rounded-xl space-y-2">
                      <p className="font-extrabold text-purple-950 flex items-center gap-1"><Package size={14} /> Étape 4 : Confirmation récupération chez le vendeur</p>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <input type="number" min="1" placeholder="Nb colis" value={ps.parcelCount} onChange={(e) => setPickupState((p) => ({ ...p, [m._id]: { ...ps, parcelCount: Number(e.target.value) } }))} className="px-2.5 py-1.5 border rounded-lg bg-white" />
                        <select value={ps.packagingState} onChange={(e) => setPickupState((p) => ({ ...p, [m._id]: { ...ps, packagingState: e.target.value } }))} className="px-2.5 py-1.5 border rounded-lg bg-white">
                          <option value="GOOD">Emballage : Bon état</option>
                          <option value="MINOR_DAMAGE">Légèrement abîmé</option>
                          <option value="DAMAGED">Endommagé</option>
                        </select>
                        <label className="px-3 py-1.5 bg-white border border-dashed border-purple-300 rounded-lg cursor-pointer text-center font-bold text-purple-700">
                          <Camera size={12} className="inline mr-1" /> {ps.photoUrl ? '✓ Photo jointe' : 'Photo colis'}
                          <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadSinglePhoto(e.target.files?.[0], (u) => setPickupState((p) => ({ ...p, [m._id]: { ...ps, photoUrl: u } })))} />
                        </label>
                        <input type="text" placeholder="Observation / anomalie..." value={ps.anomaly} onChange={(e) => setPickupState((p) => ({ ...p, [m._id]: { ...ps, anomaly: e.target.value } }))} className="px-2.5 py-1.5 border rounded-lg bg-white" />
                      </div>
                      <button type="submit" disabled={busyId === m._id} className="px-4 py-2 bg-purple-700 hover:bg-purple-800 text-white rounded-xl font-bold">
                        Confirmer récupération du colis
                      </button>
                    </form>
                  )}

                  {/* ÉTAPE 5 : Progression livraison */}
                  {['PICKED_UP', 'OUT_FOR_DELIVERY', 'DRIVER_ARRIVED'].includes(m.status) && (
                    <div className="flex flex-wrap gap-2">
                      {m.status === 'PICKED_UP' && (
                        <button type="button" disabled={busyId === m._id} onClick={() => handleUpdateTransit(m._id, 'OUT_FOR_DELIVERY')} className="px-3.5 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl font-bold">
                          Démarrer livraison (En route)
                        </button>
                      )}
                      {['PICKED_UP', 'OUT_FOR_DELIVERY'].includes(m.status) && (
                        <button type="button" disabled={busyId === m._id} onClick={() => handleUpdateTransit(m._id, 'DRIVER_ARRIVED')} className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold">
                          Je suis arrivé chez l&apos;acheteur
                        </button>
                      )}
                      <button type="button" disabled={busyId === m._id} onClick={() => handleUpdateTransit(m._id, 'DELAY_ALERT')} className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold flex items-center gap-1">
                        <Clock size={13} /> Signaler un retard / difficulté
                      </button>
                    </div>
                  )}

                  {/* ÉTAPE 6 & 7 : Encaissement COD + OTP */}
                  {['PICKED_UP', 'OUT_FOR_DELIVERY', 'DRIVER_ARRIVED', 'PAYMENT_PENDING'].includes(m.status) && (
                    <form onSubmit={(e) => handleCollectAndDeliver(e, m._id)} className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-extrabold text-emerald-950 flex items-center gap-1.5">
                          <KeyRound size={15} /> Étape 6 &amp; 7 : Encaissement ({formatPrice(expected)}) &amp; Code OTP acheteur
                        </p>
                        <button type="button" onClick={() => handleResendOtp(m._id)} className="text-emerald-800 underline font-bold text-[11px]">
                          Renvoyer OTP au client
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <select value={cs.paymentChannel} onChange={(e) => setCollectState((p) => ({ ...p, [m._id]: { ...cs, paymentChannel: e.target.value } }))} className="px-3 py-2 border rounded-xl bg-white font-bold">
                          <option value="CASH">💵 Espèces (Cash)</option>
                          <option value="MTN_MOMO">🟡 MTN Mobile Money</option>
                          <option value="ORANGE_MONEY">🟠 Orange Money</option>
                          <option value="OTHER">💳 Autre moyen local</option>
                        </select>
                        {['MTN_MOMO', 'ORANGE_MONEY', 'OTHER'].includes(cs.paymentChannel) && (
                          <>
                            <input type="text" placeholder="Réf transaction MoMo *" value={cs.transactionRef} onChange={(e) => setCollectState((p) => ({ ...p, [m._id]: { ...cs, transactionRef: e.target.value } }))} className="px-3 py-2 border rounded-xl bg-white" />
                            <button type="button" disabled={busyId === m._id} onClick={() => handleInitiateMomo(m)} className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold flex items-center justify-center gap-1">
                              <Smartphone size={13} /> Débiter client iKeepay
                            </button>
                          </>
                        )}
                        <input
                          type="text"
                          maxLength={6}
                          required
                          placeholder="Code OTP 6 chiffres *"
                          value={cs.deliveryCode}
                          onChange={(e) => setCollectState((p) => ({ ...p, [m._id]: { ...cs, deliveryCode: e.target.value } }))}
                          className="px-3 py-2 border rounded-xl bg-white font-mono text-center tracking-widest font-bold"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <input type="text" placeholder="Observation encaissement..." value={cs.observation} onChange={(e) => setCollectState((p) => ({ ...p, [m._id]: { ...cs, observation: e.target.value } }))} className="flex-1 min-w-[200px] px-3 py-2 border rounded-xl bg-white" />
                        <button type="submit" disabled={busyId === m._id} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-extrabold">
                          Valider paiement &amp; Livrer (OTP)
                        </button>
                      </div>
                    </form>
                  )}

                  {/* ÉTAPE 9 : Livraison échouée / Retour vendeur */}
                  {['DRIVER_ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DRIVER_ARRIVED', 'PAYMENT_PENDING'].includes(m.status) && (
                    <details className="bg-red-50/70 border border-red-200 rounded-xl p-3">
                      <summary className="cursor-pointer font-bold text-red-800 flex items-center gap-1.5">
                        <AlertTriangle size={14} /> Signaler un échec de livraison / Refus client / Retour au vendeur
                      </summary>
                      <form onSubmit={(e) => handleFailDelivery(e, m._id)} className="mt-3 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <select value={fs.reason} onChange={(e) => setFailState((p) => ({ ...p, [m._id]: { ...fs, reason: e.target.value } }))} className="px-3 py-2 border rounded-lg bg-white">
                            {FAIL_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                          </select>
                          <input type="text" placeholder="Observation détaillée..." value={fs.observation} onChange={(e) => setFailState((p) => ({ ...p, [m._id]: { ...fs, observation: e.target.value } }))} className="px-3 py-2 border rounded-lg bg-white" />
                          <label className="px-3 py-2 bg-white border border-dashed border-red-300 rounded-lg cursor-pointer text-center font-semibold text-red-700">
                            {fs.photoUrl ? '✓ Preuve jointe' : 'Photo preuve'}
                            <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadSinglePhoto(e.target.files?.[0], (u) => setFailState((p) => ({ ...p, [m._id]: { ...fs, photoUrl: u } })))} />
                          </label>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 font-bold text-red-900">
                            <input type="checkbox" checked={Boolean(fs.returnToVendor)} onChange={(e) => setFailState((p) => ({ ...p, [m._id]: { ...fs, returnToVendor: e.target.checked } }))} />
                            Retourner immédiatement le colis au vendeur
                          </label>
                          <button type="submit" disabled={busyId === m._id} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold">
                            Enregistrer échec / retour
                          </button>
                        </div>
                      </form>
                    </details>
                  )}
                </div>
              );
            })}
            {activeMissions.length === 0 && (
              <div className="bg-white border rounded-2xl p-10 text-center text-sm text-slate-400">
                Aucune mission locale en cours pour le moment.
              </div>
            )}
          </div>
        )}

        {/* ONGLET 2 : FINANCES & REVERSEMENTS */}
        {tab === 'finances' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Total COD encaissé</p><p className="text-lg font-black mt-1">{formatPrice(k.collectedTotalXaf || 0)}</p></div>
              <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Espèces encaissées</p><p className="text-lg font-black text-amber-700 mt-1">{formatPrice(k.cashCollectedXaf || 0)}</p></div>
              <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">MoMo encaissés</p><p className="text-lg font-black text-indigo-700 mt-1">{formatPrice(k.momoCollectedXaf || 0)}</p></div>
              <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-slate-500">Montants reversés</p><p className="text-lg font-black text-emerald-700 mt-1">{formatPrice(k.remittedXaf || 0)}</p></div>
              <div className="bg-red-50 border border-red-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-red-700">Restant à reverser</p><p className="text-lg font-black text-red-700 mt-1">{formatPrice(k.remainingToRemitXaf || 0)}</p></div>
            </div>

            <form onSubmit={handleDeclareRemit} className="bg-white border rounded-2xl p-5 space-y-4 text-xs">
              <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2"><Wallet size={16} className="text-emerald-600" /> Déclarer un reversement (Espèces / encaissements à reverser)</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input type="text" placeholder="Référence versement / bordereau..." value={remitRef} onChange={(e) => setRemitRef(e.target.value)} className="px-3 py-2 border rounded-xl" />
                <label className="px-3 py-2 border border-dashed rounded-xl cursor-pointer font-semibold text-center">
                  {remitProofUrl ? '✓ Justificatif prêt' : 'Joindre justificatif reversement'}
                  <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadSinglePhoto(e.target.files?.[0], setRemitProofUrl)} />
                </label>
                <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center justify-center gap-1.5">
                  <Send size={14} /> Déclarer reversement ({remitSelectedIds.length} cmd)
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="p-2 text-left">Reverser</th>
                      <th className="p-2 text-left">Commande</th>
                      <th className="p-2 text-left">Canal</th>
                      <th className="p-2 text-right">Encaissé</th>
                      <th className="p-2 text-right">Part livreur</th>
                      <th className="p-2 text-right">Net à reverser</th>
                      <th className="p-2 text-left">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {transactions.map((t) => {
                      const canSelect = t.remittanceStatus === 'COLLECTED_PENDING_REMITTANCE';
                      const checked = remitSelectedIds.includes(t.orderId);
                      return (
                        <tr key={t.orderId}>
                          <td className="p-2">
                            {canSelect && (
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => setRemitSelectedIds((p) => e.target.checked ? [...p, t.orderId] : p.filter((x) => x !== t.orderId))}
                              />
                            )}
                          </td>
                          <td className="p-2 font-mono font-bold">{t.orderNumber}</td>
                          <td className="p-2">{t.channel} {t.ikeepayVerified ? '✓' : ''}</td>
                          <td className="p-2 text-right font-bold">{formatPrice(t.amount)}</td>
                          <td className="p-2 text-right text-emerald-700">{formatPrice(t.driverFee)}</td>
                          <td className="p-2 text-right font-bold text-red-700">{formatPrice(t.dueToRemit)}</td>
                          <td className="p-2">{t.remittanceStatus}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </form>
          </div>
        )}

        {/* ONGLET 3 : HISTORIQUE & AVIS REÇUS */}
        {tab === 'history' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border rounded-2xl p-5 space-y-3 text-xs">
              <h3 className="font-extrabold text-sm text-slate-900">Historique des missions ({historyMissions.length})</h3>
              {historyMissions.map((m) => (
                <div key={m._id} className="p-3 rounded-xl bg-slate-50 border flex justify-between gap-2">
                  <div>
                    <p className="font-mono font-bold">#{m.orderNumber} — {m.status}</p>
                    <p className="text-slate-500">{m.user?.fullName} • {m.city}</p>
                  </div>
                  <span className="font-bold text-emerald-700">{formatPrice(m.totalAmount)}</span>
                </div>
              ))}
              {historyMissions.length === 0 && <p className="text-slate-400">Aucune mission archivée.</p>}
            </div>

            <div className="bg-white border rounded-2xl p-5 space-y-3 text-xs">
              <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5"><Star size={15} className="text-amber-500" /> Évaluations reçues ({ratingsHistory.length})</h3>
              {ratingsHistory.map((r, i) => (
                <div key={i} className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex justify-between">
                  <div>
                    <p className="font-bold text-slate-900">{r.buyerName} (#{r.orderNumber})</p>
                    <p className="text-slate-600">{r.comment || 'Aucun commentaire'}</p>
                  </div>
                  <span className="text-amber-500 font-black">{'★'.repeat(r.rating)}</span>
                </div>
              ))}
              {ratingsHistory.length === 0 && <p className="text-slate-400">Aucune évaluation client reçue pour le moment.</p>}
            </div>
          </div>
        )}

        {/* ONGLET 4 : REMISES INTERNATIONALES FINALES */}
        {tab === 'intl' && (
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
                      value={collectState[o._id]?.intlOtp || ''}
                      onChange={(e) => setCollectState((p) => ({ ...p, [o._id]: { ...(p[o._id] || {}), intlOtp: e.target.value } }))}
                      className="px-3 py-1.5 border rounded-lg font-mono w-32 text-center"
                    />
                    <button type="button" onClick={() => handleIntlOtp(o, collectState[o._id]?.intlOtp || '')} className="px-4 py-1.5 bg-indigo-600 text-white rounded-lg font-bold">
                      Valider OTP Transitaire
                    </button>
                  </div>
                )}
              </div>
            ))}
            {intlOrders.length === 0 && <div className="bg-white border rounded-2xl p-8 text-center text-sm text-slate-400">Aucune remise internationale assignée.</div>}
          </div>
        )}
      </div>
    </div>
  );
};

export default DeliveryDashboard;
