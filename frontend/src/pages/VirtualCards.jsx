import React, { useState, useEffect, useContext } from 'react';
import {
  CreditCard, Plus, RefreshCw, Eye, EyeOff, ArrowUpCircle, ArrowDownCircle,
  Snowflake, ShieldCheck, Loader, Upload, CheckCircle, AlertTriangle, Copy, X
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../config/api';
import AuthContext from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useSettings } from '../context/SettingsContext';
import { Link } from 'react-router-dom';

const COUNTRY_ISO3 = [
  { code: 'CMR', label: 'Cameroun (CMR)' },
  { code: 'CIV', label: "Côte d'Ivoire (CIV)" },
  { code: 'SEN', label: 'Sénégal (SEN)' },
  { code: 'NGA', label: 'Nigeria (NGA)' },
  { code: 'BFA', label: 'Burkina Faso (BFA)' },
  { code: 'BEN', label: 'Bénin (BEN)' },
  { code: 'TGO', label: 'Togo (TGO)' },
  { code: 'GAB', label: 'Gabon (GAB)' },
  { code: 'COG', label: 'Congo (COG)' },
  { code: 'COD', label: 'RD Congo (COD)' },
  { code: 'GHA', label: 'Ghana (GHA)' },
  { code: 'FRA', label: 'France (FRA)' },
  { code: 'USA', label: 'États-Unis (USA)' },
  { code: 'CHN', label: 'Chine (CHN)' }
];

