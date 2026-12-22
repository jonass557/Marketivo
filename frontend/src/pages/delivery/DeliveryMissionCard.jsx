import React, { useState } from 'react';
import {
  MapPin, Phone, Navigation, CheckCircle, XCircle, Camera, KeyRound,
  Smartphone, AlertTriangle, Clock, MessageCircle, Package, Eye, ChevronDown,
  ChevronUp, RotateCcw, ShieldCheck, Wallet
} from 'lucide-react';

export const DRIVER_STATUS_META = {
  DRIVER_ASSIGNED: { label: 'Nouvelle mission', cls: 'bg-sky-100 text-sky-800 border-sky-200' },
  AWAITING_ACCEPTANCE: { label: 'En attente d\'acceptation', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  DRIVER_ACCEPTED: { label: 'Acceptée (À récupérer)', cls: 'bg-teal-100 text-teal-800 border-teal-200' },
  EN_ROUTE_TO_VENDOR: { label: 'En route vers le vendeur', cls: 'bg-cyan-100 text-cyan-800 border-cyan-200' },
  ARRIVED_AT_VENDOR: { label: 'Arrivé chez le vendeur', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  PICKED_UP: { label: 'Colis récupéré', cls: 'bg-purple-100 text-purple-800 border-purple-200' },
  OUT_FOR_DELIVERY: { label: 'En route vers l\'acheteur', cls: 'bg-orange-100 text-orange-800 border-orange-200' },
  DRIVER_ARRIVED: { label: 'Arrivé chez l\'acheteur', cls: 'bg-amber-200 text-amber-900 border-amber-300' },
  PAYMENT_PENDING: { label: 'Paiement en attente', cls: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
  PAYMENT_DECLARED: { label: 'Paiement déclaré encaissé', cls: 'bg-lime-100 text-lime-800 border-lime-200' },
  PAYMENT_VERIFIED: { label: 'Paiement vérifié', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  DELIVERED_PAID: { label: 'Livrée & Payée', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  DELIVERED: { label: 'Livrée', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  COMPLETED: { label: 'Mission clôturée', cls: 'bg-emerald-200 text-emerald-900 border-emerald-300' },
  DELIVERY_FAILED: { label: 'Livraison échouée', cls: 'bg-red-100 text-red-700 border-red-200' },
  RETURN_REQUESTED: { label: 'Retour demandé', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  RETURNING_TO_VENDOR: { label: 'En cours de retour', cls: 'bg-rose-200 text-rose-900 border-rose-300' },
  RETURN_CONFIRMED: { label: 'Retour confirmé', cls: 'bg-slate-200 text-slate-800 border-slate-300' },
  RETURNED_TO_VENDOR: { label: 'Retournée au vendeur', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  REFUSED: { label: 'Refusée', cls: 'bg-red-100 text-red-700 border-red-200' }
};

export const FAIL_REASONS = [
  { value: 'BUYER_ABSENT', label: 'Acheteur absent' },
  { value: 'BUYER_UNREACHABLE', label: 'Acheteur injoignable' },
  { value: 'WRONG_ADDRESS', label: 'Adresse incorrecte' },
  { value: 'BUYER_REFUSED', label: 'Acheteur ayant refusé le colis' },
  { value: 'INSUFFICIENT_FUNDS', label: 'Acheteur ne disposant pas du montant demandé' },
  { value: 'DAMAGED_PARCEL', label: 'Produit endommagé' },
  { value: 'TRANSPORT_ISSUE', label: 'Problème de transport' },
  { value: 'OTHER', label: 'Autre motif' }
];

const DECLINE_REASONS = [
  'Hors de ma zone actuelle',
  'Charge maximale atteinte',
  'Panne ou problème véhicule',
  'Indisponible temporairement',
  'Autre motif'
];

const DeliveryMissionCard = ({
  mission: m,
  formatPrice,
  busyId,
  driverProfile,
  onRespond,
  onConfirmPickup,
  onUpdateTransit,
  onInitiateMomo,
  onRecordPayment,
  onCollectAndDeliver,
  onResendOtp,
  onFailDelivery,
  onConfirmReturn,
  onShareLocation,
  onOpenChat,
  uploadFile
}) => {
  const [showDetails, setShowDetails] = useState(false);
  const [showDeclineBox, setShowDeclineBox] = useState(false);
  const [declineReason, setDeclineReason] = useState(DECLINE_REASONS[0]);
  const [declineNote, setDeclineNote] = useState('');

  const [pickup, setPickup] = useState({
    parcelCount: m.localCod?.pickupVerification?.parcelCount || 1,
    packagingState: 'GOOD',
    photoUrl: '',
    observation: '',
    anomaly: ''
  });

  const [collect, setCollect] = useState({
    paymentChannel: m.isPrepaidOnline ? 'PREPAID_ONLINE' : (m.localCod?.codSettlement?.paymentChannel || 'CASH'),
    phoneNumber: m.phone || '',
    transactionRef: m.localCod?.codSettlement?.transactionRef || '',
    deliveryCode: '',
    observation: '',
    proofPhotoUrl: '',
    deliveryType: m.localCod?.deliveryType || 'HOME'
  });

  const [fail, setFail] = useState({
    reason: 'BUYER_ABSENT',
    observation: '',
    photoUrl: '',
    nextRetryScheduled: '',
    returnToVendor: false
  });

  const [returnForm, setReturnForm] = useState({
    photoUrl: '',
    observation: ''
  });

  const vendorObj = m.items?.[0]?.vendor || m.subOrders?.[0]?.vendor || {};
  const settlement = m.localCod?.codSettlement || {};
  const badge = DRIVER_STATUS_META[m.status] || { label: m.status, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
  const isAccountApproved = driverProfile?.approvalStatus === 'APPROVED';

  const pickupOrigin = [vendorObj.address, vendorObj.city].filter(Boolean).join(', ') || m.city || 'Douala';
  const buyerDest = [m.shippingAddress, m.quarter, m.city].filter(Boolean).join(', ');
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(pickupOrigin)}&destination=${encodeURIComponent(buyerDest)}`;

  const totalItemsQty = (m.items || []).reduce((acc, it) => acc + (Number(it.quantity) || 1), 0);
  const itemsDesc = (m.items || []).map((it) => `${it.name} (x${it.quantity})`).join(', ');
  const itemsAmount = settlement.itemsAmountXaf ?? Math.max(0, (m.subTotal || 0) - (m.discountAmount || 0));
  const deliveryFee = settlement.deliveryFeeXaf ?? (m.shippingCost || 0);
  const otherFees = m.otherFees || 0;
  const expectedToCollect = m.expectedToCollectXaf ?? (m.isPrepaidOnline ? 0 : (settlement.expectedAmountXaf || m.totalAmount || 0));
  const expectedEarning = m.expectedDriverEarningXaf || settlement.driverFeeXaf || deliveryFee;

  const isPickupStage = ['DRIVER_ACCEPTED', 'EN_ROUTE_TO_VENDOR', 'ARRIVED_AT_VENDOR'].includes(m.status);
  const isTransitStage = ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DRIVER_ARRIVED', 'PAYMENT_PENDING', 'PAYMENT_DECLARED', 'PAYMENT_VERIFIED', 'DELIVERY_FAILED'].includes(m.status);
  const isReturnStage = ['RETURN_REQUESTED', 'RETURNING_TO_VENDOR'].includes(m.status);
  const isClosed = ['COMPLETED', 'DELIVERED', 'DELIVERED_PAID', 'RETURNED_TO_VENDOR', 'RETURN_CONFIRMED', 'CANCELLED', 'REFUSED'].includes(m.status);

  return (
    <div className="bg-white rounded-2xl border shadow-sm p-4 sm:p-5 space-y-4">
      {/* En-tête Mission */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-black text-slate-900 text-sm">#{m.orderNumber}</span>
            <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${badge.cls}`}>{badge.label}</span>
            {m.isPrepaidOnline ? (
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px] font-bold flex items-center gap-1">
                <ShieldCheck size={12} /> Déjà payé en ligne
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                COD à encaisser
              </span>
            )}
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
              {m.localCod?.deliveryType === 'AGENCY' ? 'Retrait agence' : m.localCod?.deliveryType === 'PICKUP_POINT' ? 'Point de collecte' : 'Livraison à domicile'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {totalItemsQty} article(s) : <strong className="text-slate-700">{itemsDesc || 'Colis local'}</strong> • Distance ~{m.estimatedDistanceKm || 4.2} km ({m.estimatedDurationMin || 25} min)
          </p>
        </div>

        <div className="text-right">
          {m.isPrepaidOnline ? (
            <>
              <p className="text-[10px] font-bold text-indigo-600 uppercase">Reste à encaisser</p>
              <p className="text-lg font-black text-indigo-700">0 FCFA</p>
            </>
          ) : (
            <>
              <p className="text-[10px] font-bold text-slate-400 uppercase">Total à encaisser (verrouillé)</p>
              <p className="text-lg font-black text-orange-600">{formatPrice(expectedToCollect)}</p>
            </>
          )}
          <p className="text-[11px] font-bold text-emerald-700">Votre gain prévu : {formatPrice(expectedEarning)}</p>
        </div>
      </div>

      {/* Détails montants (Section 9) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border rounded-xl p-2.5 text-[11px]">
        <div><span className="text-slate-400">Prix produit :</span> <strong className="text-slate-800">{formatPrice(itemsAmount)}</strong></div>
        <div><span className="text-slate-400">Frais livraison :</span> <strong className="text-slate-800">{formatPrice(deliveryFee)}</strong></div>
        <div><span className="text-slate-400">Autres frais :</span> <strong className="text-slate-800">{formatPrice(otherFees)}</strong></div>
        <div><span className="text-slate-400">Circuit :</span> <strong className="text-slate-800">{settlement.circuit === 'DIRECT_TO_VENDOR' ? 'Direct Vendeur' : 'Marketplace'}</strong></div>
      </div>

      {/* Récupération Vendeur & Livraison Acheteur */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="bg-slate-50 border rounded-xl p-3 space-y-1.5">
          <p className="font-extrabold text-slate-700 flex items-center gap-1"><Package size={13} className="text-orange-500" /> Récupération (Vendeur)</p>
          <p className="font-bold text-slate-900">{vendorObj.shopName || 'Boutique vendeur'}</p>
          <p className="text-slate-600 flex items-start gap-1"><MapPin size={12} className="mt-0.5 flex-shrink-0 text-slate-400" /> {pickupOrigin}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {vendorObj.phone && (
              <a href={`tel:${vendorObj.phone}`} className="px-2.5 py-1 bg-white border rounded-lg text-blue-600 font-bold inline-flex items-center gap-1 hover:bg-blue-50">
                <Phone size={11} /> Appeler vendeur
              </a>
            )}
            {vendorObj.user && (
              <button type="button" onClick={() => onOpenChat(vendorObj.user, m)} className="px-2.5 py-1 bg-white border rounded-lg text-slate-700 font-bold inline-flex items-center gap-1 hover:bg-slate-100">
                <MessageCircle size={11} /> Discuter
              </button>
            )}
          </div>
        </div>

        <div className="bg-orange-50/60 border border-orange-200 rounded-xl p-3 space-y-1.5">
          <p className="font-extrabold text-orange-900 flex items-center gap-1"><MapPin size={13} className="text-orange-600" /> Destination (Acheteur)</p>
          <p className="font-bold text-slate-900">{m.user?.fullName || m.guestCheckout?.name || 'Client'}</p>
          <p className="text-slate-700">{m.city}{m.quarter ? ` • Quartier ${m.quarter}` : ''} — {m.shippingAddress}</p>
          {m.addressDirections && <p className="text-[11px] text-orange-800 italic">Repère : {m.addressDirections}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            {m.status !== 'DRIVER_ASSIGNED' && (m.phone || m.user?.phone) ? (
              <a href={`tel:${m.phone || m.user?.phone}`} className="px-2.5 py-1 bg-white border border-orange-200 rounded-lg text-orange-700 font-bold inline-flex items-center gap-1 hover:bg-orange-50">
                <Phone size={11} /> {m.phone || m.user?.phone}
              </a>
            ) : (
              <span className="px-2.5 py-1 bg-white/80 border rounded-lg text-slate-400 text-[10px] font-semibold">
                Téléphone acheteur visible après acceptation
              </span>
            )}
            {m.status !== 'DRIVER_ASSIGNED' && m.user?._id && (
              <button type="button" onClick={() => onOpenChat(m.user._id, m)} className="px-2.5 py-1 bg-white border border-orange-200 rounded-lg text-slate-700 font-bold inline-flex items-center gap-1 hover:bg-orange-50">
                <MessageCircle size={11} /> Message acheteur
              </button>
            )}
            <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="px-2.5 py-1 bg-blue-600 text-white rounded-lg font-bold inline-flex items-center gap-1 hover:bg-blue-700">
              <Navigation size={11} /> Itinéraire Maps
            </a>
            <button type="button" onClick={() => onOpenChat(null, m, 'ADMIN')} className="px-2.5 py-1 bg-white border rounded-lg text-slate-600 font-bold inline-flex items-center gap-1 hover:bg-slate-100">
              Admin
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 4 : ACCEPTER OU REFUSER NOUVELLE MISSION */}
      {m.status === 'DRIVER_ASSIGNED' && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-sky-900">Nouvelle mission attribuée — acceptez pour débloquer la récupération et le contact acheteur.</span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busyId === m._id || !isAccountApproved}
                onClick={() => onRespond(m._id, 'ACCEPT')}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1"
              >
                <CheckCircle size={14} /> Accepter la mission
              </button>
              <button
                type="button"
                disabled={busyId === m._id || !isAccountApproved}
                onClick={() => setShowDeclineBox((p) => !p)}
                className="px-4 py-2 bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 rounded-xl text-xs font-bold flex items-center gap-1"
              >
                <XCircle size={14} /> Refuser
              </button>
            </div>
          </div>

          {showDeclineBox && (
            <div className="bg-white border border-red-200 rounded-xl p-3 flex flex-wrap items-center gap-2 text-xs">
              <select value={declineReason} onChange={(e) => setDeclineReason(e.target.value)} className="px-3 py-1.5 border rounded-lg bg-white font-semibold">
                {DECLINE_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <input
                type="text"
                placeholder="Précision facultative..."
                value={declineNote}
                onChange={(e) => setDeclineNote(e.target.value)}
                className="flex-1 min-w-[160px] px-3 py-1.5 border rounded-lg"
              />
              <button
                type="button"
                disabled={busyId === m._id}
                onClick={() => onRespond(m._id, 'DECLINE', `${declineReason}${declineNote ? ` : ${declineNote}` : ''}`)}
                className="px-4 py-1.5 bg-red-600 text-white rounded-lg font-bold"
              >
                Confirmer le refus
              </button>
            </div>
          )}
        </div>
      )}

      {/* SECTION 6 : RÉCUPÉRATION CHEZ LE VENDEUR */}
      {isPickupStage && (
        <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-extrabold text-teal-900">Étape : Récupération chez le vendeur</h4>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" disabled={busyId === m._id} onClick={() => onUpdateTransit(m._id, 'EN_ROUTE_TO_VENDOR')} className={`px-3 py-1 rounded-lg font-bold border ${m.status === 'EN_ROUTE_TO_VENDOR' ? 'bg-cyan-600 text-white' : 'bg-white text-cyan-800'}`}>
                En route vers le vendeur
              </button>
              <button type="button" disabled={busyId === m._id} onClick={() => onUpdateTransit(m._id, 'ARRIVED_AT_VENDOR')} className={`px-3 py-1 rounded-lg font-bold border ${m.status === 'ARRIVED_AT_VENDOR' ? 'bg-indigo-600 text-white' : 'bg-white text-indigo-800'}`}>
                Arrivé chez le vendeur
              </button>
            </div>
          </div>

          <form onSubmit={(e) => { e.preventDefault(); onConfirmPickup(m._id, pickup); }} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input type="number" min="1" value={pickup.parcelCount} onChange={(e) => setPickup((p) => ({ ...p, parcelCount: e.target.value }))} placeholder="Nombre de colis" className="px-3 py-1.5 border rounded-lg bg-white" />
              <select value={pickup.packagingState} onChange={(e) => setPickup((p) => ({ ...p, packagingState: e.target.value }))} className="px-3 py-1.5 border rounded-lg bg-white">
                <option value="GOOD">Emballage conforme / Bon état</option>
                <option value="MINOR_DAMAGE">Légère usure emballage</option>
                <option value="DAMAGED">Emballage endommagé</option>
              </select>
              <label className="px-3 py-1.5 border border-dashed border-teal-400 rounded-lg bg-white cursor-pointer flex items-center justify-center gap-1 font-bold text-teal-800">
                <Camera size={13} /> {pickup.photoUrl ? '✓ Photo colis ajoutée' : 'Photo du colis'}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (url) => setPickup((p) => ({ ...p, photoUrl: url })))} />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="text" placeholder="Observation récupération..." value={pickup.observation} onChange={(e) => setPickup((p) => ({ ...p, observation: e.target.value }))} className="px-3 py-1.5 border rounded-lg bg-white" />
              <input type="text" placeholder="Signaler une anomalie (optionnel)..." value={pickup.anomaly} onChange={(e) => setPickup((p) => ({ ...p, anomaly: e.target.value }))} className="px-3 py-1.5 border rounded-lg bg-white" />
            </div>
            <button type="submit" disabled={busyId === m._id} className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold">
              Confirmer la récupération (Colis récupéré)
            </button>
          </form>
        </div>
      )}

      {/* SECTION 7-11 : TRANSPORT, ENCAISSEMENT COD / PRÉPAYÉ & VALIDATION OTP */}
      {isTransitStage && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 items-center text-xs">
            <button type="button" disabled={busyId === m._id} onClick={() => onUpdateTransit(m._id, 'OUT_FOR_DELIVERY')} className={`px-3 py-1.5 rounded-xl font-bold border ${m.status === 'OUT_FOR_DELIVERY' ? 'bg-orange-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>
              En route vers l'acheteur
            </button>
            <button type="button" disabled={busyId === m._id} onClick={() => onUpdateTransit(m._id, 'DRIVER_ARRIVED')} className={`px-3 py-1.5 rounded-xl font-bold border ${m.status === 'DRIVER_ARRIVED' ? 'bg-amber-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>
              Arrivé chez l'acheteur
            </button>
            {!m.isPrepaidOnline && (
              <button type="button" disabled={busyId === m._id} onClick={() => onUpdateTransit(m._id, 'PAYMENT_PENDING')} className={`px-3 py-1.5 rounded-xl font-bold border ${m.status === 'PAYMENT_PENDING' ? 'bg-yellow-500 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>
                Paiement en attente
              </button>
            )}
            <button type="button" disabled={busyId === m._id} onClick={() => onUpdateTransit(m._id, 'DELAY_ALERT')} className="px-3 py-1.5 rounded-xl font-bold bg-amber-50 border border-amber-200 text-amber-800 flex items-center gap-1">
              <Clock size={12} /> Signaler retard / difficulté
            </button>
            {driverProfile?.geolocationEnabled && (
              <button type="button" onClick={() => onShareLocation(m._id)} className="px-3 py-1.5 rounded-xl font-bold bg-blue-50 border border-blue-200 text-blue-700 flex items-center gap-1">
                <Navigation size={12} /> Actualiser GPS
              </button>
            )}
          </div>

          {/* Module Remise / Paiement & OTP */}
          <form onSubmit={(e) => { e.preventDefault(); onCollectAndDeliver(m, collect); }} className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                <KeyRound size={15} />
                {m.isPrepaidOnline
                  ? 'Remise commande déjà payée en ligne + Confirmation OTP'
                  : 'Encaissement COD & Confirmation par code OTP'}
              </h4>
              <span className="text-[11px] font-bold text-slate-600">
                {m.isPrepaidOnline ? '0 FCFA à encaisser' : `Montant verrouillé : ${formatPrice(expectedToCollect)}`}
              </span>
            </div>

            {m.isPrepaidOnline ? (
              <div className="bg-indigo-50 border border-indigo-200 text-indigo-800 rounded-xl p-2.5 text-[11px] font-semibold">
                Commande déjà payée en ligne. Ne réclamez aucun paiement au client ; remettez le colis et saisissez son code OTP.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={collect.paymentChannel}
                  onChange={(e) => setCollect((p) => ({ ...p, paymentChannel: e.target.value }))}
                  className="px-3 py-2 border rounded-lg bg-white font-semibold"
                >
                  <option value="CASH">Espèces (Cash)</option>
                  <option value="MTN_MOMO">MTN Mobile Money</option>
                  <option value="ORANGE_MONEY">Orange Money</option>
                  <option value="OTHER">Autre moyen autorisé</option>
                </select>
                <input
                  type="tel"
                  placeholder="Téléphone MoMo acheteur"
                  value={collect.phoneNumber}
                  onChange={(e) => setCollect((p) => ({ ...p, phoneNumber: e.target.value }))}
                  className="px-3 py-2 border rounded-lg bg-white"
                />
                <input
                  type="text"
                  placeholder="Réf transaction MoMo (auto si push)"
                  value={collect.transactionRef}
                  onChange={(e) => setCollect((p) => ({ ...p, transactionRef: e.target.value }))}
                  className="px-3 py-2 border rounded-lg bg-white font-mono"
                />
              </div>
            )}

            {!m.isPrepaidOnline && (
              <div className="flex flex-wrap gap-2">
                {['MTN_MOMO', 'ORANGE_MONEY'].includes(collect.paymentChannel) && (
                  <button
                    type="button"
                    disabled={busyId === m._id}
                    onClick={() => onInitiateMomo(m, collect, setCollect)}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold inline-flex items-center gap-1"
                  >
                    <Smartphone size={13} /> Envoyer push Mobile Money ({formatPrice(expectedToCollect)})
                  </button>
                )}
                {!['PAYMENT_DECLARED', 'PAYMENT_VERIFIED'].includes(m.status) && (
                  <button
                    type="button"
                    disabled={busyId === m._id}
                    onClick={() => onRecordPayment(m, collect)}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold inline-flex items-center gap-1"
                  >
                    <Wallet size={13} /> Enregistrer paiement seul (avant OTP)
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select value={collect.deliveryType} onChange={(e) => setCollect((p) => ({ ...p, deliveryType: e.target.value }))} className="px-3 py-2 border rounded-lg bg-white">
                <option value="HOME">Remise à domicile</option>
                <option value="AGENCY">Retrait en agence</option>
                <option value="PICKUP_POINT">Point de collecte</option>
              </select>
              <label className="px-3 py-2 border border-dashed border-emerald-400 rounded-lg bg-white cursor-pointer flex items-center justify-center gap-1 font-bold text-emerald-800">
                <Camera size={13} /> {collect.proofPhotoUrl ? '✓ Preuve photo prête' : 'Photo preuve remise'}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (url) => setCollect((p) => ({ ...p, proofPhotoUrl: url })))} />
              </label>
              <input
                type="text"
                placeholder="Observation remise..."
                value={collect.observation}
                onChange={(e) => setCollect((p) => ({ ...p, observation: e.target.value }))}
                className="px-3 py-2 border rounded-lg bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <input
                required
                type="text"
                maxLength={6}
                placeholder="Code OTP 6 chiffres (donné par l'acheteur)"
                value={collect.deliveryCode}
                onChange={(e) => setCollect((p) => ({ ...p, deliveryCode: e.target.value }))}
                className="px-3 py-2 border-2 border-emerald-300 rounded-lg bg-white font-mono text-center font-black tracking-widest"
              />
              <button type="button" onClick={() => onResendOtp(m._id)} className="px-3 py-2 bg-white border rounded-lg font-bold text-slate-700 hover:bg-slate-50">
                Renvoyer code OTP à l'acheteur
              </button>
              <button type="submit" disabled={busyId === m._id} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">
                {m.isPrepaidOnline ? 'Confirmer remise par OTP' : 'Valider encaissement & OTP'}
              </button>
            </div>
          </form>

          {/* SECTION 14 : LIVRAISON ÉCHOUÉE */}
          <details className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs">
            <summary className="cursor-pointer font-bold text-red-800 flex items-center gap-1.5">
              <AlertTriangle size={14} /> Signaler une livraison impossible / refusée ou demander un retour
            </summary>
            <form onSubmit={(e) => { e.preventDefault(); onFailDelivery(m._id, fail); }} className="mt-3 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select value={fail.reason} onChange={(e) => setFail((p) => ({ ...p, reason: e.target.value }))} className="px-3 py-1.5 border rounded-lg bg-white">
                  {FAIL_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                <input type="text" placeholder="Nouvelle tentative (ex: Demain 14h)" value={fail.nextRetryScheduled} onChange={(e) => setFail((p) => ({ ...p, nextRetryScheduled: e.target.value }))} className="px-3 py-1.5 border rounded-lg bg-white" />
                <label className="px-3 py-1.5 border border-dashed border-red-300 rounded-lg bg-white cursor-pointer text-center font-bold text-red-700">
                  {fail.photoUrl ? '✓ Photo jointe' : 'Joindre photo'}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (url) => setFail((p) => ({ ...p, photoUrl: url })))} />
                </label>
              </div>
              <input type="text" placeholder="Observation détaillée..." value={fail.observation} onChange={(e) => setFail((p) => ({ ...p, observation: e.target.value }))} className="w-full px-3 py-1.5 border rounded-lg bg-white" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 font-bold text-red-900">
                  <input type="checkbox" checked={fail.returnToVendor} onChange={(e) => setFail((p) => ({ ...p, returnToVendor: e.target.checked }))} />
                  Déclencher un retour colis au vendeur
                </label>
                <button type="submit" disabled={busyId === m._id} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold">
                  Enregistrer échec
                </button>
              </div>
            </form>
          </details>
        </div>
      )}

      {/* SECTION 15 : RETOUR AU VENDEUR */}
      {isReturnStage && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-extrabold text-rose-900 flex items-center gap-1.5">
              <RotateCcw size={14} /> Retour de colis vers le vendeur ({m.localCod?.returnInfo?.reason || 'Échec / Refus'})
            </h4>
            {m.status === 'RETURN_REQUESTED' && (
              <button type="button" onClick={() => onUpdateTransit(m._id, 'RETURNING_TO_VENDOR')} className="px-3 py-1.5 bg-rose-600 text-white rounded-lg font-bold">
                Démarrer le trajet retour
              </button>
            )}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); onConfirmReturn(m._id, returnForm); }} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="px-3 py-2 border border-dashed border-rose-300 rounded-lg bg-white cursor-pointer text-center font-bold text-rose-800">
              {returnForm.photoUrl ? '✓ Photo remise vendeur prête' : 'Photo remise au vendeur'}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (url) => setReturnForm((p) => ({ ...p, photoUrl: url })))} />
            </label>
            <input type="text" placeholder="Observation retour..." value={returnForm.observation} onChange={(e) => setReturnForm((p) => ({ ...p, observation: e.target.value }))} className="px-3 py-2 border rounded-lg bg-white" />
            <button type="submit" disabled={busyId === m._id} className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-lg font-bold">
              Confirmer le retour au vendeur
            </button>
          </form>
        </div>
      )}

      {/* Pied de carte : Fiche détaillée & Historique */}
      <div className="pt-2 border-t flex items-center justify-between text-xs">
        <span className="text-slate-400">Créée le {new Date(m.createdAt).toLocaleString('fr-FR')}</span>
        <button type="button" onClick={() => setShowDetails((p) => !p)} className="text-slate-700 hover:text-orange-600 font-bold flex items-center gap-1">
          <Eye size={13} /> {showDetails ? 'Masquer détails' : 'Voir fiche complète & preuves'} {showDetails ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {showDetails && (
        <div className="bg-slate-50 border rounded-xl p-4 space-y-3 text-xs">
          <div>
            <p className="font-extrabold text-slate-800 mb-1">Articles de la commande :</p>
            <div className="space-y-1">
              {(m.items || []).map((it, idx) => (
                <div key={idx} className="flex justify-between bg-white px-3 py-1.5 rounded-lg border">
                  <span>{it.name} × {it.quantity}</span>
                  <span className="font-bold">{formatPrice(it.price * it.quantity)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {m.localCod?.pickupVerification?.photoUrl && (
              <a href={m.localCod.pickupVerification.photoUrl} target="_blank" rel="noopener noreferrer" className="px-3 py-1 bg-white border rounded-lg text-blue-600 font-bold underline">
                Photo récupération colis
              </a>
            )}
            {m.localCod?.driverProofOfDelivery?.photoUrl && (
              <a href={m.localCod.driverProofOfDelivery.photoUrl} target="_blank" rel="noopener noreferrer" className="px-3 py-1 bg-white border rounded-lg text-emerald-700 font-bold underline">
                Preuve de livraison
              </a>
            )}
            {m.localCod?.returnInfo?.returnConfirmedPhotoUrl && (
              <a href={m.localCod.returnInfo.returnConfirmedPhotoUrl} target="_blank" rel="noopener noreferrer" className="px-3 py-1 bg-white border rounded-lg text-rose-700 font-bold underline">
                Preuve de retour vendeur
              </a>
            )}
            {isClosed && m.completedAt && (
              <span className="text-slate-500">Clôturée le {new Date(m.completedAt).toLocaleString('fr-FR')}</span>
            )}
          </div>

          {Array.isArray(m.localCod?.auditLog) && m.localCod.auditLog.length > 0 && (
            <div>
              <p className="font-extrabold text-slate-800 mb-1">Historique horodaté (immuable) :</p>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {[...m.localCod.auditLog].reverse().map((a, idx) => (
                  <div key={idx} className="bg-white border rounded-lg px-2.5 py-1.5 flex justify-between gap-2 text-[11px]">
                    <span><strong>{a.action}</strong> — {a.note}</span>
                    <span className="text-slate-400 whitespace-nowrap">{new Date(a.timestamp).toLocaleString('fr-FR')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default DeliveryMissionCard;
