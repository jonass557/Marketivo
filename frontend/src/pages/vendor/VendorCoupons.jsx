import React, { useState, useEffect, useContext } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Tag, Plus, Trash2, Copy, Check, Loader, Percent, Users, Package, Zap } from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useSettings } from '../../context/SettingsContext';

const VendorCoupons = () => {
  const { user } = useContext(AuthContext);
  const { vendorData } = useOutletContext();
  const toast = useToast();
  const { formatPrice } = useSettings();

  const [coupons, setCoupons] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const [form, setForm] = useState({
    productId: '',
    code: '',
    discountValue: 10,
    usageLimit: 10,
    expiryDate: '',
    description: ''
  });

  const fetchData = async () => {
    if (!user?.token) return;
    try {
      setLoading(true);
      const headers = { Authorization: `Bearer ${user.token}` };
      const [couponsRes, productsRes] = await Promise.all([
        axios.get(`${API_URL}/api/coupons`, { headers }),
        axios.get(`${API_URL}/api/products?vendor=${vendorData?._id || ''}&limit=200`, { headers })
      ]);
      setCoupons(Array.isArray(couponsRes.data) ? couponsRes.data : []);
      const prods = productsRes.data?.products || [];
      setProducts(prods);
      if (prods.length > 0 && !form.productId) {
        setForm(prev => ({ ...prev, productId: prods[0]._id || prods[0].id }));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors du chargement des codes promo');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [vendorData?._id]);

  const handleGenerateCode = () => {
    const suffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    setForm(prev => ({ ...prev, code: `PROMO${prev.discountValue || 10}${suffix}` }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.productId) {
      toast.error('Veuillez sélectionner un produit (physique ou digital)');
      return;
    }
    if (!form.code.trim()) {
      toast.error('Veuillez saisir un code promo');
      return;
    }
    if (Number(form.discountValue) <= 0 || Number(form.discountValue) > 100) {
      toast.error('Le pourcentage de réduction doit être compris entre 1 et 100%');
      return;
    }
    if (!form.usageLimit || Number(form.usageLimit) < 1) {
      toast.error('Indiquez le nombre maximum d\'utilisateurs (minimum 1)');
      return;
    }

    try {
      setCreating(true);
      await axios.post(`${API_URL}/api/coupons`, {
        code: form.code.trim().toUpperCase(),
        productId: form.productId,
        discountType: 'PERCENTAGE',
        discountValue: Number(form.discountValue),
        usageLimit: parseInt(form.usageLimit, 10),
        expiryDate: form.expiryDate || null,
        description: form.description.trim()
      }, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      toast.success('Code promo créé ! Il est désormais affiché sur la page du produit.');
      setForm(prev => ({ ...prev, code: '', description: '' }));
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la création du code promo');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Supprimer ce code promo ? Il n\'apparaîtra plus sur la page du produit et ne sera plus utilisable.')) return;
    try {
      await axios.delete(`${API_URL}/api/coupons/${id}`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      toast.success('Code promo supprimé');
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur suppression');
    }
  };

  const copyCode = (id, code) => {
    navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <Tag className="text-orange-500" /> Codes Promo par Produit
        </h2>
        <p className="text-sm text-gray-500">
          Créez un code de réduction (%) pour chacun de vos produits physiques ou digitaux et définissez le nombre maximum d'utilisateurs. Il sera affiché sur la page du produit pour être copié par vos clients et expirera automatiquement une fois la limite atteinte.
        </p>
      </div>

      {/* Formulaire création */}
      <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-4">
        <h3 className="font-bold text-gray-900 text-base flex items-center gap-2">
          <Plus size={18} className="text-blue-600" /> Créer un nouveau code promo produit
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Produit concerné (Physique ou Digital) *</label>
            <select
              value={form.productId}
              onChange={(e) => setForm(prev => ({ ...prev, productId: e.target.value }))}
              required
              className="w-full px-3.5 py-2.5 border rounded-xl text-xs bg-white font-semibold"
            >
              <option value="">Sélectionner un produit...</option>
              {products.map((p) => (
                <option key={p._id || p.id} value={p._id || p.id}>
                  [{p.productType === 'DIGITAL' ? 'Digital' : 'Physique'}] {p.name} ({formatPrice(p.price)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Code promo *</label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={form.code}
                onChange={(e) => setForm(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
                placeholder="Ex: PROMO20"
                className="flex-1 px-3.5 py-2.5 border rounded-xl text-xs uppercase font-mono font-bold tracking-wider"
              />
              <button
                type="button"
                onClick={handleGenerateCode}
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold whitespace-nowrap"
              >
                Générer
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Pourcentage de réduction (%) *</label>
            <div className="relative">
              <Percent size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="number"
                min={1}
                max={100}
                required
                value={form.discountValue}
                onChange={(e) => setForm(prev => ({ ...prev, discountValue: e.target.value }))}
                className="w-full pl-8 pr-3.5 py-2.5 border rounded-xl text-xs font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Nombre maximum d'utilisateurs *</label>
            <div className="relative">
              <Users size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="number"
                min={1}
                required
                value={form.usageLimit}
                onChange={(e) => setForm(prev => ({ ...prev, usageLimit: e.target.value }))}
                className="w-full pl-8 pr-3.5 py-2.5 border rounded-xl text-xs font-bold"
                placeholder="Ex: 10"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Date d'expiration (optionnelle)</label>
            <input
              type="date"
              value={form.expiryDate}
              onChange={(e) => setForm(prev => ({ ...prev, expiryDate: e.target.value }))}
              className="w-full px-3.5 py-2.5 border rounded-xl text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Description courte (optionnelle)</label>
            <input
              type="text"
              value={form.description}
              onChange={(e) => setForm(prev => ({ ...prev, description: e.target.value }))}
              placeholder="Ex: Offre spéciale lancement"
              className="w-full px-3.5 py-2.5 border rounded-xl text-xs"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={creating || products.length === 0}
          className="px-6 py-2.5 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-bold disabled:opacity-50 inline-flex items-center gap-2"
        >
          {creating ? <Loader size={14} className="animate-spin" /> : <Plus size={14} />}
          {creating ? 'Création...' : 'Créer et publier le code promo'}
        </button>
      </form>

      {/* Liste des codes promo */}
      <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-4">
        <h3 className="font-bold text-gray-900 text-base">Mes codes promo ({coupons.length})</h3>

        {loading ? (
          <div className="py-10 flex justify-center">
            <Loader size={24} className="animate-spin text-orange-500" />
          </div>
        ) : coupons.length === 0 ? (
          <p className="text-xs text-gray-400 py-8 text-center">Aucun code promo créé pour le moment.</p>
        ) : (
          <div className="space-y-3">
            {coupons.map((c) => {
              const cid = c.id || c._id;
              const isDigital = c.product?.productType === 'DIGITAL';
              return (
                <div key={cid} className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${c.isExpired ? 'bg-gray-50 border-gray-200 opacity-75' : 'bg-orange-50/40 border-orange-200'}`}>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-sm bg-white border border-orange-300 text-orange-700 px-3 py-1 rounded-lg tracking-wider">
                        {c.code}
                      </span>
                      <span className="text-xs font-bold bg-emerald-100 text-emerald-700 px-2.5 py-0.5 rounded-full">
                        -{c.discountValue}{c.discountType === 'PERCENTAGE' ? '%' : ' FCFA'}
                      </span>
                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${c.isExpired ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`}>
                        {c.isExpired ? 'Expiré' : 'Actif'}
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-gray-800 flex items-center gap-1.5">
                      {c.product ? (
                        <>
                          {isDigital ? <Zap size={13} className="text-purple-600" /> : <Package size={13} className="text-blue-600" />}
                          <span>Produit : {c.product.name} ({isDigital ? 'Digital' : 'Physique'})</span>
                        </>
                      ) : (
                        <span>Applicable à toute la boutique</span>
                      )}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      Utilisations : <strong>{c.usageCount || 0}</strong> / {c.usageLimit > 0 ? c.usageLimit : '∞'} utilisateur(s)
                      {c.expiryDate ? ` • Expire le ${new Date(c.expiryDate).toLocaleDateString('fr-FR')}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => copyCode(cid, c.code)}
                      className="px-3 py-1.5 bg-white border border-gray-200 hover:bg-gray-50 rounded-lg text-xs font-bold text-gray-700 inline-flex items-center gap-1"
                    >
                      {copiedId === cid ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                      {copiedId === cid ? 'Copié' : 'Copier'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(cid)}
                      className="px-3 py-1.5 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg text-xs font-bold text-red-600 inline-flex items-center gap-1"
                    >
                      <Trash2 size={13} /> Supprimer
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default VendorCoupons;
