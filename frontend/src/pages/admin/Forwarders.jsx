import React, { useState, useEffect, useContext } from 'react';
import {
  Plane, CheckCircle, XCircle, ShieldCheck, Ban, Trash2, Search,
  Loader, FileText, Eye, AlertTriangle, Package, Users, MessageCircle, CreditCard, Power, Save, Plus, Copy, Key, Edit3, X
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useSettings } from '../../context/SettingsContext';
import { Link } from 'react-router-dom';
import RichChatWidget from '../../components/RichChatWidget';

const Forwarders = () => {
  const { user } = useContext(AuthContext);
  const toast = useToast();
  const { formatPrice, settings } = useSettings();

  const [tab, setTab] = useState('forwarders'); // 'forwarders' | 'shipments' | 'plans'
  const [forwarders, setForwarders] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [forwarderPlans, setForwarderPlans] = useState([]);
  const [transitCommissionPct, setTransitCommissionPct] = useState(5);
  const [savingCommission, setSavingCommission] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [clientsModalFwd, setClientsModalFwd] = useState(null);
  const [chatTarget, setChatTarget] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingFwd, setCreatingFwd] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState(null);
  const [editingPricingFwd, setEditingPricingFwd] = useState(null);
  const [editGoodsRows, setEditGoodsRows] = useState([]);
  const [savingPricing, setSavingPricing] = useState(false);

  const defaultCreateForm = () => ({
    fullName: '',
    email: '',
    password: `Fwd@${Math.floor(100000 + Math.random() * 900000)}`,
    phone: '',
    country: 'Cameroun',
    companyName: '',
    description: '',
    originCountry: 'Chine',
    destinationCountry: 'Cameroun',
    destinationCity: 'Douala',
    warehouseName: 'Entrepôt Guangzhou Central',
    warehouseCity: 'Guangzhou',
    warehouseCountry: 'Chine',
    warehouseAddress: '',
    commissionRate: 5,
    autoApprove: true,
    goodsTypePricing: [
      { goodsType: 'Standard / Général', mode: 'AIR_FREIGHT', pricePerKgXaf: 8500, minWeightKg: 1, notes: '' },
      { goodsType: 'Électronique / Batterie', mode: 'AIR_FREIGHT', pricePerKgXaf: 11000, minWeightKg: 1, notes: 'Colis avec batterie lithium' },
      { goodsType: 'Cosmétiques / Liquides', mode: 'AIR_FREIGHT', pricePerKgXaf: 12000, minWeightKg: 1, notes: '' },
      { goodsType: 'Maritime / Lourd', mode: 'SEA_FREIGHT', pricePerKgXaf: 2500, minWeightKg: 5, notes: '' }
    ]
  });
  const [createForm, setCreateForm] = useState(defaultCreateForm);

  const authHeaders = { headers: { Authorization: `Bearer ${user?.token}` } };

  const fetchData = async () => {
    if (!user?.token) return;
    try {
      setLoading(true);
      const [fwdRes, shpRes, plansRes, setRes] = await Promise.all([
        axios.get(`${API_URL}/api/forwarders/admin/all`, authHeaders),
        axios.get(`${API_URL}/api/shipments/admin/all`, authHeaders),
        axios.get(`${API_URL}/api/subscriptions/admin/plans`, { params: { role: 'FORWARDER' }, ...authHeaders }).catch(() => ({ data: [] })),
        axios.get(`${API_URL}/api/settings`).catch(() => ({ data: {} }))
      ]);
      setForwarders(Array.isArray(fwdRes.data) ? fwdRes.data : []);
      setShipments(Array.isArray(shpRes.data) ? shpRes.data : []);
      setForwarderPlans(Array.isArray(plansRes.data) ? plansRes.data : []);
      if (setRes.data?.forwarderCommissionPercentage !== undefined) {
        setTransitCommissionPct(Number(setRes.data.forwarderCommissionPercentage));
      } else if (settings?.forwarderCommissionPercentage !== undefined) {
        setTransitCommissionPct(Number(settings.forwarderCommissionPercentage));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement des transitaires');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveGlobalTransitCommission = async () => {
    try {
      setSavingCommission(true);
      await axios.put(`${API_URL}/api/settings`, {
        forwarderCommissionPercentage: Number(transitCommissionPct) || 0
      }, authHeaders);
      toast.success('Commission plateforme sur les frais de transit mise à jour !');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur sauvegarde commission transit');
    } finally {
      setSavingCommission(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [user]);

  const updateForwarder = async (id, payload) => {
    try {
      await axios.put(`${API_URL}/api/forwarders/admin/${id}/status`, payload, authHeaders);
      toast.success('Statut du transitaire mis à jour');
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour');
    }
  };

  const deleteForwarder = async (id) => {
    if (!window.confirm('Supprimer définitivement ce transitaire ?')) return;
    try {
      await axios.delete(`${API_URL}/api/forwarders/admin/${id}`, authHeaders);
      toast.success('Transitaire supprimé');
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur suppression');
    }
  };

  const resolveTripartiteDispute = async (shipmentId, decision) => {
    const note = window.prompt('Note d\'arbitrage (visible aux 3 parties) :', decision === 'RESOLVED_BUYER' ? 'Remboursement accordé à l\'acheteur' : 'Fonds libérés au transitaire') || '';
    try {
      await axios.put(`${API_URL}/api/shipments/${shipmentId}/dispute/resolve`, {
        status: decision,
        resolutionNote: note
      }, authHeaders);
      toast.success('Litige tripartite arbitré');
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur arbitrage');
    }
  };

  const handleCreateForwarder = async (e) => {
    e.preventDefault();
    try {
      setCreatingFwd(true);
      const { data } = await axios.post(`${API_URL}/api/forwarders/admin/create`, {
        fullName: createForm.fullName,
        email: createForm.email,
        password: createForm.password,
        phone: createForm.phone,
        country: createForm.country,
        companyName: createForm.companyName,
        description: createForm.description,
        commissionRate: Number(createForm.commissionRate) || 5,
        autoApprove: createForm.autoApprove,
        warehouses: [{
          name: createForm.warehouseName || `Entrepôt ${createForm.warehouseCity}`,
          country: createForm.warehouseCountry || 'Chine',
          city: createForm.warehouseCity || 'Guangzhou',
          address: createForm.warehouseAddress || `${createForm.warehouseCity}, ${createForm.warehouseCountry}`,
          contactPhone: createForm.phone
        }],
        routes: [{
          originCountry: createForm.originCountry || 'Chine',
          destinationCountry: createForm.destinationCountry || 'Cameroun',
          destinationCity: createForm.destinationCity || 'Douala',
          mode: 'AIR_FREIGHT',
          pricePerKg: Number(createForm.goodsTypePricing?.[0]?.pricePerKgXaf) || 8500,
          minBillingAmount: 10000,
          estimatedDaysMin: 7,
          estimatedDaysMax: 12
        }],
        goodsTypePricing: (createForm.goodsTypePricing || []).filter((g) => String(g.goodsType || '').trim())
      }, authHeaders);
      toast.success('Transitaire créé avec ses identifiants et tarifs marchandise !');
      setCreatedCredentials(data.credentials);
      setShowCreateModal(false);
      setCreateForm(defaultCreateForm());
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la création du transitaire');
    } finally {
      setCreatingFwd(false);
    }
  };

  const handleSaveEditedGoodsPricing = async () => {
    if (!editingPricingFwd) return;
    try {
      setSavingPricing(true);
      await axios.put(`${API_URL}/api/forwarders/admin/${editingPricingFwd._id}`, {
        goodsTypePricing: editGoodsRows.filter((g) => String(g.goodsType || '').trim())
      }, authHeaders);
      toast.success('Tarifs par kg selon type de marchandise mis à jour !');
      setEditingPricingFwd(null);
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour tarifs');
    } finally {
      setSavingPricing(false);
    }
  };

  const filteredForwarders = forwarders.filter(f => {
    const matchStatus = statusFilter === 'ALL' || f.status === statusFilter;
    const matchSearch = !search || f.companyName?.toLowerCase().includes(search.toLowerCase()) || f.email?.toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchSearch;
  });

  const disputedShipments = shipments.filter(s => s.status === 'DISPUTED' || s.dispute?.isOpen);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Plane className="text-blue-600" /> Gestion des Transitaires &amp; Dossiers Fret
          </h1>
          <p className="text-sm text-gray-500">
            Validez le KYC entreprise, gérez les commissions et arbitrez les litiges tripartites (Acheteur / Vendeur / Transitaire).
          </p>
        </div>

        <div className="flex flex-wrap gap-2 items-center">
          <div className="flex items-center gap-1.5 bg-white border rounded-xl px-3 py-1.5 text-xs">
            <span className="font-semibold text-gray-600">Commission Transit :</span>
            <input
              type="number"
              min="0"
              max="50"
              step="0.5"
              value={transitCommissionPct}
              onChange={(e) => setTransitCommissionPct(e.target.value)}
              className="w-14 px-1.5 py-0.5 border rounded text-center font-bold"
            />
            <span>%</span>
            <button
              type="button"
              disabled={savingCommission}
              onClick={handleSaveGlobalTransitCommission}
              className="ml-1 px-2 py-1 bg-indigo-600 text-white rounded-lg font-bold flex items-center gap-1"
            >
              <Save size={12} /> OK
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1"
          >
            <Plus size={14} /> Créer un transitaire
          </button>
          <button
            onClick={() => setTab('forwarders')}
            className={`px-4 py-2 rounded-xl text-xs font-bold ${tab === 'forwarders' ? 'bg-blue-600 text-white' : 'bg-white border text-gray-700'}`}
          >
            Transitaires ({forwarders.length})
          </button>
          <button
            onClick={() => setTab('shipments')}
            className={`px-4 py-2 rounded-xl text-xs font-bold ${tab === 'shipments' ? 'bg-orange-600 text-white' : 'bg-white border text-gray-700'}`}
          >
            Dossiers &amp; Litiges ({shipments.length}{disputedShipments.length ? ` • ${disputedShipments.length} litige(s)` : ''})
          </button>
          <Link
            to="/admin/subscriptions?role=FORWARDER"
            className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 flex items-center gap-1"
          >
            <CreditCard size={14} /> Plans Transitaires ({forwarderPlans.length})
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader className="animate-spin text-blue-600" /></div>
      ) : tab === 'forwarders' ? (
        <div className="space-y-4">
          <div className="bg-white rounded-xl p-4 border flex flex-wrap gap-3 items-center justify-between">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un transitaire..."
                className="w-full pl-9 pr-3 py-2 border rounded-lg text-sm"
              />
            </div>
            <div className="flex gap-2 text-xs">
              {['ALL', 'PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED'].map(s => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 rounded-lg font-semibold ${statusFilter === s ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-700'}`}
                >
                  {s === 'ALL' ? 'Tous' : s}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b text-xs text-gray-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">Transitaire</th>
                  <th className="px-4 py-3 text-left">Entrepôts &amp; Trajets</th>
                  <th className="px-4 py-3 text-left">Performance (Sec. 15)</th>
                  <th className="px-4 py-3 text-left">Documents KYC</th>
                  <th className="px-4 py-3 text-left">Commission</th>
                  <th className="px-4 py-3 text-left">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredForwarders.map(f => (
                  <tr key={f._id} className="hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <p className="font-bold text-gray-900 flex items-center gap-1.5">
                        {f.companyName}
                        {f.isVerified && <ShieldCheck size={14} className="text-blue-600" />}
                      </p>
                      <p className="text-xs text-gray-500">{f.email} • {f.phone}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600">
                      <p>{f.warehouses?.length || 0} entrepôt(s) • {f.routes?.length || 0} trajet(s)</p>
                      <p className="text-[11px] text-gray-400">
                        {f.warehouses?.map(w => `${w.city} (${w.country})`).join(', ')}
                      </p>
                      {(f.goodsTypePricing || []).length > 0 && (
                        <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                          {f.goodsTypePricing.length} tarif(s)/kg marchandise
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPricingFwd(f);
                          setEditGoodsRows(
                            (f.goodsTypePricing || []).length > 0
                              ? f.goodsTypePricing.map((g) => ({ ...g }))
                              : [{ goodsType: 'Standard', mode: 'AIR_FREIGHT', pricePerKgXaf: 8500, minWeightKg: 1, notes: '' }]
                          );
                        }}
                        className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded hover:bg-indigo-100"
                      >
                        <Edit3 size={10} /> Tarifs/kg marchandise
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-700">
                      <p className="font-bold text-amber-600">★ {(f.rating || 5).toFixed(1)} • {f.metrics?.completedCount ?? f.completedShipments ?? 0} livrée(s)</p>
                      <p className="text-[11px] text-emerald-700 font-semibold">Réussite : {f.metrics?.deliverySuccessRate ?? 100}%</p>
                      <button
                        type="button"
                        onClick={() => setClientsModalFwd(f)}
                        className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded text-[11px] font-bold"
                      >
                        <Users size={11} /> {(f.clientOrders || []).length} client(s) • {formatPrice(f.metrics?.totalTransitFeesPaid || 0)}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p>RCCM : <strong>{f.businessRegistrationNumber || 'Non fourni'}</strong></p>
                      {f.transportLicenseDoc && (
                        <a href={f.transportLicenseDoc} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline block">
                          Licence transport/douane
                        </a>
                      )}
                      {f.managerIdDoc && (
                        <a href={f.managerIdDoc} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline block">
                          Pièce d'identité gérant
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        defaultValue={f.commissionRate ?? 5}
                        min="0"
                        max="50"
                        step="0.5"
                        onBlur={(e) => updateForwarder(f._id, { commissionRate: Number(e.target.value) || 0 })}
                        className="w-16 px-2 py-1 border rounded text-xs"
                      /> %
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        f.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' :
                        f.status === 'PENDING' ? 'bg-amber-100 text-amber-800' :
                        'bg-red-100 text-red-700'
                      }`}>
                        {f.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1 flex-wrap">
                        {f.status !== 'APPROVED' ? (
                          <button
                            onClick={() => updateForwarder(f._id, { status: 'APPROVED', kycStatus: 'VERIFIED', isVerified: true })}
                            className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg"
                            title="Valider KYC, Activer et notifier par email"
                          >
                            <CheckCircle size={16} />
                          </button>
                        ) : (
                          <button
                            onClick={() => updateForwarder(f._id, { status: 'DISABLED' })}
                            className="p-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-lg"
                            title="Désactiver ce transitaire"
                          >
                            <Power size={16} />
                          </button>
                        )}
                        {(f.user?._id || f.user) && (
                          <button
                            onClick={() => setChatTarget({
                              recipientId: f.user?._id || f.user,
                              name: f.companyName,
                              subtitle: `Transitaire ${f.isVerified ? 'Vérifié ✓' : ''}`
                            })}
                            className="p-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg"
                            title="Discuter (texte, vocal, appel)"
                          >
                            <MessageCircle size={16} />
                          </button>
                        )}
                        <button
                          onClick={() => updateForwarder(f._id, { status: 'REJECTED', kycStatus: 'REJECTED', isVerified: false })}
                          className="p-1.5 bg-red-50 hover:bg-red-100 text-red-700 rounded-lg"
                          title="Refuser KYC / Bannir"
                        >
                          <XCircle size={16} />
                        </button>
                        <button
                          onClick={() => deleteForwarder(f._id)}
                          className="p-1.5 hover:bg-gray-100 text-gray-500 rounded-lg"
                          title="Supprimer"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredForwarders.length === 0 && (
                  <tr><td colSpan="7" className="text-center py-8 text-gray-400">Aucun transitaire trouvé.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {shipments.map(s => (
            <div key={s._id} className="bg-white rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-sm">{s.folderNumber}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    s.status === 'DISPUTED' ? 'bg-red-100 text-red-700' :
                    s.status === 'DELIVERED' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                  }`}>
                    {s.status}
                  </span>
                  {s.insuranceSelected && (
                    <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded-full text-[11px] font-semibold">Assuré</span>
                  )}
                </div>
                <p className="text-xs text-gray-600">
                  Acheteur : <strong>{s.buyer?.fullName || '-'}</strong> • Vendeur : <strong>{s.vendor?.shopName || '-'}</strong> • Transitaire : <strong>{s.forwarder?.companyName || 'Externe'}</strong>
                </p>
                <p className="text-xs text-gray-500">
                  Devis : <strong>{formatPrice(s.quote?.finalAmount || 0)}</strong> (Commission : {formatPrice(s.quote?.platformCommission || 0)}) • Paiement transit : {s.transitPaymentStatus}
                </p>
                {s.dispute?.isOpen && (
                  <p className="text-xs text-red-700 bg-red-50 p-2 rounded mt-1">
                    ⚠️ Litige ({s.dispute.reason}) : {s.dispute.description}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <Link to={`/shipments/${s._id}`} className="px-3 py-1.5 bg-gray-900 text-white rounded-lg text-xs font-bold flex items-center gap-1">
                  <Eye size={14} /> Dossier
                </Link>
                {s.dispute?.isOpen && (
                  <>
                    <button
                      onClick={() => resolveTripartiteDispute(s._id, 'RESOLVED_BUYER')}
                      className="px-3 py-1.5 bg-red-600 text-white rounded-lg text-xs font-bold"
                    >
                      Rembourser Acheteur
                    </button>
                    <button
                      onClick={() => resolveTripartiteDispute(s._id, 'RESOLVED_FORWARDER')}
                      className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold"
                    >
                      Valider Transitaire
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL CLIENTS & FRAIS PAYÉS POUR CE TRANSITAIRE */}
      {clientsModalFwd && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="p-4 border-b flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="font-bold text-gray-900">Clients ayant choisi : {clientsModalFwd.companyName}</h3>
                <p className="text-xs text-gray-500">
                  Total dossiers : {(clientsModalFwd.clientOrders || []).length} • Total frais de transit payés : {formatPrice(clientsModalFwd.metrics?.totalTransitFeesPaid || 0)}
                </p>
              </div>
              <button onClick={() => setClientsModalFwd(null)} className="p-1.5 hover:bg-gray-200 rounded-lg text-gray-500">✕</button>
            </div>
            <div className="overflow-auto p-4">
              {(clientsModalFwd.clientOrders || []).length === 0 ? (
                <p className="text-center text-sm text-gray-400 py-8">Aucun acheteur n&apos;a encore sollicité ce transitaire.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 border-b text-gray-500">
                    <tr>
                      <th className="p-2.5 text-left">ID / Client</th>
                      <th className="p-2.5 text-left">Contact</th>
                      <th className="p-2.5 text-left">Commande / Dossier</th>
                      <th className="p-2.5 text-right">Frais Transitaire</th>
                      <th className="p-2.5 text-right">Commission</th>
                      <th className="p-2.5 text-left">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {clientsModalFwd.clientOrders.map((c, i) => (
                      <tr key={i} className="hover:bg-gray-50">
                        <td className="p-2.5">
                          <p className="font-bold text-gray-900">{c.buyerName}</p>
                          <p className="font-mono text-[10px] text-gray-500">ID: {c.buyerId || 'Invité'}</p>
                        </td>
                        <td className="p-2.5 text-gray-600">
                          <p>{c.buyerEmail}</p>
                          <p>{c.buyerPhone} {c.buyerCountry ? `• ${c.buyerCountry}` : ''}</p>
                        </td>
                        <td className="p-2.5">
                          <p className="font-mono font-bold">#{c.orderNumber}</p>
                          <p className="text-[10px] text-indigo-700">{c.folderNumber} ({c.transportMode})</p>
                        </td>
                        <td className="p-2.5 text-right font-extrabold text-blue-700">{formatPrice(c.transitFeesPaid)}</td>
                        <td className="p-2.5 text-right font-semibold text-emerald-700">{formatPrice(c.platformCommission)}</td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded-full bg-gray-100 font-bold text-[10px]">{c.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* IDENTIFIANTS CRÉÉS PAR L'ADMIN */}
      {createdCredentials && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-extrabold text-base text-emerald-800 flex items-center gap-2">
                <Key size={18} /> Identifiants du Transitaire créés
              </h3>
              <button type="button" onClick={() => setCreatedCredentials(null)}><X size={18} /></button>
            </div>
            <p className="text-xs text-gray-600">Transmettez ces identifiants au transitaire pour qu'il se connecte immédiatement à son dashboard :</p>
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2 text-xs font-mono">
              <p><strong>Nom :</strong> {createdCredentials.fullName}</p>
              <p><strong>Email :</strong> {createdCredentials.email}</p>
              <p><strong>Mot de passe :</strong> {createdCredentials.password}</p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(`Email: ${createdCredentials.email}\nMot de passe: ${createdCredentials.password}`);
                  toast.success('Identifiants copiés !');
                }}
                className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <Copy size={13} /> Copier les identifiants
              </button>
              <button type="button" onClick={() => setCreatedCredentials(null)} className="px-4 py-2 border rounded-xl text-xs font-bold">
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CRÉATION DIRECTE D'UN TRANSITAIRE PAR L'ADMIN */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-lg font-extrabold text-gray-900">Créer un Transitaire &amp; ses Identifiants</h2>
                <p className="text-xs text-gray-500">Définissez son compte de connexion, son entrepôt et ses frais par kg selon le type de marchandise.</p>
              </div>
              <button type="button" onClick={() => setShowCreateModal(false)}><X size={20} /></button>
            </div>

            <form onSubmit={handleCreateForwarder} className="space-y-4 text-xs">
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-3">
                <p className="font-bold text-blue-900">1. Identifiants de connexion du Transitaire</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input type="text" required placeholder="Nom complet du responsable *" value={createForm.fullName} onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })} className="px-3 py-2 border rounded-lg bg-white" />
                  <input type="text" required placeholder="Nom de l'entreprise / agence *" value={createForm.companyName} onChange={(e) => setCreateForm({ ...createForm, companyName: e.target.value })} className="px-3 py-2 border rounded-lg bg-white" />
                  <input type="email" required placeholder="Email de connexion *" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className="px-3 py-2 border rounded-lg bg-white" />
                  <div className="flex gap-1.5">
                    <input type="text" required minLength={6} placeholder="Mot de passe *" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} className="flex-1 px-3 py-2 border rounded-lg bg-white font-mono" />
                    <button type="button" onClick={() => setCreateForm((p) => ({ ...p, password: `Fwd@${Math.floor(100000 + Math.random() * 900000)}` }))} className="px-2.5 py-2 bg-white border rounded-lg font-bold text-blue-700">
                      Générer
                    </button>
                  </div>
                  <input type="tel" required placeholder="Téléphone / WhatsApp *" value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} className="px-3 py-2 border rounded-lg bg-white" />
                  <input type="text" placeholder="Pays de siège (ex: Cameroun)" value={createForm.country} onChange={(e) => setCreateForm({ ...createForm, country: e.target.value })} className="px-3 py-2 border rounded-lg bg-white" />
                </div>
              </div>

              <div className="p-3 bg-gray-50 border rounded-xl space-y-3">
                <p className="font-bold text-gray-900">2. Entrepôt, Trajet initial &amp; Commission</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input type="text" placeholder="Nom entrepôt" value={createForm.warehouseName} onChange={(e) => setCreateForm({ ...createForm, warehouseName: e.target.value })} className="px-3 py-2 border rounded-lg bg-white" />
                  <input type="text" placeholder="Ville entrepôt (ex: Guangzhou)" value={createForm.warehouseCity} onChange={(e) => setCreateForm({ ...createForm, warehouseCity: e.target.value })} className="px-3 py-2 border rounded-lg bg-white" />
                  <input type="text" placeholder="Pays entrepôt (ex: Chine)" value={createForm.warehouseCountry} onChange={(e) => setCreateForm({ ...createForm, warehouseCountry: e.target.value })} className="px-3 py-2 border rounded-lg bg-white" />
                  <input type="text" placeholder="Adresse complète entrepôt" value={createForm.warehouseAddress} onChange={(e) => setCreateForm({ ...createForm, warehouseAddress: e.target.value })} className="sm:col-span-2 px-3 py-2 border rounded-lg bg-white" />
                  <input type="number" min="0" max="50" step="0.5" placeholder="Commission %" value={createForm.commissionRate} onChange={(e) => setCreateForm({ ...createForm, commissionRate: e.target.value })} className="px-3 py-2 border rounded-lg bg-white" />
                </div>
                <label className="flex items-center gap-2 font-semibold text-emerald-800 cursor-pointer">
                  <input type="checkbox" checked={createForm.autoApprove} onChange={(e) => setCreateForm({ ...createForm, autoApprove: e.target.checked })} />
                  Approuver et vérifier automatiquement ce transitaire dès la création
                </label>
              </div>

              <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-emerald-900">3. Frais par kg selon le type de marchandise (FCFA / kg)</p>
                  <button
                    type="button"
                    onClick={() => setCreateForm((p) => ({
                      ...p,
                      goodsTypePricing: [...p.goodsTypePricing, { goodsType: '', mode: 'AIR_FREIGHT', pricePerKgXaf: 9000, minWeightKg: 1, notes: '' }]
                    }))}
                    className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg font-bold inline-flex items-center gap-1"
                  >
                    <Plus size={12} /> Ajouter ligne
                  </button>
                </div>
                {createForm.goodsTypePricing.map((g, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded-lg border">
                    <input
                      type="text"
                      placeholder="Type marchandise"
                      value={g.goodsType}
                      onChange={(e) => setCreateForm((p) => ({
                        ...p,
                        goodsTypePricing: p.goodsTypePricing.map((it, i) => i === idx ? { ...it, goodsType: e.target.value } : it)
                      }))}
                      className="col-span-4 px-2 py-1.5 border rounded"
                    />
                    <select
                      value={g.mode}
                      onChange={(e) => setCreateForm((p) => ({
                        ...p,
                        goodsTypePricing: p.goodsTypePricing.map((it, i) => i === idx ? { ...it, mode: e.target.value } : it)
                      }))}
                      className="col-span-2 px-2 py-1.5 border rounded bg-white"
                    >
                      <option value="AIR_FREIGHT">Aérien</option>
                      <option value="SEA_FREIGHT">Maritime</option>
                      <option value="LAND_FREIGHT">Terrestre</option>
                      <option value="EXPRESS">Express</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      placeholder="FCFA/kg"
                      value={g.pricePerKgXaf}
                      onChange={(e) => setCreateForm((p) => ({
                        ...p,
                        goodsTypePricing: p.goodsTypePricing.map((it, i) => i === idx ? { ...it, pricePerKgXaf: Number(e.target.value) || 0 } : it)
                      }))}
                      className="col-span-2 px-2 py-1.5 border rounded font-bold"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      placeholder="Min kg"
                      value={g.minWeightKg}
                      onChange={(e) => setCreateForm((p) => ({
                        ...p,
                        goodsTypePricing: p.goodsTypePricing.map((it, i) => i === idx ? { ...it, minWeightKg: Number(e.target.value) || 0 } : it)
                      }))}
                      className="col-span-2 px-2 py-1.5 border rounded"
                    />
                    <button
                      type="button"
                      onClick={() => setCreateForm((p) => ({ ...p, goodsTypePricing: p.goodsTypePricing.filter((_, i) => i !== idx) }))}
                      className="col-span-2 text-red-600 font-bold flex justify-center"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 border rounded-xl font-bold">Annuler</button>
                <button type="submit" disabled={creatingFwd} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold">
                  {creatingFwd ? 'Création...' : 'Créer le Transitaire'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL ÉDITION TARIFS PAR KG SELON MARCHANDISE */}
      {editingPricingFwd && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-extrabold text-sm">Tarifs par kg / type de marchandise — {editingPricingFwd.companyName}</h3>
              <button type="button" onClick={() => setEditingPricingFwd(null)}><X size={18} /></button>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
              {editGoodsRows.map((g, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-gray-50 p-2 rounded-lg border">
                  <input type="text" placeholder="Type marchandise" value={g.goodsType || ''} onChange={(e) => setEditGoodsRows((p) => p.map((it, i) => i === idx ? { ...it, goodsType: e.target.value } : it))} className="col-span-4 px-2 py-1.5 border rounded bg-white" />
                  <select value={g.mode || 'AIR_FREIGHT'} onChange={(e) => setEditGoodsRows((p) => p.map((it, i) => i === idx ? { ...it, mode: e.target.value } : it))} className="col-span-3 px-2 py-1.5 border rounded bg-white">
                    <option value="AIR_FREIGHT">Aérien</option>
                    <option value="SEA_FREIGHT">Maritime</option>
                    <option value="LAND_FREIGHT">Terrestre</option>
                    <option value="EXPRESS">Express</option>
                  </select>
                  <input type="number" min="0" placeholder="FCFA/kg" value={g.pricePerKgXaf ?? 0} onChange={(e) => setEditGoodsRows((p) => p.map((it, i) => i === idx ? { ...it, pricePerKgXaf: Number(e.target.value) || 0 } : it))} className="col-span-3 px-2 py-1.5 border rounded bg-white font-bold" />
                  <button type="button" onClick={() => setEditGoodsRows((p) => p.filter((_, i) => i !== idx))} className="col-span-2 text-red-600 flex justify-center"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-2">
              <button type="button" onClick={() => setEditGoodsRows((p) => [...p, { goodsType: '', mode: 'AIR_FREIGHT', pricePerKgXaf: 9000, minWeightKg: 1, notes: '' }])} className="px-3 py-1.5 bg-indigo-50 text-indigo-700 rounded-lg text-xs font-bold flex items-center gap-1">
                <Plus size={12} /> Ajouter ligne
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditingPricingFwd(null)} className="px-4 py-2 border rounded-xl text-xs font-bold">Annuler</button>
                <button type="button" disabled={savingPricing} onClick={handleSaveEditedGoodsPricing} className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold">
                  {savingPricing ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CHAT DIRECT ADMIN <-> TRANSITAIRE */}
      <RichChatWidget
        isOpen={Boolean(chatTarget)}
        onClose={() => setChatTarget(null)}
        recipientId={chatTarget?.recipientId}
        recipientName={chatTarget?.name || 'Transitaire'}
        recipientSubtitle={chatTarget?.subtitle || ''}
      />
    </div>
  );
};

export default Forwarders;
