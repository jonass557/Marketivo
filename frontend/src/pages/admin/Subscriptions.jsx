import React, { useState, useEffect, useContext } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CreditCard, Plus, Edit, Trash2, ToggleLeft, ToggleRight, Star, Users,
  Save, X, Eye, CheckCircle, Calendar, ShieldCheck, RefreshCw
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const Subscriptions = () => {
  const { user } = useContext(AuthContext);
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const initialRole = (searchParams.get('role') || 'ALL').toUpperCase();

  const [activeTab, setActiveTab] = useState('plans'); // 'plans' | 'subscribers'
  const [roleFilter, setRoleFilter] = useState(['ALL', 'VENDOR', 'FORWARDER', 'DELIVERY_AGENT'].includes(initialRole) ? initialRole : 'ALL');
  const [plans, setPlans] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [subsLoading, setSubsLoading] = useState(false);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [planFilter, setPlanFilter] = useState('ALL');

  const [showForm, setShowForm] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [viewPlan, setViewPlan] = useState(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '', description: '', price: 0, currency: 'XAF', duration: 30,
    commission: 10, maxProducts: 20, visibilityLevel: 1,
    targetRole: 'VENDOR',
    advantages: '', priority: 0,
    chatIncluded: true, chatPriority: false, supportPremium: false,
    isFree: false, isRecommended: false, isActive: true, color: '#6b7280', icon: 'gift'
  });

  const authHeaders = { headers: { Authorization: `Bearer ${user?.token}` } };

  useEffect(() => {
    if (user?.token) {
      fetchPlans();
      fetchSubscriptions();
    }
  }, [user?.token]);

  useEffect(() => {
    if (user?.token) {
      fetchSubscriptions();
    }
  }, [statusFilter, planFilter]);

  const fetchPlans = async () => {
    try {
      setLoading(true);
      const { data } = await axios.get(`${API_URL}/api/subscriptions/admin/plans`, authHeaders);
      setPlans(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement des plans');
    } finally {
      setLoading(false);
    }
  };

  const fetchSubscriptions = async () => {
    try {
      setSubsLoading(true);
      const { data } = await axios.get(`${API_URL}/api/subscriptions/admin/subscriptions`, {
        params: { status: statusFilter, planId: planFilter, limit: 50 },
        ...authHeaders
      });
      setSubscriptions(data?.subscriptions || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement des souscriptions');
    } finally {
      setSubsLoading(false);
    }
  };

  const resetForm = () => {
    setForm({
      name: '', description: '', price: 0, currency: 'XAF', duration: 30,
      commission: 10, maxProducts: 20, visibilityLevel: 1,
      targetRole: roleFilter !== 'ALL' ? roleFilter : 'VENDOR',
      advantages: '', priority: 0,
      chatIncluded: true, chatPriority: false, supportPremium: false,
      isFree: false, isRecommended: false, isActive: true, color: '#6b7280', icon: 'gift'
    });
    setEditingPlan(null);
    setShowForm(false);
  };

  const openEditForm = (plan) => {
    setEditingPlan(plan._id || plan.id);
    setForm({
      name: plan.name || '',
      description: plan.description || '',
      price: plan.price ?? 0,
      currency: plan.currency || 'XAF',
      duration: plan.duration ?? 30,
      commission: plan.commission ?? 10,
      maxProducts: plan.maxProducts ?? 20,
      visibilityLevel: plan.visibilityLevel ?? 1,
      targetRole: plan.targetRole || 'VENDOR',
      advantages: Array.isArray(plan.advantages) ? plan.advantages.join('\n') : '',
      priority: plan.priority ?? 0,
      chatIncluded: plan.chatIncluded !== false,
      chatPriority: Boolean(plan.chatPriority),
      supportPremium: Boolean(plan.supportPremium),
      isFree: Boolean(plan.isFree),
      isRecommended: Boolean(plan.isRecommended),
      isActive: plan.isActive !== false,
      color: plan.color || '#6b7280',
      icon: plan.icon || 'gift'
    });
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = {
      ...form,
      price: form.isFree ? 0 : (parseFloat(form.price) || 0),
      commission: parseFloat(form.commission) || 0,
      maxProducts: parseInt(form.maxProducts) || 0,
      visibilityLevel: parseInt(form.visibilityLevel) || 1,
      duration: parseInt(form.duration) || 30,
      priority: parseInt(form.priority) || 0,
      advantages: (form.advantages || '').split('\n').map(a => a.trim()).filter(Boolean)
    };

    try {
      setSaving(true);
      if (editingPlan) {
        await axios.put(`${API_URL}/api/subscriptions/admin/plans/${editingPlan}`, payload, authHeaders);
        toast.success('Plan mis à jour avec succès');
      } else {
        await axios.post(`${API_URL}/api/subscriptions/admin/plans`, payload, authHeaders);
        toast.success('Nouveau plan créé avec succès');
      }
      resetForm();
      fetchPlans();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur sauvegarde du plan');
    } finally {
      setSaving(false);
    }
  };

  const togglePlan = async (planId) => {
    try {
      await axios.put(`${API_URL}/api/subscriptions/admin/plans/${planId}/toggle`, {}, authHeaders);
      toast.success('Statut du plan mis à jour');
      fetchPlans();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur modification du statut');
    }
  };

  const setRecommended = async (planId) => {
    try {
      await axios.put(`${API_URL}/api/subscriptions/admin/plans/${planId}/recommend`, {}, authHeaders);
      toast.success('Plan défini comme recommandé');
      fetchPlans();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur');
    }
  };

  const deletePlan = async (plan) => {
    const planId = plan._id || plan.id;
    const msg = (plan.activeSubscribers || 0) > 0
      ? `Le plan "${plan.name}" possède ${plan.activeSubscribers} abonné(s) actif(s). Il sera désactivé/archivé. Continuer ?`
      : `Supprimer définitivement le plan "${plan.name}" ?`;
    if (!window.confirm(msg)) return;
    try {
      const { data } = await axios.delete(`${API_URL}/api/subscriptions/admin/plans/${planId}`, authHeaders);
      toast.success(data.message || 'Plan supprimé');
      fetchPlans();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la suppression');
    }
  };

  const checkExpiry = async () => {
    try {
      const { data } = await axios.post(`${API_URL}/api/subscriptions/admin/check-expiry`, {}, authHeaders);
      toast.success(data.message);
      fetchPlans();
      fetchSubscriptions();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur vérification expirations');
    }
  };

  const formatPrice = (p) => new Intl.NumberFormat('fr-CM').format(p || 0);
  const totalActiveSubscribers = plans.reduce((acc, p) => acc + (p.activeSubscribers || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Gestion des Plans & Abonnements Vendeurs</h1>
          <p className="text-gray-500 text-sm">
            Créez, modifiez, consultez ou supprimez les plans de souscription vendeur et suivez les abonnés.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={checkExpiry}
            className="px-4 py-2 bg-gray-100 text-gray-700 rounded-xl text-sm font-medium hover:bg-gray-200 flex items-center gap-1.5"
          >
            <RefreshCw size={15} /> Vérifier expirations
          </button>
          <button
            onClick={() => { resetForm(); setShowForm(true); }}
            className="flex items-center gap-2 bg-orange-500 text-white px-4 py-2 rounded-xl text-sm font-bold hover:bg-orange-600 shadow-sm"
          >
            <Plus size={16} /> Ajouter un plan
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs font-semibold text-gray-500 uppercase">Total Plans</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{plans.length}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-emerald-100 shadow-sm">
          <p className="text-xs font-semibold text-emerald-600 uppercase">Plans Actifs</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{plans.filter(p => p.isActive).length}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-orange-100 shadow-sm">
          <p className="text-xs font-semibold text-orange-600 uppercase">Abonnés Actifs</p>
          <p className="text-2xl font-bold text-orange-600 mt-1">{totalActiveSubscribers}</p>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex gap-2 border-b border-gray-200">
        <button
          onClick={() => setActiveTab('plans')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition ${
            activeTab === 'plans'
              ? 'border-orange-500 text-orange-600'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          Plans de souscription ({plans.length})
        </button>
        <button
          onClick={() => setActiveTab('subscribers')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition ${
            activeTab === 'subscribers'
              ? 'border-orange-500 text-orange-600'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          Souscriptions vendeurs ({subscriptions.length})
        </button>
      </div>

      {/* Modal Détails du Plan (Voir) */}
      {viewPlan && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="p-5 border-b flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center"
                  style={{ backgroundColor: (viewPlan.color || '#6b7280') + '20', color: viewPlan.color || '#6b7280' }}
                >
                  <CreditCard size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-gray-900">{viewPlan.name}</h2>
                  <p className="text-xs text-gray-500">Slug : {viewPlan.slug}</p>
                </div>
              </div>
              <button onClick={() => setViewPlan(null)} className="p-2 hover:bg-gray-100 rounded-lg">
                <X size={20} />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <p className="text-gray-600">{viewPlan.description || 'Aucune description'}</p>
              <div className="grid grid-cols-2 gap-3 bg-gray-50 p-4 rounded-xl">
                <div>
                  <span className="text-xs text-gray-500 block">Tarif</span>
                  <span className="font-bold text-gray-900">
                    {viewPlan.isFree ? 'Gratuit' : `${formatPrice(viewPlan.price)} ${viewPlan.currency || 'XAF'} / ${viewPlan.duration}j`}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-gray-500 block">Commission</span>
                  <span className="font-bold text-gray-900">{viewPlan.commission}%</span>
                </div>
                <div>
                  <span className="text-xs text-gray-500 block">Produits max</span>
                  <span className="font-bold text-gray-900">{viewPlan.maxProducts === 0 ? 'Illimité' : viewPlan.maxProducts}</span>
                </div>
                <div>
                  <span className="text-xs text-gray-500 block">Visibilité</span>
                  <span className="font-bold text-gray-900">Niveau {viewPlan.visibilityLevel}/4</span>
                </div>
                <div>
                  <span className="text-xs text-gray-500 block">Chat / Support</span>
                  <span className="font-bold text-gray-900">
                    {viewPlan.chatIncluded ? 'Chat OK' : 'Sans chat'}
                    {viewPlan.chatPriority ? ' • Prioritaire' : ''}
                    {viewPlan.supportPremium ? ' • Support VIP' : ''}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-gray-500 block">Abonnés actifs</span>
                  <span className="font-bold text-orange-600">{viewPlan.activeSubscribers || 0}</span>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-gray-800 mb-2 text-xs uppercase">Avantages inclus</h4>
                {(!viewPlan.advantages || viewPlan.advantages.length === 0) ? (
                  <p className="text-xs text-gray-400">Aucun avantage listé.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {viewPlan.advantages.map((adv, idx) => (
                      <li key={idx} className="flex items-center gap-2 text-xs text-gray-700">
                        <CheckCircle size={14} className="text-emerald-500 flex-shrink-0" />
                        {adv}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex gap-2 pt-3 border-t">
                <button
                  onClick={() => {
                    const targetId = viewPlan._id || viewPlan.id;
                    setViewPlan(null);
                    setPlanFilter(targetId);
                    setActiveTab('subscribers');
                  }}
                  className="flex-1 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-xl text-xs font-bold"
                >
                  Voir les vendeurs abonnés
                </button>
                <button
                  onClick={() => { const p = viewPlan; setViewPlan(null); openEditForm(p); }}
                  className="flex-1 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-xs font-bold"
                >
                  Modifier ce plan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Créer / Modifier un plan */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b flex items-center justify-between">
              <h2 className="text-lg font-bold">{editingPlan ? 'Modifier le plan' : 'Nouveau plan de souscription'}</h2>
              <button onClick={resetForm} className="p-2 hover:bg-gray-100 rounded-lg"><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nom *</label>
                  <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg" required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Cible du plan (Rôle) *</label>
                  <select
                    value={form.targetRole || 'VENDOR'}
                    onChange={(e) => setForm({ ...form, targetRole: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg bg-white font-semibold"
                  >
                    <option value="VENDOR">Vendeur / Boutique</option>
                    <option value="FORWARDER">Transitaire International</option>
                    <option value="DELIVERY_AGENT">Livreur Local</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Couleur</label>
                  <div className="flex gap-2">
                    <input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })}
                      className="w-10 h-10 rounded border cursor-pointer" />
                    <input type="text" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })}
                      className="flex-1 px-3 py-2 border rounded-lg" />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Prix (FCFA) *</label>
                  <input type="number" value={form.isFree ? 0 : form.price}
                    disabled={form.isFree}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg disabled:bg-gray-100" min="0" required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Commission (%) *</label>
                  <input type="number" value={form.commission} onChange={(e) => setForm({ ...form, commission: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg" min="0" max="100" step="0.5" required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Durée (jours)</label>
                  <input type="number" value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg" min="1" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Max produits (0 = illimité)</label>
                  <input type="number" value={form.maxProducts} onChange={(e) => setForm({ ...form, maxProducts: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg" min="0" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Niveau visibilité (1-4)</label>
                  <input type="number" value={form.visibilityLevel} onChange={(e) => setForm({ ...form, visibilityLevel: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg" min="1" max="4" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Priorité d'affichage</label>
                  <input type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg" min="0" />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg" rows={2} />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Avantages (un par ligne)</label>
                <textarea value={form.advantages} onChange={(e) => setForm({ ...form, advantages: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg" rows={4}
                  placeholder="20 produits maximum&#10;Commission 5%&#10;Chat inclus" />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { key: 'chatIncluded', label: 'Chat inclus' },
                  { key: 'chatPriority', label: 'Chat prioritaire' },
                  { key: 'supportPremium', label: 'Support premium' },
                  { key: 'isFree', label: 'Plan gratuit' },
                  { key: 'isRecommended', label: 'Recommandé' },
                  { key: 'isActive', label: 'Plan actif' }
                ].map(opt => (
                  <label key={opt.key} className="flex items-center gap-2 p-3 border rounded-lg cursor-pointer hover:bg-gray-50">
                    <input type="checkbox" checked={Boolean(form[opt.key])}
                      onChange={(e) => setForm({ ...form, [opt.key]: e.target.checked })}
                      className="rounded text-orange-500" />
                    <span className="text-sm">{opt.label}</span>
                  </label>
                ))}
              </div>

              <div className="flex gap-3 pt-4">
                <button type="button" onClick={resetForm} className="flex-1 py-2.5 border rounded-xl text-gray-700 hover:bg-gray-50">
                  Annuler
                </button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 bg-orange-500 text-white rounded-xl hover:bg-orange-600 flex items-center justify-center gap-2 disabled:opacity-50">
                  <Save size={16} /> {saving ? 'Enregistrement...' : (editingPlan ? 'Mettre à jour' : 'Créer le plan')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 1: PLANS DE SOUSCRIPTION */}
      {activeTab === 'plans' && (
        <>
          <div className="flex flex-wrap gap-2 bg-white border border-gray-100 rounded-xl p-2 text-xs">
            {[
              { id: 'ALL', label: `Tous (${plans.length})` },
              { id: 'VENDOR', label: `Vendeurs (${plans.filter(p => (p.targetRole || 'VENDOR') === 'VENDOR').length})` },
              { id: 'FORWARDER', label: `Transitaires (${plans.filter(p => p.targetRole === 'FORWARDER').length})` },
              { id: 'DELIVERY_AGENT', label: `Livreurs (${plans.filter(p => p.targetRole === 'DELIVERY_AGENT').length})` }
            ].map((rf) => (
              <button
                key={rf.id}
                type="button"
                onClick={() => setRoleFilter(rf.id)}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  roleFilter === rf.id ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {rf.label}
              </button>
            ))}
          </div>
          {loading ? (
            <div className="flex justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500"></div>
            </div>
          ) : plans.filter(p => roleFilter === 'ALL' || (p.targetRole || 'VENDOR') === roleFilter).length === 0 ? (
            <div className="bg-white rounded-2xl p-12 text-center border border-gray-100">
              <CreditCard size={44} className="mx-auto text-gray-300 mb-3" />
              <p className="text-gray-500 font-medium mb-4">Aucun plan de souscription configuré.</p>
              <button onClick={() => { resetForm(); setShowForm(true); }}
                className="px-4 py-2 bg-orange-500 text-white rounded-xl text-sm font-bold">
                + Créer un premier plan
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {plans.filter(p => roleFilter === 'ALL' || (p.targetRole || 'VENDOR') === roleFilter).map(plan => {
                const pid = plan._id || plan.id;
                return (
                  <div key={pid}
                    className={`bg-white rounded-2xl border-2 p-5 relative flex flex-col justify-between ${
                      !plan.isActive ? 'opacity-65 border-dashed border-gray-300' :
                      plan.isRecommended ? 'border-orange-500' : 'border-gray-200'
                    }`}>
                    <div>
                      {plan.isRecommended && (
                        <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-orange-500 text-white text-xs px-3 py-1 rounded-full font-semibold">
                          Recommandé
                        </div>
                      )}
                      {!plan.isActive && (
                        <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-gray-500 text-white text-xs px-3 py-1 rounded-full font-semibold">
                          Inactif
                        </div>
                      )}

                      <div className="flex items-center justify-between mb-3">
                        <div className="w-10 h-10 rounded-xl flex items-center justify-center"
                          style={{ backgroundColor: (plan.color || '#6b7280') + '20', color: plan.color || '#6b7280' }}>
                          <CreditCard size={20} />
                        </div>
                        <div className="flex items-center gap-1">
                          <button onClick={() => setViewPlan(plan)} title="Voir les détails"
                            className="p-1.5 hover:bg-gray-100 rounded-lg">
                            <Eye size={16} className="text-gray-600" />
                          </button>
                          <button
                            onClick={() => togglePlan(pid)}
                            title={plan.isActive ? 'Désactiver ce plan (retirer de l\'accueil)' : 'Réactiver ce plan sur l\'accueil'}
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                              plan.isActive
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-red-50 hover:text-red-700'
                                : 'bg-gray-100 text-gray-600 hover:bg-emerald-50 hover:text-emerald-700'
                            }`}
                          >
                            {plan.isActive ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                            {plan.isActive ? 'Désactiver' : 'Réactiver'}
                          </button>
                          <button onClick={() => openEditForm(plan)} title="Modifier ce plan" className="p-1.5 hover:bg-gray-100 rounded-lg">
                            <Edit size={16} className="text-blue-500" />
                          </button>
                          {!plan.isFree && (
                            <button onClick={() => deletePlan(plan)} title="Supprimer ce plan" className="p-1.5 hover:bg-red-50 rounded-lg">
                              <Trash2 size={16} className="text-red-500" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-gray-800">{plan.name}</h3>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          plan.targetRole === 'FORWARDER' ? 'bg-blue-100 text-blue-700' :
                          plan.targetRole === 'DELIVERY_AGENT' ? 'bg-emerald-100 text-emerald-700' :
                          'bg-orange-100 text-orange-700'
                        }`}>
                          {plan.targetRole === 'FORWARDER' ? 'Transitaire' : plan.targetRole === 'DELIVERY_AGENT' ? 'Livreur' : 'Vendeur'}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1 line-clamp-2">{plan.description}</p>

                      <div className="mt-3 mb-4">
                        {plan.isFree ? (
                          <p className="text-2xl font-bold text-gray-800">Gratuit</p>
                        ) : (
                          <p className="text-2xl font-bold text-gray-800">
                            {formatPrice(plan.price)} <span className="text-sm font-normal text-gray-500">{plan.currency || 'XAF'}/{plan.duration}j</span>
                          </p>
                        )}
                      </div>

                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between">
                          <span className="text-gray-500">Commission</span>
                          <span className="font-medium">{plan.commission}%</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Max produits</span>
                          <span className="font-medium">{plan.maxProducts === 0 ? '∞' : plan.maxProducts}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Visibilité</span>
                          <div className="flex gap-0.5 items-center">
                            {[1, 2, 3, 4].map(l => (
                              <div key={l} className={`w-3 h-1.5 rounded-full ${l <= plan.visibilityLevel ? 'bg-orange-500' : 'bg-gray-200'}`} />
                            ))}
                          </div>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Abonnés actifs</span>
                          <span className="font-medium flex items-center gap-1"><Users size={12} /> {plan.activeSubscribers || 0}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2">
                      <button
                        onClick={() => setViewPlan(plan)}
                        className="w-full py-1.5 bg-gray-50 hover:bg-gray-100 text-gray-700 text-xs font-semibold rounded-lg"
                      >
                        Voir détails & avantages ({plan.advantages?.length || 0})
                      </button>
                      {!plan.isRecommended && plan.isActive && (
                        <button onClick={() => setRecommended(pid)}
                          className="w-full py-1.5 border border-dashed border-orange-300 text-orange-500 text-xs rounded-lg hover:bg-orange-50 flex items-center justify-center gap-1">
                          <Star size={12} /> Définir comme recommandé
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Info box */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-700">
            <h4 className="font-semibold mb-2">Comportement des plans & abonnements</h4>
            <ul className="space-y-1 text-blue-600 text-xs">
              <li>• Un plan désactivé n'est plus visible pour les nouvelles souscriptions vendeurs.</li>
              <li>• Les vendeurs déjà abonnés conservent leurs avantages jusqu'à l'expiration, puis basculent sur le plan gratuit.</li>
              <li>• La suppression archive automatiquement le plan s'il possède des abonnés actifs, ou le supprime définitivement sinon.</li>
            </ul>
          </div>
        </>
      )}

      {/* TAB 2: SOUSCRIPTIONS VENDEURS */}
      {activeTab === 'subscribers' && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="p-4 border-b flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {['ALL', 'ACTIVE', 'EXPIRED'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    statusFilter === st ? 'bg-orange-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {st === 'ALL' ? 'Tous les statuts' : st === 'ACTIVE' ? 'Actifs' : 'Expirés'}
                </button>
              ))}
            </div>
            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              className="px-3 py-1.5 border rounded-lg text-xs"
            >
              <option value="ALL">Tous les plans</option>
              {plans.map(p => (
                <option key={p._id || p.id} value={p._id || p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          {subsLoading ? (
            <div className="flex justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500"></div>
            </div>
          ) : subscriptions.length === 0 ? (
            <div className="p-12 text-center text-gray-400 text-sm">
              Aucune souscription vendeur trouvée pour ces filtres.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 text-left text-xs text-gray-500 uppercase">
                    <th className="px-4 py-3">Vendeur / Boutique</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Montant payé</th>
                    <th className="px-4 py-3">Période</th>
                    <th className="px-4 py-3">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {subscriptions.map((sub) => (
                    <tr key={sub.id || sub._id} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-gray-900">{sub.vendor?.shopName || 'Boutique supprimée'}</p>
                        <p className="text-xs text-gray-500">{sub.vendor?.email || sub.vendor?.phone || ''}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-gray-800">{sub.plan?.name || sub.planSnapshot?.name || 'Plan'}</span>
                        <p className="text-xs text-gray-500">
                          Commission {sub.planSnapshot?.commission ?? sub.plan?.commission ?? 0}%
                        </p>
                      </td>
                      <td className="px-4 py-3 font-bold text-emerald-700">
                        {formatPrice(sub.amountPaid)} {sub.currency || 'XAF'}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600">
                        <div className="flex items-center gap-1">
                          <Calendar size={12} />
                          {new Date(sub.startDate).toLocaleDateString('fr-FR')} → {new Date(sub.endDate).toLocaleDateString('fr-FR')}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          sub.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-gray-100 text-gray-600'
                        }`}>
                          {sub.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Subscriptions;
