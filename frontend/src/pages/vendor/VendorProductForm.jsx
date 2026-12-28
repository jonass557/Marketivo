import React, { useState, useEffect, useContext } from 'react';
import { useNavigate, useParams, useOutletContext } from 'react-router-dom';
import {
  Save, ArrowLeft, Upload, X, Image, Zap, Package, FileText,
  Link as LinkIcon, Download, Video, Calendar, Key, Plus, Trash2, Box, Music, Palette, Code, Award, Globe, Sparkles, Check, Loader
} from 'lucide-react';
import { INTERNATIONAL_COUNTRIES } from '../../utils/intlFormat';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import ShopMapPicker from '../../components/ShopMapPicker';

const VendorProductForm = () => {
  const { user } = useContext(AuthContext);
  const { vendorData } = useOutletContext();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const { id } = useParams();
  const isEdit = !!id;

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [fileUploading, setFileUploading] = useState(false);
  const [error, setError] = useState('');
  const [categories, setCategories] = useState([]);
  const [showNewCatBox, setShowNewCatBox] = useState(false);
  const [newCatForm, setNewCatForm] = useState({ name: '', subcategories: '' });
  const [creatingCat, setCreatingCat] = useState(false);
  const [savingSubcat, setSavingSubcat] = useState(false);

  const [form, setForm] = useState({
    name: '',
    description: '',
    price: '',
    oldPrice: '',
    brand: '',
    size: '',
    sku: '',
    stock: '10',
    categoryId: '',
    subcategory: '',
    images: [],
    videoUrl: '',
    weight: '',
    dimensions: { length: '', width: '', height: '' },
    originalCurrency: vendorData?.preferredCurrency || 'XAF',
    originCountry: vendorData?.originCountry || vendorData?.country || 'Cameroun',
    customsDeclarationMode: 'DAP',
    customsTariffEstimate: '',
    translations: {},
    translating: false,
    variants: [],
    isPopular: false,
    productType: 'PHYSICAL', // 'PHYSICAL' ou 'DIGITAL'
    digitalType: 'EBOOK',    // 'EBOOK', 'COURSE', 'COACHING', 'EXTERNAL', 'TEMPLATE', 'SOFTWARE', 'FILE'
    digitalFileUrl: '',
    digitalFileName: '',
    digitalFileSize: '',
    digitalAccessLink: '',
    digitalInstructions: '',
    downloadLimit: 0,
    courseModules: [],
    coachingDetails: {
      durationMinutes: 60,
      meetingPlatform: 'GOOGLE_MEET',
      meetingLink: '',
      locationAddress: '',
      availabilitySchedule: [{ dayOfWeek: 'Lundi - Vendredi', startTime: '09:00', endTime: '18:00' }]
    },
    externalProduct: {
      accessType: 'LINK',
      accessUrl: '',
      licenseKeys: []
    },
    shopLocation: { enabled: false, lat: null, lng: null, address: '', city: '', country: '' }
  });

  useEffect(() => {
    fetchCategories();
    if (isEdit) fetchProduct();
  }, [id]);

  const fetchCategories = async () => {
    try {
      const { data } = await axios.get(`${API_URL}/api/categories`);
      setCategories(data.categories || data || []);
    } catch (err) { console.error(err); }
  };

  const fetchProduct = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API_URL}/api/products/${id}`);
      setForm({
        name: data.name || '',
        description: data.description || '',
        price: data.price?.toString() || '',
        oldPrice: data.oldPrice?.toString() || '',
        brand: data.brand || '',
        size: data.size || '',
        sku: data.sku || '',
        stock: data.stock?.toString() || '0',
        categoryId: data.category?._id || data.categoryId || '',
        subcategory: data.subcategory || '',
        images: data.images || [],
        videoUrl: data.videoUrl || '',
        weight: data.weight?.toString() || '',
        dimensions: data.dimensions || { length: '', width: '', height: '' },
        originalCurrency: data.originalCurrency || 'XAF',
        originCountry: data.originCountry || 'Cameroun',
        customsDeclarationMode: data.customsDeclarationMode || 'DAP',
        customsTariffEstimate: data.customsTariffEstimate?.toString() || '',
        translations: data.translations || {},
        translating: false,
        variants: data.variants || [],
        isPopular: data.isPopular || false,
        productType: data.productType || 'PHYSICAL',
        digitalType: data.digitalType || 'EBOOK',
        digitalFileUrl: data.digitalFileUrl || '',
        digitalFileName: data.digitalFileName || '',
        digitalFileSize: data.digitalFileSize || '',
        digitalAccessLink: data.digitalAccessLink || '',
        digitalInstructions: data.digitalInstructions || '',
        downloadLimit: data.downloadLimit || 0,
        courseModules: data.courseModules || [],
        coachingDetails: data.coachingDetails || {
          durationMinutes: 60,
          meetingPlatform: 'GOOGLE_MEET',
          meetingLink: '',
          locationAddress: '',
          availabilitySchedule: [{ dayOfWeek: 'Lundi - Vendredi', startTime: '09:00', endTime: '18:00' }]
        },
        externalProduct: data.externalProduct || {
          accessType: 'LINK',
          accessUrl: '',
          licenseKeys: []
        },
        shopLocation: data.shopLocation || { enabled: false, lat: null, lng: null, address: '', city: '', country: '' }
      });
    } catch (err) {
      setError('Produit non trouvé');
    } finally {
      setLoading(false);
    }
  };

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setImageUploading(true);
    setError('');
    for (const file of files) {
      const formData = new FormData();
      formData.append('image', file);
      try {
        const { data } = await axios.post(`${API_URL}/api/upload`, formData, {
          headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'multipart/form-data' }
        });
        const url = data.url || data.secure_url;
        if (url) setForm(prev => ({ ...prev, images: [...prev.images, url] }));
      } catch (err) {
        setError(err.response?.data?.message || 'Erreur lors de l\'upload d\'une image');
      }
    }
    setImageUploading(false);
    e.target.value = '';
  };

  const handleDigitalFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileUploading(true);
    setError('');
    const formData = new FormData();
    formData.append('file', file);
    try {
      const { data } = await axios.post(`${API_URL}/api/upload/file`, formData, {
        headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'multipart/form-data' },
        timeout: 0
      });
      const url = data?.fileUrl || data?.url || data?.secure_url || '';
      if (!url) {
        throw new Error('URL du fichier digital non retournée par le serveur');
      }
      setForm(prev => ({
        ...prev,
        digitalFileUrl: url,
        digitalFileName: data.fileName || data.name || file.name,
        digitalFileSize: `${(file.size / (1024 * 1024)).toFixed(2)} Mo`
      }));
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Erreur lors de l\'upload du fichier');
    } finally {
      setFileUploading(false);
      e.target.value = '';
    }
  };

  const handleCreateVendorCategory = async () => {
    if (!newCatForm.name.trim()) {
      setError('Veuillez saisir le nom de la nouvelle catégorie.');
      return;
    }
    try {
      setCreatingCat(true);
      setError('');
      const { data } = await axios.post(`${API_URL}/api/categories`, {
        name: newCatForm.name.trim(),
        type: form.productType || 'PHYSICAL',
        subcategories: newCatForm.subcategories
      }, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      await fetchCategories();
      const firstSub = Array.isArray(data.subcategories) && data.subcategories.length > 0 ? data.subcategories[0] : '';
      setForm(prev => ({
        ...prev,
        categoryId: data._id || data.id,
        subcategory: firstSub
      }));
      setNewCatForm({ name: '', subcategories: '' });
      setShowNewCatBox(false);
    } catch (err) {
      setError(err.response?.data?.message || 'Impossible de créer la catégorie');
    } finally {
      setCreatingCat(false);
    }
  };

  const handleSaveCustomSubcategory = async () => {
    if (!form.categoryId || !form.subcategory.trim()) return;
    try {
      setSavingSubcat(true);
      setError('');
      await axios.post(`${API_URL}/api/categories/${form.categoryId}/subcategories`, {
        subcategory: form.subcategory.trim()
      }, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      await fetchCategories();
    } catch (err) {
      setError(err.response?.data?.message || 'Impossible d\'enregistrer la sous-catégorie');
    } finally {
      setSavingSubcat(false);
    }
  };

  const removeImage = (index) => {
    setForm(prev => ({ ...prev, images: prev.images.filter((_, i) => i !== index) }));
  };

  // Gestion des variantes physiques
  const addVariant = () => {
    setForm(prev => ({
      ...prev,
      variants: [...prev.variants, { name: 'Taille', options: ['S', 'M', 'L'] }]
    }));
  };

  const removeVariant = (idx) => {
    setForm(prev => ({ ...prev, variants: prev.variants.filter((_, i) => i !== idx) }));
  };

  // Gestion des modules de formation
  const addCourseModule = () => {
    setForm(prev => ({
      ...prev,
      courseModules: [
        ...prev.courseModules,
        {
          title: `Module ${prev.courseModules.length + 1}`,
          description: '',
          lessons: [{ title: 'Introduction', type: 'VIDEO', contentUrl: '', duration: '10 min' }]
        }
      ]
    }));
  };

  const removeCourseModule = (idx) => {
    setForm(prev => ({ ...prev, courseModules: prev.courseModules.filter((_, i) => i !== idx) }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name || !form.description || !form.price || !form.categoryId) {
      setError('Veuillez remplir tous les champs obligatoires (nom, description, prix, catégorie)');
      return;
    }
    if (form.productType === 'DIGITAL') {
      if (form.digitalType === 'COURSE' && form.courseModules.length === 0 && !form.digitalAccessLink) {
        setError('Pour une formation, veuillez ajouter au moins un module ou un lien d\'accès');
        return;
      }
      if (form.digitalType === 'EBOOK' && !form.digitalFileUrl && !form.digitalAccessLink) {
        setError('Pour un produit digital téléchargeable, veuillez fournir un fichier ou un lien');
        return;
      }
    }

    setSaving(true);
    setError('');
    try {
      const payload = {
        ...form,
        price: parseFloat(form.price),
        originalPrice: parseFloat(form.price),
        originalCurrency: form.originalCurrency || 'XAF',
        oldPrice: form.oldPrice ? parseFloat(form.oldPrice) : null,
        stock: form.productType === 'DIGITAL' ? 999999 : (parseInt(form.stock) || 0),
        weight: form.weight ? parseFloat(form.weight) : 0,
        customsTariffEstimate: form.customsTariffEstimate ? Number(form.customsTariffEstimate) : 0
      };

      if (isEdit) {
        await axios.put(`${API_URL}/api/products/${id}`, payload, {
          headers: { Authorization: `Bearer ${user.token}` }
        });
      } else {
        await axios.post(`${API_URL}/api/products`, payload, {
          headers: { Authorization: `Bearer ${user.token}` }
        });
      }
      navigate('/vendor/dashboard/products');
    } catch (err) {
      setError(err.response?.data?.message || 'Erreur lors de l\'enregistrement du produit');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500" />
      </div>
    );
  }

  const isDigital = form.productType === 'DIGITAL';

  // Filtrer les catégories disponibles selon Physique vs Digital
  const filteredCategories = categories.filter((c) => {
    const cType = (c.type || 'ALL').toUpperCase();
    return cType === 'ALL' || cType === form.productType;
  });
  const effectiveCategories = filteredCategories.length > 0 ? filteredCategories : categories;
  const selectedCategoryObj = categories.find(c => (c._id || c.id) === form.categoryId);
  const availableSubcategories = Array.isArray(selectedCategoryObj?.subcategories)
    ? selectedCategoryObj.subcategories
    : [];

  const handleProductTypeChange = (nextType) => {
    setForm(prev => {
      const matchingCats = categories.filter(c => (c.type || 'ALL').toUpperCase() === nextType || c.type === 'ALL');
      const currentStillValid = matchingCats.some(c => (c._id || c.id) === prev.categoryId);
      const nextCat = currentStillValid
        ? categories.find(c => (c._id || c.id) === prev.categoryId)
        : (matchingCats[0] || null);
      return {
        ...prev,
        productType: nextType,
        categoryId: currentStillValid ? prev.categoryId : (nextCat?._id || nextCat?.id || ''),
        subcategory: currentStillValid ? prev.subcategory : (nextCat?.subcategories?.[0] || '')
      };
    });
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-12">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="p-2 hover:bg-gray-100 rounded-xl">
          <ArrowLeft size={20} />
        </button>
        <div>
          <h2 className="text-2xl font-bold text-gray-900">
            {isEdit ? 'Modifier le produit' : 'Publier un nouveau produit'}
          </h2>
          <p className="text-xs text-gray-500">Marketplace hybride : Vendez des produits physiques ou digitaux en moins de 10 minutes</p>
        </div>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-xl text-xs font-semibold">{error}</div>}

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-gray-200 p-6 space-y-6 shadow-sm">
        {/* 1. SÉLECTION DU GRAND TYPE : PHYSIQUE VS DIGITAL (Cahier des charges 4.3) */}
        <div>
          <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
            Modèle de produit (Cahier des charges)
          </label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleProductTypeChange('PHYSICAL')}
              className={`p-4 rounded-2xl border-2 flex items-center gap-3 text-left transition-all ${
                !isDigital
                  ? 'border-blue-500 bg-blue-50/60 text-blue-950 font-bold shadow-sm'
                  : 'border-gray-200 hover:border-gray-300 text-gray-600'
              }`}
            >
              <div className={`p-2.5 rounded-xl ${!isDigital ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-500'}`}>
                <Box size={22} />
              </div>
              <div>
                <p className="text-sm font-bold">1. Produit physique (Jumia)</p>
                <p className="text-[11px] opacity-75">Livraison, stock, variantes, poids &amp; dimensions</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleProductTypeChange('DIGITAL')}
              className={`p-4 rounded-2xl border-2 flex items-center gap-3 text-left transition-all ${
                isDigital
                  ? 'border-purple-500 bg-purple-50/60 text-purple-950 font-bold shadow-sm'
                  : 'border-gray-200 hover:border-gray-300 text-gray-600'
              }`}
            >
              <div className={`p-2.5 rounded-xl ${isDigital ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-500'}`}>
                <Zap size={22} />
              </div>
              <div>
                <p className="text-sm font-bold">2. Produit digital (Illimité)</p>
                <p className="text-[11px] opacity-75">Ebooks, cours, logiciels, templates, audio, coaching...</p>
              </div>
            </button>
          </div>
        </div>

        {/* SI DIGITAL : TYPE SPÉCIFIQUE (Toutes catégories digitales sans limite) */}
        {isDigital && (
          <div className="p-4 rounded-2xl bg-purple-50/60 border border-purple-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-bold text-purple-900 uppercase tracking-wider">
                Type de produit digital (Publication illimitée)
              </label>
              <span className="text-[10px] font-bold bg-purple-600 text-white px-2.5 py-0.5 rounded-full">
                Paiement Mobile Money obligatoire
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-xs">
              {[
                { id: 'EBOOK', label: 'Ebooks & PDF', icon: FileText },
                { id: 'COURSE', label: 'Formations & Cours', icon: Video },
                { id: 'TEMPLATE', label: 'Templates & Maquettes', icon: Zap },
                { id: 'SOFTWARE', label: 'Logiciels & Apps', icon: Download },
                { id: 'SCRIPT', label: 'Scripts & Code', icon: Code },
                { id: 'COACHING', label: 'Coaching & Consult.', icon: Calendar },
                { id: 'AUDIO', label: 'Audio & Podcasts', icon: Music },
                { id: 'DESIGN', label: 'Design & Graphisme', icon: Palette },
                { id: 'PHOTO', label: 'Photos & Vidéos Stock', icon: Image },
                { id: 'DOCUMENT', label: 'Documents & Modèles', icon: FileText },
                { id: 'SUBSCRIPTION', label: 'Accès / Membre', icon: Award },
                { id: 'EXTERNAL', label: 'Externe / Licence', icon: Key }
              ].map(t => {
                const Icon = t.icon;
                const isSelected = form.digitalType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, digitalType: t.id }))}
                    className={`p-2.5 rounded-xl border text-left font-bold flex items-center gap-1.5 transition-all ${
                      isSelected
                        ? 'bg-purple-600 text-white border-purple-600 shadow'
                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <Icon size={14} />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. INFORMATIONS PRINCIPALES */}
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Titre du produit *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={isDigital ? "Ex: Ebook - Comment lancer un business rentable en Afrique" : "Ex: Chaussures Sneakers Cuir Original"}
              className="w-full text-xs px-3.5 py-2.5 border rounded-xl focus:ring-2 focus:ring-orange-500"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-gray-700">
                  Catégorie {isDigital ? 'Digitale' : 'Physique'} *
                </label>
                <button
                  type="button"
                  onClick={() => setShowNewCatBox(!showNewCatBox)}
                  className="text-[11px] font-bold text-blue-600 hover:underline flex items-center gap-1"
                >
                  <Plus size={12} /> {showNewCatBox ? 'Fermer' : 'Créer une catégorie'}
                </button>
              </div>
              <select
                value={form.categoryId}
                onChange={(e) => {
                  const nextCatId = e.target.value;
                  const nextCat = categories.find(c => (c._id || c.id) === nextCatId);
                  setForm(prev => ({
                    ...prev,
                    categoryId: nextCatId,
                    subcategory: nextCat?.subcategories?.[0] || ''
                  }));
                }}
                className="w-full text-xs px-3.5 py-2.5 border rounded-xl bg-white focus:ring-2 focus:ring-orange-500"
                required
              >
                <option value="">
                  Sélectionner une catégorie {isDigital ? 'digitale' : 'physique'}
                </option>
                {effectiveCategories.map(c => (
                  <option key={c._id || c.id} value={c._id || c.id}>{c.name}</option>
                ))}
              </select>

              {showNewCatBox && (
                <div className="mt-2 p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-2">
                  <p className="text-[11px] font-bold text-blue-900">
                    Nouvelle catégorie {isDigital ? 'Digitale' : 'Physique'}
                  </p>
                  <input
                    type="text"
                    value={newCatForm.name}
                    onChange={(e) => setNewCatForm(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="Nom de la catégorie (ex: Cosmétiques Bio, Packs Notion...)"
                    className="w-full text-xs px-3 py-1.5 border rounded-lg bg-white"
                  />
                  <input
                    type="text"
                    value={newCatForm.subcategories}
                    onChange={(e) => setNewCatForm(prev => ({ ...prev, subcategories: e.target.value }))}
                    placeholder="Sous-catégories séparées par virgule (optionnel)"
                    className="w-full text-xs px-3 py-1.5 border rounded-lg bg-white"
                  />
                  <button
                    type="button"
                    disabled={creatingCat}
                    onClick={handleCreateVendorCategory}
                    className="w-full py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                  >
                    {creatingCat ? 'Création...' : 'Enregistrer la catégorie'}
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Sous-catégorie {isDigital ? 'Digitale' : 'Physique'}
              </label>
              {availableSubcategories.length > 0 ? (
                <div className="space-y-2">
                  <select
                    value={availableSubcategories.includes(form.subcategory) ? form.subcategory : '__CUSTOM__'}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm(prev => ({ ...prev, subcategory: val === '__CUSTOM__' ? '' : val }));
                    }}
                    className="w-full text-xs px-3.5 py-2.5 border rounded-xl bg-white focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="">Choisir une sous-catégorie...</option>
                    {availableSubcategories.map((sub) => (
                      <option key={sub} value={sub}>{sub}</option>
                    ))}
                    <option value="__CUSTOM__">+ Créer / saisir une autre sous-catégorie...</option>
                  </select>
                  {!availableSubcategories.includes(form.subcategory) && (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={form.subcategory}
                        onChange={(e) => setForm({ ...form, subcategory: e.target.value })}
                        placeholder={isDigital ? 'Ex: Ebook Finance, Pack Notion...' : 'Ex: Chargeur rapide, T-shirt...'}
                        className="flex-1 text-xs px-3.5 py-2 border rounded-xl focus:ring-2 focus:ring-orange-500"
                      />
                      {form.categoryId && form.subcategory.trim() && (
                        <button
                          type="button"
                          disabled={savingSubcat}
                          onClick={handleSaveCustomSubcategory}
                          className="px-2.5 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-[11px] font-bold whitespace-nowrap disabled:opacity-50"
                          title="Ajouter à la liste des sous-catégories"
                        >
                          {savingSubcat ? '...' : '+ Sauver'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={form.subcategory}
                    onChange={(e) => setForm({ ...form, subcategory: e.target.value })}
                    placeholder={isDigital ? 'Ex: Ebooks, Formations, Templates...' : 'Ex: Smartphones, Chaussures...'}
                    className="flex-1 text-xs px-3.5 py-2.5 border rounded-xl focus:ring-2 focus:ring-orange-500"
                  />
                  {form.categoryId && form.subcategory.trim() && (
                    <button
                      type="button"
                      disabled={savingSubcat}
                      onClick={handleSaveCustomSubcategory}
                      className="px-3 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-[11px] font-bold whitespace-nowrap disabled:opacity-50"
                    >
                      {savingSubcat ? '...' : '+ Créer'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Description complète *</label>
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={4}
              placeholder="Présentez les avantages, les caractéristiques et les détails du produit..."
              className="w-full text-xs p-3.5 border rounded-xl focus:ring-2 focus:ring-orange-500"
              required
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Devise de saisie *</label>
              <select
                value={form.originalCurrency || 'XAF'}
                onChange={(e) => setForm({ ...form, originalCurrency: e.target.value })}
                className="w-full text-xs px-3 py-2.5 border rounded-xl bg-white focus:ring-2 focus:ring-orange-500"
              >
                {['XAF', 'XOF', 'USD', 'EUR', 'CNY', 'NGN', 'GBP', 'GHS', 'MAD', 'CAD', 'TRY', 'AED'].map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Prix ({form.originalCurrency || 'XAF'}) *</label>
              <input
                type="number"
                step="0.01"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                placeholder="10000"
                className="w-full text-xs px-3.5 py-2.5 border rounded-xl focus:ring-2 focus:ring-orange-500"
                required
              />
              {form.originalCurrency && form.originalCurrency !== 'XAF' && Number(form.price) > 0 && (
                <p className="text-[11px] font-bold text-emerald-700 mt-1">
                  ≈ {new Intl.NumberFormat('fr-CM').format(Math.round(Number(form.price) * Number(settings?.exchangeRates?.[form.originalCurrency] || 1)))} FCFA (affiché en XAF)
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Prix barré (optionnel)</label>
              <input
                type="number"
                value={form.oldPrice}
                onChange={(e) => setForm({ ...form, oldPrice: e.target.value })}
                placeholder="15000"
                className="w-full text-xs px-3.5 py-2.5 border rounded-xl"
              />
            </div>
            {!isDigital && (
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Stock disponible *</label>
                <input
                  type="number"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  className="w-full text-xs px-3.5 py-2.5 border rounded-xl"
                  required={!isDigital}
                />
              </div>
            )}
          </div>

          {/* Traduction automatique multilingue de la fiche produit (Section 15.6) */}
          <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-100 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                <Globe size={14} className="text-indigo-600" /> Traductions multilingues (FR, EN, ZH, AR, ES, PT)
              </span>
              <button
                type="button"
                disabled={form.translating || (!form.name && !form.description)}
                onClick={async () => {
                  try {
                    setForm(prev => ({ ...prev, translating: true }));
                    const { data } = await axios.post(`${API_URL}/api/products/translate`, {
                      name: form.name,
                      description: form.description,
                      targetLanguages: ['fr', 'en', 'zh', 'ar', 'es', 'pt']
                    }, {
                      headers: { Authorization: `Bearer ${user.token}` }
                    });
                    if (data?.translations) {
                      setForm(prev => ({ ...prev, translations: data.translations, translating: false }));
                    }
                  } catch (e) {
                    setForm(prev => ({ ...prev, translating: false }));
                  }
                }}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
              >
                <Sparkles size={12} />
                {form.translating ? 'Traduction en cours...' : 'Traduire automatiquement'}
              </button>
            </div>
            {form.translations && Object.keys(form.translations).length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {['en', 'zh', 'ar', 'es', 'pt'].map((lang) => (
                  <div key={lang} className="bg-white p-2 rounded-lg border border-indigo-100 text-[11px]">
                    <span className="font-bold uppercase text-indigo-700">{lang} :</span>
                    <input
                      type="text"
                      value={form.translations?.[lang]?.name || ''}
                      onChange={(e) => setForm(prev => ({
                        ...prev,
                        translations: {
                          ...prev.translations,
                          [lang]: { ...(prev.translations?.[lang] || {}), name: e.target.value }
                        }
                      }))}
                      placeholder={`Titre (${lang})`}
                      className="w-full mt-1 px-2 py-1 border rounded text-[11px]"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 3. GALERIE PHOTOS (Illimitée) & VIDÉO */}
        <div className="space-y-3 pt-2 border-t">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
              Photos du produit ({form.images.length} photo{form.images.length > 1 ? 's' : ''} — illimité)
            </label>
            {imageUploading && (
              <span className="text-xs text-orange-600 font-semibold flex items-center gap-1.5">
                <Loader size={13} className="animate-spin" /> Téléversement des photos en cours...
              </span>
            )}
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {form.images.map((img, i) => (
              <div key={i} className="relative aspect-square rounded-xl overflow-hidden border">
                <img src={img} alt="" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => removeImage(i)}
                  className="absolute top-1 right-1 p-1 bg-red-600 text-white rounded-full hover:bg-red-700"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
            <label className="aspect-square rounded-xl border-2 border-dashed border-gray-300 hover:border-orange-500 flex flex-col items-center justify-center cursor-pointer bg-gray-50 hover:bg-orange-50/40 transition-colors">
              {imageUploading ? (
                <Loader size={18} className="text-orange-500 animate-spin mb-1" />
              ) : (
                <Upload size={18} className="text-gray-400 mb-1" />
              )}
              <span className="text-[10px] text-gray-500 font-bold">
                {imageUploading ? 'Upload...' : 'Ajouter'}
              </span>
              <input type="file" multiple accept="image/*" className="hidden" onChange={handleImageUpload} />
            </label>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1 flex items-center gap-1.5">
              <Video size={14} className="text-red-500" />
              Lien vidéo démo (YouTube, Vimeo ou MP4)
            </label>
            <input
              type="url"
              value={form.videoUrl}
              onChange={(e) => setForm({ ...form, videoUrl: e.target.value })}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full text-xs px-3.5 py-2 border rounded-xl"
            />
          </div>
        </div>

        {/* 4. SPÉCIFIQUE PRODUIT PHYSIQUE : Poids, Dimensions, Variantes, SKU */}
        {!isDigital && (
          <div className="space-y-4 pt-2 border-t bg-gray-50/70 p-4 rounded-2xl border">
            <h4 className="font-bold text-xs text-blue-900 uppercase tracking-wider flex items-center gap-1.5">
              <Box size={14} className="text-blue-600" /> Caractéristiques physiques (Jumia)
            </h4>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-gray-600 mb-1">SKU (Référence)</label>
                <input
                  type="text"
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  placeholder="SKU-1002"
                  className="w-full px-3 py-1.5 border rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-gray-600 mb-1">Poids (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  value={form.weight}
                  onChange={(e) => setForm({ ...form, weight: e.target.value })}
                  placeholder="0.5"
                  className="w-full px-3 py-1.5 border rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-gray-600 mb-1">Longueur (cm)</label>
                <input
                  type="number"
                  value={form.dimensions.length}
                  onChange={(e) => setForm({ ...form, dimensions: { ...form.dimensions, length: e.target.value } })}
                  placeholder="20"
                  className="w-full px-3 py-1.5 border rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-gray-600 mb-1">Largeur (cm)</label>
                <input
                  type="number"
                  value={form.dimensions.width}
                  onChange={(e) => setForm({ ...form, dimensions: { ...form.dimensions, width: e.target.value } })}
                  placeholder="15"
                  className="w-full px-3 py-1.5 border rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-gray-600 mb-1">Hauteur (cm)</label>
                <input
                  type="number"
                  value={form.dimensions.height}
                  onChange={(e) => setForm({ ...form, dimensions: { ...form.dimensions, height: e.target.value } })}
                  placeholder="10"
                  className="w-full px-3 py-1.5 border rounded-lg bg-white"
                />
              </div>
            </div>

            {/* Expédition internationale & Douane DDP/DAP (Section 15.4 & 15.5) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-white p-3 rounded-xl border border-blue-100">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Pays d'expédition (origine)</label>
                <select
                  value={form.originCountry || 'Cameroun'}
                  onChange={(e) => setForm({ ...form, originCountry: e.target.value })}
                  className="w-full px-3 py-1.5 border rounded-lg bg-white"
                >
                  {INTERNATIONAL_COUNTRIES.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Régime douane par défaut</label>
                <select
                  value={form.customsDeclarationMode || 'DAP'}
                  onChange={(e) => setForm({ ...form, customsDeclarationMode: e.target.value })}
                  className="w-full px-3 py-1.5 border rounded-lg bg-white"
                >
                  <option value="DAP">DAP (Droits/taxes à la charge acheteur)</option>
                  <option value="DDP">DDP (Droits/taxes inclus au paiement)</option>
                </select>
              </div>
              <div className="flex flex-col justify-center">
                <span className="text-gray-500">Poids volumétrique (L×l×h / 5000) :</span>
                <span className="font-bold text-blue-700 text-sm">
                  {(((Number(form.dimensions?.length) || 0) * (Number(form.dimensions?.width) || 0) * (Number(form.dimensions?.height) || 0)) / 5000).toFixed(2)} kg
                </span>
              </div>
            </div>

            {/* Variantes */}
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-gray-700">Variantes (Tailles, Couleurs)</span>
                <button
                  type="button"
                  onClick={addVariant}
                  className="text-xs text-blue-600 font-bold hover:underline flex items-center gap-1"
                >
                  <Plus size={12} /> Ajouter une variante
                </button>
              </div>
              {form.variants.map((v, idx) => (
                <div key={idx} className="p-3 bg-white rounded-xl border flex items-center gap-3 text-xs">
                  <input
                    type="text"
                    value={v.name}
                    onChange={(e) => {
                      const updated = [...form.variants];
                      updated[idx].name = e.target.value;
                      setForm({ ...form, variants: updated });
                    }}
                    placeholder="Nom (ex: Taille)"
                    className="w-28 px-2 py-1 border rounded"
                  />
                  <input
                    type="text"
                    value={v.options?.join(', ')}
                    onChange={(e) => {
                      const updated = [...form.variants];
                      updated[idx].options = e.target.value.split(',').map(s => s.trim());
                      setForm({ ...form, variants: updated });
                    }}
                    placeholder="Options séparées par des virgules (ex: S, M, L, XL)"
                    className="flex-1 px-2 py-1 border rounded"
                  />
                  <button type="button" onClick={() => removeVariant(idx)} className="text-red-500 hover:text-red-700">
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. SPÉCIFIQUE PRODUIT DIGITAL (Chariow) */}
        {isDigital && (
          <div className="space-y-4 pt-2 border-t bg-purple-50/50 p-4 rounded-2xl border border-purple-200">
            <h4 className="font-bold text-xs text-purple-900 uppercase tracking-wider flex items-center gap-1.5">
              <Zap size={14} className="text-purple-600" /> Contenu digital & Accès automatique
            </h4>

            {/* Upload Fichier digital */}
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Fichier téléchargeable (Capacité illimitée — PDF, ZIP, EPUB, MP3, MP4, logiciels, vidéos...)
              </label>
              {form.digitalFileUrl ? (
                <div className="p-3 bg-white border border-emerald-300 rounded-xl flex items-center justify-between text-xs text-emerald-800">
                  <div className="flex items-center gap-2 truncate">
                    <Check size={16} className="text-emerald-600 flex-shrink-0" />
                    <span className="font-semibold truncate">{form.digitalFileName || 'Fichier digital chargé'}</span>
                    {form.digitalFileSize && <span className="text-[10px] text-gray-500">({form.digitalFileSize})</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm(prev => ({ ...prev, digitalFileUrl: '', digitalFileName: '', digitalFileSize: '' }))}
                    className="text-red-500 hover:text-red-700 text-xs font-bold ml-2"
                  >
                    Supprimer
                  </button>
                </div>
              ) : (
                <label className="w-full flex flex-col items-center justify-center p-4 border-2 border-dashed border-purple-300 rounded-xl bg-white hover:bg-purple-50/50 cursor-pointer transition-colors">
                  <Upload size={22} className="text-purple-500 mb-1" />
                  <span className="text-xs font-bold text-purple-700">
                    {fileUploading ? 'Téléversement en cours...' : 'Sélectionner le fichier numérique'}
                  </span>
                  <input type="file" className="hidden" onChange={handleDigitalFileUpload} />
                </label>
              )}
            </div>

            {/* Limite de téléchargements */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-gray-700 font-semibold mb-1">Limite de téléchargements autorisés</label>
                <input
                  type="number"
                  min="0"
                  value={form.downloadLimit}
                  onChange={(e) => setForm({ ...form, downloadLimit: parseInt(e.target.value) || 0 })}
                  placeholder="0 pour illimité"
                  className="w-full px-3 py-2 border rounded-xl bg-white"
                />
                <span className="text-[10px] text-gray-500">0 = téléchargements illimités pour l'acheteur</span>
              </div>

              <div>
                <label className="block text-gray-700 font-semibold mb-1">Lien d'accès externe (optionnel)</label>
                <input
                  type="url"
                  value={form.digitalAccessLink}
                  onChange={(e) => setForm({ ...form, digitalAccessLink: e.target.value })}
                  placeholder="https://drive.google.com/... ou Notion"
                  className="w-full px-3 py-2 border rounded-xl bg-white"
                />
              </div>
            </div>

            {/* Formation : Modules & Leçons */}
            {form.digitalType === 'COURSE' && (
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-purple-900">Modules de la formation</span>
                  <button
                    type="button"
                    onClick={addCourseModule}
                    className="text-xs text-purple-700 font-bold hover:underline flex items-center gap-1"
                  >
                    <Plus size={12} /> Ajouter un module
                  </button>
                </div>
                {form.courseModules.map((m, mIdx) => (
                  <div key={mIdx} className="p-3 bg-white rounded-xl border border-purple-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <input
                        type="text"
                        value={m.title}
                        onChange={(e) => {
                          const updated = [...form.courseModules];
                          updated[mIdx].title = e.target.value;
                          setForm({ ...form, courseModules: updated });
                        }}
                        className="font-bold border-b border-gray-200 px-1 py-0.5 w-60"
                        placeholder="Titre du module"
                      />
                      <button type="button" onClick={() => removeCourseModule(mIdx)} className="text-red-500">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Coaching : Détails et Plateforme */}
            {form.digitalType === 'COACHING' && (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-gray-700 font-semibold mb-1">Durée séance (minutes)</label>
                  <input
                    type="number"
                    value={form.coachingDetails.durationMinutes}
                    onChange={(e) => setForm({
                      ...form,
                      coachingDetails: { ...form.coachingDetails, durationMinutes: parseInt(e.target.value) || 60 }
                    })}
                    className="w-full px-3 py-2 border rounded-xl bg-white"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-semibold mb-1">Plateforme</label>
                  <select
                    value={form.coachingDetails.meetingPlatform}
                    onChange={(e) => setForm({
                      ...form,
                      coachingDetails: { ...form.coachingDetails, meetingPlatform: e.target.value }
                    })}
                    className="w-full px-3 py-2 border rounded-xl bg-white"
                  >
                    <option value="GOOGLE_MEET">Google Meet</option>
                    <option value="ZOOM">Zoom</option>
                    <option value="WHATSAPP">Appel WhatsApp</option>
                    <option value="PHYSICAL">Rencontre en présentiel</option>
                  </select>
                </div>
              </div>
            )}

            {/* Instructions pour l'acheteur */}
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Instructions d'accès pour l'acheteur
              </label>
              <textarea
                value={form.digitalInstructions}
                onChange={(e) => setForm({ ...form, digitalInstructions: e.target.value })}
                rows={2}
                placeholder="Ex: Merci pour votre achat ! Cliquez sur le lien pour dupliquer votre template Notion..."
                className="w-full text-xs p-3 border rounded-xl bg-white"
              />
            </div>
          </div>
        )}

        {/* LOCALISATION FACULTATIVE SUR CARTE GRATUITE */}
        <ShopMapPicker
          value={form.shopLocation}
          onChange={(loc) => setForm((prev) => ({ ...prev, shopLocation: loc }))}
          title="Localisation réelle de votre boutique sur la carte"
        />

        <button
          type="submit"
          disabled={saving || fileUploading}
          className="w-full bg-orange-500 text-white py-3.5 rounded-xl font-bold hover:bg-orange-600 disabled:opacity-50 transition-colors shadow text-sm flex items-center justify-center gap-2"
        >
          <Save size={18} />
          {saving ? 'Publication en cours...' : isEdit ? 'Enregistrer les modifications' : 'Publier le produit sur Marketivo'}
        </button>
      </form>
    </div>
  );
};

export default VendorProductForm;
