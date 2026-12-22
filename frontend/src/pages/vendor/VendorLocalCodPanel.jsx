import React, { useState, useEffect } from 'react';
import {
  PackageCheck, Truck, UserPlus, CheckCircle, XCircle, AlertCircle,
  Download, Phone, Upload, RefreshCw, MessageSquare, Zap, Users
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';

const LOCAL_STATUS_LABEL = {
  AWAITING_VENDOR_CONFIRMATION: { label: 'En attente confirmation vendeur', cls: 'bg-amber-100 text-amber-800' },
  PENDING: { label: 'Nouvelle commande', cls: 'bg-amber-100 text-amber-800' },
  CONFIRMED: { label: 'Commande acceptée', cls: 'bg-blue-100 text-blue-800' },
  PREPARING: { label: 'En préparation', cls: 'bg-indigo-100 text-indigo-800' },
  READY_FOR_DELIVERY: { label: 'Prête pour livraison', cls: 'bg-cyan-100 text-cyan-800' },
  AWAITING_DRIVER_ASSIGNMENT: { label: 'En attente livreur', cls: 'bg-yellow-100 text-yellow-800' },
  DRIVER_ASSIGNED: { label: 'Livraison attribuée', cls: 'bg-sky-100 text-sky-800' },
  DRIVER_ACCEPTED: { label: 'Livraison acceptée', cls: 'bg-teal-100 text-teal-800' },
  PICKED_UP: { label: 'Colis récupéré', cls: 'bg-purple-100 text-purple-800' },
  OUT_FOR_DELIVERY: { label: 'En cours de livraison', cls: 'bg-orange-100 text-orange-800' },
  DRIVER_ARRIVED: { label: 'Livreur arrivé', cls: 'bg-orange-200 text-orange-900' },
  PAYMENT_PENDING: { label: 'Paiement en attente', cls: 'bg-amber-200 text-amber-900' },
  DELIVERED_PAID: { label: 'Livrée et payée', cls: 'bg-emerald-100 text-emerald-800' },
  DELIVERED: { label: 'Livrée', cls: 'bg-emerald-100 text-emerald-800' },
  COMPLETED: { label: 'Terminée', cls: 'bg-emerald-200 text-emerald-900' },
  DELIVERY_FAILED: { label: 'Livraison échouée', cls: 'bg-red-100 text-red-700' },
  RETURNED_TO_VENDOR: { label: 'Retour au vendeur', cls: 'bg-rose-100 text-rose-800' },
  REFUSED: { label: 'Refusée par le vendeur', cls: 'bg-red-100 text-red-700' },
  CANCELLED: { label: 'Annulée', cls: 'bg-gray-100 text-gray-700' }
};

const VendorLocalCodPanel = ({ token, toast, formatPrice }) => {
  const [orders, setOrders] = useState([]);
  const [metrics, setMetrics] = useState({});
  const [ownDrivers, setOwnDrivers] = useState([]);
  const [candidatesByOrder, setCandidatesByOrder] = useState({});
  const [selectedDriverByOrder, setSelectedDriverByOrder] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [prepPhotos, setPrepPhotos] = useState({});
  const [prepNotes, setPrepNotes] = useState({});
  const [showAddDriver, setShowAddDriver] = useState(false);
  const [driverForm, setDriverForm] = useState({
    fullName: '', email: '', password: '', phone: '', city: 'Douala', quarter: '', vehicleType: 'MOTO'
  });

  const cfg = { headers: { Authorization: `Bearer ${token}` } };

  const loadData = async () => {
    try {
      setLoading(true);
      const [oRes, dRes] = await Promise.all([
        axios.get(`${API_URL}/api/local-cod/vendor/orders`, cfg),
        axios.get(`${API_URL}/api/local-cod/vendor/drivers`, cfg)
      ]);
      setOrders(oRes.data?.orders || []);
      setMetrics(oRes.data?.metrics || {});
      setOwnDrivers(dRes.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement commandes locales');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) loadData();
  }, [token]);

  const handleRespond = async (orderId, action) => {
    let reason = '';
    let message = '';
    if (action === 'REFUSE') {
      reason = window.prompt('Motif du refus de la commande :') || '';
      if (!reason.trim()) return;
    } else if (action === 'REQUEST_INFO') {
      message = window.prompt('Question ou confirmation supplémentaire à demander à l\'acheteur :') || '';
      if (!message.trim()) return;
    }
    try {
      setBusyId(orderId);
      await axios.put(`${API_URL}/api/local-cod/vendor/orders/${orderId}/respond`, { action, reason, message }, cfg);
      toast.success(action === 'ACCEPT' ? 'Commande acceptée ! Préparez le colis.' : action === 'REFUSE' ? 'Commande refusée.' : 'Demande envoyée à l\'acheteur.');
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action impossible');
    } finally {
      setBusyId('');
    }
  };

  const handleUploadPrepPhoto = async (orderId, file) => {
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await axios.post(`${API_URL}/api/upload/file`, fd, {
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' }
      });
      const url = data.url || data.fileUrl;
      if (url) {
        setPrepPhotos((p) => ({ ...p, [orderId]: [...(p[orderId] || []), url] }));
        toast.success('Photo de préparation ajoutée');
      }
    } catch {
      toast.error('Erreur téléversement photo');
    }
  };

  const handlePrepareReady = async (orderId) => {
    try {
      setBusyId(orderId);
      await axios.put(`${API_URL}/api/local-cod/vendor/orders/${orderId}/prepare`, {
        productVerified: true,
        qtyVerified: true,
        conditionChecked: true,
        packagingConfirmed: true,
        photos: prepPhotos[orderId] || [],
        notes: prepNotes[orderId] || '',
        markReady: true
      }, cfg);
      toast.success('Commande marquée prête pour livraison ! L\'acheteur a été notifié.');
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur préparation');
    } finally {
      setBusyId('');
    }
  };

  const loadCandidatesForOrder = async (orderId) => {
    try {
      const { data } = await axios.get(`${API_URL}/api/local-cod/drivers/candidates`, {
        params: { orderId },
        ...cfg
      });
      setCandidatesByOrder((p) => ({ ...p, [orderId]: data || [] }));
      if ((data || []).length > 0 && !selectedDriverByOrder[orderId]) {
        setSelectedDriverByOrder((p) => ({ ...p, [orderId]: data[0]._id }));
      }
    } catch {
      toast.error('Impossible de charger les livreurs disponibles');
    }
  };

  const handleAssignDriver = async (orderId, mode) => {
    try {
      setBusyId(orderId);
      const driverUserId = selectedDriverByOrder[orderId];
      await axios.post(`${API_URL}/api/local-cod/orders/${orderId}/assign-driver`, {
        mode,
        driverUserId: mode === 'AUTO' ? undefined : driverUserId
      }, cfg);
      toast.success('Livreur attribué et notifié !');
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible d\'attribuer le livreur');
    } finally {
      setBusyId('');
    }
  };

  const handleCreateOwnDriver = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`${API_URL}/api/local-cod/vendor/drivers`, driverForm, cfg);
      toast.success('Votre livreur interne a été créé avec son espace personnel');
      setShowAddDriver(false);
      setDriverForm({ fullName: '', email: '', password: '', phone: '', city: 'Douala', quarter: '', vehicleType: 'MOTO' });
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur création livreur');
    }
  };

  const exportCsv = () => {
    const rows = [
      ['Reference', 'Date', 'Client', 'Telephone', 'Ville/Quartier', 'Statut', 'Paiement', 'Total Attendu', 'Encaisse', 'Commission', 'Net Vendeur', 'Statut Reversement'],
      ...orders.map((o) => [
        o.orderNumber,
        new Date(o.createdAt).toLocaleDateString('fr-FR'),
        o.user?.fullName || o.guestCheckout?.name || '',
        o.phone || '',
        `${o.city || ''} ${o.quarter || ''}`.trim(),
        o.status,
        o.paymentMethod,
        o.vendorSummary?.expectedTotal || o.totalAmount,
        o.vendorSummary?.collectedAmount || 0,
        o.vendorSummary?.commissionAmount || 0,
        o.vendorSummary?.netVendorAmount || 0,
        o.vendorSummary?.remittanceStatus || ''
      ])
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rapport-cod-vendeur-${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* KPIs Financiers & Opérationnels COD */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white border rounded-xl p-4">
          <p className="text-[11px] font-bold text-gray-500 uppercase">Encaissements COD</p>
          <p className="text-lg font-black text-emerald-600 mt-1">{formatPrice(metrics.totalCodCollected || 0)}</p>
          <p className="text-[11px] text-gray-400">Attendu en cours : {formatPrice(metrics.totalCodExpected || 0)}</p>
        </div>
        <div className="bg-white border rounded-xl p-4">
          <p className="text-[11px] font-bold text-gray-500 uppercase">Reversements reçus</p>
          <p className="text-lg font-black text-indigo-600 mt-1">{formatPrice(metrics.totalRemittedToVendor || 0)}</p>
          <p className="text-[11px] text-amber-600 font-semibold">En attente : {formatPrice(metrics.pendingRemittanceToVendor || 0)}</p>
        </div>
        <div className="bg-white border rounded-xl p-4">
          <p className="text-[11px] font-bold text-gray-500 uppercase">Commissions plateforme</p>
          <p className="text-lg font-black text-gray-900 mt-1">{formatPrice(metrics.totalCommission || 0)}</p>
        </div>
        <div className="bg-white border rounded-xl p-4">
          <p className="text-[11px] font-bold text-gray-500 uppercase">Livrées / Refusées</p>
          <p className="text-lg font-black text-gray-900 mt-1">
            <span className="text-emerald-600">{metrics.deliveredCount || 0}</span> / <span className="text-red-500">{metrics.refusedCount || 0}</span>
          </p>
        </div>
      </div>

      {/* Barre d'actions vendeur */}
      <div className="bg-white border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-gray-600">
          <Users size={16} className="text-indigo-600" />
          <span>Vos livreurs internes ({ownDrivers.length}) : {ownDrivers.map((d) => d.fullName).join(', ') || 'Aucun'}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowAddDriver((p) => !p)} className="px-3 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-xl text-xs font-bold flex items-center gap-1.5">
            <UserPlus size={14} /> Ajouter mon livreur
          </button>
          <button type="button" onClick={exportCsv} className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Download size={14} /> Télécharger rapport COD
          </button>
          <button type="button" onClick={loadData} className="px-3 py-2 border rounded-xl text-xs font-bold flex items-center gap-1">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Actualiser
          </button>
        </div>
      </div>

      {/* Formulaire ajout livreur interne vendeur */}
      {showAddDriver && (
        <form onSubmit={handleCreateOwnDriver} className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 space-y-3 text-xs">
          <h4 className="font-bold text-indigo-950">Créer un livreur rattaché à votre boutique</h4>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input type="text" required placeholder="Nom complet *" value={driverForm.fullName} onChange={(e) => setDriverForm((p) => ({ ...p, fullName: e.target.value }))} className="px-3 py-2 border rounded-lg bg-white" />
            <input type="text" required placeholder="Téléphone *" value={driverForm.phone} onChange={(e) => setDriverForm((p) => ({ ...p, phone: e.target.value }))} className="px-3 py-2 border rounded-lg bg-white" />
            <input type="email" required placeholder="Email connexion *" value={driverForm.email} onChange={(e) => setDriverForm((p) => ({ ...p, email: e.target.value }))} className="px-3 py-2 border rounded-lg bg-white" />
            <input type="password" required placeholder="Mot de passe *" value={driverForm.password} onChange={(e) => setDriverForm((p) => ({ ...p, password: e.target.value }))} className="px-3 py-2 border rounded-lg bg-white" />
            <input type="text" placeholder="Ville" value={driverForm.city} onChange={(e) => setDriverForm((p) => ({ ...p, city: e.target.value }))} className="px-3 py-2 border rounded-lg bg-white" />
            <input type="text" placeholder="Quartier / Zone" value={driverForm.quarter} onChange={(e) => setDriverForm((p) => ({ ...p, quarter: e.target.value }))} className="px-3 py-2 border rounded-lg bg-white" />
            <select value={driverForm.vehicleType} onChange={(e) => setDriverForm((p) => ({ ...p, vehicleType: e.target.value }))} className="px-3 py-2 border rounded-lg bg-white">
              <option value="MOTO">Moto</option>
              <option value="VOITURE">Voiture</option>
              <option value="CAMIONNETTE">Camionnette</option>
            </select>
            <button type="submit" className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-bold">Enregistrer livreur</button>
          </div>
        </form>
      )}

      {/* Liste des commandes locales COD */}
      <div className="space-y-4">
        {orders.map((o) => {
          const st = LOCAL_STATUS_LABEL[o.status] || { label: o.status, cls: 'bg-gray-100 text-gray-800' };
          const candidates = candidatesByOrder[o._id] || [];
          const canConfirm = ['AWAITING_VENDOR_CONFIRMATION', 'PENDING'].includes(o.status) && o.localCod?.vendorDecision !== 'ACCEPTED';
          const canPrepare = ['CONFIRMED', 'PREPARING'].includes(o.status);
          const canAssign = ['READY_FOR_DELIVERY', 'AWAITING_DRIVER_ASSIGNMENT', 'CONFIRMED'].includes(o.status);
          return (
            <div key={o._id} className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-extrabold text-sm text-gray-900">#{o.orderNumber}</span>
                    <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${st.cls}`}>{st.label}</span>
                    {o.localCod?.isCod && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">💵 COD à la livraison</span>
                    )}
                  </div>
                  <p className="text-gray-600 mt-1">
                    Acheteur : <strong>{o.user?.fullName || o.guestCheckout?.name}</strong> • Tél :{' '}
                    <a href={`tel:${o.phone || o.user?.phone}`} className="text-blue-600 font-bold underline">{o.phone || o.user?.phone}</a>
                  </p>
                  <p className="text-gray-500">
                    Adresse : {o.shippingAddress} {o.quarter ? `(${o.quarter})` : ''} — {o.city}
                    {o.addressDirections ? ` • Repère : ${o.addressDirections}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-black text-orange-600">{formatPrice(o.vendorSummary?.expectedTotal || o.totalAmount)}</p>
                  <p className="text-[11px] text-gray-500">Produits: {formatPrice(o.vendorSummary?.itemsAmount || 0)} • Livraison: {formatPrice(o.vendorSummary?.deliveryFee || 0)}</p>
                  <p className="text-[11px] text-emerald-700 font-bold">Net vendeur: {formatPrice(o.vendorSummary?.netVendorAmount || 0)} ({o.vendorSummary?.remittanceStatus})</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {o.items?.map((it, i) => (
                  <span key={i} className="bg-gray-100 px-2.5 py-1 rounded-lg font-medium">
                    {it.name} x{it.quantity} ({formatPrice(it.price * it.quantity)})
                  </span>
                ))}
              </div>

              {/* Actions Étape 2 : Accepter / Refuser / Demander confirmation */}
              {canConfirm && (
                <div className="flex flex-wrap gap-2 pt-2 border-t">
                  <button type="button" disabled={busyId === o._id} onClick={() => handleRespond(o._id, 'ACCEPT')} className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1">
                    <CheckCircle size={14} /> Accepter &amp; vérifier stock
                  </button>
                  <button type="button" disabled={busyId === o._id} onClick={() => handleRespond(o._id, 'REQUEST_INFO')} className="px-3.5 py-2 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-xl font-bold flex items-center gap-1">
                    <MessageSquare size={14} /> Demander confirmation
                  </button>
                  <button type="button" disabled={busyId === o._id} onClick={() => handleRespond(o._id, 'REFUSE')} className="px-3.5 py-2 bg-red-100 hover:bg-red-200 text-red-700 rounded-xl font-bold flex items-center gap-1">
                    <XCircle size={14} /> Refuser (motif)
                  </button>
                </div>
              )}

              {/* Actions Étape 2b : Préparation colis */}
              {canPrepare && (
                <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl space-y-2">
                  <p className="font-bold text-indigo-950 flex items-center gap-1"><PackageCheck size={14} /> Préparation &amp; Emballage du colis</p>
                  <div className="flex flex-wrap gap-2 items-center">
                    <label className="px-3 py-1.5 bg-white border border-dashed border-indigo-300 rounded-lg cursor-pointer font-semibold text-indigo-700">
                      <Upload size={12} className="inline mr-1" /> Photo colis ({(prepPhotos[o._id] || []).length})
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadPrepPhoto(o._id, e.target.files?.[0])} />
                    </label>
                    <input type="text" placeholder="Note emballage / poids..." value={prepNotes[o._id] || ''} onChange={(e) => setPrepNotes((p) => ({ ...p, [o._id]: e.target.value }))} className="flex-1 min-w-[180px] px-3 py-1.5 border rounded-lg bg-white" />
                    <button type="button" disabled={busyId === o._id} onClick={() => handlePrepareReady(o._id)} className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold">
                      Marquer prête pour livraison
                    </button>
                  </div>
                </div>
              )}

              {/* Actions Étape 3 : Attribution livreur */}
              {canAssign && (
                <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-sky-950 flex items-center gap-1"><Truck size={14} /> Attribution d&apos;un livreur local</span>
                    <div className="flex gap-2">
                      <button type="button" disabled={busyId === o._id} onClick={() => handleAssignDriver(o._id, 'AUTO')} className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-bold flex items-center gap-1">
                        <Zap size={12} /> Attribution auto zone
                      </button>
                      <button type="button" onClick={() => loadCandidatesForOrder(o._id)} className="px-3 py-1.5 bg-white border border-sky-300 text-sky-800 rounded-lg font-bold">
                        Choisir manuellement
                      </button>
                    </div>
                  </div>
                  {candidates.length > 0 && (
                    <div className="flex flex-wrap gap-2 items-center pt-1">
                      <select
                        value={selectedDriverByOrder[o._id] || ''}
                        onChange={(e) => setSelectedDriverByOrder((p) => ({ ...p, [o._id]: e.target.value }))}
                        className="flex-1 min-w-[220px] px-3 py-1.5 border rounded-lg bg-white"
                      >
                        {candidates.map((c) => (
                          <option key={c._id} value={c._id}>
                            {c.isVendorDriver ? '⭐ [Mon livreur] ' : ''}{c.fullName} • {c.city}{c.quarter ? `/${c.quarter}` : ''} • {c.vehicleType} • ★{c.rating} ({c.activeDeliveries} en cours)
                          </option>
                        ))}
                      </select>
                      <button type="button" disabled={busyId === o._id} onClick={() => handleAssignDriver(o._id, 'VENDOR_MANUAL')} className="px-4 py-1.5 bg-gray-900 text-white rounded-lg font-bold">
                        Affecter ce livreur
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Livreur assigné */}
              {o.localDeliveryAgent && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-gray-50 rounded-xl text-[11px]">
                  <span>
                    Livreur assigné : <strong>{o.localDeliveryAgent.fullName}</strong> ({o.localDeliveryAgent.deliveryProfile?.vehicleType || 'MOTO'}) • {o.localDeliveryAgent.phone}
                  </span>
                  {o.localDeliveryAgent.phone && (
                    <a href={`tel:${o.localDeliveryAgent.phone}`} className="text-blue-600 font-bold flex items-center gap-1 hover:underline">
                      <Phone size={12} /> Appeler le livreur
                    </a>
                  )}
                </div>
              )}

              {/* Motif échec / retour */}
              {o.localCod?.failedAttempts?.length > 0 && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-[11px] text-red-800 flex items-start gap-2">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <div>
                    <strong>Incident livraison :</strong> {o.localCod.failedAttempts[o.localCod.failedAttempts.length - 1].reason} — {o.localCod.failedAttempts[o.localCod.failedAttempts.length - 1].observation}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {!loading && orders.length === 0 && (
          <div className="bg-white border rounded-xl p-10 text-center text-sm text-gray-400">
            Aucune commande locale physique pour le moment.
          </div>
        )}
      </div>
    </div>
  );
};

export default VendorLocalCodPanel;
