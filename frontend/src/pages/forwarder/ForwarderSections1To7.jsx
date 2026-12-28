import React, { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Package, Plane, Ship, Truck, Zap, Clock, CheckCircle, AlertTriangle,
  DollarSign, Wallet, ShieldAlert, FileText, Eye, Plus, Trash2, Printer,
  Upload, Camera, QrCode, Layers, RefreshCw, MapPin, Check, X, MessageSquare, Send
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';

// ======================================================
// UTILITAIRES PARTAGÉS (Upload, QR/Code-barres SVG, Badges)
// ======================================================
export const useUploadHelper = (token, toast) => {
  const [uploading, setUploading] = useState(false);
  const uploadFile = async (file, onDone) => {
    if (!file) return;
    try {
      setUploading(true);
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await axios.post(`${API_URL}/api/upload`, fd, {
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' }
      });
      const url = data.url || data.fileUrl;
      if (url) {
        onDone(url);
        toast.success('Fichier téléversé');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur upload fichier');
    } finally {
      setUploading(false);
    }
  };
  return { uploading, uploadFile };
};

export const DeterministicQrSvg = ({ code = 'PKG', size = 64 }) => {
  const seed = String(code || 'PKG').split('').reduce((a, c) => a + c.charCodeAt(0) * 17, 7);
  const cells = [];
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const isCorner = (r < 2 && c < 2) || (r < 2 && c > 4) || (r > 4 && c < 2);
      const bit = ((seed + r * 13 + c * 29) % 3) === 0;
      if (isCorner || bit) {
        cells.push(<rect key={`${r}-${c}`} x={c * 10 + 4} y={r * 10 + 4} width="8" height="8" rx="1" fill="#0f172a" />);
      }
    }
  }
  return (
    <svg width={size} height={size} viewBox="0 0 78 78" className="bg-white border border-gray-200 rounded p-0.5">
      {cells}
    </svg>
  );
};

