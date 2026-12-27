import React, { useState, useEffect, useContext } from 'react';
import {
  Truck, Wallet, Users, Store, Settings as SettingsIcon, CheckCircle,
  Ban, AlertTriangle, RefreshCw, Download, MapPin, Plus, Trash2, MessageCircle, CreditCard, Power
} from 'lucide-react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import RichChatWidget from '../../components/RichChatWidget';

const LocalCodAdmin = () => {
  const { user } = useContext(AuthContext);
  const { formatPrice } = useSettings();
  const toast = useToast();

  const [tab, setTab] = useState('orders'); // 'orders' | 'drivers' | 'transactions' | 'vendors' | 'rules'
  const [driverFilter, setDriverFilter] = useState('ALL'); // 'ALL' | 'PENDING' | 'INDEPENDENT' | 'VENDOR_ATTACHED'
  const [chatTarget, setChatTarget] = useState(null);
  const [zoneEdits, setZoneEdits] = useState({});
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [manualAssign, setManualAssign] = useState({});
  const [rulesForm, setRulesForm] = useState({
    codDefaultCircuit: 'MARKETPLACE_ESCROW',
    codDriverFeeType: 'PERCENTAGE_OF_SHIPPING',
    codDriverFeeValue: 100,
    codDriverBaseDistanceFee: 500,
    codDriverDistanceRatePerKm: 250,
    codDriverBonusThresholdCount: 10,
    codDriverBonusAmountXaf: 0,
    codDriverCommissionPct: 0,
    codDriverPayoutFrequency: 'WEEKLY',
    codAssignmentTimeoutMinutes: 30,
    codMaxDeliveryAttempts: 3,
    codReturnFeeXaf: 0,
    physicalCommissionPercentage: 10,
    deliveryZones: []
  });
  const [newZone, setNewZone] = useState({ city: 'Douala', quarter: '', fee: 2000, estimatedDays: '24-48h' });

  const cfg = { headers: { Authorization: `Bearer ${user?.token}` } };

  const loadAll = async () => {
    try {
      setLoading(true);
      const { data: resData } = await axios.get(`${API_URL}/api/local-cod/admin/overview`, cfg);
      setData(resData);
      if (resData?.settings) {
        const s = resData.settings;
        setRulesForm({
          codDefaultCircuit: s.codDefaultCircuit || 'MARKETPLACE_ESCROW',
          codDriverFeeType: s.codDriverFeeType || 'PERCENTAGE_OF_SHIPPING',
          codDriverFeeValue: s.codDriverFeeValue ?? 100,
          codDriverBaseDistanceFee: s.codDriverBaseDistanceFee ?? 500,
          codDriverDistanceRatePerKm: s.codDriverDistanceRatePerKm ?? 250,
          codDriverBonusThresholdCount: s.codDriverBonusThresholdCount ?? 10,
          codDriverBonusAmountXaf: s.codDriverBonusAmountXaf ?? 0,
          codDriverCommissionPct: s.codDriverCommissionPct ?? 0,
          codDriverPayoutFrequency: s.codDriverPayoutFrequency || 'WEEKLY',
          codAssignmentTimeoutMinutes: s.codAssignmentTimeoutMinutes ?? 30,
          codMaxDeliveryAttempts: s.codMaxDeliveryAttempts ?? 3,
          codReturnFeeXaf: s.codReturnFeeXaf ?? 0,
          physicalCommissionPercentage: s.physicalCommissionPercentage ?? 10,
          deliveryZones: s.deliveryZones || []
        });
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement COD administrateur');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.token) loadAll();
  }, [user?.token]);

  const handleAssignManual = async (orderId) => {
    const driverUserId = manualAssign[orderId];
    if (!driverUserId) {
      toast.error('Sélectionnez un livreur');
      return;
    }
    try {
      setBusyId(orderId);
      await axios.post(`${API_URL}/api/local-cod/orders/${orderId}/assign-driver`, {
        mode: 'ADMIN_MANUAL',
        driverUserId
      }, cfg);
      toast.success('Livreur affecté manuellement');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur affectation');
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmRemittance = async (orderId) => {
    try {
      setBusyId(orderId);
      await axios.put(`${API_URL}/api/local-cod/admin/orders/${orderId}/confirm-remittance`, {}, cfg);
      toast.success('Reversement rapproché et wallet vendeur crédité !');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur confirmation reversement');
    } finally {
      setBusyId('');
    }
  };

  const handleUpdateDriver = async (userId, payload) => {
    try {
      await axios.put(`${API_URL}/api/local-cod/admin/drivers/${userId}`, payload, cfg);
      toast.success('Profil livreur mis à jour');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour livreur');
    }
  };

  const handleVendorCircuit = async (vendorId, codPayoutCircuit) => {
    try {
      await axios.put(`${API_URL}/api/local-cod/admin/vendors/${vendorId}/circuit`, { codPayoutCircuit }, cfg);
      toast.success('Circuit COD du vendeur mis à jour');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour circuit');
    }
  };

  const handleSaveRules = async (e) => {
    e.preventDefault();
    try {
      await axios.put(`${API_URL}/api/local-cod/admin/settings`, rulesForm, cfg);
      toast.success('Règles COD, commissions et zones enregistrées');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur sauvegarde règles');
    }
  };

  const addZone = () => {
    if (!newZone.city.trim()) return;
    setRulesForm((p) => ({
      ...p,
      deliveryZones: [...p.deliveryZones, { ...newZone, fee: Number(newZone.fee) || 0 }]
    }));
    setNewZone({ city: 'Douala', quarter: '', fee: 2000, estimatedDays: '24-48h' });
  };

  const exportCsv = () => {
    const orders = data?.orders || [];
    const rows = [
      ['Ref', 'Date', 'Acheteur', 'Ville', 'Statut', 'Paiement', 'Canal', 'Attendu', 'Encaisse', 'Commission', 'Part Livreur', 'Net Vendeur', 'Statut Reversement', 'Circuit'],
      ...orders.map((o) => {
        const s = o.localCod?.codSettlement || {};
        return [
          o.orderNumber,
          new Date(o.createdAt).toLocaleDateString('fr-FR'),
          o.user?.fullName || '',
          o.city || '',
          o.status,
          o.paymentStatus,
          s.paymentChannel || o.paymentMethod,
          s.expectedAmountXaf || o.totalAmount,
          s.collectedAmountXaf || 0,
          s.commissionAmountXaf || o.totalCommission || 0,
          s.driverFeeXaf || 0,
          s.netVendorAmountXaf || 0,
          s.remittanceStatus || 'NOT_COLLECTED',
          s.circuit || 'MARKETPLACE_ESCROW'
        ];
      })
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cod-local-admin-${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = data?.summary || {};
  const orders = data?.orders || [];
  const driverTransactions = data?.driverTransactions || [];
  const drivers = data?.drivers || [];
  const vendors = data?.vendors || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900">Pilotage Commandes Locales, COD &amp; Livreurs</h1>
          <p className="text-xs text-gray-500">Rapprochement des encaissements, circuits Option A/B, gestion des livreurs et zones locales.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/subscriptions?role=DELIVERY_AGENT" className="px-4 py-2 bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 rounded-xl text-xs font-bold flex items-center gap-1.5">
            <CreditCard size={14} /> Plans Livreurs
          </Link>
          <button onClick={exportCsv} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Download size={14} /> Exporter rapport financier
          </button>
          <button onClick={loadAll} className="px-3.5 py-2 border bg-white rounded-xl text-xs font-bold flex items-center gap-1">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
          </button>
        </div>
      </div>

      {/* KPIs financiers centralisés COD */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-gray-500">Total COD encaissé</p><p className="text-lg font-black text-gray-900 mt-1">{formatPrice(summary.totalCodCollected || 0)}</p><p className="text-[10px] text-gray-400">Cash: {formatPrice(summary.totalCashCollected || 0)} • MoMo: {formatPrice(summary.totalMomoVerified || 0)}</p></div>
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-red-700 flex items-center gap-1"><AlertTriangle size={12} /> Non reversé (Écart)</p><p className="text-lg font-black text-red-700 mt-1">{formatPrice(summary.totalUnremittedGap || 0)}</p></div>
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-amber-800">Déclarés à valider</p><p className="text-lg font-black text-amber-700 mt-1">{formatPrice(summary.totalDeclaredPendingConfirm || 0)}</p></div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4"><p className="text-[11px] font-bold text-emerald-700">Reversés &amp; Rapprochés</p><p className="text-lg font-black text-emerald-700 mt-1">{formatPrice(summary.totalSettled || 0)}</p></div>
        <div className="bg-white border rounded-2xl p-4"><p className="text-[11px] font-bold text-gray-500">Commissions / Livreurs</p><p className="text-sm font-black text-indigo-700 mt-1">{formatPrice(summary.totalCommissions || 0)}</p><p className="text-[10px] text-gray-500">Part livreurs: {formatPrice(summary.totalDriverFees || 0)}</p></div>
      </div>

      {/* Onglets */}
      <div className="flex flex-wrap gap-2 bg-white border rounded-2xl p-2 text-xs">
        {[
          { id: 'orders', label: `Commandes locales (${orders.length})`, icon: Truck },
          { id: 'drivers', label: `Livreurs & KYC (${drivers.length})`, icon: Users },
          { id: 'transactions', label: `Transactions Livreurs (${driverTransactions.length})`, icon: Wallet },
          { id: 'vendors', label: `Circuits Vendeurs (${vendors.length})`, icon: Store },
          { id: 'rules', label: 'Zones, Commissions & Règles COD', icon: SettingsIcon }
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setTab(t.id)} className={`px-4 py-2 rounded-xl font-bold flex items-center gap-1.5 ${tab === t.id ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'}`}>
              <Icon size={14} /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1 : COMMANDES LOCALES & RAPPROCHEMENT */}
      {tab === 'orders' && (
        <div className="bg-white border rounded-2xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 text-gray-500 border-b">
              <tr>
                <th className="p-3 text-left">Commande</th>
                <th className="p-3 text-left">Acheteur &amp; Adresse</th>
                <th className="p-3 text-left">Statut</th>
                <th className="p-3 text-left">Livreur affecté</th>
                <th className="p-3 text-left">Encaissement COD</th>
                <th className="p-3 text-right">Rapprochement / Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {orders.map((o) => {
                const s = o.localCod?.codSettlement || {};
                const canConfirmRemit = ['DELIVERED_PAID', 'DELIVERED', 'COMPLETED'].includes(o.status) && o.paymentStatus === 'PAID' && s.remittanceStatus !== 'SETTLED';
                return (
                  <tr key={o._id} className="hover:bg-gray-50">
                    <td className="p-3">
                      <p className="font-mono font-bold text-gray-900">#{o.orderNumber}</p>
                      <p className="text-[11px] text-gray-500">{o.items?.[0]?.vendor?.shopName || 'Boutique'}</p>
                    </td>
                    <td className="p-3">
                      <p className="font-bold">{o.user?.fullName || o.guestCheckout?.name}</p>
                      <p className="text-[11px] text-gray-500">{o.city} {o.quarter ? `(${o.quarter})` : ''} • {o.phone}</p>
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 font-bold text-[10px]">{o.status}</span>
                      <p className="text-[10px] text-gray-400 mt-0.5">Paiement: {o.paymentStatus}</p>
                    </td>
                    <td className="p-3 space-y-1">
                      {o.localDeliveryAgent ? (
                        <div>
                          <p className="font-bold">{o.localDeliveryAgent.fullName}</p>
                          <p className="text-[10px] text-gray-500">{o.localDeliveryAgent.phone}</p>
                        </div>
                      ) : null}
                      {!['COMPLETED', 'DELIVERED', 'DELIVERED_PAID', 'CANCELLED', 'RETURNED_TO_VENDOR'].includes(o.status) && (
                        <div className="flex gap-1 items-center">
                          <select value={manualAssign[o._id] || ''} onChange={(e) => setManualAssign((p) => ({ ...p, [o._id]: e.target.value }))} className="px-2 py-1 border rounded bg-white text-[11px] max-w-[150px]">
                            <option value="">{o.localDeliveryAgent ? '— Réattribuer —' : '— Affecter —'}</option>
                            {drivers.filter((d) => d.deliveryProfile?.approvalStatus === 'APPROVED' && !d.isBanned).map((d) => (
                              <option key={d._id} value={d._id}>{d.fullName} ({d.deliveryProfile?.city})</option>
                            ))}
                          </select>
                          <button type="button" disabled={busyId === o._id} onClick={() => handleAssignManual(o._id)} className="px-2 py-1 bg-indigo-600 text-white rounded font-bold text-[10px]">
                            OK
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <p className="font-bold">{formatPrice(s.collectedAmountXaf || o.totalAmount)}</p>
                      <p className="text-[10px] text-gray-500">{s.paymentChannel || o.paymentMethod} • {s.circuit || 'MARKETPLACE_ESCROW'}</p>
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold mt-0.5 ${
                        s.remittanceStatus === 'SETTLED' ? 'bg-emerald-100 text-emerald-700' :
                        s.remittanceStatus === 'DECLARED_REMITTED' ? 'bg-amber-100 text-amber-800' :
                        s.remittanceStatus === 'COLLECTED_PENDING_REMITTANCE' ? 'bg-red-100 text-red-700' :
                        'bg-gray-100 text-gray-500'
                      }`}>{s.remittanceStatus || 'NOT_COLLECTED'}</span>
                    </td>
                    <td className="p-3 text-right space-y-1">
                      {canConfirmRemit && (
                        <button type="button" disabled={busyId === o._id} onClick={() => handleConfirmRemittance(o._id)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[11px]">
                          Confirmer reversement
                        </button>
                      )}
                      {o.localCod?.pickupVerification?.photoUrl && (
                        <a href={o.localCod.pickupVerification.photoUrl} target="_blank" rel="noopener noreferrer" className="block text-indigo-600 underline text-[11px]">Preuve récupération</a>
                      )}
                      {o.localCod?.driverProofOfDelivery?.photoUrl && (
                        <a href={o.localCod.driverProofOfDelivery.photoUrl} target="_blank" rel="noopener noreferrer" className="block text-emerald-700 underline text-[11px]">Preuve livraison</a>
                      )}
                      {s.driverRemittanceProofUrl && (
                        <a href={s.driverRemittanceProofUrl} target="_blank" rel="noopener noreferrer" className="block text-blue-600 underline text-[11px]">Preuve versement</a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2 : LIVREURS LOCAUX (Indépendants & Rattachés Boutique + KYC + Zones) */}
      {tab === 'drivers' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 bg-white border rounded-2xl p-2 text-xs">
            {[
              { id: 'ALL', label: `Tous (${drivers.length})` },
              { id: 'PENDING', label: `En attente KYC (${drivers.filter((d) => d.deliveryProfile?.approvalStatus === 'PENDING').length})` },
              { id: 'INDEPENDENT', label: 'Indépendants Marketplace' },
              { id: 'VENDOR_ATTACHED', label: 'Rattachés Boutique' }
            ].map((f) => (
              <button key={f.id} type="button" onClick={() => setDriverFilter(f.id)} className={`px-3 py-1.5 rounded-xl font-bold ${driverFilter === f.id ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'}`}>
                {f.label}
              </button>
            ))}
          </div>

          <div className="bg-white border rounded-2xl overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 text-gray-500 border-b">
                <tr>
                  <th className="p-3 text-left">Livreur &amp; Catégorie</th>
                  <th className="p-3 text-left">Documents KYC &amp; Véhicule</th>
                  <th className="p-3 text-left">Zones desservies</th>
                  <th className="p-3 text-left">Performances</th>
                  <th className="p-3 text-left">Statut compte</th>
                  <th className="p-3 text-right">Actions Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {drivers.filter((d) => {
                  const dp = d.deliveryProfile || {};
                  if (driverFilter === 'PENDING') return dp.approvalStatus === 'PENDING';
                  if (driverFilter === 'INDEPENDENT') return (dp.driverCategory || (!dp.ownerVendor ? 'INDEPENDENT' : 'VENDOR_ATTACHED')) === 'INDEPENDENT';
                  if (driverFilter === 'VENDOR_ATTACHED') return dp.driverCategory === 'VENDOR_ATTACHED' || Boolean(dp.ownerVendor);
                  return true;
                }).map((d) => {
                  const dp = d.deliveryProfile || {};
                  const zonesText = zoneEdits[d._id] !== undefined ? zoneEdits[d._id] : (dp.coverageZones || []).join(', ');
                  return (
                    <tr key={d._id}>
                      <td className="p-3">
                        <p className="font-bold text-gray-900">{d.fullName}</p>
                        <p className="text-[11px] text-gray-500">{d.email} • {d.phone}</p>
                        <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${dp.ownerVendor || dp.driverCategory === 'VENDOR_ATTACHED' ? 'bg-indigo-100 text-indigo-800' : 'bg-teal-100 text-teal-800'}`}>
                          {dp.ownerVendor || dp.driverCategory === 'VENDOR_ATTACHED' ? `Boutique : ${dp.ownerVendor?.shopName || dp.companyOrShopName || 'Rattaché'}` : 'Indépendant Marketplace'}
                        </span>
                      </td>
                      <td className="p-3 space-y-1">
                        <p className="font-semibold text-gray-700">{dp.vehicleType || 'MOTO'} {dp.vehiclePlateNumber ? `(${dp.vehiclePlateNumber})` : ''}</p>
                        <p className="text-[10px] text-gray-500">CNI : {dp.idDocumentNumber || 'N/A'}</p>
                        <div className="flex flex-wrap gap-1.5 text-[10px]">
                          {dp.idDocumentUrl && <a href={dp.idDocumentUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline font-bold">CNI</a>}
                          {dp.driverLicenseUrl && <a href={dp.driverLicenseUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline font-bold">Permis</a>}
                          {dp.vehicleDocsUrl && <a href={dp.vehicleDocsUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline font-bold">Docs véhicule</a>}
                          {dp.vehiclePhotoUrl && <a href={dp.vehiclePhotoUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline font-bold">Photo véhicule</a>}
                        </div>
                      </td>
                      <td className="p-3 space-y-1">
                        <p className="font-semibold">{dp.city || 'Cameroun'} {dp.quarter ? `(${dp.quarter})` : ''}</p>
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={zonesText}
                            onChange={(e) => setZoneEdits((p) => ({ ...p, [d._id]: e.target.value }))}
                            className="px-2 py-1 border rounded text-[11px] w-36"
                            placeholder="Zones..."
                          />
                          <button type="button" onClick={() => handleUpdateDriver(d._id, { coverageZones: zonesText })} className="px-2 py-1 bg-gray-800 text-white rounded text-[10px] font-bold">
                            Maj
                          </button>
                        </div>
                      </td>
                      <td className="p-3">
                        <p className="font-bold text-amber-600">{(dp.rating || 5).toFixed(1)}★ ({dp.avgDeliveryMinutes || 28} min)</p>
                        <p className="text-[11px] text-emerald-700">{dp.completedDeliveries || 0} livrée(s) • {dp.failedDeliveries || 0} échec(s)</p>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          dp.approvalStatus === 'APPROVED' && !d.isBanned ? 'bg-emerald-100 text-emerald-700' :
                          dp.approvalStatus === 'PENDING' ? 'bg-amber-100 text-amber-800' :
                          'bg-red-100 text-red-700'
                        }`}>{d.isBanned ? 'SUSPENDU' : (dp.approvalStatus || 'PENDING')}</span>
                        <p className="text-[10px] text-gray-400 mt-0.5">Disp : {dp.availabilityStatus || 'AVAILABLE'}</p>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1">
                          {dp.approvalStatus !== 'APPROVED' && (
                            <button type="button" onClick={() => handleUpdateDriver(d._id, { approvalStatus: 'APPROVED', isBanned: false })} className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg font-bold">
                              <CheckCircle size={12} className="inline mr-1" /> Valider
                            </button>
                          )}
                          {dp.approvalStatus === 'PENDING' && (
                            <button
                              type="button"
                              onClick={() => {
                                const reason = window.prompt('Motif du refus :') || 'Documents incomplets';
                                handleUpdateDriver(d._id, { approvalStatus: 'REJECTED', rejectionReason: reason });
                              }}
                              className="px-2.5 py-1 bg-rose-50 text-rose-700 rounded-lg font-bold"
                            >
                              Refuser
                            </button>
                          )}
                          <button type="button" onClick={() => handleUpdateDriver(d._id, { isBanned: !d.isBanned, approvalStatus: d.isBanned ? 'APPROVED' : 'SUSPENDED' })} className="px-2.5 py-1 bg-red-50 text-red-700 rounded-lg font-bold">
                            <Ban size={12} className="inline mr-1" /> {d.isBanned ? 'Réactiver' : 'Suspendre'}
                          </button>
                          <button type="button" onClick={() => handleUpdateDriver(d._id, { approvalStatus: 'DISABLED' })} className="px-2 py-1 bg-gray-100 text-gray-700 rounded-lg font-bold" title="Désactiver">
                            <Power size={12} className="inline mr-1" /> Désactiver
                          </button>
                          <button
                            type="button"
                            onClick={() => setChatTarget({
                              recipientId: d._id,
                              name: d.fullName,
                              subtitle: dp.ownerVendor ? `Livreur boutique (${dp.ownerVendor.shopName || ''})` : 'Livreur indépendant'
                            })}
                            className="px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg font-bold"
                            title="Discuter par messagerie (texte, vocal, appel)"
                          >
                            <MessageCircle size={12} className="inline mr-1" /> Chat
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2B : TOUTES LES TRANSACTIONS UTILISATEURS / LIVREURS (Indépendants & Rattachés Boutique) */}
      {tab === 'transactions' && (
        <div className="bg-white border rounded-2xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 text-gray-500 border-b">
              <tr>
                <th className="p-3 text-left">Commande</th>
                <th className="p-3 text-left">Acheteur (ID &amp; Contact)</th>
                <th className="p-3 text-left">Livreur &amp; Type</th>
                <th className="p-3 text-left">Boutique / Vendeur</th>
                <th className="p-3 text-right">Montant Commande</th>
                <th className="p-3 text-right">Gain Livreur</th>
                <th className="p-3 text-left">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {driverTransactions.map((tx) => (
                <tr key={tx.orderId} className="hover:bg-gray-50">
                  <td className="p-3 font-mono font-bold">#{tx.orderNumber}</td>
                  <td className="p-3">
                    <p className="font-bold text-gray-900">{tx.buyerName}</p>
                    <p className="text-[10px] font-mono text-gray-500">ID: {tx.buyerId || 'Invité'}</p>
                    <p className="text-[10px] text-gray-500">{tx.buyerEmail || tx.buyerPhone}</p>
                  </td>
                  <td className="p-3">
                    <p className="font-bold text-gray-900">{tx.driverName}</p>
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${tx.driverCategory === 'VENDOR_ATTACHED' ? 'bg-indigo-100 text-indigo-800' : 'bg-teal-100 text-teal-800'}`}>
                      {tx.driverCategory === 'VENDOR_ATTACHED' ? 'Livreur Vendeur' : 'Livreur Entreprise'}
                    </span>
                  </td>
                  <td className="p-3 text-gray-700 font-semibold">{tx.vendorName}</td>
                  <td className="p-3 text-right font-bold">{formatPrice(tx.totalAmountXaf)}</td>
                  <td className="p-3 text-right font-bold text-emerald-700">{formatPrice(tx.driverFeeXaf)}</td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded-full bg-gray-100 font-bold text-[10px]">{tx.status}</span>
                    <p className="text-[10px] text-gray-400 mt-0.5">{tx.remittanceStatus}</p>
                  </td>
                </tr>
              ))}
              {driverTransactions.length === 0 && (
                <tr><td colSpan="7" className="p-8 text-center text-gray-400">Aucune transaction avec livreur enregistrée.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3 : CIRCUITS COD PAR VENDEUR (OPTION A vs OPTION B) */}
      {tab === 'vendors' && (
        <div className="bg-white border rounded-2xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 text-gray-500 border-b">
              <tr>
                <th className="p-3 text-left">Boutique Vendeur</th>
                <th className="p-3 text-left">Ville</th>
                <th className="p-3 text-left">Ventes / Note</th>
                <th className="p-3 text-left">Circuit COD applicable</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {vendors.map((v) => (
                <tr key={v._id}>
                  <td className="p-3 font-bold text-gray-900">{v.shopName}</td>
                  <td className="p-3 text-gray-500">{v.city || 'Cameroun'}</td>
                  <td className="p-3">{v.totalSales || 0} ventes • {(v.rating || 5).toFixed(1)}★</td>
                  <td className="p-3">
                    <select value={v.codPayoutCircuit || 'DEFAULT'} onChange={(e) => handleVendorCircuit(v._id, e.target.value)} className="px-3 py-1.5 border rounded-xl bg-white font-semibold">
                      <option value="DEFAULT">Paramètre global marketplace</option>
                      <option value="MARKETPLACE_ESCROW">Option A : Livreur reverse au Marketplace</option>
                      <option value="DIRECT_TO_VENDOR">Option B : Livreur reverse directement au Vendeur</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 4 : RÈGLES COD, COMMISSIONS, RÉMUNÉRATIONS & ZONES */}
      {tab === 'rules' && (
        <form onSubmit={handleSaveRules} className="bg-white border rounded-2xl p-6 space-y-6 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="font-bold text-gray-700 block mb-1">Circuit COD par défaut</label>
              <select value={rulesForm.codDefaultCircuit} onChange={(e) => setRulesForm((p) => ({ ...p, codDefaultCircuit: e.target.value }))} className="w-full px-3 py-2 border rounded-xl bg-white">
                <option value="MARKETPLACE_ESCROW">Option A : Via Marketplace (Séquestre)</option>
                <option value="DIRECT_TO_VENDOR">Option B : Direct Livreur ➔ Vendeur</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Mode rémunération livreurs</label>
              <select value={rulesForm.codDriverFeeType} onChange={(e) => setRulesForm((p) => ({ ...p, codDriverFeeType: e.target.value }))} className="w-full px-3 py-2 border rounded-xl bg-white">
                <option value="PERCENTAGE_OF_SHIPPING">% des frais de livraison</option>
                <option value="FIXED">Tarif fixe par livraison (FCFA)</option>
                <option value="BY_ZONE">Tarif par zone configurée</option>
                <option value="BY_DISTANCE">Tarif selon la distance (km)</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Valeur rémunération ({rulesForm.codDriverFeeType === 'FIXED' ? 'FCFA' : '%'})</label>
              <input type="number" min="0" value={rulesForm.codDriverFeeValue} onChange={(e) => setRulesForm((p) => ({ ...p, codDriverFeeValue: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Tarif distance (Base + FCFA/km)</label>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min="0" placeholder="Base" value={rulesForm.codDriverBaseDistanceFee} onChange={(e) => setRulesForm((p) => ({ ...p, codDriverBaseDistanceFee: e.target.value }))} className="px-3 py-2 border rounded-xl" />
                <input type="number" min="0" placeholder="/km" value={rulesForm.codDriverDistanceRatePerKm} onChange={(e) => setRulesForm((p) => ({ ...p, codDriverDistanceRatePerKm: e.target.value }))} className="px-3 py-2 border rounded-xl" />
              </div>
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Bonus performance (Livraisons / Prime FCFA)</label>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min="1" placeholder="Nb liv." value={rulesForm.codDriverBonusThresholdCount} onChange={(e) => setRulesForm((p) => ({ ...p, codDriverBonusThresholdCount: e.target.value }))} className="px-3 py-2 border rounded-xl" />
                <input type="number" min="0" placeholder="Prime FCFA" value={rulesForm.codDriverBonusAmountXaf} onChange={(e) => setRulesForm((p) => ({ ...p, codDriverBonusAmountXaf: e.target.value }))} className="px-3 py-2 border rounded-xl" />
              </div>
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Commission livreur (%) / Fréquence paie</label>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min="0" max="100" step="0.5" value={rulesForm.codDriverCommissionPct} onChange={(e) => setRulesForm((p) => ({ ...p, codDriverCommissionPct: e.target.value }))} className="px-3 py-2 border rounded-xl" />
                <select value={rulesForm.codDriverPayoutFrequency} onChange={(e) => setRulesForm((p) => ({ ...p, codDriverPayoutFrequency: e.target.value }))} className="px-2 py-2 border rounded-xl bg-white">
                  <option value="DAILY">Quotidienne</option>
                  <option value="WEEKLY">Hebdomadaire</option>
                  <option value="BIWEEKLY">Bimensuelle</option>
                  <option value="MONTHLY">Mensuelle</option>
                  <option value="ON_DEMAND">À la demande</option>
                </select>
              </div>
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Commission produits physiques (%)</label>
              <input type="number" min="0" max="50" step="0.5" value={rulesForm.physicalCommissionPercentage} onChange={(e) => setRulesForm((p) => ({ ...p, physicalCommissionPercentage: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Délai acceptation mission (min)</label>
              <input type="number" min="5" value={rulesForm.codAssignmentTimeoutMinutes} onChange={(e) => setRulesForm((p) => ({ ...p, codAssignmentTimeoutMinutes: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Tentatives max avant retour / Frais retour (FCFA)</label>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min="1" value={rulesForm.codMaxDeliveryAttempts} onChange={(e) => setRulesForm((p) => ({ ...p, codMaxDeliveryAttempts: e.target.value }))} className="px-3 py-2 border rounded-xl" />
                <input type="number" min="0" value={rulesForm.codReturnFeeXaf} onChange={(e) => setRulesForm((p) => ({ ...p, codReturnFeeXaf: e.target.value }))} className="px-3 py-2 border rounded-xl" />
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t">
            <h4 className="font-extrabold text-sm text-gray-900 flex items-center gap-1.5"><MapPin size={15} className="text-orange-500" /> Zones de livraison locales &amp; Tarifs</h4>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <input type="text" placeholder="Ville" value={newZone.city} onChange={(e) => setNewZone((p) => ({ ...p, city: e.target.value }))} className="px-3 py-2 border rounded-xl" />
              <input type="text" placeholder="Quartier (ou Tous)" value={newZone.quarter} onChange={(e) => setNewZone((p) => ({ ...p, quarter: e.target.value }))} className="px-3 py-2 border rounded-xl" />
              <input type="number" placeholder="Tarif (FCFA)" value={newZone.fee} onChange={(e) => setNewZone((p) => ({ ...p, fee: e.target.value }))} className="px-3 py-2 border rounded-xl" />
              <input type="text" placeholder="Délai (ex: 24-48h)" value={newZone.estimatedDays} onChange={(e) => setNewZone((p) => ({ ...p, estimatedDays: e.target.value }))} className="px-3 py-2 border rounded-xl" />
              <button type="button" onClick={addZone} className="px-3 py-2 bg-gray-900 text-white rounded-xl font-bold flex items-center justify-center gap-1"><Plus size={13} /> Ajouter zone</button>
            </div>
            <div className="space-y-1.5">
              {rulesForm.deliveryZones.map((z, idx) => (
                <div key={idx} className="flex items-center justify-between bg-gray-50 px-3 py-2 rounded-xl">
                  <span><strong>{z.city}</strong> ({z.quarter || 'Tous quartiers'}) — <strong>{formatPrice(z.fee)}</strong> • {z.estimatedDays}</span>
                  <button type="button" onClick={() => setRulesForm((p) => ({ ...p, deliveryZones: p.deliveryZones.filter((_, i) => i !== idx) }))} className="text-red-600"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          </div>

          <button type="submit" className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-extrabold">
            Enregistrer la configuration COD
          </button>
        </form>
      )}

      {/* CHAT DIRECT ADMIN <-> LIVREUR */}
      <RichChatWidget
        isOpen={Boolean(chatTarget)}
        onClose={() => setChatTarget(null)}
        recipientId={chatTarget?.recipientId}
        recipientName={chatTarget?.name || 'Livreur'}
        recipientSubtitle={chatTarget?.subtitle || ''}
      />
    </div>
  );
};

export default LocalCodAdmin;
