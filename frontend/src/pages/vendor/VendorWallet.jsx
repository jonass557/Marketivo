import React, { useState, useEffect, useContext } from 'react';
import { Link } from 'react-router-dom';
import {
  Wallet, ArrowDownToLine, ArrowUpRight, Lock, CheckCircle, Clock, XCircle,
  Zap, Package, AlertTriangle, Loader, RefreshCw, Info
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';

const VendorWallet = () => {
  const { user } = useContext(AuthContext);
  const { formatPrice } = useSettings();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState({
    balance: 0,
    pendingBalance: 0,
    digitalEarnings: 0,
    physicalEarnings: 0,
    totalEarned: 0,
    totalWithdrawn: 0
  });
  const [kycStatus, setKycStatus] = useState('NOT_SUBMITTED');
  const [payoutsBlocked, setPayoutsBlocked] = useState(true);
  const [transactions, setTransactions] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [feeRules, setFeeRules] = useState([]);

  const [form, setForm] = useState({
    amount: '',
    operator: 'MTN',
    country: 'CM',
    settlementCurrency: 'XAF',
    phoneNumber: '',
    iban: '',
    swiftBic: '',
    bankName: '',
    accountHolder: '',
    useIkeepay: true,
    notes: ''
  });
  const [feePreview, setFeePreview] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [myCards, setMyCards] = useState([]);

  useEffect(() => {
    if (!user?.token) return;
    axios.get(`${API_URL}/api/ikeecard/my-cards`, { headers: { Authorization: `Bearer ${user.token}` } })
      .then(({ data }) => setMyCards((data?.cards || []).filter((c) => c.status !== 'frozen' && c.status !== 'failed')))
      .catch(() => {});
  }, [user?.token]);

  const fetchWallet = async () => {
    if (!user?.token) return;
    try {
      setLoading(true);
      const { data } = await axios.get(`${API_URL}/api/wallet/vendor`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setWallet(data.wallet || {});
      setKycStatus(data.kycStatus || 'NOT_SUBMITTED');
      setPayoutsBlocked(data.payoutsBlocked !== false);
      setTransactions(data.transactions || []);
      setWithdrawals(data.withdrawals || []);
      setFeeRules(data.feeRules || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement du portefeuille');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWallet();
  }, [user]);

  useEffect(() => {
    const amt = Number(form.amount);
    if (!user?.token || !amt || amt < 500) {
      setFeePreview(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const { data } = await axios.post(`${API_URL}/api/wallet/fee-preview`, {
          amount: amt,
          operator: form.operator,
          targetRole: 'VENDOR'
        }, {
          headers: { Authorization: `Bearer ${user.token}` }
        });
        setFeePreview(data);
      } catch (e) {
        setFeePreview(null);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [form.amount, form.operator, user]);

  const handleWithdraw = async (e) => {
    e.preventDefault();
    const amt = Math.round(Number(form.amount) || 0);
    if (amt < 500) {
      toast.error('Montant minimum de retrait : 500 FCFA');
      return;
    }
    if (!form.phoneNumber.trim()) {
      toast.error('Numéro de téléphone ou RIB requis');
      return;
    }

    try {
      setSubmitting(true);
      const { data } = await axios.post(`${API_URL}/api/wallet/vendor/withdraw`, {
        amount: amt,
        operator: form.operator,
        country: form.country,
        settlementCurrency: form.settlementCurrency || 'XAF',
        phoneNumber: form.phoneNumber.trim(),
        payoutDetails: {
          iban: form.operator === 'BANK_TRANSFER' ? form.phoneNumber.trim() : '',
          swiftBic: form.swiftBic || '',
          bankName: form.bankName || '',
          wiseEmail: form.operator === 'WISE' ? form.phoneNumber.trim() : '',
          payoneerEmail: form.operator === 'PAYONEER' ? form.phoneNumber.trim() : ''
        },
        useIkeepay: form.useIkeepay && !['BANK_TRANSFER', 'WISE', 'PAYONEER'].includes(form.operator),
        notes: form.notes
      }, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      toast.success(data.message || 'Retrait enregistré');
      setForm({ ...form, amount: '', notes: '' });
      setFeePreview(null);
      fetchWallet();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors du retrait');
    } finally {
      setSubmitting(false);
    }
  };

  const canWithdraw = kycStatus === 'VERIFIED' && !payoutsBlocked;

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
            <Wallet className="text-orange-500" /> Mon Portefeuille Vendeur
          </h1>
          <p className="text-sm text-gray-500">
            Recevez vos gains de ventes digitales et physiques et effectuez vos retraits Mobile Money.
          </p>
        </div>
        <button
          onClick={fetchWallet}
          className="inline-flex items-center gap-2 px-3 py-2 border rounded-xl text-sm font-medium bg-white hover:bg-gray-50"
        >
          <RefreshCw size={15} /> Actualiser
        </button>
      </div>

      {!canWithdraw && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Lock className="text-amber-600 mt-0.5 flex-shrink-0" size={20} />
            <div>
              <h3 className="font-bold text-amber-900 text-sm">Retraits temporairement verrouillés</h3>
              <p className="text-xs text-amber-800 mt-0.5">
                Statut KYC actuel : <strong>{kycStatus}</strong>. Vos ventes continuent d'être créditées sur votre portefeuille, mais les retraits nécessitent la validation de votre dossier KYC par l'administrateur.
              </p>
            </div>
          </div>
          <Link
            to="/vendor/dashboard/settings"
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl whitespace-nowrap text-center"
          >
            Compléter / Voir KYC
          </Link>
        </div>
      )}

      {/* KPIs Portefeuille */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-2xl p-5 shadow-md">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs uppercase font-semibold text-emerald-100">Solde Disponible</span>
            <Wallet size={20} className="text-emerald-200" />
          </div>
          <p className="text-2xl font-extrabold">{formatPrice(wallet.balance || 0)}</p>
          <p className="text-xs text-emerald-100 mt-1">Retirable immédiatement</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs uppercase font-semibold text-gray-500">En Séquestre</span>
            <Clock size={18} className="text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-gray-900">{formatPrice(wallet.pendingBalance || 0)}</p>
          <p className="text-xs text-gray-500 mt-1">Commandes physiques en attente de livraison</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-purple-100 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs uppercase font-semibold text-purple-600">Ventes Digitales</span>
            <Zap size={18} className="text-purple-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900">{formatPrice(wallet.digitalEarnings || 0)}</p>
          <p className="text-xs text-gray-500 mt-1">Crédit instantané après paiement</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-blue-100 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs uppercase font-semibold text-blue-600">Ventes Physiques</span>
            <Package size={18} className="text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900">{formatPrice(wallet.physicalEarnings || 0)}</p>
          <p className="text-xs text-gray-500 mt-1">
            Total retiré : {formatPrice(wallet.totalWithdrawn || 0)}
          </p>
        </div>
      </div>

      {/* Formulaire de Retrait & Règles actives */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            <ArrowDownToLine className="text-orange-500" size={20} /> Demander un Retrait
          </h2>

          <form onSubmit={handleWithdraw} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Montant à retirer (FCFA)</label>
                <input
                  type="number"
                  min={500}
                  max={wallet.balance || 0}
                  required
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  placeholder="Ex: 15000"
                  className="w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Opérateur / Mode</label>
                <select
                  value={form.operator}
                  onChange={(e) => setForm({ ...form, operator: e.target.value })}
                  className="w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="MTN">MTN Mobile Money</option>
                  <option value="ORANGE">Orange Money</option>
                  <option value="WAVE">Wave</option>
                  <option value="MOOV">Moov Money</option>
                  <option value="BANK_TRANSFER">Virement Bancaire International (IBAN / SWIFT)</option>
                  <option value="WISE">Wise International</option>
                  <option value="PAYONEER">Payoneer</option>
                  <option value="IKEECARD">💳 Carte Virtuelle Visa/MasterCard (iKeeCard)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Pays du bénéficiaire</label>
                <select
                  value={form.country}
                  onChange={(e) => setForm({ ...form, country: e.target.value })}
                  className="w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="CM">Cameroun (CM)</option>
                  <option value="CI">Côte d'Ivoire (CI)</option>
                  <option value="SN">Sénégal (SN)</option>
                  <option value="BF">Burkina Faso (BF)</option>
                  <option value="NG">Nigeria (NG)</option>
                  <option value="CN">Chine (CN)</option>
                  <option value="FR">France / UE (FR)</option>
                  <option value="US">États-Unis (US)</option>
                  <option value="GB">Royaume-Uni (GB)</option>
                  <option value="MA">Maroc (MA)</option>
                  <option value="CA">Canada (CA)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Devise de règlement</label>
                <select
                  value={form.settlementCurrency}
                  onChange={(e) => setForm({ ...form, settlementCurrency: e.target.value })}
                  className="w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  {['XAF', 'XOF', 'USD', 'EUR', 'CNY', 'NGN', 'GBP', 'MAD', 'CAD'].map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  {form.operator === 'IKEECARD'
                    ? 'Sélectionnez votre Carte Virtuelle Visa/MasterCard (iKeeCard) *'
                    : form.operator === 'BANK_TRANSFER'
                    ? 'IBAN / Numéro de compte bancaire *'
                    : form.operator === 'WISE' || form.operator === 'PAYONEER'
                    ? `Email du compte ${form.operator} *`
                    : 'Numéro Mobile Money (format international) *'}
                </label>
                {form.operator === 'IKEECARD' ? (
                  myCards.length > 0 ? (
                    <select
                      required
                      value={form.phoneNumber}
                      onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                      className="w-full px-3.5 py-2.5 border rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="">Choisir une carte virtuelle...</option>
                      {myCards.map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.brand} •••• {c.last4 || '****'} — Solde : ${Number(c.balance || 0).toFixed(2)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs flex items-center justify-between">
                      <span>Aucune carte virtuelle active sur votre compte.</span>
                      <Link to="/virtual-cards" className="px-3 py-1 bg-indigo-600 text-white rounded-lg font-bold">+ Créer une carte</Link>
                    </div>
                  )
                ) : (
                  <input
                    type="text"
                    required
                    value={form.phoneNumber}
                    onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                    placeholder={
                      form.operator === 'BANK_TRANSFER'
                        ? 'Ex: FR76 3000 6000 0112...'
                        : form.operator === 'WISE' || form.operator === 'PAYONEER'
                        ? 'votre-email@exemple.com'
                        : 'Ex: +237670000000'
                    }
                    className="w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                )}
              </div>

              {form.operator === 'BANK_TRANSFER' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Code SWIFT / BIC</label>
                    <input
                      type="text"
                      value={form.swiftBic}
                      onChange={(e) => setForm({ ...form, swiftBic: e.target.value })}
                      placeholder="Ex: BNPAFRPP"
                      className="w-full px-3.5 py-2 border rounded-xl text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Nom de la banque &amp; Titulaire</label>
                    <input
                      type="text"
                      value={form.bankName}
                      onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                      placeholder="Banque + Nom complet"
                      className="w-full px-3.5 py-2 border rounded-xl text-sm"
                    />
                  </div>
                </>
              )}
            </div>

            {feePreview && (
              <div className="bg-orange-50 border border-orange-200 rounded-xl p-3.5 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-gray-600">Montant demandé :</span>
                  <span className="font-semibold">{formatPrice(Number(form.amount) || 0)}</span>
                </div>
                <div className="flex justify-between text-orange-700">
                  <span>Frais de retrait plateforme ({feePreview.feePercentage}%{feePreview.fixedFee > 0 ? ` + ${formatPrice(feePreview.fixedFee)}` : ''}) :</span>
                  <span className="font-semibold">-{formatPrice(feePreview.feeAmount)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-emerald-700 pt-1 border-t border-orange-200">
                  <span>Montant net que vous recevrez :</span>
                  <span>{formatPrice(feePreview.netAmount)}</span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between flex-wrap gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.useIkeepay}
                  onChange={(e) => setForm({ ...form, useIkeepay: e.target.checked })}
                  className="rounded text-orange-500 focus:ring-orange-500"
                />
                Transfert automatique via passerelle Mobile Money (si active)
              </label>

              <button
                type="submit"
                disabled={submitting || !canWithdraw || (wallet.balance || 0) < 500}
                className="px-6 py-2.5 bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white rounded-xl font-bold text-sm shadow-sm transition"
              >
                {submitting ? 'Traitement...' : 'Confirmer le retrait'}
              </button>
            </div>
          </form>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <h3 className="font-bold text-gray-900 mb-3 flex items-center gap-2 text-sm">
            <Info size={16} className="text-blue-500" /> Grille des Frais de Retrait
          </h3>
          {feeRules.length === 0 ? (
            <p className="text-xs text-gray-500">Aucun frais de retrait configuré (0%).</p>
          ) : (
            <div className="space-y-2.5">
              {feeRules.map((rule) => (
                <div key={rule.id || rule._id} className="p-3 bg-gray-50 rounded-xl border border-gray-100 text-xs">
                  <div className="flex items-center justify-between font-bold text-gray-800">
                    <span>{rule.name}</span>
                    <span className="text-orange-600">{rule.percentage}%</span>
                  </div>
                  <p className="text-gray-500 mt-1">
                    Mode : {rule.method === 'ALL' ? 'Tous' : rule.method}
                    {rule.fixedFee > 0 ? ` • Fixe : ${formatPrice(rule.fixedFee)}` : ''}
                  </p>
                  {rule.description && <p className="text-gray-400 mt-0.5">{rule.description}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Historique des retraits et transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <h3 className="font-bold text-gray-900 mb-4 text-base">Demandes de Retrait</h3>
          {withdrawals.length === 0 ? (
            <p className="text-sm text-gray-400 py-6 text-center">Aucun retrait effectué pour le moment.</p>
          ) : (
            <div className="space-y-3">
              {withdrawals.map((w) => (
                <div key={w.id || w._id} className="p-3.5 rounded-xl border border-gray-100 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm text-gray-900">
                      {formatPrice(w.amount)} <span className="text-xs font-normal text-gray-500">→ Net {formatPrice(w.netAmount ?? w.amount)}</span>
                    </div>
                    <p className="text-xs text-gray-500">
                      {w.operator} ({w.phoneNumber}) • Frais {w.feePercentage || 0}% ({formatPrice(w.feeAmount || 0)})
                    </p>
                    <p className="text-[11px] text-gray-400">{new Date(w.createdAt).toLocaleString('fr-FR')}</p>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                    w.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700' :
                    w.status === 'REJECTED' || w.status === 'FAILED' ? 'bg-red-100 text-red-700' :
                    'bg-amber-100 text-amber-700'
                  }`}>
                    {w.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <h3 className="font-bold text-gray-900 mb-4 text-base">Historique des Mouvements</h3>
          {transactions.length === 0 ? (
            <p className="text-sm text-gray-400 py-6 text-center">Aucune transaction enregistrée.</p>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
              {transactions.map((tx) => (
                <div key={tx.id || tx._id} className="p-3 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-xs text-gray-900 truncate">{tx.description || tx.type}</p>
                    <p className="text-[11px] text-gray-500">
                      {tx.type} • {new Date(tx.createdAt).toLocaleString('fr-FR')}
                    </p>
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
    </div>
  );
};

export default VendorWallet;