// ======================================================
// SECTION 2 : TABLEAU DE BORD PRINCIPAL (17 KPIs + 6 Graphiques + Alertes)
// ======================================================
export const OverviewSection = ({ overview, formatPrice, onGoTab }) => {
  if (!overview) return null;
  const { kpis = {}, charts = {}, recentOrders = [], recentShipments = [], upcomingDeliveries = [], notifications = [], alerts = [] } = overview;

  const kpiCards = [
    { label: 'Commandes reçues', val: kpis.totalOrders, cls: 'bg-white border-gray-200', tab: 'requests' },
    { label: 'Nouvelles demandes', val: kpis.newRequests, cls: 'bg-blue-50 border-blue-200 text-blue-900', tab: 'requests' },
    { label: 'En attente traitement', val: kpis.pendingRequests, cls: 'bg-amber-50 border-amber-200 text-amber-900', tab: 'requests' },
    { label: 'Devis envoyés', val: kpis.quotesSent, cls: 'bg-white border-gray-200', tab: 'quotes' },
    { label: 'Devis attente accord', val: kpis.quotesPending, cls: 'bg-indigo-50 border-indigo-200 text-indigo-900', tab: 'quotes' },
    { label: 'Colis à récupérer', val: kpis.parcelsToPickup, cls: 'bg-white border-gray-200', tab: 'parcels' },
    { label: 'Colis réceptionnés', val: kpis.parcelsReceived, cls: 'bg-white border-gray-200', tab: 'parcels' },
    { label: 'Colis en préparation', val: kpis.parcelsPreparing, cls: 'bg-white border-gray-200', tab: 'shipments' },
    { label: 'Expéditions en transit', val: kpis.shipmentsInTransit, cls: 'bg-cyan-50 border-cyan-200 text-cyan-900', tab: 'shipments' },
    { label: 'En dédouanement', val: kpis.customsClearing, cls: 'bg-orange-50 border-orange-200 text-orange-900', tab: 'customs' },
    { label: 'En attente livraison', val: kpis.awaitingDelivery, cls: 'bg-white border-gray-200', tab: 'deliveries' },
    { label: 'Livraisons en cours', val: kpis.deliveriesInProgress, cls: 'bg-purple-50 border-purple-200 text-purple-900', tab: 'deliveries' },
    { label: 'Livraisons terminées', val: kpis.deliveriesCompleted, cls: 'bg-emerald-50 border-emerald-200 text-emerald-900', tab: 'deliveries' },
    { label: 'Commandes en litige', val: kpis.disputedCount, cls: 'bg-red-50 border-red-200 text-red-900', tab: 'disputes' },
    { label: 'Revenus générés', val: formatPrice(kpis.totalRevenue || 0), cls: 'bg-emerald-50 border-emerald-200 text-emerald-800', tab: 'finances' },
    { label: 'Paiements en attente', val: formatPrice(kpis.pendingPayments || 0), cls: 'bg-amber-50 border-amber-200 text-amber-800', tab: 'finances' },
    { label: 'Dispo au reversement', val: formatPrice(kpis.availableBalance || 0), cls: 'bg-slate-900 border-slate-900 text-white', tab: 'finances' }
  ];

  const maxShip = Math.max(1, ...(charts.monthlyShipments || []).map(m => m.value));
  const maxRev = Math.max(1, ...(charts.monthlyRevenue || []).map(m => m.value));
  const maxDisp = Math.max(1, ...(charts.disputesTrend || []).map(m => m.value));
  const totalModes = Math.max(1, (charts.transportModes || []).reduce((a, b) => a + b.count, 0));

  return (
    <div className="space-y-6">
      {/* Alertes colis bloqués / en retard */}
      {alerts.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 font-bold text-red-900 text-sm">
            <AlertTriangle size={18} className="text-red-600" />
            <span>Alertes opérationnelles ({alerts.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {alerts.slice(0, 4).map((al, i) => (
              <div key={i} className="bg-white rounded-xl p-2.5 border border-red-200 text-xs flex justify-between items-center">
                <div>
                  <p className="font-bold text-red-900">{al.title}</p>
                  <p className="text-gray-600">{al.note}</p>
                </div>
                <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 font-bold text-[10px]">{al.type}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 17 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        {kpiCards.map((c, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => onGoTab(c.tab)}
            className={`text-left rounded-xl border p-3.5 shadow-sm hover:shadow transition ${c.cls}`}
          >
            <p className="text-[11px] opacity-80 font-medium truncate">{c.label}</p>
            <p className="text-lg font-extrabold mt-1 truncate">{c.val ?? 0}</p>
          </button>
        ))}
      </div>

      {/* 6 Graphiques */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border p-4 shadow-sm">
          <h3 className="text-xs font-bold text-gray-800 mb-3">1. Évolution mensuelle des expéditions</h3>
          <div className="flex items-end gap-2 h-28 pt-2">
            {(charts.monthlyShipments || []).map((m, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-1">
                <span className="text-[10px] font-bold text-blue-700">{m.value}</span>
                <div className="w-full bg-blue-500 rounded-t" style={{ height: `${Math.max(8, (m.value / maxShip) * 76)}px` }} />
                <span className="text-[10px] text-gray-500">{m.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border p-4 shadow-sm">
          <h3 className="text-xs font-bold text-gray-800 mb-3">2. Revenus mensuels nets</h3>
          <div className="flex items-end gap-2 h-28 pt-2">
            {(charts.monthlyRevenue || []).map((m, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-1">
                <span className="text-[9px] font-bold text-emerald-700">{m.value > 0 ? Math.round(m.value / 1000) + 'k' : '0'}</span>
                <div className="w-full bg-emerald-500 rounded-t" style={{ height: `${Math.max(8, (m.value / maxRev) * 76)}px` }} />
                <span className="text-[10px] text-gray-500">{m.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border p-4 shadow-sm space-y-2">
          <h3 className="text-xs font-bold text-gray-800">3. Commandes par pays</h3>
          {(charts.ordersByCountry || []).length === 0 ? (
            <p className="text-xs text-gray-400">Aucune donnée pays</p>
          ) : (charts.ordersByCountry || []).slice(0, 5).map((c, i) => (
            <div key={i} className="text-xs">
              <div className="flex justify-between mb-0.5">
                <span className="font-medium text-gray-700">{c.country}</span>
                <span className="font-bold">{c.count}</span>
              </div>
              <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                <div className="bg-indigo-600 h-full" style={{ width: `${Math.min(100, (c.count / Math.max(1, kpis.totalOrders)) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border p-4 shadow-sm space-y-2">
          <h3 className="text-xs font-bold text-gray-800">4. Répartition des modes de transport</h3>
          {(charts.transportModes || []).map((m, i) => (
            <div key={i} className="text-xs">
              <div className="flex justify-between mb-0.5">
                <span className="font-medium">{m.mode}</span>
                <span className="font-bold">{Math.round((m.count / totalModes) * 100)}% ({m.count})</span>
              </div>
              <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                <div className="bg-cyan-600 h-full" style={{ width: `${(m.count / totalModes) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border p-4 shadow-sm flex flex-col items-center justify-center">
          <h3 className="text-xs font-bold text-gray-800 mb-2 self-start">5. Taux de livraison réussie</h3>
          <div className="relative w-24 h-24 flex items-center justify-center">
            <svg className="w-24 h-24 -rotate-90" viewBox="0 0 36 36">
              <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="#e5e7eb" strokeWidth="3.5" />
              <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="#10b981" strokeWidth="3.5" strokeDasharray={`${charts.deliverySuccessRate ?? 100}, 100`} />
            </svg>
            <span className="absolute text-lg font-extrabold text-emerald-700">{charts.deliverySuccessRate ?? 100}%</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border p-4 shadow-sm">
          <h3 className="text-xs font-bold text-gray-800 mb-3">6. Évolution des réclamations / litiges</h3>
          <div className="flex items-end gap-2 h-28 pt-2">
            {(charts.disputesTrend || []).map((m, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-1">
                <span className="text-[10px] font-bold text-red-700">{m.value}</span>
                <div className="w-full bg-red-500 rounded-t" style={{ height: `${Math.max(6, (m.value / maxDisp) * 76)}px` }} />
                <span className="text-[10px] text-gray-500">{m.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Dernières commandes / Expéditions / Prochaines livraisons / Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border p-4 shadow-sm space-y-2.5">
          <h3 className="font-bold text-sm text-gray-900">Dernières commandes attribuées</h3>
          {recentOrders.length === 0 ? (
            <p className="text-xs text-gray-400">Aucune commande récente.</p>
          ) : recentOrders.map(s => (
            <div key={s._id} className="p-2.5 bg-gray-50 rounded-xl flex justify-between items-center text-xs border">
              <div>
                <p className="font-bold">{s.folderNumber} • {s.buyer?.fullName || 'Acheteur'}</p>
                <p className="text-gray-500">{s.originCountry || 'Chine'} ➔ {s.destinationCountry || 'Cameroun'} • {s.status}</p>
              </div>
              <Link to={`/shipments/${s._id}`} className="px-2.5 py-1 bg-blue-600 text-white rounded-lg font-bold">Ouvrir</Link>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border p-4 shadow-sm space-y-2.5">
          <h3 className="font-bold text-sm text-gray-900">Prochaines livraisons &amp; Notifications</h3>
          {upcomingDeliveries.slice(0, 3).map(s => (
            <div key={s._id} className="p-2.5 bg-emerald-50 rounded-xl flex justify-between items-center text-xs border border-emerald-200">
              <div>
                <p className="font-bold text-emerald-950">Livraison : {s.folderNumber}</p>
                <p className="text-emerald-800">{s.destinationAddress?.city} • {s.localDelivery?.estimatedDeliveryDate || 'Prêt'}</p>
              </div>
              <button onClick={() => onGoTab('deliveries')} className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg font-bold">Livrer</button>
            </div>
          ))}
          {notifications.slice(0, 3).map(n => (
            <div key={n._id} className="p-2.5 bg-blue-50 rounded-xl text-xs border border-blue-100">
              <p className="font-bold text-blue-900">{n.title}</p>
              <p className="text-blue-700">{n.message}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ======================================================
// SECTION 3 : DEMANDES D'EXPÉDITION
// ======================================================
export const RequestsSection = ({ requests, onRespond, onOpenQuoteForShipment, loading }) => {
  const [selectedReq, setSelectedReq] = useState(null);
  const [modalMode, setModalMode] = useState(null); // 'REJECT' | 'INFO' | 'HISTORY'
  const [noteInput, setNoteInput] = useState('');

  const submitModal = async (e) => {
    e.preventDefault();
    if (!selectedReq) return;
    await onRespond(selectedReq._id, modalMode === 'REJECT' ? 'REJECT' : 'REQUEST_INFO', noteInput);
    setModalMode(null);
    setNoteInput('');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-extrabold text-gray-900">Demandes d'expédition ({requests.length})</h2>
      </div>

      {loading ? (
        <p className="text-xs text-gray-500">Chargement...</p>
      ) : requests.length === 0 ? (
        <div className="bg-white rounded-2xl border p-10 text-center text-sm text-gray-500">
          Aucune demande d'expédition disponible sur vos trajets pour le moment.
        </div>
      ) : requests.map(r => (
        <div key={r._id} className="bg-white rounded-2xl border p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-extrabold text-sm">{r.folderNumber}</span>
                <span className="text-xs px-2 py-0.5 rounded bg-gray-100 font-semibold">Cmd #{r.order?.orderNumber || '-'}</span>
                <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                  r.forwarderAcceptanceStatus === 'ACCEPTED' ? 'bg-emerald-100 text-emerald-800'
                    : r.forwarderAcceptanceStatus === 'REJECTED' ? 'bg-red-100 text-red-800'
                      : 'bg-amber-100 text-amber-800'
                }`}>
                  Demande : {r.forwarderAcceptanceStatus || 'PENDING'}
                </span>
              </div>
              <p className="text-xs text-gray-600 mt-1">
                <strong>Acheteur :</strong> {r.buyer?.fullName} ({r.buyer?.phone || r.buyer?.email || '-'}) • <strong>Vendeur :</strong> {r.vendor?.shopName || '-'}
              </p>
              <p className="text-xs text-gray-600">
                <strong>Trajet :</strong> {r.originCountry || 'Chine'} ➔ {r.destinationCountry || 'Cameroun'} ({r.transportMode}) • <strong>Poids est. :</strong> {r.estimatedWeightKg} kg
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <Link to={`/shipments/${r._id}`} className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 rounded-lg font-bold flex items-center gap-1">
                <Eye size={13} /> Détails
              </Link>
              {r.forwarderAcceptanceStatus !== 'ACCEPTED' && (
                <>
                  <button onClick={() => onRespond(r._id, 'ACCEPT', '')} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">
                    Accepter
                  </button>
                  <button onClick={() => { setSelectedReq(r); setModalMode('REJECT'); }} className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold">
                    Refuser
                  </button>
                </>
              )}
              <button onClick={() => { setSelectedReq(r); setModalMode('INFO'); }} className="px-3 py-1.5 bg-amber-100 text-amber-900 rounded-lg font-bold">
                Demander infos
              </button>
              <button onClick={() => onOpenQuoteForShipment(r)} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg font-bold">
                Envoyer devis
              </button>
              <button onClick={() => { setSelectedReq(r); setModalMode('HISTORY'); }} className="px-3 py-1.5 border rounded-lg font-semibold">
                Historique
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 bg-gray-50 p-3 rounded-xl text-xs">
            <div>
              <span className="text-gray-500">Marchandises :</span>{' '}
              <strong>{(r.items || []).map(it => `${it.quantity}x ${it.name}`).join(', ') || '-'}</strong>
            </div>
            <div>
              <span className="text-gray-500">Récupération :</span>{' '}
              <span>{r.selectedWarehouse?.address || r.vendor?.address || r.vendor?.city || 'Chez le vendeur / entrepôt'}</span>
            </div>
            <div>
              <span className="text-gray-500">Livraison :</span>{' '}
              <span>{r.destinationAddress?.street}, {r.destinationAddress?.city} ({r.destinationAddress?.phone})</span>
            </div>
            {r.specialInstructions && (
              <div className="sm:col-span-3 text-amber-900">
                <strong>Instructions :</strong> {r.specialInstructions}
              </div>
            )}
          </div>
        </div>
      ))}

      {modalMode && selectedReq && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">
                {modalMode === 'REJECT' ? 'Refuser la demande' : modalMode === 'INFO' ? 'Demander des informations complémentaires' : `Historique (${selectedReq.folderNumber})`}
              </h3>
              <button onClick={() => setModalMode(null)}><X size={18} /></button>
            </div>
            {modalMode === 'HISTORY' ? (
              <div className="max-h-72 overflow-y-auto space-y-2 text-xs">
                {(selectedReq.trackingUpdates || []).map((u, idx) => (
                  <div key={idx} className="p-2 bg-gray-50 rounded-lg border">
                    <p className="font-bold">{u.status} • {new Date(u.timestamp).toLocaleString('fr-FR')}</p>
                    <p className="text-gray-600">{u.note}</p>
                  </div>
                ))}
              </div>
            ) : (
              <form onSubmit={submitModal} className="space-y-3">
                <textarea
                  required
                  rows={3}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={modalMode === 'REJECT' ? 'Motif du refus...' : 'Précisez les informations demandées au vendeur / acheteur...'}
                  className="w-full px-3 py-2 border rounded-xl text-xs"
                />
                <button type="submit" className="w-full py-2 bg-blue-600 text-white rounded-xl text-xs font-bold">
                  Confirmer l'envoi
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ======================================================
// SECTION 4 : GESTION DES DEVIS PROFESSIONNELS
// ======================================================
export const QuotesSection = ({ quotes, shipments, preselectedShipment, onSaveQuote, onUpdateQuote, onDeleteQuote, formatPrice }) => {
  const defaultQuoteForm = () => ({
    shipmentId: preselectedShipment?._id || shipments[0]?._id || '',
    collectionFee: 0,
    internationalFreightFee: 0,
    handlingFee: 0,
    warehousingFee: 0,
    customsClearanceFee: 0,
    localDeliveryFee: 0,
    insuranceFee: 0,
    otherFees: [],
    estimatedDays: '7 à 12 jours',
    transportMode: 'AIR_FREIGHT',
    transportConditions: 'Séquestre activé : paiement sécurisé jusqu\'à confirmation OTP.',
    validUntil: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10)
  });

  const [form, setForm] = useState(defaultQuoteForm);
  const [editingQuoteId, setEditingQuoteId] = useState(null);
  const [printQuote, setPrintQuote] = useState(null);

  const otherFeesTotal = (form.otherFees || []).reduce((sum, f) => sum + (Number(f.amount) || 0), 0);
  const computedTotal =
    (Number(form.collectionFee) || 0) +
    (Number(form.internationalFreightFee) || 0) +
    (Number(form.handlingFee) || 0) +
    (Number(form.warehousingFee) || 0) +
    (Number(form.customsClearanceFee) || 0) +
    (Number(form.localDeliveryFee) || 0) +
    (Number(form.insuranceFee) || 0) +
    otherFeesTotal;

  const addOtherFeeRow = () => {
    setForm((prev) => ({
      ...prev,
      otherFees: [...(prev.otherFees || []), { label: '', amount: 0, justification: '' }]
    }));
  };

  const updateOtherFeeRow = (idx, key, value) => {
    setForm((prev) => ({
      ...prev,
      otherFees: (prev.otherFees || []).map((f, i) => (i === idx ? { ...f, [key]: value } : f))
    }));
  };

  const removeOtherFeeRow = (idx) => {
    setForm((prev) => ({
      ...prev,
      otherFees: (prev.otherFees || []).filter((_, i) => i !== idx)
    }));
  };

  const handleSubmit = async (sendNow) => {
    const cleanOtherFees = (form.otherFees || [])
      .filter((f) => String(f.label || '').trim())
      .map((f) => ({
        label: String(f.label).trim(),
        amount: Math.max(0, Number(f.amount) || 0),
        justification: String(f.justification || '').trim()
      }));
    const payload = {
      ...form,
      otherFees: cleanOtherFees,
      sendNow
    };
    if (editingQuoteId) {
      await onUpdateQuote(editingQuoteId, payload);
      setEditingQuoteId(null);
      setForm(defaultQuoteForm());
    } else {
      await onSaveQuote(payload);
      setForm(defaultQuoteForm());
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-gray-900">
            {editingQuoteId ? 'Modifier le devis et ses frais' : 'Générer un devis détaillé pour l\'acheteur'}
          </h2>
          {editingQuoteId && (
            <button
              type="button"
              onClick={() => { setEditingQuoteId(null); setForm(defaultQuoteForm()); }}
              className="px-3 py-1 bg-gray-100 hover:bg-gray-200 rounded-lg text-xs font-bold text-gray-700"
            >
              Annuler la modification
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="col-span-2">
            <label className="block font-semibold text-gray-700 mb-1">Dossier d'expédition *</label>
            <select value={form.shipmentId} onChange={(e) => setForm({ ...form, shipmentId: e.target.value })} className="w-full px-3 py-2 border rounded-lg bg-white">
              <option value="">Sélectionner dossier...</option>
              {shipments.map(s => (
                <option key={s._id} value={s._id}>{s.folderNumber} — {s.buyer?.fullName}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-gray-700 mb-1">Mode de transport</label>
            <select value={form.transportMode} onChange={(e) => setForm({ ...form, transportMode: e.target.value })} className="w-full px-3 py-2 border rounded-lg bg-white">
              <option value="AIR_FREIGHT">Aérien</option>
              <option value="SEA_FREIGHT">Maritime</option>
              <option value="LAND_FREIGHT">Terrestre</option>
              <option value="EXPRESS">Express</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-gray-700 mb-1">Validité jusqu'au</label>
            <input type="date" value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
          </div>

          {[
            ['collectionFee', 'Frais de collecte (FCFA)'],
            ['internationalFreightFee', 'Transport international (FCFA)'],
            ['handlingFee', 'Frais de manutention (FCFA)'],
            ['warehousingFee', 'Frais entreposage (FCFA)'],
            ['customsClearanceFee', 'Dédouanement / assistance (FCFA)'],
            ['localDeliveryFee', 'Livraison locale (FCFA)'],
            ['insuranceFee', 'Assurance (FCFA)']
          ].map(([key, label]) => (
            <div key={key}>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-semibold text-gray-700">{label}</label>
                {Number(form[key]) > 0 && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, [key]: 0 })}
                    className="text-[10px] text-red-500 hover:underline"
                    title="Retirer ce frais"
                  >
                    Retirer
                  </button>
                )}
              </div>
              <input type="number" min="0" value={form[key]} onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) || 0 })} className="w-full px-3 py-2 border rounded-lg" />
            </div>
          ))}
          <div>
            <label className="block font-semibold text-gray-700 mb-1">Délai estimé</label>
            <input type="text" value={form.estimatedDays} onChange={(e) => setForm({ ...form, estimatedDays: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
          </div>
        </div>

        {/* Lignes de frais personnalisées (Ajouter, Modifier, Supprimer) */}
        <div className="space-y-2 pt-3 border-t text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-gray-800">Frais personnalisés du devis (DDP, DAP, emballage spécial, escorte, etc.)</span>
            <button
              type="button"
              onClick={addOtherFeeRow}
              className="px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg font-bold inline-flex items-center gap-1"
            >
              <Plus size={13} /> Ajouter un frais
            </button>
          </div>
          {(form.otherFees || []).length === 0 ? (
            <p className="text-[11px] text-gray-400">Aucun frais personnalisé ajouté. Cliquez sur « Ajouter un frais » pour en inclure un dans ce devis.</p>
          ) : (
            <div className="space-y-2">
              {form.otherFees.map((fee, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-gray-50 p-2 rounded-xl border">
                  <input
                    type="text"
                    placeholder="Libellé du frais (ex: Dédouanement DDP)"
                    value={fee.label}
                    onChange={(e) => updateOtherFeeRow(idx, 'label', e.target.value)}
                    className="sm:col-span-4 px-3 py-1.5 border rounded-lg bg-white"
                  />
                  <input
                    type="number"
                    min="0"
                    placeholder="Montant (FCFA)"
                    value={fee.amount}
                    onChange={(e) => updateOtherFeeRow(idx, 'amount', Number(e.target.value) || 0)}
                    className="sm:col-span-3 px-3 py-1.5 border rounded-lg bg-white font-bold"
                  />
                  <input
                    type="text"
                    placeholder="Justification / note"
                    value={fee.justification}
                    onChange={(e) => updateOtherFeeRow(idx, 'justification', e.target.value)}
                    className="sm:col-span-4 px-3 py-1.5 border rounded-lg bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => removeOtherFeeRow(idx)}
                    className="sm:col-span-1 p-1.5 text-red-600 hover:bg-red-50 rounded-lg flex justify-center"
                    title="Supprimer ce frais"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <textarea rows={2} value={form.transportConditions} onChange={(e) => setForm({ ...form, transportConditions: e.target.value })} placeholder="Conditions de transport..." className="w-full px-3 py-2 border rounded-lg text-xs" />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <p className="text-sm font-extrabold text-blue-900">
            Total calculé automatiquement : <span className="text-lg text-emerald-700">{formatPrice(computedTotal)}</span>
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => handleSubmit(false)} className="px-4 py-2 border border-gray-300 rounded-xl text-xs font-bold hover:bg-gray-50">
              {editingQuoteId ? 'Enregistrer modifications' : 'Enregistrer Brouillon'}
            </button>
            <button type="button" onClick={() => handleSubmit(true)} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold">
              {editingQuoteId ? 'Mettre à jour & Envoyer' : 'Envoyer à l\'acheteur'}
            </button>
          </div>
        </div>
      </div>

      {/* Historique des devis */}
      <div className="bg-white rounded-2xl border p-5 shadow-sm space-y-3">
        <h3 className="font-bold text-sm text-gray-900">Historique des devis ({quotes.length})</h3>
        {quotes.length === 0 ? (
          <p className="text-xs text-gray-400">Aucun devis généré pour l'instant.</p>
        ) : quotes.map(q => (
          <div key={q._id} className="p-3 bg-gray-50 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <p className="font-bold">
                {q.quoteNumber} • {q.shipment?.folderNumber || '-'} • <span className="text-emerald-700">{formatPrice(q.totalAmount)}</span>
              </p>
              <p className="text-gray-500">
                Client : {q.buyer?.fullName || '-'} • Statut : <strong>{q.status}</strong> • Valide jusqu'au {q.validUntil ? new Date(q.validUntil).toLocaleDateString('fr-FR') : '-'}
              </p>
              {(q.otherFees || []).length > 0 && (
                <p className="text-[11px] text-indigo-700 mt-0.5">
                  Frais ajoutés : {q.otherFees.map((o) => `${o.label} (${formatPrice(o.amount)})`).join(' • ')}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {q.status !== 'ACCEPTED' && (
                <>
                  <button
                    onClick={() => {
                      setEditingQuoteId(q._id);
                      setForm({
                        shipmentId: q.shipment?._id || q.shipment,
                        collectionFee: q.collectionFee || 0,
                        internationalFreightFee: q.internationalFreightFee || 0,
                        handlingFee: q.handlingFee || 0,
                        warehousingFee: q.warehousingFee || 0,
                        customsClearanceFee: q.customsClearanceFee || 0,
                        localDeliveryFee: q.localDeliveryFee || 0,
                        insuranceFee: q.insuranceFee || 0,
                        otherFees: Array.isArray(q.otherFees)
                          ? q.otherFees.map((o) => ({ label: o.label || '', amount: Number(o.amount) || 0, justification: o.justification || '' }))
                          : [],
                        estimatedDays: q.estimatedDays || '7-12 j',
                        transportMode: q.transportMode || 'AIR_FREIGHT',
                        transportConditions: q.transportConditions || '',
                        validUntil: q.validUntil ? new Date(q.validUntil).toISOString().slice(0, 10) : ''
                      });
                    }}
                    className="px-3 py-1 bg-white border rounded-lg font-bold hover:bg-gray-100"
                  >
                    Modifier frais
                  </button>
                  {onDeleteQuote && (
                    <button
                      onClick={() => {
                        if (window.confirm(`Supprimer le devis ${q.quoteNumber} ?`)) {
                          onDeleteQuote(q._id);
                        }
                      }}
                      className="px-2.5 py-1 bg-red-50 text-red-700 border border-red-200 rounded-lg font-bold inline-flex items-center gap-1 hover:bg-red-100"
                    >
                      <Trash2 size={12} /> Supprimer
                    </button>
                  )}
                </>
              )}
              <button onClick={() => setPrintQuote(q)} className="px-3 py-1 bg-gray-900 text-white rounded-lg font-bold inline-flex items-center gap-1">
                <Printer size={12} /> Devis PDF
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Modal Aperçu / PDF Imprimable */}
      {printQuote && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="font-extrabold text-base">DEVIS OFFICIEL {printQuote.quoteNumber}</h3>
                <p className="text-xs text-gray-500">Dossier : {printQuote.shipment?.folderNumber}</p>
              </div>
              <button onClick={() => setPrintQuote(null)}><X size={18} /></button>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between"><span>Collecte :</span><span>{formatPrice(printQuote.collectionFee)}</span></div>
              <div className="flex justify-between"><span>Transport international ({printQuote.transportMode}) :</span><span>{formatPrice(printQuote.internationalFreightFee)}</span></div>
              <div className="flex justify-between"><span>Manutention :</span><span>{formatPrice(printQuote.handlingFee)}</span></div>
              <div className="flex justify-between"><span>Entreposage :</span><span>{formatPrice(printQuote.warehousingFee)}</span></div>
              <div className="flex justify-between"><span>Dédouanement :</span><span>{formatPrice(printQuote.customsClearanceFee)}</span></div>
              <div className="flex justify-between"><span>Livraison locale :</span><span>{formatPrice(printQuote.localDeliveryFee)}</span></div>
              <div className="flex justify-between"><span>Assurance :</span><span>{formatPrice(printQuote.insuranceFee)}</span></div>
              {(printQuote.otherFees || []).map((o, idx) => (
                <div key={idx} className="flex justify-between"><span>{o.label} :</span><span>{formatPrice(o.amount)}</span></div>
              ))}
              <div className="flex justify-between font-extrabold text-sm border-t pt-2">
                <span>TOTAL :</span><span className="text-blue-700">{formatPrice(printQuote.totalAmount)}</span>
              </div>
            </div>
            <p className="text-[11px] text-gray-500">{printQuote.transportConditions}</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => window.print()} className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
                <Printer size={14} /> Imprimer / Sauver en PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ======================================================
// SECTION 5 : GESTION DES COLIS & MARCHANDISES (+ Étiquettes QR & Groupage)
// ======================================================
export const ParcelsSection = ({ parcels, shipments, warehouses, onCreateParcel, onUpdateParcel, onConsolidate, token, toast }) => {
  const { uploading, uploadFile } = useUploadHelper(token, toast);
  const [form, setForm] = useState({
    shipmentId: shipments[0]?._id || '',
    warehouseName: warehouses[0]?.name || '',
    storageLocation: 'Rack A1',
    description: '',
    quantity: 1,
    actualWeightKg: '',
    length: '',
    width: '',
    height: '',
    packagingCondition: 'GOOD',
    anomalyReported: false,
    anomalyNotes: '',
    observations: '',
    photos: []
  });
  const [selectedForGroup, setSelectedForGroup] = useState([]);
  const [labelParcel, setLabelParcel] = useState(null);

  const handleAdd = async (e) => {
    e.preventDefault();
    await onCreateParcel({
      ...form,
      dimensionsCm: { length: Number(form.length) || 0, width: Number(form.width) || 0, height: Number(form.height) || 0 }
    });
    setForm(p => ({ ...p, description: '', actualWeightKg: '', photos: [], observations: '', anomalyReported: false, anomalyNotes: '' }));
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleAdd} className="bg-white rounded-2xl border p-5 shadow-sm space-y-3">
        <h2 className="text-base font-extrabold text-gray-900">Enregistrer un colis &amp; inspection</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <select value={form.shipmentId} onChange={(e) => setForm({ ...form, shipmentId: e.target.value })} className="px-3 py-2 border rounded-lg bg-white">
            <option value="">Associer à une commande / dossier...</option>
            {shipments.map(s => <option key={s._id} value={s._id}>{s.folderNumber} ({s.buyer?.fullName})</option>)}
          </select>
          <select value={form.warehouseName} onChange={(e) => setForm({ ...form, warehouseName: e.target.value })} className="px-3 py-2 border rounded-lg bg-white">
            <option value="">Entrepôt de stockage...</option>
            {warehouses.map((w, i) => <option key={i} value={w.name}>{w.name} ({w.city})</option>)}
          </select>
          <input type="text" placeholder="Emplacement (ex: Rack B2)" value={form.storageLocation} onChange={(e) => setForm({ ...form, storageLocation: e.target.value })} className="px-3 py-2 border rounded-lg" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
          <input type="text" required placeholder="Description marchandise *" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="col-span-2 px-3 py-2 border rounded-lg" />
          <input type="number" min="1" placeholder="Qté" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} className="px-3 py-2 border rounded-lg" />
          <input type="number" step="0.1" placeholder="Poids réel (kg)" value={form.actualWeightKg} onChange={(e) => setForm({ ...form, actualWeightKg: e.target.value })} className="px-3 py-2 border rounded-lg" />
          <input type="number" placeholder="L x l cm" value={form.length} onChange={(e) => setForm({ ...form, length: e.target.value })} className="px-3 py-2 border rounded-lg" />
          <select value={form.packagingCondition} onChange={(e) => setForm({ ...form, packagingCondition: e.target.value })} className="px-3 py-2 border rounded-lg bg-white">
            <option value="GOOD">Bon emballage</option>
            <option value="MINOR_DAMAGE">Légèrement abîmé</option>
            <option value="DAMAGED">Endommagé</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3">
            <label className="px-3 py-1.5 border border-dashed border-blue-300 rounded-lg text-blue-700 font-bold cursor-pointer">
              <Camera size={13} className="inline mr-1" /> Photos ({form.photos.length})
              <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setForm(p => ({ ...p, photos: [...p.photos, u] })))} />
            </label>
            <label className="flex items-center gap-1.5 text-red-700 font-bold">
              <input type="checkbox" checked={form.anomalyReported} onChange={(e) => setForm({ ...form, anomalyReported: e.target.checked })} />
              Anomalie détectée
            </label>
          </div>
          <button type="submit" disabled={uploading} className="px-4 py-2 bg-blue-600 text-white rounded-xl font-bold">
            Enregistrer le colis
          </button>
        </div>
      </form>

      {/* Consolidation (Groupage acheteur) */}
      {selectedForGroup.length >= 2 && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 flex items-center justify-between text-xs">
          <span><strong>{selectedForGroup.length} colis</strong> sélectionnés pour groupage client.</span>
          <button
            onClick={async () => { await onConsolidate(selectedForGroup); setSelectedForGroup([]); }}
            className="px-4 py-1.5 bg-indigo-600 text-white rounded-lg font-bold"
          >
            Regrouper ces colis
          </button>
        </div>
      )}

      {/* Liste des colis */}
      <div className="space-y-3">
        {parcels.map(p => (
          <div key={p._id} className="bg-white rounded-2xl border p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={selectedForGroup.includes(p._id)}
                onChange={(e) => setSelectedForGroup(prev => e.target.checked ? [...prev, p._id] : prev.filter(id => id !== p._id))}
              />
              <DeterministicQrSvg code={p.parcelCode} size={46} />
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-extrabold text-sm">{p.parcelCode}</span>
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold">{p.status}</span>
                  {p.consolidationGroupId && <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold">Groupage: {p.consolidationGroupId}</span>}
                </div>
                <p className="text-gray-700 font-semibold">{p.description} (x{p.quantity}) • {p.actualWeightKg} kg</p>
                <p className="text-gray-500">Entrepôt : {p.warehouseName} ({p.storageLocation}) • Acheteur : {p.buyer?.fullName || '-'}</p>
              </div>
            </div>
            <div className="flex gap-1.5">
              <button onClick={() => setLabelParcel(p)} className="px-3 py-1.5 bg-gray-900 text-white rounded-lg font-bold inline-flex items-center gap-1">
                <Printer size={12} /> Étiquette QR
              </button>
              <button onClick={() => onUpdateParcel(p._id, { status: 'DAMAGED', anomalyReported: true, movementNote: 'Signalé endommagé à l\'entrepôt' })} className="px-2.5 py-1.5 bg-red-50 text-red-700 border border-red-200 rounded-lg font-bold">
                Anomalie
              </button>
            </div>
          </div>
        ))}
      </div>

      {labelParcel && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3 border-2 border-dashed border-gray-800">
            <div className="flex justify-between items-center">
              <span className="font-mono font-black text-base">ÉTIQUETTE COLIS</span>
              <button onClick={() => setLabelParcel(null)}><X size={18} /></button>
            </div>
            <div className="flex items-center gap-3 border-y py-3">
              <DeterministicQrSvg code={labelParcel.parcelCode} size={76} />
              <div className="text-xs space-y-1">
                <p className="font-mono font-black text-sm">{labelParcel.parcelCode}</p>
                <p>Dossier : <strong>{labelParcel.shipment?.folderNumber || '-'}</strong></p>
                <p>Dest. : {labelParcel.buyer?.fullName || '-'}</p>
                <p>Poids : {labelParcel.actualWeightKg} kg • Qté {labelParcel.quantity}</p>
              </div>
            </div>
            <button onClick={() => window.print()} className="w-full py-2 bg-gray-900 text-white rounded-xl text-xs font-bold">
              Imprimer l'étiquette
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// ======================================================
// SECTION 6 : GESTION DES ENTREPÔTS
// ======================================================
export const WarehousesSection = ({ warehouses, parcels, onSaveWarehouse, onDeleteWarehouse }) => {
  const [form, setForm] = useState({
    name: '', country: 'Chine', city: 'Guangzhou', address: '',
    contactPerson: '', contactPhone: '', capacityLabel: '500 m³', operatingHours: '09:00 - 18:00',
    availableServices: ['Réception', 'Pesée', 'Groupage', 'Stockage']
  });
  const [editIdx, setEditIdx] = useState(null);

  const handleSave = async (e) => {
    e.preventDefault();
    await onSaveWarehouse(editIdx, form);
    setEditIdx(null);
    setForm({ name: '', country: 'Chine', city: 'Guangzhou', address: '', contactPerson: '', contactPhone: '', capacityLabel: '500 m³', operatingHours: '09:00 - 18:00', availableServices: ['Réception', 'Pesée', 'Groupage', 'Stockage'] });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="space-y-3">
        <h2 className="text-base font-extrabold text-gray-900">Entrepôts enregistrés ({warehouses.length})</h2>
        {warehouses.map((w, idx) => {
          const whParcels = parcels.filter(p => p.warehouseName === w.name && p.status === 'IN_WAREHOUSE');
          const oldParcels = whParcels.filter(p => p.receivedAt && (Date.now() - new Date(p.receivedAt)) > 14 * 24 * 3600 * 1000);
          return (
            <div key={idx} className="bg-white rounded-2xl border p-4 shadow-sm text-xs space-y-2">
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-bold text-sm text-gray-900">{w.name}</p>
                  <p className="text-gray-600">{w.address}, {w.city}, {w.country}</p>
                  <p className="text-gray-500">Responsable : {w.contactPerson || '-'} • {w.contactPhone} • Horaires : {w.operatingHours}</p>
                  <p className="text-blue-700 font-semibold mt-1">
                    Capacité : {w.capacityLabel || '500 m³'} • Colis stockés : {whParcels.length}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button onClick={() => { setEditIdx(idx); setForm(w); }} className="px-2.5 py-1 border rounded-lg font-bold">Éditer</button>
                  <button onClick={() => onDeleteWarehouse(idx)} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"><Trash2 size={14} /></button>
                </div>
              </div>
              {oldParcels.length > 0 && (
                <div className="p-2 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 font-semibold">
                  ⚠️ Alerte stockage prolongé (+14j) : {oldParcels.map(p => p.parcelCode).join(', ')}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-2xl border p-5 shadow-sm space-y-3 h-fit">
        <h3 className="font-bold text-sm">{editIdx !== null ? 'Modifier l\'entrepôt' : 'Ajouter un nouvel entrepôt'}</h3>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <input required placeholder="Nom entrepôt *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="col-span-2 px-3 py-2 border rounded-lg" />
          <input required placeholder="Pays *" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className="px-3 py-2 border rounded-lg" />
          <input required placeholder="Ville *" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="px-3 py-2 border rounded-lg" />
          <input required placeholder="Adresse complète *" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="col-span-2 px-3 py-2 border rounded-lg" />
          <input placeholder="Responsable" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className="px-3 py-2 border rounded-lg" />
          <input required placeholder="Téléphone *" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} className="px-3 py-2 border rounded-lg" />
          <input placeholder="Capacité stockage" value={form.capacityLabel} onChange={(e) => setForm({ ...form, capacityLabel: e.target.value })} className="px-3 py-2 border rounded-lg" />
          <input placeholder="Horaires d'ouverture" value={form.operatingHours} onChange={(e) => setForm({ ...form, operatingHours: e.target.value })} className="px-3 py-2 border rounded-lg" />
        </div>
        <button type="submit" className="w-full py-2.5 bg-blue-600 text-white rounded-xl text-xs font-bold">
          {editIdx !== null ? 'Enregistrer modifications' : 'Ajouter l\'entrepôt'}
        </button>
      </form>
    </div>
  );
};

// ======================================================
// SECTION 7 : EXPÉDITIONS INTERNATIONALES (11 statuts + Sync API + Docs)
// ======================================================
export const InternationalShipmentsSection = ({ shipments, onSaveTransport, onUpdateStatus, onSyncTracking, token, toast }) => {
  const { uploading, uploadFile } = useUploadHelper(token, toast);
  const [selectedId, setSelectedId] = useState(shipments[0]?._id || '');
  const [transportForm, setTransportForm] = useState({
    transportMode: 'AIR_FREIGHT',
    originCountry: 'Chine',
    destinationCountry: 'Cameroun',
    trackingCarrier: 'DHL / Cargo Partner',
    trackingNumber: '',
    transportDocumentNumber: '',
    departureDate: '',
    estimatedArrivalDate: '',
    documentUrl: '',
    observations: ''
  });
  const [nextStatus, setNextStatus] = useState('SHIPPED');
  const [statusNote, setStatusNote] = useState('');
  const [statusProofUrl, setStatusProofUrl] = useState('');

  const active = shipments.find(s => s._id === selectedId) || shipments[0];

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-gray-900">Expéditions Internationales</h2>
          <select value={active?._id || ''} onChange={(e) => setSelectedId(e.target.value)} className="px-3 py-2 border rounded-xl text-xs bg-white font-bold">
            {shipments.map(s => <option key={s._id} value={s._id}>{s.folderNumber} ({s.status})</option>)}
          </select>
        </div>

        {active && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <select value={transportForm.transportMode} onChange={(e) => setTransportForm({ ...transportForm, transportMode: e.target.value })} className="px-3 py-2 border rounded-lg bg-white">
                <option value="AIR_FREIGHT">Aérien</option>
                <option value="SEA_FREIGHT">Maritime</option>
                <option value="LAND_FREIGHT">Terrestre</option>
                <option value="EXPRESS">Express</option>
              </select>
              <input placeholder="Pays départ" value={transportForm.originCountry} onChange={(e) => setTransportForm({ ...transportForm, originCountry: e.target.value })} className="px-3 py-2 border rounded-lg" />
              <input placeholder="Pays destination" value={transportForm.destinationCountry} onChange={(e) => setTransportForm({ ...transportForm, destinationCountry: e.target.value })} className="px-3 py-2 border rounded-lg" />
              <input placeholder="Transporteur partenaire" value={transportForm.trackingCarrier} onChange={(e) => setTransportForm({ ...transportForm, trackingCarrier: e.target.value })} className="px-3 py-2 border rounded-lg" />
              <input placeholder="N° de suivi" value={transportForm.trackingNumber} onChange={(e) => setTransportForm({ ...transportForm, trackingNumber: e.target.value })} className="px-3 py-2 border rounded-lg" />
              <input placeholder="N° Connaissement B/L ou LTA" value={transportForm.transportDocumentNumber} onChange={(e) => setTransportForm({ ...transportForm, transportDocumentNumber: e.target.value })} className="px-3 py-2 border rounded-lg" />
              <input type="date" title="Date de départ" value={transportForm.departureDate} onChange={(e) => setTransportForm({ ...transportForm, departureDate: e.target.value })} className="px-3 py-2 border rounded-lg" />
              <input type="date" title="ETA Arrivée estimée" value={transportForm.estimatedArrivalDate} onChange={(e) => setTransportForm({ ...transportForm, estimatedArrivalDate: e.target.value })} className="px-3 py-2 border rounded-lg" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="px-3 py-1.5 border border-dashed border-blue-300 rounded-lg text-blue-700 font-bold cursor-pointer">
                <Upload size={13} className="inline mr-1" /> {transportForm.documentUrl ? '✓ Doc B/L / LTA joint' : 'Joindre document transport'}
                <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setTransportForm(p => ({ ...p, documentUrl: u })))} />
              </label>
              <div className="flex gap-2">
                <button onClick={() => onSyncTracking(active._id)} className="px-3 py-2 border border-cyan-300 text-cyan-800 bg-cyan-50 rounded-xl font-bold flex items-center gap-1">
                  <RefreshCw size={13} /> Sync API transporteur
                </button>
                <button disabled={uploading} onClick={() => onSaveTransport({ ...transportForm, shipmentId: active._id })} className="px-4 py-2 bg-blue-600 text-white rounded-xl font-bold">
                  Enregistrer expédition
                </button>
              </div>
            </div>

            {/* 11 statuts officiels */}
            <div className="pt-4 border-t grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <select value={nextStatus} onChange={(e) => setNextStatus(e.target.value)} className="px-3 py-2 border rounded-lg bg-white font-semibold">
                <option value="PICKED_UP">1. Colis récupéré</option>
                <option value="PREPARING">2. En préparation</option>
                <option value="WAITING_DEPARTURE">3. En attente de départ</option>
                <option value="SHIPPED">4. Expédié</option>
                <option value="IN_TRANSIT">5. En transit</option>
                <option value="ARRIVED_DESTINATION">6. Arrivé au pays de destination</option>
                <option value="CUSTOMS_CLEARING">7. En cours de dédouanement</option>
                <option value="CUSTOMS_CLEARED">8. Dédouané</option>
                <option value="READY_FOR_PICKUP_OR_DELIVERY">9. En attente de livraison</option>
                <option value="OUT_FOR_DELIVERY">10. En cours de livraison</option>
                <option value="DELIVERED">11. Livré</option>
              </select>
              <input placeholder="Observation / lieu..." value={statusNote} onChange={(e) => setStatusNote(e.target.value)} className="px-3 py-2 border rounded-lg" />
              <label className="px-3 py-2 border border-dashed border-teal-300 rounded-lg text-center font-bold text-teal-700 cursor-pointer">
                {statusProofUrl ? '✓ Preuve jointe' : 'Joindre preuve'}
                <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], setStatusProofUrl)} />
              </label>
              <button disabled={uploading} onClick={() => onUpdateStatus(active._id, { status: nextStatus, note: statusNote, proofUrl: statusProofUrl })} className="px-4 py-2 bg-teal-600 text-white rounded-xl font-bold">
                Mettre à jour statut
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
