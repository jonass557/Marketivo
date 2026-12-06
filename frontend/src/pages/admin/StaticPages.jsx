import React, { useState, useEffect, useContext } from 'react';
import { FileText, Plus, Pencil, Trash2, Eye, Loader, CheckCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const StaticPages = () => {
  const { user } = useContext(AuthContext);
  const toast = useToast();

  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    title: '',
    slug: '',
    metaDescription: '',
    content: '',
    isPublished: true,
    showInFooter: true
  });
  const [saving, setSaving] = useState(false);

  const authHeaders = { headers: { Authorization: `Bearer ${user?.token}` } };

  const fetchPages = async () => {
    if (!user?.token) return;
    try {
      setLoading(true);
      const { data } = await axios.get(`${API_URL}/api/pages/admin/all`, authHeaders);
      setPages(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement des pages');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPages();
  }, [user]);

  const openNew = () => {
    setEditingId(null);
    setForm({ title: '', slug: '', metaDescription: '', content: '', isPublished: true, showInFooter: true });
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditingId(p._id);
    setForm({
      title: p.title || '',
      slug: p.slug || '',
      metaDescription: p.metaDescription || '',
      content: p.content || '',
      isPublished: p.isPublished !== false,
      showInFooter: p.showInFooter !== false
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      if (editingId) {
        await axios.put(`${API_URL}/api/pages/${editingId}`, form, authHeaders);
        toast.success('Page mise à jour');
      } else {
        await axios.post(`${API_URL}/api/pages`, form, authHeaders);
        toast.success('Page statique créée');
      }
      setModalOpen(false);
      fetchPages();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur sauvegarde page');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Supprimer cette page statique ?')) return;
    try {
      await axios.delete(`${API_URL}/api/pages/${id}`, authHeaders);
      toast.success('Page supprimée');
      fetchPages();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur suppression');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <FileText className="text-orange-500" /> Pages Statiques
          </h1>
          <p className="text-sm text-gray-500">
            Créez et modifiez les pages institutionnelles (À propos, Contact, FAQ, CGU, Confidentialité...).
          </p>
        </div>
        <button
          onClick={openNew}
          className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-sm font-bold flex items-center gap-1.5"
        >
          <Plus size={16} /> Nouvelle page
        </button>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader className="w-8 h-8 animate-spin text-orange-500" />
        </div>
      ) : pages.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-gray-100">
          <FileText size={44} className="mx-auto text-gray-300 mb-3" />
          <p className="text-gray-500">Aucune page statique enregistrée.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {pages.map((p) => (
            <div key={p._id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-gray-900">{p.title}</h3>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    p.isPublished ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600'
                  }`}>
                    {p.isPublished ? 'Publiée' : 'Brouillon'}
                  </span>
                </div>
                <p className="text-xs text-orange-600 font-mono mt-0.5">/page/{p.slug}</p>
                <p className="text-xs text-gray-500 mt-2 line-clamp-2">{p.content}</p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-gray-100">
                <Link to={`/page/${p.slug}`} target="_blank" className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                  <Eye size={13} /> Voir en ligne
                </Link>
                <div className="flex items-center gap-1">
                  <button onClick={() => openEdit(p)} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-700" title="Modifier">
                    <Pencil size={15} />
                  </button>
                  <button onClick={() => handleDelete(p._id)} className="p-1.5 hover:bg-red-50 rounded-lg text-red-600" title="Supprimer">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <h3 className="text-lg font-bold text-gray-900 mb-4">
              {editingId ? 'Modifier la page' : 'Nouvelle page statique'}
            </h3>
            <form onSubmit={handleSave} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Titre</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full px-3 py-2 border rounded-xl text-sm"
                    placeholder="Ex: À propos de nous"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Slug URL</label>
                  <input
                    type="text"
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    className="w-full px-3 py-2 border rounded-xl text-sm"
                    placeholder="Ex: about, faq, terms"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Description SEO (optionnel)</label>
                <input
                  type="text"
                  value={form.metaDescription}
                  onChange={(e) => setForm({ ...form, metaDescription: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Contenu de la page</label>
                <textarea
                  rows={7}
                  required
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                />
              </div>
              <div className="flex items-center gap-4 text-xs text-gray-700">
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={form.isPublished} onChange={(e) => setForm({ ...form, isPublished: e.target.checked })} />
                  Publier immédiatement
                </label>
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={form.showInFooter} onChange={(e) => setForm({ ...form, showInFooter: e.target.checked })} />
                  Afficher dans le pied de page
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border rounded-xl text-xs font-semibold">
                  Annuler
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 bg-orange-600 text-white rounded-xl text-xs font-bold">
                  {saving ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default StaticPages;
