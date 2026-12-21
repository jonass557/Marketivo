import React, { useState, useEffect } from 'react';
import {
  Truck, Phone, Key, RefreshCw, XCircle, AlertTriangle, Star,
  CheckCircle, Clock, ShieldCheck, MapPin
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../config/api';

const LOCAL_STATUS_META = {
  AWAITING_VENDOR_CONFIRMATION: { label: 'En attente de confirmation vendeur', cls: 'bg-amber-100 text-amber-800' },
  PENDING: { label: 'Nouvelle commande', cls: 'bg-amber-100 text-amber-800' },
  CONFIRMED: { label: 'Commande acceptée', cls: 'bg-blue-100 text-blue-800' },
  PREPARING: { label: 'En préparation', cls: 'bg-indigo-100 text-indigo-800' },
  READY_FOR_DELIVERY: { label: 'Prête pour livraison', cls: 'bg-cyan-100 text-cyan-800' },
  AWAITING_DRIVER_ASSIGNMENT: { label: 'Recherche de livreur en cours', cls: 'bg-yellow-100 text-yellow-800' },
  DRIVER_ASSIGNED: { label: 'Livraison attribuée', cls: 'bg-sky-100 text-sky-800' },
  DRIVER_ACCEPTED: { label: 'Livreur en chemin vers le vendeur', cls: 'bg-teal-100 text-teal-800' },
  PICKED_UP: { label: 'Colis récupéré par le livreur', cls: 'bg-purple-100 text-purple-800' },
  OUT_FOR_DELIVERY: { label: 'En cours de livraison', cls: 'bg-orange-100 text-orange-800' },
  DRIVER_ARRIVED: { label: 'Livreur arrivé à destination', cls: 'bg-orange-200 text-orange-900' },
  PAYMENT_PENDING: { label: 'Paiement à effectuer', cls: 'bg-amber-200 text-amber-900' },
  DELIVERED_PAID: { label: 'Livrée et payée', cls: 'bg-emerald-100 text-emerald-800' },
  DELIVERED: { label: 'Livrée', cls: 'bg-emerald-100 text-emerald-800' },
  COMPLETED: { label: 'Terminée', cls: 'bg-emerald-200 text-emerald-900' },
  DELIVERY_FAILED: { label: 'Livraison échouée', cls: 'bg-red-100 text-red-700' },
  RETURNED_TO_VENDOR: { label: 'Retournée au vendeur', cls: 'bg-rose-100 text-rose-800' },
  REFUSED: { label: 'Refusée par le vendeur', cls: 'bg-red-100 text-red-700' },
  CANCELLED: { label: 'Annulée', cls: 'bg-gray-100 text-gray-700' }
};

const BuyerLocalOrdersTab = ({ user, formatPrice, toast, onOpenDispute }) => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [ratingForm, setRatingForm] = useState({});

  const cfg = { headers: { Authorization: `Bearer ${user?.token}` } };

  const loadLocalOrders = async () => {
    if (!user?.token) return;
    try {
      setLoading(true);
      const { data } = await axios.get(`${API_URL}/api/local-cod/buyer/orders`, cfg);
      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement commandes locales');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLocalOrders();
  }, [user?.token]);

  const handleCancel = async (orderId) => {
    const reason = window.prompt('Motif d\'annulation (optionnel) :') || '';
    try {
      setBusyId(orderId);
      await axios.put(`${API_URL}/api/local-cod/buyer/orders/${orderId}/cancel`, { reason }, cfg);
      toast.success('Commande locale annulée');
      loadLocalOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible d\'annuler cette commande');
    } finally {
      setBusyId('');
    }
  };

  const handleResendOtp = async (orderId) => {
    try {
      setBusyId(orderId);
      await axios.post(`${API_URL}/api/local-cod/driver/missions/${orderId}/otp/resend`, {}, cfg);
      toast.success('Un nouveau code OTP à 6 chiffres a été généré.');
      loadLocalOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur renvoi code OTP');
    } finally {
      setBusyId('');
    }
  };

  const handleRate = async (e, orderId) => {
    e.preventDefault();
    const f = ratingForm[orderId] || { vendorRating: 5, driverRating: 5, vendorComment: '', driverComment: '' };
    try {
      setBusyId(orderId);
      await axios.post(`${API_URL}/api/local-cod/buyer/orders/${orderId}/rate`, f, cfg);
      toast.success('Merci ! Vos évaluations vendeur et livreur ont été enregistrées.');
      loadLocalOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur enregistrement avis');
    } finally {
      setBusyId('');
    }
  };

  if (loading) {
    return <div className="bg-white rounded-2xl p-10 text-center text-sm text-gray-500">Chargement de vos commandes locales...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-r from-emerald-700 to-teal-700 text-white rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold flex items-center gap-2"><Truck size={20} /> Mes Commandes Locales &amp; Paiement à la Livraison (COD)</h2>
          <p className="text-xs text-emerald-100 mt-0.5">
            Suivez votre livreur en direct, consultez votre code OTP secret et réglez uniquement après vérification de votre colis.
          </p>
        </div>
        <button type="button" onClick={loadLocalOrders} className="px-3 py-2 bg-white/15 hover:bg-white/25 rounded-xl text-xs font-bold flex items-center gap-1.5">
          <RefreshCw size={14} /> Actualiser
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white border rounded-2xl p-10 text-center text-sm text-gray-400">
          Aucune commande locale enregistrée.
        </div>
      ) : (
        orders.map((o) => {
          const st = LOCAL_STATUS_META[o.status] || { label: o.status, cls: 'bg-gray-100 text-gray-800' };
          const settlement = o.localCod?.codSettlement || {};
          const expectedTotal = settlement.expectedAmountXaf || o.totalAmount || 0;
          const canCancel = !['PICKED_UP', 'OUT_FOR_DELIVERY', 'DRIVER_ARRIVED', 'DELIVERED_PAID', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUSED', 'RETURNED_TO_VENDOR'].includes(o.status);
          const isCompleted = ['DELIVERED_PAID', 'DELIVERED', 'COMPLETED'].includes(o.status);
          const driver = o.localDeliveryAgent;
          const rf = ratingForm[o._id] || { vendorRating: 5, driverRating: 5, vendorComment: '', driverComment: '' };

          return (
            <div key={o._id} className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4 text-xs shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-extrabold text-sm text-gray-900">#{o.orderNumber}</span>
                    <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${st.cls}`}>{st.label}</span>
                    {o.localCod?.isCod && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                        💵 {o.paymentStatus === 'PAID' ? 'Payée à la livraison' : 'Paiement à la réception (COD)'}
                      </span>
                    )}
                  </div>
                  <p className="text-gray-500 mt-1 flex items-center gap-1">
                    <MapPin size={12} /> {o.shippingAddress} {o.quarter ? `(${o.quarter})` : ''} — {o.city}
                    {o.addressDirections ? ` • Repère : ${o.addressDirections}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-base font-black text-orange-600">{formatPrice(expectedTotal)}</p>
                  <p className="text-[11px] text-gray-500">
                    Produits: {formatPrice(settlement.itemsAmountXaf ?? o.subTotal)} • Livraison: {formatPrice(o.shippingCost || 0)}
                  </p>
                </div>
              </div>

              {/* Code OTP acheteur (uniquement si pas encore clôturée / annulée) */}
              {!['COMPLETED', 'CANCELLED', 'REFUSED', 'RETURNED_TO_VENDOR'].includes(o.status) && o.deliveryCode && (
                <div className="bg-gradient-to-r from-amber-500 to-orange-500 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-extrabold text-sm flex items-center gap-1.5"><Key size={16} /> Code secret OTP de livraison</p>
                    <p className="text-[11px] text-amber-50 mt-0.5">
                      Vérifiez le produit et effectuez le paiement avant de communiquer ce code au livreur.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-black text-2xl tracking-widest bg-white/20 px-4 py-1.5 rounded-xl border border-white/30">
                      {o.deliveryCode}
                    </span>
                    <button type="button" disabled={busyId === o._id} onClick={() => handleResendOtp(o._id)} className="text-[11px] underline font-bold">
                      Régénérer
                    </button>
                  </div>
                </div>
              )}

              {/* Livreur assigné + Appeler */}
              {driver && (
                <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-sky-950">Livreur assigné : {driver.fullName}</p>
                    <p className="text-[11px] text-sky-800">
                      Véhicule : {driver.deliveryProfile?.vehicleType || 'MOTO'} • Note : {(driver.deliveryProfile?.rating || 5).toFixed(1)}★ • Tél : {driver.phone}
                    </p>
                  </div>
                  {driver.phone && (
                    <a href={`tel:${driver.phone}`} className="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold flex items-center gap-1.5">
                      <Phone size={13} /> Appeler le livreur
                    </a>
                  )}
                </div>
              )}

              {/* Historique paiement si payé */}
              {o.paymentStatus === 'PAID' && settlement.collectedAt && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 flex flex-wrap justify-between gap-2">
                  <span className="font-bold flex items-center gap-1.5">
                    <CheckCircle size={14} /> Paiement enregistré ({settlement.paymentChannel || 'CASH'}) : {formatPrice(settlement.collectedAmountXaf || expectedTotal)}
                  </span>
                  <span className="text-[11px]">
                    Le {new Date(settlement.collectedAt).toLocaleString('fr-FR')} {settlement.transactionRef ? `• Réf: ${settlement.transactionRef}` : ''}
                  </span>
                </div>
              )}

              {/* Suivi chronologique */}
              {(o.trackingHistory || []).length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <p className="font-bold text-gray-700 flex items-center gap-1"><Clock size={13} /> Historique de suivi</p>
                  <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                    {o.trackingHistory.slice().reverse().map((t, idx) => (
                      <div key={idx} className="flex justify-between gap-2 text-[11px] bg-gray-50 px-2.5 py-1.5 rounded-lg">
                        <span><strong>{t.status}</strong> — {t.description}</span>
                        <span className="text-gray-400 shrink-0">{new Date(t.timestamp).toLocaleString('fr-FR')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Actions acheteur */}
              <div className="flex flex-wrap gap-2 pt-2 border-t">
                {canCancel && (
                  <button type="button" disabled={busyId === o._id} onClick={() => handleCancel(o._id)} className="px-3.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 rounded-xl font-bold flex items-center gap-1">
                    <XCircle size={13} /> Annuler la commande
                  </button>
                )}
                <button type="button" onClick={() => onOpenDispute(o)} className="px-3.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl font-bold flex items-center gap-1">
                  <AlertTriangle size={13} /> Signaler un problème / Litige
                </button>
              </div>

              {/* Évaluation Vendeur & Livreur après livraison */}
              {isCompleted && !o.localCod?.ratings?.vendorRating && (
                <form onSubmit={(e) => handleRate(e, o._id)} className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                  <p className="font-extrabold text-slate-900 flex items-center gap-1.5"><Star size={14} className="text-amber-500" /> Évaluer votre expérience locale</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="font-bold text-slate-700 block">Note vendeur</label>
                      <select value={rf.vendorRating} onChange={(e) => setRatingForm((p) => ({ ...p, [o._id]: { ...rf, vendorRating: Number(e.target.value) } }))} className="w-full px-2.5 py-1.5 border rounded-lg bg-white">
                        {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
                      </select>
                      <input type="text" placeholder="Commentaire vendeur..." value={rf.vendorComment} onChange={(e) => setRatingForm((p) => ({ ...p, [o._id]: { ...rf, vendorComment: e.target.value } }))} className="w-full px-2.5 py-1.5 border rounded-lg bg-white" />
                    </div>
                    {driver && (
                      <div className="space-y-1.5">
                        <label className="font-bold text-slate-700 block">Note livreur ({driver.fullName})</label>
                        <select value={rf.driverRating} onChange={(e) => setRatingForm((p) => ({ ...p, [o._id]: { ...rf, driverRating: Number(e.target.value) } }))} className="w-full px-2.5 py-1.5 border rounded-lg bg-white">
                          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
                        </select>
                        <input type="text" placeholder="Commentaire livreur..." value={rf.driverComment} onChange={(e) => setRatingForm((p) => ({ ...p, [o._id]: { ...rf, driverComment: e.target.value } }))} className="w-full px-2.5 py-1.5 border rounded-lg bg-white" />
                      </div>
                    )}
                  </div>
                  <button type="submit" disabled={busyId === o._id} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold">
                    Envoyer mes évaluations
                  </button>
                </form>
              )}
              {o.localCod?.ratings?.vendorRating && (
                <div className="text-[11px] text-emerald-700 font-bold flex items-center gap-1.5">
                  <ShieldCheck size={13} /> Évalué : Vendeur {o.localCod.ratings.vendorRating}★ {o.localCod.ratings.driverRating ? `• Livreur ${o.localCod.ratings.driverRating}★` : ''}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
};

export default BuyerLocalOrdersTab;
