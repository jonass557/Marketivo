import React, { useState, useEffect, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Plane, Package, Wallet, Users, Plus, Trash2, Eye, DollarSign,
  Clock, Star, CheckCircle, AlertTriangle, ArrowDownToLine, Loader, Save
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';

const ForwarderDashboard = () => {
  const { user } = useContext(AuthContext);
  const { formatPrice } = useSettings();
  const toast = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState('shipments'); // 'shipments' | 'routes' | 'team' | 'wallet'
  const [profile, setProfile] = useState(null);
  const [shipments, setShipments] = useState([]);
  const [walletData, setWalletData] = useState(null);
  const [loading, setLoading] = useState(true);

  const [newAgent, setNewAgent] = useState({ name: '', email: '', phone: '', role: 'WAREHOUSE_AGENT', warehouseCity: 'Guangzhou' });
  const [newRoute, setNewRoute] = useState({
    originCountry: 'Chine',
    destinationCountry: 'Cameroun',
    destinationCity: 'Douala',
    mode: 'AIR_FREIGHT',
    pricePerKg: 8500,
    pricePerCbm: 380000,
    minBillingAmount: 10000,
    estimatedDaysMin: 7,
    estimatedDaysMax: 12
  });
  const [withdrawForm, setWithdrawForm] = useState({ amount: '', operator: 'MTN', country: 'CM', settlementCurrency: 'XAF', phoneNumber: '' });

  const authHeaders = { headers: { Authorization: `Bearer ${user?.token}` } };

  const fetchAll = async () => {
    if (!user?.token) {
      navigate('/login');
      return;
    }
    try {
      setLoading(true);
      const [profRes, shpRes, walRes] = await Promise.all([
        axios.get(`${API_URL}/api/forwarders/my-profile`, authHeaders),
        axios.get(`${API_URL}/api/shipments/my-shipments`, authHeaders),
        axios.get(`${API_URL}/api/wallet/forwarder`, authHeaders)
      ]);
      setProfile(profRes.data);
      setShipments(Array.isArray(shpRes.data) ? shpRes.data : []);
      setWalletData(walRes.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement tableau de bord transitaire');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, [user]);

  const handleSaveRoutes = async (updatedRoutes) => {
    try {
      await axios.put(`${API_URL}/api/forwarders/my-profile`, { routes: updatedRoutes }, authHeaders);
      toast.success('Tarifs & trajets mis à jour !');
      fetchAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour trajets');
    }
  };

  const handleSaveAgents = async (updatedAgents) => {
    try {
      await axios.put(`${API_URL}/api/forwarders/my-profile`, { teamAgents: updatedAgents }, authHeaders);
      toast.success('Équipe mise à jour !');
      fetchAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour équipe');
    }
  };

  const handleWithdraw = async (e) => {
    e.preventDefault();
    try {
      const { data } = await axios.post(`${API_URL}/api/wallet/forwarder/withdraw`, withdrawForm, authHeaders);
      toast.success(data.message || 'Retrait demandé !');
      setWithdrawForm(prev => ({ ...prev, amount: '' }));
      fetchAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur retrait');
    }
  };

  if (loading) {
    return <div className="flex justify-center py-20"><Loader className="w-8 h-8 animate-spin text-blue-600" /></div>;
  }

  if (!profile) {
    return (
      <div className="max-w-lg mx-auto my-12 bg-white rounded-2xl p-8 text-center border space-y-4">
        <Plane size={44} className="text-blue-600 mx-auto" />
        <h2 className="text-xl font-bold">Espace Transitaire</h2>
        <p className="text-sm text-gray-600">Vous n'avez pas encore de profil transitaire actif.</p>
        <Link to="/forwarder/register" className="inline-block px-6 py-2.5 bg-blue-600 text-white rounded-xl font-bold text-sm">
          Créer mon profil Transitaire
        </Link>
      </div>
    );
  }

  const stats = profile.stats || {};

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {profile.status !== 'APPROVED' && (
        <div className="bg-amber-50 border border-amber-300 text-amber-950 rounded-2xl p-4 flex items-center gap-3 text-xs">
          <AlertTriangle size={20} className="text-amber-600 flex-shrink-0" />
          <div>
            <p className="font-bold">Validation administrative requise ({profile.status})</p>
            <p className="text-amber-800 mt-0.5">
              Votre dossier KYC transitaire est en attente d'approbation par l'administrateur avant que vos services soient visibles et attribués aux commandes internationales.
            </p>
          </div>
        </div>
      )}
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-900 to-indigo-900 text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold">{profile.companyName}</h1>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
              profile.status === 'APPROVED' ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30' : 'bg-amber-500/20 text-amber-200'
            }`}>
              {profile.status === 'APPROVED' ? '✓ Profil Validé' : `Statut : ${profile.status}`}
            </span>
          </div>
          <p className="text-xs text-blue-200 mt-1">
            Espace Transitaire • {profile.warehouses?.length || 0} entrepôt(s) • Commission plateforme : {profile.commissionRate || 5}%
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'shipments', label: `Dossiers & Devis (${shipments.length})`, icon: Package },
            { id: 'routes', label: `Trajets & Tarifs (${profile.routes?.length || 0})`, icon: Plane },
            { id: 'team', label: `Équipe (${profile.teamAgents?.length || 0})`, icon: Users },
            { id: 'wallet', label: 'Portefeuille & Retraits', icon: Wallet }
          ].map(t => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                  tab === t.id ? 'bg-white text-blue-900 shadow' : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                <Icon size={14} /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-4 border shadow-sm">
          <span className="text-xs text-gray-500">Dossiers actifs / traités</span>
          <p className="text-2xl font-extrabold text-gray-900 mt-1">{stats.activeCount || 0} / {stats.completedCount || 0}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border shadow-sm">
          <span className="text-xs text-gray-500">Chiffre d'affaires encaissé</span>
          <p className="text-2xl font-extrabold text-emerald-600 mt-1">{formatPrice(stats.totalEarned || 0)}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border shadow-sm">
          <span className="text-xs text-gray-500">Délai moyen</span>
          <p className="text-2xl font-extrabold text-blue-600 mt-1">{stats.avgDeliveryDays || 10} jours</p>
        </div>
        <div className="bg-white rounded-xl p-4 border shadow-sm">
          <span className="text-xs text-gray-500">Note clients</span>
          <p className="text-2xl font-extrabold text-amber-500 mt-1">★ {stats.rating || 5} ({profile.totalReviews || 0})</p>
        </div>
      </div>

      {/* Tab Dossiers */}
      {tab === 'shipments' && (
        <div className="space-y-3">
          {shipments.length === 0 ? (
            <div className="bg-white rounded-xl p-10 text-center border text-gray-500 text-sm">
              Aucun dossier d'expédition assigné pour le moment.
            </div>
          ) : shipments.map(s => (
            <div key={s._id} className="bg-white rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-sm">{s.folderNumber}</span>
                  <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full text-xs font-bold">{s.status}</span>
                  {s.selectedWarehouse?.markingCode && (
                    <span className="text-xs font-mono bg-gray-100 px-2 py-0.5 rounded">Code: {s.selectedWarehouse.markingCode}</span>
                  )}
                </div>
                <p className="text-xs text-gray-600 mt-1">
                  Client : <strong>{s.buyer?.fullName}</strong> • Vendeur : <strong>{s.vendor?.shopName}</strong> • Poids est.: {s.estimatedWeightKg} kg
                </p>
                <p className="text-xs text-gray-500">
                  Devis : <strong>{formatPrice(s.quote?.finalAmount || 0)}</strong> • Séquestre transit : {s.transitPaymentStatus}
                </p>
              </div>
              <Link
                to={`/shipments/${s._id}`}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Eye size={14} /> Gérer le dossier &amp; Chat
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* Tab Trajets & Tarifs */}
      {tab === 'routes' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border p-5 space-y-3">
            <h3 className="font-bold text-gray-900">Trajets configurés</h3>
            {(profile.routes || []).map((r, idx) => (
              <div key={idx} className="p-3 bg-gray-50 rounded-xl border flex justify-between items-center text-xs">
                <div>
                  <p className="font-bold">{r.originCountry} ➔ {r.destinationCountry} ({r.destinationCity}) • {r.mode}</p>
                  <p className="text-gray-600">
                    {formatPrice(r.pricePerKg)}/kg {r.pricePerCbm > 0 ? `• ${formatPrice(r.pricePerCbm)}/m³` : ''} • Min {formatPrice(r.minBillingAmount || 0)} • {r.estimatedDaysMin}-{r.estimatedDaysMax}j
                  </p>
                </div>
                <button
                  onClick={() => handleSaveRoutes(profile.routes.filter((_, i) => i !== idx))}
                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-xl border p-5 space-y-3">
            <h3 className="font-bold text-gray-900">Ajouter un nouveau trajet / tarif</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <input value={newRoute.originCountry} onChange={(e) => setNewRoute({ ...newRoute, originCountry: e.target.value })} placeholder="Pays origine (Chine)" className="px-3 py-2 border rounded-lg" />
              <input value={newRoute.destinationCountry} onChange={(e) => setNewRoute({ ...newRoute, destinationCountry: e.target.value })} placeholder="Pays dest. (Cameroun)" className="px-3 py-2 border rounded-lg" />
              <input value={newRoute.destinationCity} onChange={(e) => setNewRoute({ ...newRoute, destinationCity: e.target.value })} placeholder="Ville dest. (Douala)" className="px-3 py-2 border rounded-lg" />
              <select value={newRoute.mode} onChange={(e) => setNewRoute({ ...newRoute, mode: e.target.value })} className="px-3 py-2 border rounded-lg bg-white">
                <option value="AIR_FREIGHT">Fret Aérien</option>
                <option value="SEA_FREIGHT">Fret Maritime</option>
                <option value="EXPRESS">Express</option>
              </select>
              <input type="number" value={newRoute.pricePerKg} onChange={(e) => setNewRoute({ ...newRoute, pricePerKg: Number(e.target.value) })} placeholder="Prix/kg XAF" className="px-3 py-2 border rounded-lg" />
              <input type="number" value={newRoute.minBillingAmount} onChange={(e) => setNewRoute({ ...newRoute, minBillingAmount: Number(e.target.value) })} placeholder="Min facturation XAF" className="px-3 py-2 border rounded-lg" />
            </div>
            <button
              onClick={() => handleSaveRoutes([...(profile.routes || []), newRoute])}
              className="w-full py-2.5 bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Plus size={14} /> Ajouter ce trajet
            </button>
          </div>
        </div>
      )}

      {/* Tab Équipe (Section 16.2) */}
      {tab === 'team' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border p-5 space-y-3">
            <h3 className="font-bold text-gray-900">Agents d'équipe &amp; entrepôts</h3>
            {(profile.teamAgents || []).length === 0 ? (
              <p className="text-xs text-gray-500">Aucun agent enregistré.</p>
            ) : profile.teamAgents.map((ag, idx) => (
              <div key={idx} className="p-3 bg-gray-50 rounded-xl border flex justify-between items-center text-xs">
                <div>
                  <p className="font-bold">{ag.name} ({ag.role})</p>
                  <p className="text-gray-600">{ag.email} • {ag.phone} • Entrepôt {ag.warehouseCity}</p>
                </div>
                <button
                  onClick={() => handleSaveAgents(profile.teamAgents.filter((_, i) => i !== idx))}
                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-xl border p-5 space-y-3">
            <h3 className="font-bold text-gray-900">Ajouter un agent</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <input value={newAgent.name} onChange={(e) => setNewAgent({ ...newAgent, name: e.target.value })} placeholder="Nom complet *" className="px-3 py-2 border rounded-lg" />
              <input value={newAgent.phone} onChange={(e) => setNewAgent({ ...newAgent, phone: e.target.value })} placeholder="Téléphone / WeChat" className="px-3 py-2 border rounded-lg" />
              <input value={newAgent.email} onChange={(e) => setNewAgent({ ...newAgent, email: e.target.value })} placeholder="Email" className="px-3 py-2 border rounded-lg" />
              <input value={newAgent.warehouseCity} onChange={(e) => setNewAgent({ ...newAgent, warehouseCity: e.target.value })} placeholder="Ville entrepôt (Guangzhou, Douala...)" className="px-3 py-2 border rounded-lg" />
            </div>
            <button
              onClick={() => {
                if (!newAgent.name.trim()) return;
                handleSaveAgents([...(profile.teamAgents || []), newAgent]);
                setNewAgent({ name: '', email: '', phone: '', role: 'WAREHOUSE_AGENT', warehouseCity: 'Guangzhou' });
              }}
              className="w-full py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Plus size={14} /> Ajouter à l'équipe
            </button>
          </div>
        </div>
      )}

      {/* Tab Portefeuille */}
      {tab === 'wallet' && walletData && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border p-5 space-y-4">
            <h3 className="font-bold text-gray-900 flex items-center gap-2"><ArrowDownToLine size={18} className="text-emerald-600" /> Demander un retrait</h3>
            <p className="text-sm">Solde disponible : <strong className="text-emerald-600">{formatPrice(walletData.wallet?.balance || 0)}</strong></p>
            <form onSubmit={handleWithdraw} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <input type="number" min="500" required value={withdrawForm.amount} onChange={(e) => setWithdrawForm({ ...withdrawForm, amount: e.target.value })} placeholder="Montant (FCFA)" className="px-3 py-2 border rounded-lg" />
                <select value={withdrawForm.operator} onChange={(e) => setWithdrawForm({ ...withdrawForm, operator: e.target.value })} className="px-3 py-2 border rounded-lg bg-white">
                  <option value="MTN">MTN Mobile Money</option>
                  <option value="ORANGE">Orange Money</option>
                  <option value="BANK_TRANSFER">Virement Bancaire</option>
                  <option value="WISE">Wise</option>
                  <option value="PAYONEER">Payoneer</option>
                </select>
              </div>
              <input type="text" required value={withdrawForm.phoneNumber} onChange={(e) => setWithdrawForm({ ...withdrawForm, phoneNumber: e.target.value })} placeholder="Numéro Mobile Money / IBAN / Email Wise" className="w-full px-3 py-2 border rounded-lg" />
              <button type="submit" className="w-full py-2.5 bg-emerald-600 text-white rounded-xl font-bold">
                Confirmer le retrait
              </button>
            </form>
          </div>

          <div className="bg-white rounded-xl border p-5 space-y-3">
            <h3 className="font-bold text-gray-900">Historique des retraits</h3>
            {(walletData.withdrawals || []).length === 0 ? (
              <p className="text-xs text-gray-500">Aucun retrait effectué.</p>
            ) : walletData.withdrawals.map(w => (
              <div key={w._id} className="p-3 bg-gray-50 rounded-lg border text-xs flex justify-between">
                <div>
                  <p className="font-bold">{w.operator} • {w.phoneNumber}</p>
                  <p className="text-gray-500">{new Date(w.createdAt).toLocaleDateString('fr-FR')}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold">{formatPrice(w.netAmount)}</p>
                  <span className="text-[11px] font-semibold text-blue-700">{w.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default ForwarderDashboard;
