import React, { useState, useEffect, useContext } from 'react';
import {
  Wallet, Percent, ArrowDownToLine, Plus, Pencil, Trash2, CheckCircle,
  XCircle, Loader, RefreshCw, CreditCard, TrendingUp
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';

const AdminWallet = () => {
  const { user } = useContext(AuthContext);
  const { formatPrice } = useSettings();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState({
    balance: 0,
    subscriptionsRevenue: 0,
    withdrawalFeesRevenue: 0,
    commissionsRevenue: 0,
    totalEarned: 0,
    totalWithdrawn: 0
  });
  const [transactions, setTransactions] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [feeRules, setFeeRules] = useState([]);

  // Formulaire de retrait admin
  const [withdrawForm, setWithdrawForm] = useState({
    amount: '',
    operator: 'MTN',
    country: 'CM',
    phoneNumber: '',
    useIkeepay: true,
    notes: ''
  });
  const [withdrawing, setWithdrawing] = useState(false);

  // CRUD règles de pourcentage de retrait
  const [ruleModal, setRuleModal] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState(null);
  const [ruleForm, setRuleForm] = useState({
    name: '',
    targetRole: 'VENDOR',
    method: 'ALL',
    percentage: 2.5,
    fixedFee: 0,
    minAmount: 500,
    maxAmount: 0,
    description: '',
    isActive: true
  });
  const [savingRule, setSavingRule] = useState(false);

  const authHeaders = { headers: { Authorization: `Bearer ${user?.token}` } };

  const fetchData = async () => {
    if (!user?.token) return;
    try {
      setLoading(true);
      const { data } = await axios.get(`${API_URL}/api/wallet/admin`, authHeaders);
      setWallet(data.wallet || {});
      setTransactions(data.transactions || []);
      setWithdrawals(data.withdrawals || []);
      setFeeRules(data.feeRules || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement portefeuille admin');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [user]);

  const handleAdminWithdraw = async (e) => {
    e.preventDefault();
    const amt = Math.round(Number(withdrawForm.amount) || 0);
    if (amt < 500) {
      toast.error('Montant minimum de retrait : 500 FCFA');
      return;
    }
    try {
      setWithdrawing(true);
      const { data } = await axios.post(`${API_URL}/api/wallet/admin/withdraw`, {
        ...withdrawForm,
        amount: amt
      }, authHeaders);
      toast.success(data.message || 'Retrait administrateur effectué');
      setWithdrawForm({ ...withdrawForm, amount: '', notes: '' });
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors du retrait admin');
    } finally {
      setWithdrawing(false);
    }
  };

  const handleProcessVendorWithdrawal = async (id, status, payViaIkeepay = false) => {
    let rejectionReason = '';
    if (status === 'REJECTED') {
      rejectionReason = window.prompt('Motif du refus :', 'Demande non conforme') || '';
    }
    try {
      const { data } = await axios.put(`${API_URL}/api/wallet/admin/withdrawals/${id}`, {
        status,
        payViaIkeepay,
        rejectionReason
      }, authHeaders);
      toast.success(data.message || 'Retrait mis à jour');
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur traitement retrait');
    }
  };

  const openNewRuleModal = () => {
    setEditingRuleId(null);
    setRuleForm({
      name: '',
      targetRole: 'VENDOR',
      method: 'ALL',
      percentage: 2.5,
      fixedFee: 0,
      minAmount: 500,
      maxAmount: 0,
      description: '',
      isActive: true
    });
    setRuleModal(true);
  };

  const openEditRuleModal = (rule) => {
    setEditingRuleId(rule.id || rule._id);
    setRuleForm({
      name: rule.name || '',
      targetRole: rule.targetRole || 'VENDOR',
      method: rule.method || 'ALL',
      percentage: rule.percentage ?? 0,
      fixedFee: rule.fixedFee ?? 0,
      minAmount: rule.minAmount ?? 500,
      maxAmount: rule.maxAmount ?? 0,
      description: rule.description || '',
      isActive: rule.isActive !== false
    });
    setRuleModal(true);
  };

  const handleSaveRule = async (e) => {
    e.preventDefault();
    try {
      setSavingRule(true);
      if (editingRuleId) {
        await axios.put(`${API_URL}/api/wallet/admin/fee-rules/${editingRuleId}`, ruleForm, authHeaders);
        toast.success('Règle de pourcentage modifiée');
      } else {
        await axios.post(`${API_URL}/api/wallet/admin/fee-rules`, ruleForm, authHeaders);
        toast.success('Règle de pourcentage créée');
      }
      setRuleModal(false);
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur sauvegarde règle');
    } finally {
      setSavingRule(false);
    }
  };

  const handleDeleteRule = async (id) => {
    if (!window.confirm('Supprimer cette règle de pourcentage de retrait ?')) return;
    try {
      await axios.delete(`${API_URL}/api/wallet/admin/fee-rules/${id}`, authHeaders);
      toast.success('Règle supprimée');
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur suppression');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader className="w-8 h-8 animate-spin text-orange-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Wallet className="text-emerald-600" /> Portefeuille Admin & Pourcentages de Retrait
          </h1>
          <p className="text-sm text-gray-500">
            Revenus des abonnements vendeurs, commissions de ventes, frais de retrait et paiements sortants.
          </p>
        </div>
        <button
          onClick={fetchData}
          className="inline-flex items-center gap-2 px-3 py-2 border rounded-xl text-sm font-medium bg-white hover:bg-gray-50"
        >
          <RefreshCw size={15} /> Actualiser
        </button>
      </div>

      {/* KPIs Portefeuille Admin */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-2xl p-5 shadow-md">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs uppercase font-semibold text-emerald-100">Solde Net Admin</span>
            <Wallet size={20} className="text-emerald-200" />
          </div>
          <p className="text-2xl font-extrabold">{formatPrice(wallet.balance || 0)}</p>
          <p className="text-xs text-emerald-100 mt-1">Total retiré : {formatPrice(wallet.totalWithdrawn || 0)}</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-purple-100 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs uppercase font-semibold text-purple-600">Abonnements Vendeurs</span>
            <CreditCard size={18} className="text-purple-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900">{formatPrice(wallet.subscriptionsRevenue || 0)}</p>
          <p className="text-xs text-gray-500 mt-1">Plans Premium / Entreprise</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-orange-100 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs uppercase font-semibold text-orange-600">Frais de Retrait (%)</span>
            <Percent size={18} className="text-orange-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900">{formatPrice(wallet.withdrawalFeesRevenue || 0)}</p>
          <p className="text-xs text-gray-500 mt-1">Prélevés sur les retraits</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-blue-100 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs uppercase font-semibold text-blue-600">Commissions Commandes</span>
            <TrendingUp size={18} className="text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900">{formatPrice(wallet.commissionsRevenue || 0)}</p>
          <p className="text-xs text-gray-500 mt-1">Ventes digitales & physiques</p>
        </div>
      </div>

      {/* Retrait Admin + CRUD Règles de pourcentage */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Retrait Admin */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            <ArrowDownToLine className="text-emerald-600" size={20} /> Retirer les fonds Admin
          </h2>
          <form onSubmit={handleAdminWithdraw} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Montant (FCFA)</label>
                <input
                  type="number"
                  min={500}
                  required
                  value={withdrawForm.amount}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, amount: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                  placeholder="Ex: 50000"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Opérateur</label>
                <select
                  value={withdrawForm.operator}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, operator: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                >
                  <option value="MTN">MTN Mobile Money</option>
                  <option value="ORANGE">Orange Money</option>
                  <option value="WAVE">Wave</option>
                  <option value="MOOV">Moov Money</option>
                  <option value="BANK_TRANSFER">Virement / Enregistrement manuel</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Pays</label>
                <select
                  value={withdrawForm.country}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, country: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                >
                  <option value="CM">Cameroun (CM)</option>
                  <option value="CI">Côte d'Ivoire (CI)</option>
                  <option value="SN">Sénégal (SN)</option>
                  <option value="BF">Burkina Faso (BF)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Numéro de réception</label>
                <input
                  type="text"
                  required
                  value={withdrawForm.phoneNumber}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, phoneNumber: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                  placeholder="Ex: 237670000000"
                />
              </div>
            </div>
            <div className="flex items-center justify-between pt-2">
              <label className="inline-flex items-center gap-2 text-xs text-gray-600">
                <input
                  type="checkbox"
                  checked={withdrawForm.useIkeepay}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, useIkeepay: e.target.checked })}
                />
                Envoyer via iKeepay H2H Payout
              </label>
              <button
                type="submit"
                disabled={withdrawing || (wallet.balance || 0) < 500}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold"
              >
                {withdrawing ? 'Envoi...' : 'Effectuer le retrait'}
              </button>
            </div>
          </form>
        </div>

        {/* CRUD Pourcentages des Retraits */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <Percent className="text-orange-500" size={20} /> Règles de Pourcentage des Retraits
            </h2>
            <button
              onClick={openNewRuleModal}
              className="px-3 py-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-bold flex items-center gap-1"
            >
              <Plus size={14} /> Nouvelle règle
            </button>
          </div>

          {feeRules.length === 0 ? (
            <p className="text-sm text-gray-400 py-8 text-center">Aucune règle configurée (0% par défaut).</p>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto">
              {feeRules.map((rule) => (
                <div key={rule.id || rule._id} className="p-3 rounded-xl border border-gray-100 bg-gray-50 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-gray-900">{rule.name}</span>
                      <span className="px-2 py-0.5 bg-orange-100 text-orange-700 rounded-full text-xs font-bold">
                        {rule.percentage}%
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${rule.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-200 text-gray-600'}`}>
                        {rule.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Cible: {rule.targetRole} • Mode: {rule.method} {rule.fixedFee > 0 ? `• Fixe: ${formatPrice(rule.fixedFee)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditRuleModal(rule)}
                      className="p-1.5 hover:bg-white rounded-lg text-blue-600"
                      title="Modifier"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      onClick={() => handleDeleteRule(rule.id || rule._id)}
                      className="p-1.5 hover:bg-white rounded-lg text-red-600"
                      title="Supprimer"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Demandes de retraits vendeurs & historique */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <h3 className="font-bold text-gray-900 mb-4">Retraits Vendeurs & Admin ({withdrawals.length})</h3>
          {withdrawals.length === 0 ? (
            <p className="text-sm text-gray-400 py-8 text-center">Aucun retrait.</p>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {withdrawals.map((w) => {
                const wid = w.id || w._id;
                return (
                  <div key={wid} className="p-3.5 rounded-xl border border-gray-100 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-gray-900">
                          {w.ownerType === 'ADMIN' ? 'ADMIN' : (w.vendor?.shopName || w.user?.fullName || 'Vendeur')} — {formatPrice(w.amount)}
                        </p>
                        <p className="text-xs text-gray-500">
                          {w.operator} ({w.phoneNumber}) • Frais: {w.feePercentage || 0}% ({formatPrice(w.feeAmount || 0)}) • Net: {formatPrice(w.netAmount ?? w.amount)}
                        </p>
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                        w.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700' :
                        w.status === 'REJECTED' || w.status === 'FAILED' ? 'bg-red-100 text-red-700' :
                        'bg-amber-100 text-amber-700'
                      }`}>
                        {w.status}
                      </span>
                    </div>
                    {w.status === 'PENDING' && w.ownerType === 'VENDOR' && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          onClick={() => handleProcessVendorWithdrawal(wid, 'COMPLETED', false)}
                          className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                        >
                          <CheckCircle size={13} /> Valider (Manuel)
                        </button>
                        <button
                          onClick={() => handleProcessVendorWithdrawal(wid, 'COMPLETED', true)}
                          className="px-3 py-1 bg-blue-600 text-white rounded-lg text-xs font-semibold"
                        >
                          Payer via iKeepay
                        </button>
                        <button
                          onClick={() => handleProcessVendorWithdrawal(wid, 'REJECTED', false)}
                          className="px-3 py-1 bg-red-100 text-red-700 rounded-lg text-xs font-semibold flex items-center gap-1"
                        >
                          <XCircle size={13} /> Refuser & Rembourser
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <h3 className="font-bold text-gray-900 mb-4">Journal Portefeuille Admin</h3>
          {transactions.length === 0 ? (
            <p className="text-sm text-gray-400 py-8 text-center">Aucune écriture comptable.</p>
          ) : (
            <div className="space-y-2.5 max-h-96 overflow-y-auto">
              {transactions.map((tx) => (
                <div key={tx.id || tx._id} className="p-3 bg-gray-50 rounded-xl border border-gray-100 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-xs text-gray-900 truncate">{tx.description || tx.type}</p>
                    <p className="text-[11px] text-gray-500">{tx.type} • {new Date(tx.createdAt).toLocaleString('fr-FR')}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className={`text-sm font-bold ${tx.direction === 'CREDIT' ? 'text-emerald-600' : 'text-red-600'}`}>
                      {tx.direction === 'CREDIT' ? '+' : '-'}{formatPrice(tx.amount)}
                    </p>
                    <p className="text-[10px] text-gray-400">Solde: {formatPrice(tx.balanceAfter)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal CRUD Règle Pourcentage Retrait */}
      {ruleModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h3 className="text-lg font-bold text-gray-900 mb-4">
              {editingRuleId ? 'Modifier la règle de retrait' : 'Nouvelle règle de pourcentage de retrait'}
            </h3>
            <form onSubmit={handleSaveRule} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Nom de la règle</label>
                <input
                  type="text"
                  required
                  value={ruleForm.name}
                  onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })}
                  placeholder="Ex: Frais retrait vendeurs standard"
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Pourcentage (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    required
                    value={ruleForm.percentage}
                    onChange={(e) => setRuleForm({ ...ruleForm, percentage: Number(e.target.value) })}
                    className="w-full px-3 py-2 border rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Frais fixe (FCFA)</label>
                  <input
                    type="number"
                    min="0"
                    value={ruleForm.fixedFee}
                    onChange={(e) => setRuleForm({ ...ruleForm, fixedFee: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Cible</label>
                  <select
                    value={ruleForm.targetRole}
                    onChange={(e) => setRuleForm({ ...ruleForm, targetRole: e.target.value })}
                    className="w-full px-3 py-2 border rounded-xl text-sm"
                  >
                    <option value="VENDOR">Vendeurs</option>
                    <option value="FORWARDER">Transitaires</option>
                    <option value="DELIVERY_AGENT">Livreurs</option>
                    <option value="ALL">Tous</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Opérateur / Mode</label>
                  <select
                    value={ruleForm.method}
                    onChange={(e) => setRuleForm({ ...ruleForm, method: e.target.value })}
                    className="w-full px-3 py-2 border rounded-xl text-sm"
                  >
                    <option value="ALL">Tous</option>
                    <option value="MTN">MTN</option>
                    <option value="ORANGE">ORANGE</option>
                    <option value="WAVE">WAVE</option>
                    <option value="MOOV">MOOV</option>
                    <option value="BANK_TRANSFER">Virement</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Description</label>
                <input
                  type="text"
                  value={ruleForm.description}
                  onChange={(e) => setRuleForm({ ...ruleForm, description: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                  placeholder="Ex: Commission de traitement sur retrait Mobile Money"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={ruleForm.isActive}
                  onChange={(e) => setRuleForm({ ...ruleForm, isActive: e.target.checked })}
                />
                Règle active
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRuleModal(false)} className="px-4 py-2 border rounded-xl text-xs font-semibold">
                  Annuler
                </button>
                <button type="submit" disabled={savingRule} className="px-4 py-2 bg-orange-600 text-white rounded-xl text-xs font-bold">
                  {savingRule ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminWallet;
