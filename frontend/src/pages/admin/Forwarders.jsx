import React, { useState, useEffect, useContext } from 'react';
import {
  Plane, CheckCircle, XCircle, ShieldCheck, Ban, Trash2, Search,
  Loader, FileText, Eye, AlertTriangle, Package, Users, MessageCircle, CreditCard, Power, Save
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