const VirtualCards = () => {
  const { user } = useContext(AuthContext);
  const toast = useToast();
  const { formatPrice } = useSettings();

  const [cards, setCards] = useState([]);
  const [config, setConfig] = useState({ enabled: true, mode: 'live', creationFeeUsd: 2.0, usdToXafRate: 618 });
  const [loading, setLoading] = useState(true);
  const [selectedCardId, setSelectedCardId] = useState('');
  const [revealedIds, setRevealedIds] = useState({});
  const [busyAction, setBusyAction] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [uploadingId, setUploadingId] = useState(false);

  const [fundAmountUsd, setFundAmountUsd] = useState('5');
  const [withdrawAmountUsd, setWithdrawAmountUsd] = useState('2');

  const nameParts = String(user?.fullName || '').trim().split(/\s+/);
  const [createForm, setCreateForm] = useState({
    firstName: nameParts[0] || '',
    lastName: nameParts.slice(1).join(' ') || '',
    email: user?.email || '',
    dob: '06/15/1995',
    phone: user?.phone || '+237',
    line1: '',
    city: 'Douala',
    state: 'Littoral',
    postalCode: '00237',
    country: 'CMR',
    idType: 'national_id',
    idNumber: '',
    initialAmountUsd: '5',
    idImage: '',
    brand: 'MasterCard'
  });

  const authHeaders = { headers: { Authorization: `Bearer ${user?.token}` } };

  const loadCards = async () => {
    if (!user?.token) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const { data } = await axios.get(`${API_URL}/api/ikeecard/my-cards`, authHeaders);
      setCards(data.cards || []);
      if (data.config) setConfig(data.config);
      if (data.cards?.length > 0 && !selectedCardId) {
        setSelectedCardId(data.cards[0]._id);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement de vos cartes virtuelles');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCards();
  }, [user?.token]);

  const selectedCard = cards.find((c) => c._id === selectedCardId) || cards[0] || null;

  const handleUploadIdImage = async (file) => {
    if (!file) return;
    try {
      setUploadingId(true);
      const fd = new FormData();
      fd.append('image', file);
      const { data } = await axios.post(`${API_URL}/api/upload/single`, fd, {
        headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'multipart/form-data' }
      });
      const url = data.url || data.imageUrl || data.fileUrl;
      if (url) {
        setCreateForm((p) => ({ ...p, idImage: url }));
        toast.success('Pièce d\'identité téléversée');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur téléversement pièce d\'identité');
    } finally {
      setUploadingId(false);
    }
  };

  const handleCreateCard = async (e) => {
    e.preventDefault();
    try {
      setBusyAction('create');
      const initialAmountCents = Math.max(100, Math.round((Number(createForm.initialAmountUsd) || 5) * 100));
      const { data } = await axios.post(`${API_URL}/api/ikeecard/create`, {
        firstName: createForm.firstName,
        lastName: createForm.lastName,
        email: createForm.email,
        dob: createForm.dob,
        phone: createForm.phone,
        line1: createForm.line1,
        city: createForm.city,
        state: createForm.state,
        postalCode: createForm.postalCode,
        country: createForm.country,
        idType: createForm.idType,
        idNumber: createForm.idNumber,
        initialAmountCents,
        creationFee: Number(config.creationFeeUsd ?? 2.0),
        idImage: createForm.idImage,
        brand: createForm.brand
      }, authHeaders);
      toast.success(data.message || 'Carte virtuelle créée !');
      setShowCreateModal(false);
      await loadCards();
      if (data.card?._id) setSelectedCardId(data.card._id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible de créer la carte virtuelle');
    } finally {
      setBusyAction('');
    }
  };

  const handleSyncDetails = async (card) => {
    try {
      setBusyAction(`details_${card._id}`);
      const { data } = await axios.post(`${API_URL}/api/ikeecard/${card._id}/details`, {}, authHeaders);
      toast.success('Détails de la carte synchronisés (iKeeCard)');
      setCards((prev) => prev.map((c) => (c._id === card._id ? data.card : c)));
      setRevealedIds((p) => ({ ...p, [card._id]: true }));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur récupération détails carte');
    } finally {
      setBusyAction('');
    }
  };

  const handleFund = async (e) => {
    e.preventDefault();
    if (!selectedCard) return;
    try {
      setBusyAction('fund');
      const amountCents = Math.round((Number(fundAmountUsd) || 0) * 100);
      const { data } = await axios.post(`${API_URL}/api/ikeecard/${selectedCard._id}/fund`, { amountCents }, authHeaders);
      toast.success(data.message || 'Carte rechargée !');
      setCards((prev) => prev.map((c) => (c._id === selectedCard._id ? data.card : c)));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la recharge');
    } finally {
      setBusyAction('');
    }
  };

  const handleWithdraw = async (e) => {
    e.preventDefault();
    if (!selectedCard) return;
    try {
      setBusyAction('withdraw');
      const amountCents = Math.round((Number(withdrawAmountUsd) || 0) * 100);
      const { data } = await axios.post(`${API_URL}/api/ikeecard/${selectedCard._id}/withdraw`, { amountCents }, authHeaders);
      toast.success(data.message || 'Retrait effectué !');
      setCards((prev) => prev.map((c) => (c._id === selectedCard._id ? data.card : c)));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors du retrait');
    } finally {
      setBusyAction('');
    }
  };

  const handleFreeze = async (card) => {
    if (!window.confirm(`Geler / supprimer définitivement la carte ${card.brand} (${card.last4 ? `•••• ${card.last4}` : card.ikeepayCardId}) ?`)) return;
    try {
      setBusyAction(`freeze_${card._id}`);
      const { data } = await axios.post(`${API_URL}/api/ikeecard/${card._id}/freeze`, {}, authHeaders);
      toast.success(data.message || 'Carte gelée');
      setCards((prev) => prev.map((c) => (c._id === card._id ? data.card : c)));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors du gel de la carte');
    } finally {
      setBusyAction('');
    }
  };

  const copyText = (val, label) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    toast.success(`${label} copié !`);
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <CreditCard size={48} className="mx-auto text-indigo-600" />
        <h1 className="text-2xl font-extrabold text-gray-900">Cartes Virtuelles Visa / MasterCard (iKeeCard)</h1>
        <p className="text-sm text-gray-600">Connectez-vous pour créer, recharger et utiliser vos cartes virtuelles sur toute la marketplace.</p>
        <Link to="/login" className="inline-block px-6 py-2.5 bg-indigo-600 text-white rounded-xl font-bold text-sm">
          Se connecter
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900 flex items-center gap-2">
            <CreditCard className="text-indigo-600" /> Mes Cartes Virtuelles Visa / MasterCard (iKeeCard)
          </h1>
          <p className="text-sm text-gray-500">
            Créez et gérez vos cartes virtuelles pour payer vos commandes locales/internationales, abonnements, frais de transit et recevoir vos retraits.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`px-3 py-1 rounded-full text-xs font-bold ${config.mode === 'sandbox' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}`}>
            {config.mode === 'sandbox' ? 'Mode Sandbox' : 'Mode Live'} • 1 USD ≈ {formatPrice(config.usdToXafRate)}
          </span>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            disabled={!config.enabled}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 disabled:opacity-50"
          >
            <Plus size={16} /> Créer une Carte Virtuelle
          </button>
        </div>
      </div>

      {!config.enabled && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle size={18} className="text-amber-600 shrink-0" />
          <span>Le module iKeeCard n'est pas encore activé ou la clé API secrète n'est pas renseignée par l'administrateur.</span>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><Loader className="animate-spin text-indigo-600" size={32} /></div>
      ) : cards.length === 0 ? (
        <div className="bg-white border border-dashed border-indigo-200 rounded-2xl p-10 text-center space-y-4">
          <CreditCard size={44} className="mx-auto text-indigo-400" />
          <h2 className="text-lg font-bold text-gray-900">Aucune carte virtuelle pour le moment</h2>
          <p className="text-xs text-gray-500 max-w-md mx-auto">
            Créez votre première carte virtuelle Visa ou MasterCard iKeeCard pour payer instantanément partout sur Marketivo (produits physiques, produits digitaux, commandes internationales, abonnements et transitaires).
          </p>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            disabled={!config.enabled}
            className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl font-bold text-sm"
          >
            + Créer ma première carte virtuelle
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Liste des cartes */}
          <div className="space-y-4">
            {cards.map((card) => {
              const isSelected = selectedCard?._id === card._id;
              const isRevealed = Boolean(revealedIds[card._id]);
              const isVisa = card.brand === 'Visa';
              const isFrozen = card.status === 'frozen';
              return (
                <div
                  key={card._id}
                  onClick={() => setSelectedCardId(card._id)}
                  className={`rounded-2xl p-5 text-white cursor-pointer transition shadow-lg relative overflow-hidden ${
                    isFrozen
                      ? 'bg-gradient-to-br from-slate-600 to-slate-800 opacity-80'
                      : isVisa
                        ? 'bg-gradient-to-br from-blue-700 via-indigo-700 to-slate-900'
                        : 'bg-gradient-to-br from-orange-600 via-rose-600 to-slate-900'
                  } ${isSelected ? 'ring-4 ring-indigo-300' : ''}`}
                >
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs font-extrabold uppercase tracking-wider bg-white/15 px-2.5 py-0.5 rounded-full">
                      iKeeCard • {card.brand}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                      card.status === 'active' ? 'bg-emerald-400/25 text-emerald-100' :
                      card.status === 'frozen' ? 'bg-red-400/30 text-red-100' :
                      'bg-amber-400/25 text-amber-100'
                    }`}>
                      {card.status}
                    </span>
                  </div>

                  <p className="font-mono text-lg tracking-widest mb-4">
                    {isRevealed && card.cardNumber
                      ? card.cardNumber.replace(/(.{4})/g, '$1 ').trim()
                      : `•••• •••• •••• ${card.last4 || '••••'}`}
                  </p>

                  <div className="flex items-end justify-between text-xs">
                    <div>
                      <p className="text-[10px] opacity-70 uppercase">Titulaire</p>
                      <p className="font-bold">{card.cardHolderName}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] opacity-70 uppercase">Expire / CVV</p>
                      <p className="font-mono font-bold">
                        {card.expiryDate || '--/--'} • {isRevealed && card.cvv ? card.cvv : '•••'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between">
                    <div>
                      <p className="text-[10px] opacity-75">Solde disponible</p>
                      <p className="text-lg font-black">${Number(card.balance || 0).toFixed(2)}</p>
                    </div>
                    <p className="text-xs font-semibold opacity-90">≈ {formatPrice(card.balanceXaf || 0)}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Détails & Actions de la carte sélectionnée */}
          {selectedCard && (
            <div className="lg:col-span-2 space-y-5">
              <div className="bg-white rounded-2xl border p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                  <div>
                    <h2 className="font-extrabold text-base text-gray-900">
                      {selectedCard.brand} • {selectedCard.cardHolderName}
                    </h2>
                    <p className="text-xs text-gray-500 font-mono">
                      ID iKeeCard : {selectedCard.ikeepayCardId}
                      <button
                        type="button"
                        onClick={() => copyText(selectedCard.ikeepayCardId, 'Card ID')}
                        className="ml-2 text-indigo-600 hover:underline inline-flex items-center gap-0.5"
                      >
                        <Copy size={11} /> Copier
                      </button>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyAction === `details_${selectedCard._id}`}
                      onClick={() => handleSyncDetails(selectedCard)}
                      className="px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-xs font-bold flex items-center gap-1"
                    >
                      <RefreshCw size={13} className={busyAction === `details_${selectedCard._id}` ? 'animate-spin' : ''} />
                      Synchroniser Détails
                    </button>
                    <button
                      type="button"
                      onClick={() => setRevealedIds((p) => ({ ...p, [selectedCard._id]: !p[selectedCard._id] }))}
                      className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-lg text-xs font-bold flex items-center gap-1"
                    >
                      {revealedIds[selectedCard._id] ? <EyeOff size={13} /> : <Eye size={13} />}
                      {revealedIds[selectedCard._id] ? 'Masquer' : 'Afficher N°/CVV'}
                    </button>
                    {selectedCard.status !== 'frozen' && (
                      <button
                        type="button"
                        disabled={busyAction === `freeze_${selectedCard._id}`}
                        onClick={() => handleFreeze(selectedCard)}
                        className="px-3 py-1.5 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg text-xs font-bold flex items-center gap-1"
                      >
                        <Snowflake size={13} /> Geler / Supprimer
                      </button>
                    )}
                  </div>
                </div>

                {revealedIds[selectedCard._id] && selectedCard.cardNumber && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-indigo-50/70 border border-indigo-200 rounded-xl p-3 text-xs">
                    <div>
                      <span className="text-gray-500 block">Numéro de carte</span>
                      <span className="font-mono font-bold text-gray-900">{selectedCard.cardNumber}</span>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Date d'expiration</span>
                      <span className="font-mono font-bold text-gray-900">{selectedCard.expiryDate || '--/--'}</span>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Code CVV</span>
                      <span className="font-mono font-bold text-gray-900">{selectedCard.cvv || '---'}</span>
                    </div>
                  </div>
                )}

                {selectedCard.status !== 'frozen' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                    <form onSubmit={handleFund} className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5 text-xs">
                      <p className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                        <ArrowUpCircle size={16} /> Recharger la carte (Fund)
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          step="0.5"
                          min="0.5"
                          required
                          value={fundAmountUsd}
                          onChange={(e) => setFundAmountUsd(e.target.value)}
                          placeholder="Montant USD"
                          className="flex-1 px-3 py-2 border rounded-lg bg-white font-bold"
                        />
                        <button
                          type="submit"
                          disabled={busyAction === 'fund'}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold disabled:opacity-50"
                        >
                          {busyAction === 'fund' ? '...' : 'Recharger'}
                        </button>
                      </div>
                      <p className="text-[11px] text-emerald-700">
                        ≈ {formatPrice(Math.round((Number(fundAmountUsd) || 0) * config.usdToXafRate))} ({Math.round((Number(fundAmountUsd) || 0) * 100)} cents)
                      </p>
                    </form>

                    <form onSubmit={handleWithdraw} className="p-4 rounded-xl bg-orange-50/70 border border-orange-200 space-y-2.5 text-xs">
                      <p className="font-extrabold text-orange-900 flex items-center gap-1.5">
                        <ArrowDownCircle size={16} /> Retirer depuis la carte (Withdraw)
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          step="0.5"
                          min="0.5"
                          required
                          value={withdrawAmountUsd}
                          onChange={(e) => setWithdrawAmountUsd(e.target.value)}
                          placeholder="Montant USD"
                          className="flex-1 px-3 py-2 border rounded-lg bg-white font-bold"
                        />
                        <button
                          type="submit"
                          disabled={busyAction === 'withdraw'}
                          className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg font-bold disabled:opacity-50"
                        >
                          {busyAction === 'withdraw' ? '...' : 'Retirer'}
                        </button>
                      </div>
                      <p className="text-[11px] text-orange-700">
                        ≈ {formatPrice(Math.round((Number(withdrawAmountUsd) || 0) * config.usdToXafRate))} ({Math.round((Number(withdrawAmountUsd) || 0) * 100)} cents)
                      </p>
                    </form>
                  </div>
                )}
              </div>

              {/* Historique des transactions de la carte */}
              <div className="bg-white rounded-2xl border p-5 shadow-sm space-y-3">
                <h3 className="font-bold text-sm text-gray-900">Historique des transactions de la carte ({(selectedCard.transactions || []).length})</h3>
                {(selectedCard.transactions || []).length === 0 ? (
                  <p className="text-xs text-gray-400">Aucune transaction enregistrée pour cette carte.</p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {selectedCard.transactions.map((tx, idx) => {
                      const isCredit = ['topup', 'wallet_payout', 'creation'].includes(tx.type);
                      return (
                        <div key={tx._id || idx} className="p-3 bg-gray-50 rounded-xl border flex items-center justify-between gap-2 text-xs">
                          <div>
                            <p className="font-bold text-gray-900">{tx.description || tx.type}</p>
                            <p className="text-[11px] text-gray-500">
                              Réf : {tx.reference || '-'} • Statut : <strong className="uppercase">{tx.status}</strong> • {tx.createdAt ? new Date(tx.createdAt).toLocaleString('fr-FR') : ''}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className={`font-extrabold ${isCredit ? 'text-emerald-700' : 'text-red-700'}`}>
                              {isCredit ? '+' : '-'}${Number(tx.amountUsd || 0).toFixed(2)}
                            </p>
                            <p className="text-[11px] text-gray-500">{formatPrice(tx.amountXaf || 0)}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Création de Carte Virtuelle (iKeeCard) */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-lg font-extrabold text-gray-900">Créer une Carte Virtuelle Visa / MasterCard</h2>
                <p className="text-xs text-gray-500">Frais d'émission iKeeCard : <strong>${Number(config.creationFeeUsd ?? 2.0).toFixed(2)}</strong></p>
              </div>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1 text-gray-500 hover:text-gray-800"><X size={20} /></button>
            </div>

            <form onSubmit={handleCreateCard} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Marque de carte *</label>
                  <select value={createForm.brand} onChange={(e) => setCreateForm({ ...createForm, brand: e.target.value })} className="w-full px-3 py-2 border rounded-lg bg-white font-bold">
                    <option value="MasterCard">MasterCard</option>
                    <option value="Visa">Visa</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Montant initial (USD) *</label>
                  <input type="number" min="3" step="0.5" required value={createForm.initialAmountUsd} onChange={(e) => setCreateForm({ ...createForm, initialAmountUsd: e.target.value })} className="w-full px-3 py-2 border rounded-lg font-bold" />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Pays (ISO3) *</label>
                  <select value={createForm.country} onChange={(e) => setCreateForm({ ...createForm, country: e.target.value })} className="w-full px-3 py-2 border rounded-lg bg-white">
                    {COUNTRY_ISO3.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Prénom (firstName) *</label>
                  <input type="text" required value={createForm.firstName} onChange={(e) => setCreateForm({ ...createForm, firstName: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Nom (lastName) *</label>
                  <input type="text" required value={createForm.lastName} onChange={(e) => setCreateForm({ ...createForm, lastName: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Email *</label>
                  <input type="email" required value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Téléphone (+indicatif) *</label>
                  <input type="tel" required value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} placeholder="+2376..." className="w-full px-3 py-2 border rounded-lg" />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Date de naissance (MM/DD/YYYY) *</label>
                  <input type="text" required value={createForm.dob} onChange={(e) => setCreateForm({ ...createForm, dob: e.target.value })} placeholder="06/15/1995" className="w-full px-3 py-2 border rounded-lg" />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Adresse (line1) *</label>
                  <input type="text" required value={createForm.line1} onChange={(e) => setCreateForm({ ...createForm, line1: e.target.value })} placeholder="Ex: 128 Rue Akwa" className="w-full px-3 py-2 border rounded-lg" />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Ville *</label>
                  <input type="text" required value={createForm.city} onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-gray-700 block mb-1">Région / État *</label>
                    <input type="text" required value={createForm.state} onChange={(e) => setCreateForm({ ...createForm, state: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
                  </div>
                  <div>
                    <label className="font-bold text-gray-700 block mb-1">Code postal *</label>
                    <input type="text" required value={createForm.postalCode} onChange={(e) => setCreateForm({ ...createForm, postalCode: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
                  </div>
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Type de pièce d'identité *</label>
                  <select value={createForm.idType} onChange={(e) => setCreateForm({ ...createForm, idType: e.target.value })} className="w-full px-3 py-2 border rounded-lg bg-white">
                    <option value="national_id">Carte Nationale d'Identité (national_id)</option>
                    <option value="passport">Passeport (passport)</option>
                    <option value="drivers_license">Permis de conduire (drivers_license)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Numéro de pièce d'identité *</label>
                  <input type="text" required value={createForm.idNumber} onChange={(e) => setCreateForm({ ...createForm, idNumber: e.target.value })} className="w-full px-3 py-2 border rounded-lg" />
                </div>
              </div>

              <div className="p-3 bg-gray-50 border border-dashed border-indigo-300 rounded-xl space-y-2">
                <label className="font-bold text-gray-700 block">Photo publique de la CNI / Passeport (idImage) *</label>
                <div className="flex flex-wrap gap-2 items-center">
                  <label className="px-3 py-2 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg font-bold cursor-pointer inline-flex items-center gap-1.5">
                    {uploadingId ? <Loader size={13} className="animate-spin" /> : <Upload size={13} />}
                    {uploadingId ? 'Téléversement...' : 'Téléverser CNI / Passeport'}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadIdImage(e.target.files?.[0])} />
                  </label>
                  <input
                    type="url"
                    required
                    value={createForm.idImage}
                    onChange={(e) => setCreateForm({ ...createForm, idImage: e.target.value })}
                    placeholder="https://... (lien public de votre CNI ou passeport)"
                    className="flex-1 min-w-[200px] px-3 py-2 border rounded-lg bg-white"
                  />
                </div>
                {createForm.idImage && (
                  <p className="text-[11px] text-emerald-700 flex items-center gap-1 font-semibold">
                    <CheckCircle size={12} /> Document prêt : {createForm.idImage}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 border rounded-xl font-bold text-gray-700">
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busyAction === 'create' || uploadingId}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {busyAction === 'create' ? <Loader size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                  Créer la carte virtuelle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default VirtualCards;
