import React, { useState, useEffect, useContext } from 'react';
import {
  Plane, CheckCircle, XCircle, ShieldCheck, Ban, Trash2, Search,
  Loader, FileText, Eye, AlertTriangle, Package
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useSettings } from '../../context/SettingsContext';
import { Link } from 'react-router-dom';

const Forwarders = () => {
  const { user } = useContext(AuthContext);
  const toast = useToast();
  const { formatPrice } = useSettings();

  const [tab, setTab] = useState('forwarders'); // 'forwarders' | 'shipments'
  const [forwarders, setForwarders] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedFwd, setSelectedFwd] = useState(null);

  const authHeaders = { headers: { Authorization: `Bearer ${user?.token}` } };

  const fetchData = async () => {
    if (!user?.token) return;
    try {
      setLoading(true);
      const [fwdRes, shpRes] = await Promise.all([
        axios.get(`${API_URL}/api/forwarders/admin/all`, authHeaders),
        axios.get(`${API_URL}/api/shipments/admin/all`, authHeaders)
      ]);
      setForwarders(Array.isArray(fwdRes.data) ? fwdRes.data : []);
      setShipments(Array.isArray(shpRes.data) ? shpRes.data : []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement des transitaires');
    } finally {
      setLoading(false);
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

        <div className="flex gap-2">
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
                      <p className="text-[11px] text-gray-500">Retards : {f.metrics?.delayRate ?? 0}% • Litiges : {f.metrics?.claimRate ?? 0}%</p>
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
                      <div className="flex justify-end gap-1">
                        {f.status !== 'APPROVED' && (
                          <button
                            onClick={() => updateForwarder(f._id, { status: 'APPROVED', kycStatus: 'VERIFIED', isVerified: true })}
                            className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg"
                            title="Valider et publier"
                          >
                            <CheckCircle size={16} />
                          </button>
                        )}
                        {f.status === 'APPROVED' && (
                          <button
                            onClick={() => updateForwarder(f._id, { status: 'SUSPENDED' })}
                            className="p-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-lg"
                            title="Suspendre"
                          >
                            <Ban size={16} />
                          </button>
                        )}
                        <button
                          onClick={() => updateForwarder(f._id, { status: 'REJECTED', isVerified: false })}
                          className="p-1.5 bg-red-50 hover:bg-red-100 text-red-700 rounded-lg"
                          title="Bannir / Rejeter"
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
    </div>
  );
};

export default Forwarders;
