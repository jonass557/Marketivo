import React, { useState, useEffect, useContext } from 'react';
import { FolderTree, Plus, Tag, Layers, CheckCircle, Loader } from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const VendorCategories = () => {
  const { user } = useContext(AuthContext);
  const toast = useToast();

  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [creating, setCreating] = useState(false);
  const [newCat, setNewCat] = useState({ name: '', type: 'PHYSICAL', subcategories: '', description: '' });
  const [subInputs, setSubInputs] = useState({});

  const cfg = { headers: { Authorization: `Bearer ${user?.token}` } };

  const fetchCategories = async () => {
    try {
      setLoading(true);
      const { data } = await axios.get(`${API_URL}/api/categories`);
      setCategories(Array.isArray(data) ? data : (data.categories || []));
    } catch (err) {
      toast.error('Impossible de charger les catégories');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    if (!newCat.name.trim()) return;
    try {
      setCreating(true);
      const subs = newCat.subcategories
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await axios.post(`${API_URL}/api/categories`, {
        name: newCat.name.trim(),
        type: newCat.type,
        description: newCat.description.trim(),
        subcategories: subs
      }, cfg);
      toast.success('Catégorie et sous-catégories créées avec succès !');
      setNewCat({ name: '', type: 'PHYSICAL', subcategories: '', description: '' });
      fetchCategories();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la création');
    } finally {
      setCreating(false);
    }
  };

  const handleAddSubcategory = async (catId) => {
    const val = String(subInputs[catId] || '').trim();
    if (!val) return;
    try {
      await axios.post(`${API_URL}/api/categories/${catId}/subcategories`, { subcategory: val }, cfg);
      toast.success(`Sous-catégorie "${val}" ajoutée !`);
      setSubInputs((p) => ({ ...p, [catId]: '' }));
      fetchCategories();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur ajout sous-catégorie');
    }
  };

  const filtered = categories.filter((c) => typeFilter === 'ALL' || (c.type || 'PHYSICAL') === typeFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <FolderTree size={22} className="text-blue-600" /> Catégories &amp; Sous-catégories
          </h2>
          <p className="text-xs text-gray-500">Créez vos catégories et sous-catégories pour vos produits physiques et digitaux.</p>
        </div>
        <div className="flex gap-1.5 bg-white border rounded-xl p-1 text-xs">
          {[
            { id: 'ALL', label: `Toutes (${categories.length})` },
            { id: 'PHYSICAL', label: '📦 Physiques' },
            { id: 'DIGITAL', label: '⚡ Digitales' }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTypeFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg font-bold ${typeFilter === f.id ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Formulaire création */}
      <form onSubmit={handleCreateCategory} className="bg-white border rounded-2xl p-5 space-y-4 text-xs">
        <h3 className="font-extrabold text-sm text-gray-900 flex items-center gap-1.5">
          <Plus size={16} className="text-blue-600" /> Nouvelle catégorie
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="font-bold text-gray-700 block mb-1">Nom de la catégorie *</label>
            <input
              type="text"
              required
              placeholder="Ex: Accessoires Auto, Formations IA..."
              value={newCat.name}
              onChange={(e) => setNewCat((p) => ({ ...p, name: e.target.value }))}
              className="w-full px-3 py-2 border rounded-xl"
            />
          </div>
          <div>
            <label className="font-bold text-gray-700 block mb-1">Type de catalogue *</label>
            <select
              value={newCat.type}
              onChange={(e) => setNewCat((p) => ({ ...p, type: e.target.value }))}
              className="w-full px-3 py-2 border rounded-xl bg-white font-semibold"
            >
              <option value="PHYSICAL">📦 Produits Physiques</option>
              <option value="DIGITAL">⚡ Produits Digitaux</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-gray-700 block mb-1">Sous-catégories (séparées par virgule)</label>
            <input
              type="text"
              placeholder="Ex: Sous-cat A, Sous-cat B"
              value={newCat.subcategories}
              onChange={(e) => setNewCat((p) => ({ ...p, subcategories: e.target.value }))}
              className="w-full px-3 py-2 border rounded-xl"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={creating}
          className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold inline-flex items-center gap-1.5"
        >
          {creating ? <Loader size={14} className="animate-spin" /> : <CheckCircle size={14} />}
          Créer la catégorie
        </button>
      </form>

      {/* Liste des catégories */}
      {loading ? (
        <div className="py-12 flex justify-center"><Loader size={28} className="animate-spin text-blue-600" /></div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((c) => {
            const cId = c._id || c.id;
            const subs = Array.isArray(c.subcategories) ? c.subcategories : [];
            return (
              <div key={cId} className="bg-white border rounded-2xl p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.type === 'DIGITAL' ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'}`}>
                      {c.type === 'DIGITAL' ? '⚡ Digital' : '📦 Physique'}
                    </span>
                    <h4 className="font-black text-sm text-gray-900">{c.name}</h4>
                  </div>
                  <span className="text-[11px] text-gray-400">{subs.length} sous-cat.</span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {subs.map((sub, i) => (
                    <span key={i} className="px-2.5 py-1 bg-gray-100 text-gray-700 rounded-lg font-medium flex items-center gap-1">
                      <Tag size={10} /> {sub}
                    </span>
                  ))}
                  {subs.length === 0 && <span className="text-gray-400 italic">Aucune sous-catégorie</span>}
                </div>

                <div className="flex gap-2 pt-2 border-t">
                  <input
                    type="text"
                    placeholder="Nouvelle sous-catégorie..."
                    value={subInputs[cId] || ''}
                    onChange={(e) => setSubInputs((p) => ({ ...p, [cId]: e.target.value }))}
                    className="flex-1 px-3 py-1.5 border rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddSubcategory(cId)}
                    className="px-3 py-1.5 bg-gray-900 hover:bg-gray-800 text-white rounded-lg font-bold inline-flex items-center gap-1"
                  >
                    <Layers size={12} /> Ajouter
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default VendorCategories;
