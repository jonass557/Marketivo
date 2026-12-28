import React, { useState, useEffect, useContext } from 'react';
import { CreditCard, Search, RefreshCw, Snowflake, Loader, Settings, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useSettings } from '../../context/SettingsContext';

const AdminVirtualCards = () => {
  const { user } = useContext(AuthContext);
  const toast = useToast();
  const { formatPrice } = useSettings();

  const [data, setData] = useState({ stats: {}, config: {}, cards: [] });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');

  const authHeaders = { headers: { Authorization: `Bearer ${user?.token}` } };

  const loadAll = async () => {
    if (!user?.token) return;
    try {
      setLoading(true);
      const res = await axios.get(`${API_URL}/api/ikeecard/admin/all`, authHeaders);
      setData(res.data || { stats: {}, config: {}, cards: [] });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement cartes virtuelles');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [user?.token]);

  const handleSync = async (id) => {
    try {
      setBusyId(`sync_${id}`);
      await axios.post(`${API_URL}/api/ikeecard/${id}/details`, {}, authHeaders);
      toast.success('Détails carte synchronisés');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur synchronisation');
    } finally {
      setBusyId('');
    }
  };

  const handleFreeze = async (id) => {
    if (!window.confirm('Geler définitivement cette carte virtuelle ?')) return;
    try {
      setBusyId(`freeze_${id}`);
      await axios.post(`${API_URL}/api/ikeecard/${id}/freeze`, {}, authHeaders);
      toast.success('Carte gelée');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur gel carte');
    } finally {
      setBusyId('');
    }
  };

  const filtered = (data.cards || []).filter((c) => {
    const q = search.toLowerCase();
    return !q ||
      c.cardHolderName?.toLowerCase().includes(q) ||
      c.customerEmail?.toLowerCase().includes(q) ||
      c.ikeepayCardId?.toLowerCase().includes(q) ||
      c.user?.fullName?.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <CreditCard className="text-indigo-600" /> Cartes Virtuelles Visa / MasterCard (iKeeCard)
          </h1>
          <p className="text-sm text-gray-500">
            Supervision de toutes les cartes virtuelles émises sur la plateforme ({data.config?.mode === 'sandbox' ? 'Sandbox' : 'Live'}).
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/virtual-cards" className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
            <CreditCard size={14} /> Mon espace cartes
          </Link>
          <Link to="/admin/settings?tab=payment" className="px-4 py-2 bg-white border text-gray-700 rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Settings size={14} /> Configurer API iKeeCard
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border p-4">
          <p className="text-xs text-gray-500">Total cartes</p>
          <p className="text-2xl font-extrabold text-gray-900">{data.stats?.totalCards || 0}</p>
        </div>
        <div className="bg-emerald-50 rounded-xl border border-emerald-200 p-4">
          <p className="text-xs text-emerald-700">Cartes actives</p>
          <p className="text-2xl font-extrabold text-emerald-800">{data.stats?.activeCards || 0}</p>
        </div>
        <div className="bg-red-50 rounded-xl border border-red-200 p-4">
          <p className="text-xs text-red-700">Cartes gelées</p>
          <p className="text-2xl font-extrabold text-red-800">{data.stats?.frozenCards || 0}</p>
        </div>
        <div className="bg-indigo-50 rounded-xl border border-indigo-200 p-4">
          <p className="text-xs text-indigo-700">Solde cumulé</p>
          <p className="text-xl font-extrabold text-indigo-900">${Number(data.stats?.totalBalanceUsd || 0).toFixed(2)}</p>
          <p className="text-[11px] text-indigo-600">≈ {formatPrice(data.stats?.totalBalanceXaf || 0)}</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border p-4 flex items-center gap-3">
        <Search size={16} className="text-gray-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher par titulaire, email, ID iKeeCard..."
          className="flex-1 text-sm outline-none"
        />
        <button type="button" onClick={loadAll} className="px-3 py-1.5 bg-gray-100 rounded-lg text-xs font-bold flex items-center gap-1">
          <RefreshCw size={12} /> Actualiser
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader className="animate-spin text-indigo-600" /></div>
      ) : (
        <div className="bg-white rounded-xl border overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 border-b text-gray-500 uppercase">
              <tr>
                <th className="px-4 py-3 text-left">Utilisateur</th>
                <th className="px-4 py-3 text-left">Carte &amp; ID iKeeCard</th>
                <th className="px-4 py-3 text-left">Solde</th>
                <th className="px-4 py-3 text-left">Transactions</th>
                <th className="px-4 py-3 text-left">Statut</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((c) => (
                <tr key={c._id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <p className="font-bold text-gray-900">{c.user?.fullName || c.cardHolderName}</p>
                    <p className="text-gray-500">{c.customerEmail} • <span className="uppercase">{c.user?.role || 'USER'}</span></p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-bold">{c.brand} •••• {c.last4 || '****'}</p>
                    <p className="font-mono text-[11px] text-gray-500">{c.ikeepayCardId}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-extrabold text-indigo-700">${Number(c.balance || 0).toFixed(2)}</p>
                    <p className="text-[11px] text-gray-500">{formatPrice(c.balanceXaf || 0)}</p>
                  </td>
                  <td className="px-4 py-3">{(c.transactions || []).length} opération(s)</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full font-bold uppercase ${
                      c.status === 'active' ? 'bg-emerald-100 text-emerald-700' :
                      c.status === 'frozen' ? 'bg-red-100 text-red-700' :
                      'bg-amber-100 text-amber-800'
                    }`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5">
                    <button
                      type="button"
                      disabled={busyId === `sync_${c._id}`}
                      onClick={() => handleSync(c._id)}
                      className="px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-lg font-bold"
                    >
                      Sync
                    </button>
                    {c.status !== 'frozen' && (
                      <button
                        type="button"
                        disabled={busyId === `freeze_${c._id}`}
                        onClick={() => handleFreeze(c._id)}
                        className="px-2.5 py-1 bg-red-50 text-red-700 rounded-lg font-bold inline-flex items-center gap-1"
                      >
                        <Snowflake size={11} /> Geler
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                    Aucune carte virtuelle enregistrée.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default AdminVirtualCards;
