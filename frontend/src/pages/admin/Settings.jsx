import React, { useState, useEffect, useContext } from 'react';
import { useLocation } from 'react-router-dom';
import { Save, Store, Globe, CreditCard, Truck, Palette, Loader, DollarSign, MessageSquare, Check, Eye, EyeOff, ExternalLink, AlertCircle, Upload, Image, Plus, X, ShieldCheck, Lock, Copy, RefreshCw, Smartphone } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import AuthContext from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import axios from 'axios';
import API_URL, { BACKEND_DIRECT_URL } from '../../config/api';

const Settings = () => {
  const toast = useToast();
  const { user } = useContext(AuthContext);
  const { refreshSettings } = useSettings();
  const [activeTab, setActiveTab] = useState('general');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [currencies, setCurrencies] = useState([]);
  const [themes, setThemes] = useState([]);

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [showCustomCurrency, setShowCustomCurrency] = useState(false);
  const [customCurrency, setCustomCurrency] = useState({ code: '', symbol: '', name: '' });

  // État spécifique pour le changement sécurisé de la clé secrète iKeepay
  const [isChangingIkeepayKey, setIsChangingIkeepayKey] = useState(false);
  const [newIkeepayKey, setNewIkeepayKey] = useState('');

  // Outils Admin iKeepay (Payout & Verify H2H)
  const [showIkeepayTools, setShowIkeepayTools] = useState(false);
  const [payoutForm, setPayoutForm] = useState({
    amount: '',
    currency: 'XOF',
    country: 'CI',
    operator: 'ORANGE',
    phoneNumber: '',
    reference: ''
  });
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [payoutResult, setPayoutResult] = useState(null);
  const [verifyRefInput, setVerifyRefInput] = useState('');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);

  const [settings, setSettings] = useState({
    storeName: '',
    storeLogo: '',
    storeDescription: '',
    storeEmail: '',
    storePhone: '',
    storeAddress: '',
    currency: 'XAF',
    currencySymbol: 'FCFA',
    currencyPosition: 'after',
    adminEmail: '',
    adminWhatsApp: '',
    orderNotifications: true,
    stockAlerts: true,
    primaryColor: '#f97316',
    secondaryColor: '#1f2937',
    accentColor: '#10b981',
    enableShipping: true,
    freeShippingThreshold: 50000,
    defaultShippingFee: 2500,
    estimatedDelivery: '24-48h',
    enableMobileMoney: false,
    enableOrangeMoney: false,
    enableCashOnDelivery: false,
    // Stripe
    enableStripe: false,
    stripePublicKey: '',
    stripeSecretKey: '',
    stripeWebhookSecret: '',
    // PayPal
    enablePaypal: false,
    paypalClientId: '',
    paypalClientSecret: '',
    paypalMode: 'sandbox',
    // CinetPay
    enableCinetpay: false,
    cinetpayApiKey: '',
    cinetpaySiteId: '',
    cinetpaySecretKey: '',
    cinetpayMode: 'test',
    // iKeepay Mobile Money (H2H)
    enableIkeepay: false,
    ikeepayPublicKey: '',
    ikeepaySecretKey: '',
    hasIkeepaySecretKey: false,
    // SEO
    metaTitle: '',
    metaDescription: '',
    // Footer
    footerEmail: '',
    footerPhone: '',
    footerAddress: '',
    // Marketplace & Cahier des charges 4.3 - 4.7
    productModeration: false,
    prohibitedProducts: '',
    escrowHoldDays: 3,
    serviceFeePercentage: 0,
    serviceFeeFixed: 0,
    deliveryZones: [],
    maxShopsPerVendor: 3,
    vendorWithdrawalFeePercentage: 2.5,
    vendorWithdrawalFixedFee: 0,
    physicalCommissionPercentage: 10,
    digitalCommissionPercentage: 10,
    applySettingsCommission: true
  });

  const location = useLocation();

  // Synchroniser l'onglet actif depuis l'URL (?tab=payment, ?tab=shipping, etc.)
  useEffect(() => {
    const tabParam = new URLSearchParams(location.search).get('tab');
    const validTabs = ['general', 'currency', 'notifications', 'theme', 'shipping', 'payment', 'footer', 'seo'];
    if (tabParam && validTabs.includes(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [location.search]);

  // Charger les paramètres (aussi lors de la navigation)
  useEffect(() => {
    fetchSettings();
    fetchCurrencies();
    fetchThemes();
  }, [location.key]);

  const fetchSettings = async () => {
    try {
      const { data } = await axios.get(`${API_URL}/api/settings`);
      setSettings(prev => ({ ...prev, ...data }));
    } catch (error) {
      console.error('Erreur:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchCurrencies = async () => {
    try {
      const { data } = await axios.get(`${API_URL}/api/settings/currencies`);
      setCurrencies(data);
    } catch (error) {
      console.error('Erreur currencies:', error);
    }
  };

  const fetchThemes = async () => {
    try {
      const { data } = await axios.get(`${API_URL}/api/settings/themes`);
      setThemes(data);
    } catch (error) {
      console.error('Erreur themes:', error);
    }
  };

  const handleChange = (key, value) => {
    setSettings({ ...settings, [key]: value });
  };

  const handleCurrencyChange = (currencyCode) => {
    const currency = currencies.find(c => c.code === currencyCode);
    if (currency) {
      setSettings({
        ...settings,
        currency: currency.code,
        currencySymbol: currency.symbol
      });
    }
  };

  const handleThemeChange = (theme) => {
    setSettings({
      ...settings,
      primaryColor: theme.primary,
      secondaryColor: theme.secondary,
      accentColor: theme.accent
    });
  };

  // Upload du logo
  const handleLogoUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Vérifier le type de fichier
    if (!file.type.startsWith('image/')) {
      toast.error('Veuillez sélectionner une image');
      return;
    }

    // Vérifier la taille (max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      toast.error('L\'image ne doit pas dépasser 2MB');
      return;
    }

    try {
      setUploadingLogo(true);
      const formData = new FormData();
      formData.append('image', file);

      const config = {
        headers: {
          'Content-Type': 'multipart/form-data',
          Authorization: `Bearer ${user.token}`
        }
      };

      const { data } = await axios.post(`${API_URL}/api/upload`, formData, config);
      setSettings({ ...settings, storeLogo: data.url });
      toast.success('Logo téléchargé avec succès !');
    } catch (error) {
      toast.error('Erreur lors du téléchargement du logo');
    } finally {
      setUploadingLogo(false);
    }
  };

  // Ajouter une devise personnalisée
  const handleAddCustomCurrency = () => {
    if (!customCurrency.code || !customCurrency.symbol || !customCurrency.name) {
      toast.error('Veuillez remplir tous les champs');
      return;
    }

    // Ajouter à la liste des devises
    const newCurrency = {
      code: customCurrency.code.toUpperCase(),
      symbol: customCurrency.symbol,
      name: customCurrency.name,
      country: 'Personnalisée'
    };

    setCurrencies([...currencies, newCurrency]);
    setSettings({
      ...settings,
      currency: newCurrency.code,
      currencySymbol: newCurrency.symbol
    });
    setCustomCurrency({ code: '', symbol: '', name: '' });
    setShowCustomCurrency(false);
    toast.success(`Devise ${newCurrency.code} ajoutée !`);
  };

  const handleSave = async (overrideSettings = null, customSuccessMsg = null) => {
    try {
      setSaving(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };

      const isValidOverride =
        overrideSettings &&
        typeof overrideSettings === 'object' &&
        !overrideSettings.nativeEvent &&
        !overrideSettings._reactName;

      const payload = { ...(isValidOverride ? overrideSettings : settings) };
      if (isChangingIkeepayKey && newIkeepayKey.trim()) {
        payload.ikeepaySecretKey = newIkeepayKey.trim();
      }

      const { data } = await axios.put(`${API_URL}/api/settings`, payload, config);
      toast.success(customSuccessMsg || 'Paramètres enregistrés avec succès !');
      
      if (data?.settings) {
        setSettings(prev => ({ ...prev, ...data.settings }));
        if (payload.ikeepaySecretKey && !payload.ikeepaySecretKey.includes('•••')) {
          setIsChangingIkeepayKey(false);
          setNewIkeepayKey('');
        }
      }

      // Rafraîchir les paramètres globaux (devise, thème, etc.)
      refreshSettings();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Erreur lors de l\'enregistrement');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleIkeepay = async (enabled) => {
    const updated = { ...settings, enableIkeepay: enabled };
    setSettings(updated);
    await handleSave(
      updated,
      enabled ? 'Passerelle iKeepay activée !' : 'Passerelle iKeepay désactivée !'
    );
  };

  const handleAdminIkeepayPayout = async (e) => {
    e.preventDefault();
    try {
      setPayoutLoading(true);
      setPayoutResult(null);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.post(`${API_URL}/api/payments/ikeepay/payout`, payoutForm, config);
      setPayoutResult({ ok: true, data });
      toast.success(`Retrait iKeepay initié (${data.external_reference})`);
    } catch (err) {
      const msg = err.response?.data?.message || 'Erreur lors du retrait iKeepay';
      setPayoutResult({ ok: false, error: msg });
      toast.error(msg);
    } finally {
      setPayoutLoading(false);
    }
  };

  const handleAdminIkeepayVerify = async (e) => {
    e.preventDefault();
    if (!verifyRefInput.trim()) return;
    try {
      setVerifyLoading(true);
      setVerifyResult(null);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.get(
        `${API_URL}/api/payments/ikeepay/verify/${encodeURIComponent(verifyRefInput.trim())}`,
        config
      );
      setVerifyResult({ ok: true, data });
      toast.success(`Statut vérifié : ${data.status || 'OK'}`);
    } catch (err) {
      const msg = err.response?.data?.message || 'Transaction introuvable';
      setVerifyResult({ ok: false, error: msg });
      toast.error(msg);
    } finally {
      setVerifyLoading(false);
    }
  };

  const tabs = [
    { id: 'general', label: 'Général', icon: Store },
    { id: 'international', label: 'International & AML', icon: Globe },
    { id: 'currency', label: 'Devise', icon: DollarSign },
    { id: 'notifications', label: 'Notifications', icon: MessageSquare },
    { id: 'theme', label: 'Thème', icon: Palette },
    { id: 'shipping', label: 'Livraison', icon: Truck },
    { id: 'payment', label: 'Paiement', icon: CreditCard },
    { id: 'footer', label: 'Footer', icon: Globe },
    { id: 'seo', label: 'SEO', icon: Globe },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader className="animate-spin text-orange-500" size={40} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Paramètres</h1>
          <p className="text-gray-500">Configurez votre boutique en ligne</p>
        </div>
        <button
          onClick={() => handleSave()}
          disabled={saving}
          className="flex items-center gap-2 px-4 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600 disabled:opacity-50"
        >
          {saving ? <Loader className="animate-spin" size={18} /> : <Save size={18} />}
          {saving ? 'Enregistrement...' : 'Enregistrer'}
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Tabs */}
        <div className="lg:w-64 flex-shrink-0">
          <div className="bg-white rounded-xl shadow-sm p-2">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-left transition-colors ${
                    activeTab === tab.id
                      ? 'bg-orange-500 text-white'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <Icon size={20} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1">
          {/* Général */}
          {activeTab === 'general' && (
            <div className="bg-white rounded-xl shadow-sm p-6 space-y-6">
              <h2 className="font-bold text-lg border-b pb-4">🏪 Informations de la boutique</h2>
              
              {/* Logo Upload Section */}
              <div className="p-4 border-2 border-dashed rounded-xl bg-gray-50">
                <label className="block text-sm font-medium text-gray-700 mb-3">Logo de la boutique</label>
                <div className="flex items-center gap-6">
                  {/* Preview */}
                  <div className="relative">
                    {settings.storeLogo ? (
                      <div className="relative">
                        <img 
                          src={settings.storeLogo} 
                          alt="Logo" 
                          className="w-24 h-24 object-contain border rounded-lg bg-white p-2"
                        />
                        <button
                          onClick={() => setSettings({ ...settings, storeLogo: '' })}
                          className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 hover:bg-red-600"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <div className="w-24 h-24 border-2 border-dashed rounded-lg flex items-center justify-center bg-white">
                        <Image className="text-gray-400" size={32} />
                      </div>
                    )}
                  </div>
                  
                  {/* Upload Button */}
                  <div className="flex-1">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                      id="logo-upload"
                    />
                    <label
                      htmlFor="logo-upload"
                      className={`inline-flex items-center gap-2 px-4 py-2 border rounded-lg cursor-pointer transition-colors ${
                        uploadingLogo 
                          ? 'bg-gray-100 text-gray-400 cursor-not-allowed' 
                          : 'bg-white hover:bg-gray-50 text-gray-700'
                      }`}
                    >
                      {uploadingLogo ? (
                        <>
                          <Loader className="animate-spin" size={18} />
                          Téléchargement...
                        </>
                      ) : (
                        <>
                          <Upload size={18} />
                          {settings.storeLogo ? 'Changer le logo' : 'Télécharger un logo'}
                        </>
                      )}
                    </label>
                    <p className="text-xs text-gray-500 mt-2">PNG, JPG ou SVG. Max 2MB. Taille recommandée: 200x60px</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Nom de la boutique
                  </label>
                  <input
                    type="text"
                    value={settings.storeName}
                    onChange={(e) => handleChange('storeName', e.target.value)}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Email de contact
                  </label>
                  <input
                    type="email"
                    value={settings.storeEmail}
                    onChange={(e) => handleChange('storeEmail', e.target.value)}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Téléphone
                  </label>
                  <input
                    type="text"
                    value={settings.storePhone}
                    onChange={(e) => handleChange('storePhone', e.target.value)}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Adresse
                  </label>
                  <input
                    type="text"
                    value={settings.storeAddress}
                    onChange={(e) => handleChange('storeAddress', e.target.value)}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Description
                  </label>
                  <textarea
                    value={settings.storeDescription}
                    onChange={(e) => handleChange('storeDescription', e.target.value)}
                    rows={3}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                {/* Modération des produits & Règles Marketplace (Cahier des charges 4.3) */}
                <div className="md:col-span-2 border-t pt-5 space-y-4">
                  <h3 className="font-bold text-base text-gray-800 flex items-center gap-2">
                    <ShieldCheck className="text-orange-500" size={18} />
                    Modération & Sécurité des Produits Marketplace
                  </h3>

                  {/* Toggle Modération préalable */}
                  <div className="flex items-center justify-between p-4 border rounded-xl bg-orange-50/50">
                    <div>
                      <p className="font-medium text-gray-900 text-sm">Modération des produits avant publication</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Si activé, tout produit créé par un vendeur restera en attente d'approbation par l'administrateur avant d'apparaître sur la boutique publique.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer ml-4 flex-shrink-0">
                      <input
                        type="checkbox"
                        checked={settings.productModeration || false}
                        onChange={(e) => handleChange('productModeration', e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-12 h-6 bg-gray-200 peer-focus:ring-4 peer-focus:ring-orange-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-500"></div>
                    </label>
                  </div>

                  {/* Liste des produits et activités interdits */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Liste des produits et activités strictement interdits
                    </label>
                    <textarea
                      value={Array.isArray(settings.prohibitedProducts) ? settings.prohibitedProducts.join(', ') : (settings.prohibitedProducts || '')}
                      onChange={(e) => handleChange('prohibitedProducts', e.target.value)}
                      rows={3}
                      placeholder="Ex: Armes, contrefaçons, drogues, produits financiers non régulés, contenu adulte..."
                      className="w-full px-4 py-2 border rounded-lg text-xs focus:ring-2 focus:ring-orange-500"
                    />
                    <p className="text-[11px] text-gray-500 mt-1">
                      Séparez les catégories et mots-clés interdits par des virgules. Les vendeurs devront respecter ces règles lors de la publication.
                    </p>
                  </div>
                  {/* Limite multi-boutiques par vendeur */}
                  <div className="p-4 border rounded-xl bg-blue-50/50 space-y-2">
                    <label className="block text-sm font-medium text-gray-900">
                      Nombre maximum de boutiques par compte vendeur
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="number"
                        min="1"
                        max="50"
                        value={settings.maxShopsPerVendor ?? 3}
                        onChange={(e) => handleChange('maxShopsPerVendor', Math.max(1, parseInt(e.target.value) || 1))}
                        className="w-32 px-4 py-2 border rounded-lg bg-white focus:ring-2 focus:ring-orange-500 text-sm font-bold"
                      />
                      <span className="text-xs text-gray-600">
                        Chaque vendeur pourra créer jusqu'à <strong>{settings.maxShopsPerVendor ?? 3}</strong> boutique(s) et y connecter un nom de domaine personnalisé.
                      </span>
                    </div>
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* Devise */}
          {activeTab === 'currency' && (
            <div className="bg-white rounded-xl shadow-sm p-6 space-y-6">
              <h2 className="font-bold text-lg border-b pb-4">💱 Gestion de la devise</h2>
              
              <div className="space-y-4">
                <p className="text-gray-600">
                  Sélectionnez la devise correspondant à votre pays. Cette devise sera utilisée pour afficher tous les prix sur votre site.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {currencies.map((currency) => (
                    <button
                      key={currency.code}
                      onClick={() => handleCurrencyChange(currency.code)}
                      className={`p-4 border-2 rounded-xl text-left transition-all ${
                        settings.currency === currency.code
                          ? 'border-orange-500 bg-orange-50'
                          : 'border-gray-200 hover:border-orange-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-2xl font-bold">{currency.symbol}</span>
                        {settings.currency === currency.code && (
                          <Check className="text-orange-500" size={20} />
                        )}
                      </div>
                      <p className="font-medium">{currency.code}</p>
                      <p className="text-sm text-gray-500">{currency.name}</p>
                      <p className="text-xs text-gray-400 mt-1">{currency.country}</p>
                    </button>
                  ))}

                  {/* Bouton Ajouter devise personnalisée */}
                  <button
                    onClick={() => setShowCustomCurrency(true)}
                    className="p-4 border-2 border-dashed border-gray-300 rounded-xl text-left transition-all hover:border-orange-400 hover:bg-orange-50 flex flex-col items-center justify-center"
                  >
                    <Plus className="text-gray-400 mb-2" size={32} />
                    <p className="font-medium text-gray-600">Ajouter une devise</p>
                    <p className="text-xs text-gray-400">Devise personnalisée</p>
                  </button>
                </div>

                {/* Modal Ajouter devise */}
                {showCustomCurrency && (
                  <div className="mt-4 p-4 border-2 border-orange-200 bg-orange-50 rounded-xl">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-bold text-lg">➕ Ajouter une devise personnalisée</h3>
                      <button 
                        onClick={() => setShowCustomCurrency(false)}
                        className="text-gray-500 hover:text-gray-700"
                      >
                        <X size={20} />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Code (ex: BTC)</label>
                        <input
                          type="text"
                          value={customCurrency.code}
                          onChange={(e) => setCustomCurrency({ ...customCurrency, code: e.target.value.toUpperCase() })}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                          placeholder="USD"
                          maxLength={5}
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Symbole (ex: ₿)</label>
                        <input
                          type="text"
                          value={customCurrency.symbol}
                          onChange={(e) => setCustomCurrency({ ...customCurrency, symbol: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                          placeholder="$"
                          maxLength={5}
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Nom</label>
                        <input
                          type="text"
                          value={customCurrency.name}
                          onChange={(e) => setCustomCurrency({ ...customCurrency, name: e.target.value })}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                          placeholder="Dollar américain"
                        />
                      </div>
                    </div>
                    <button
                      onClick={handleAddCustomCurrency}
                      className="mt-4 px-4 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600 flex items-center gap-2"
                    >
                      <Plus size={18} />
                      Ajouter cette devise
                    </button>
                  </div>
                )}

                <div className="mt-6 p-4 bg-gray-50 rounded-lg">
                  <h3 className="font-medium mb-3">Position du symbole</h3>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="currencyPosition"
                        value="before"
                        checked={settings.currencyPosition === 'before'}
                        onChange={(e) => handleChange('currencyPosition', e.target.value)}
                        className="w-4 h-4 text-orange-500"
                      />
                      <span>Avant le prix ({settings.currencySymbol} 10,000)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="currencyPosition"
                        value="after"
                        checked={settings.currencyPosition === 'after'}
                        onChange={(e) => handleChange('currencyPosition', e.target.value)}
                        className="w-4 h-4 text-orange-500"
                      />
                      <span>Après le prix (10,000 {settings.currencySymbol})</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Notifications Admin */}
          {activeTab === 'notifications' && (
            <div className="bg-white rounded-xl shadow-sm p-6 space-y-6">
              <h2 className="font-bold text-lg border-b pb-4">📬 Notifications des commandes</h2>
              
              <div className="space-y-6">
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                  <p className="text-blue-800 text-sm">
                    Ces informations seront utilisées pour vous notifier lors de nouvelles commandes.
                    Vous recevrez un email et/ou un message WhatsApp à chaque commande passée.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      📧 Email de notification
                    </label>
                    <input
                      type="email"
                      value={settings.adminEmail || ''}
                      onChange={(e) => handleChange('adminEmail', e.target.value)}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                      placeholder="admin@votre-boutique.com"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Vous recevrez les notifications de commandes à cette adresse
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      📱 Numéro WhatsApp
                    </label>
                    <input
                      type="text"
                      value={settings.adminWhatsApp || ''}
                      onChange={(e) => handleChange('adminWhatsApp', e.target.value)}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                      placeholder="237XXXXXXXXX"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Format: indicatif pays + numéro (sans + ni espaces)
                    </p>
                  </div>
                </div>

                <div className="space-y-4 pt-4 border-t">
                  <h3 className="font-medium">Options de notification</h3>
                  
                  <div className="flex items-center justify-between p-4 border rounded-lg">
                    <div>
                      <p className="font-medium">Notifications de commandes</p>
                      <p className="text-sm text-gray-500">Recevoir une alerte à chaque nouvelle commande</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.orderNotifications}
                        onChange={(e) => handleChange('orderNotifications', e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:ring-4 peer-focus:ring-orange-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-500"></div>
                    </label>
                  </div>

                  <div className="flex items-center justify-between p-4 border rounded-lg">
                    <div>
                      <p className="font-medium">Alertes de stock</p>
                      <p className="text-sm text-gray-500">Recevoir une alerte quand un produit est en rupture</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.stockAlerts}
                        onChange={(e) => handleChange('stockAlerts', e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:ring-4 peer-focus:ring-orange-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-500"></div>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Thème */}
          {activeTab === 'theme' && (
            <div className="bg-white rounded-xl shadow-sm p-6 space-y-6">
              <h2 className="font-bold text-lg border-b pb-4">🎨 Personnalisation du thème</h2>
              
              <div className="space-y-6">
                <div>
                  <h3 className="font-medium mb-3">Thèmes prédéfinis</h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {themes.map((theme, index) => (
                      <button
                        key={index}
                        onClick={() => handleThemeChange(theme)}
                        className={`p-3 border-2 rounded-xl transition-all ${
                          settings.primaryColor === theme.primary
                            ? 'border-gray-800 shadow-lg'
                            : 'border-gray-200 hover:border-gray-400'
                        }`}
                      >
                        <div className="flex gap-1 mb-2">
                          <div
                            className="w-8 h-8 rounded-full"
                            style={{ backgroundColor: theme.primary }}
                          />
                          <div
                            className="w-8 h-8 rounded-full"
                            style={{ backgroundColor: theme.secondary }}
                          />
                          <div
                            className="w-8 h-8 rounded-full"
                            style={{ backgroundColor: theme.accent }}
                          />
                        </div>
                        <p className="text-xs font-medium text-center">{theme.name}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-t pt-6">
                  <h3 className="font-medium mb-3">Couleurs personnalisées</h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Couleur principale
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="color"
                          value={settings.primaryColor}
                          onChange={(e) => handleChange('primaryColor', e.target.value)}
                          className="w-12 h-10 rounded cursor-pointer"
                        />
                        <input
                          type="text"
                          value={settings.primaryColor}
                          onChange={(e) => handleChange('primaryColor', e.target.value)}
                          className="flex-1 px-3 py-2 border rounded-lg text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Couleur secondaire
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="color"
                          value={settings.secondaryColor}
                          onChange={(e) => handleChange('secondaryColor', e.target.value)}
                          className="w-12 h-10 rounded cursor-pointer"
                        />
                        <input
                          type="text"
                          value={settings.secondaryColor}
                          onChange={(e) => handleChange('secondaryColor', e.target.value)}
                          className="flex-1 px-3 py-2 border rounded-lg text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Couleur d'accent
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="color"
                          value={settings.accentColor}
                          onChange={(e) => handleChange('accentColor', e.target.value)}
                          className="w-12 h-10 rounded cursor-pointer"
                        />
                        <input
                          type="text"
                          value={settings.accentColor}
                          onChange={(e) => handleChange('accentColor', e.target.value)}
                          className="flex-1 px-3 py-2 border rounded-lg text-sm"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Aperçu */}
                <div className="border-t pt-6">
                  <h3 className="font-medium mb-3">Aperçu</h3>
                  <div className="p-4 border rounded-lg bg-gray-50">
                    <div className="flex gap-4 items-center">
                      <button
                        style={{ backgroundColor: settings.primaryColor }}
                        className="px-4 py-2 text-white rounded-lg"
                      >
                        Bouton principal
                      </button>
                      <button
                        style={{ backgroundColor: settings.secondaryColor }}
                        className="px-4 py-2 text-white rounded-lg"
                      >
                        Bouton secondaire
                      </button>
                      <button
                        style={{ backgroundColor: settings.accentColor }}
                        className="px-4 py-2 text-white rounded-lg"
                      >
                        Accent
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Livraison */}
          {activeTab === 'shipping' && (
            <div className="bg-white rounded-xl shadow-sm p-6 space-y-6">
              <h2 className="font-bold text-lg border-b pb-4">🚚 Paramètres de livraison</h2>
              
              {/* Toggle activer/désactiver les frais de livraison */}
              <div className="flex items-center justify-between p-4 border-2 rounded-xl bg-gray-50">
                <div>
                  <p className="font-medium text-gray-800">Activer les frais de livraison</p>
                  <p className="text-sm text-gray-500">
                    {settings.enableShipping 
                      ? 'Les frais de livraison seront ajoutés aux commandes' 
                      : 'Aucun frais de livraison ne sera facturé aux clients'}
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.enableShipping}
                    onChange={(e) => handleChange('enableShipping', e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-14 h-7 bg-gray-200 peer-focus:ring-4 peer-focus:ring-orange-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-orange-500"></div>
                </label>
              </div>

              {/* Options de livraison (affichées seulement si activé) */}
              {settings.enableShipping && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Seuil livraison gratuite ({settings.currencySymbol})
                  </label>
                  <input
                    type="number"
                    value={settings.freeShippingThreshold}
                    onChange={(e) => handleChange('freeShippingThreshold', parseInt(e.target.value))}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Livraison gratuite au-dessus de ce montant
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Frais de livraison par défaut ({settings.currencySymbol})
                  </label>
                  <input
                    type="number"
                    value={settings.defaultShippingFee}
                    onChange={(e) => handleChange('defaultShippingFee', parseInt(e.target.value))}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Délai de livraison estimé
                  </label>
                  <input
                    type="text"
                    value={settings.estimatedDelivery}
                    onChange={(e) => handleChange('estimatedDelivery', e.target.value)}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                    placeholder="Ex: 24-48h"
                  />
                </div>
              </div>
              )}

              {/* Système de Séquestre (Escrow) - Cahier des charges 4.6 */}
              <div className="border-t pt-6 space-y-4">
                <h3 className="font-bold text-base text-gray-800 flex items-center gap-2">
                  <ShieldCheck className="text-orange-500" size={18} />
                  Système de Séquestre & Déblocage des Fonds (Escrow)
                </h3>
                <div className="p-4 border rounded-xl bg-blue-50/50 space-y-2">
                  <label className="block text-sm font-medium text-gray-800">
                    Délai de rétention en séquestre (en jours)
                  </label>
                  <input
                    type="number"
                    value={settings.escrowHoldDays || 3}
                    onChange={(e) => handleChange('escrowHoldDays', parseInt(e.target.value) || 0)}
                    className="w-full sm:w-48 px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 bg-white"
                    min="0"
                    max="30"
                  />
                  <p className="text-xs text-gray-600 leading-relaxed">
                    L'argent est retenu en toute sécurité par la plateforme jusqu'à la livraison confirmée par le code secret (produits physiques) ou le téléchargement immédiat (produits digitaux), puis libéré au vendeur après ce délai.
                  </p>
                </div>
              </div>

              {/* Zones de livraison configurables */}
              <div className="border-t pt-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-base text-gray-800">📍 Zones & Tarifs de Livraison</h3>
                    <p className="text-xs text-gray-500">Définissez les tarifs par ville / quartier (Douala, Yaoundé, autres villes...)</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleChange('deliveryZones', [
                      ...(settings.deliveryZones || []),
                      { city: 'Douala', quarter: 'Tous les quartiers', fee: 1500, estimatedDays: '24h' }
                    ])}
                    className="px-3 py-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-xs font-bold"
                  >
                    + Ajouter une zone
                  </button>
                </div>

                {(!settings.deliveryZones || settings.deliveryZones.length === 0) ? (
                  <p className="text-xs text-gray-400 italic p-4 bg-gray-50 rounded-xl">
                    Aucune zone spécifique ajoutée. Les frais par défaut ({settings.defaultShippingFee} {settings.currencySymbol}) s'appliquent.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {settings.deliveryZones.map((zone, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-5 gap-2 p-3 bg-gray-50 rounded-xl border items-center">
                        <input
                          type="text"
                          value={zone.city || ''}
                          onChange={(e) => {
                            const next = [...settings.deliveryZones];
                            next[idx] = { ...next[idx], city: e.target.value };
                            handleChange('deliveryZones', next);
                          }}
                          placeholder="Ville (ex: Douala)"
                          className="px-3 py-1.5 border rounded-lg text-xs bg-white"
                        />
                        <input
                          type="text"
                          value={zone.quarter || ''}
                          onChange={(e) => {
                            const next = [...settings.deliveryZones];
                            next[idx] = { ...next[idx], quarter: e.target.value };
                            handleChange('deliveryZones', next);
                          }}
                          placeholder="Quartier"
                          className="px-3 py-1.5 border rounded-lg text-xs bg-white"
                        />
                        <input
                          type="number"
                          value={zone.fee ?? 0}
                          onChange={(e) => {
                            const next = [...settings.deliveryZones];
                            next[idx] = { ...next[idx], fee: Number(e.target.value) || 0 };
                            handleChange('deliveryZones', next);
                          }}
                          placeholder="Tarif"
                          className="px-3 py-1.5 border rounded-lg text-xs bg-white"
                        />
                        <input
                          type="text"
                          value={zone.estimatedDays || ''}
                          onChange={(e) => {
                            const next = [...settings.deliveryZones];
                            next[idx] = { ...next[idx], estimatedDays: e.target.value };
                            handleChange('deliveryZones', next);
                          }}
                          placeholder="Délai (ex: 24-48h)"
                          className="px-3 py-1.5 border rounded-lg text-xs bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = settings.deliveryZones.filter((_, i) => i !== idx);
                            handleChange('deliveryZones', next);
                          }}
                          className="px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-700 rounded-lg text-xs font-bold"
                        >
                          Supprimer
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Paiement */}
          {activeTab === 'payment' && (
            <div className="space-y-6">
              {/* Commissions globales sur les ventes de produits (Physiques & Digitaux) */}
              <div className="bg-white rounded-xl shadow-sm p-6 space-y-4 border border-orange-100">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-4">
                  <div>
                    <h2 className="font-bold text-lg text-gray-900">💰 Commissions sur les Produits (Physiques &amp; Digitaux)</h2>
                    <p className="text-xs text-gray-500">
                      Prélevées automatiquement sur chaque vente et versées dans votre Portefeuille Administrateur. Le solde net est crédité au portefeuille du vendeur qui a publié le produit.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave(
                      {
                        ...settings,
                        physicalCommissionPercentage: Number(settings.physicalCommissionPercentage) || 0,
                        digitalCommissionPercentage: Number(settings.digitalCommissionPercentage) || 0,
                        applySettingsCommission: settings.applySettingsCommission !== false
                      },
                      'Commissions sur les produits enregistrées !'
                    )}
                    className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                  >
                    Enregistrer ces commissions
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Commission produits physiques (%)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      value={settings.physicalCommissionPercentage ?? 10}
                      onChange={(e) => handleChange('physicalCommissionPercentage', e.target.value)}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Appliquée sur chaque article physique vendu par un vendeur.
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Commission produits digitaux (%)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      value={settings.digitalCommissionPercentage ?? 10}
                      onChange={(e) => handleChange('digitalCommissionPercentage', e.target.value)}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Appliquée sur chaque Ebook, formation, template, logiciel, coaching ou autre produit digital.
                    </p>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm text-gray-700 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.applySettingsCommission !== false}
                    onChange={(e) => handleChange('applySettingsCommission', e.target.checked)}
                    className="rounded text-orange-500 focus:ring-orange-500"
                  />
                  <span>
                    Appliquer ces taux à tous les produits (prioritaire sur le taux du plan d'abonnement, sauf taux personnalisé sur un vendeur spécifique)
                  </span>
                </label>
              </div>

              {/* Commissions sur les retraits vendeurs */}
              <div className="bg-white rounded-xl shadow-sm p-6 space-y-4 border border-emerald-100">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-4">
                  <div>
                    <h2 className="font-bold text-lg text-gray-900">💸 Commission sur les Retraits Vendeurs</h2>
                    <p className="text-xs text-gray-500">
                      Pourcentage prélevé par la plateforme et versé au Portefeuille Admin lorsque les vendeurs (KYC validé) retirent leurs fonds.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave(
                      {
                        ...settings,
                        vendorWithdrawalFeePercentage: Number(settings.vendorWithdrawalFeePercentage) || 0,
                        vendorWithdrawalFixedFee: Number(settings.vendorWithdrawalFixedFee) || 0
                      },
                      'Commission sur les retraits vendeurs enregistrée !'
                    )}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                  >
                    Enregistrer la commission
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Commission sur retrait (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={settings.vendorWithdrawalFeePercentage ?? 2.5}
                      onChange={(e) => handleChange('vendorWithdrawalFeePercentage', e.target.value)}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Ex: 2.5% prélevés sur chaque retrait vendeur (ex: 250 {settings.currencySymbol} sur 10 000 {settings.currencySymbol}).
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Frais fixes supplémentaires par retrait ({settings.currencySymbol})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={settings.vendorWithdrawalFixedFee ?? 0}
                      onChange={(e) => handleChange('vendorWithdrawalFixedFee', e.target.value)}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Laissez à 0 pour appliquer uniquement le pourcentage.
                    </p>
                  </div>
                </div>
              </div>

              {/* Paiements locaux */}
              <div className="bg-white rounded-xl shadow-sm p-6 space-y-4">
                <h2 className="font-bold text-lg border-b pb-4">💵 Paiements locaux</h2>
                
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className={`p-4 border-2 rounded-xl cursor-pointer transition-all ${settings.enableMobileMoney ? 'border-yellow-500 bg-yellow-50' : 'border-gray-200'}`}
                    onClick={() => handleChange('enableMobileMoney', !settings.enableMobileMoney)}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-2xl">📱</span>
                      {settings.enableMobileMoney && <Check className="text-yellow-600" size={20} />}
                    </div>
                    <p className="font-medium">MTN MoMo</p>
                    <p className="text-xs text-gray-500">Mobile Money</p>
                  </div>

                  <div className={`p-4 border-2 rounded-xl cursor-pointer transition-all ${settings.enableOrangeMoney ? 'border-orange-500 bg-orange-50' : 'border-gray-200'}`}
                    onClick={() => handleChange('enableOrangeMoney', !settings.enableOrangeMoney)}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-2xl">🟠</span>
                      {settings.enableOrangeMoney && <Check className="text-orange-600" size={20} />}
                    </div>
                    <p className="font-medium">Orange Money</p>
                    <p className="text-xs text-gray-500">Paiement OM</p>
                  </div>

                  <div className={`p-4 border-2 rounded-xl cursor-pointer transition-all ${settings.enableCashOnDelivery ? 'border-green-500 bg-green-50' : 'border-gray-200'}`}
                    onClick={() => handleChange('enableCashOnDelivery', !settings.enableCashOnDelivery)}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-2xl">💵</span>
                      {settings.enableCashOnDelivery && <Check className="text-green-600" size={20} />}
                    </div>
                    <p className="font-medium">À la livraison</p>
                    <p className="text-xs text-gray-500">Cash on Delivery</p>
                  </div>
                </div>

                {/* Frais de service plateforme (Cahier des charges 4.5) */}
                <div className="border-t pt-4 mt-2">
                  <h3 className="font-bold text-sm text-gray-800 mb-2">Frais de service plateforme (Acheteur)</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Frais fixes par commande ({settings.currencySymbol})</label>
                      <input
                        type="number"
                        value={settings.serviceFeeFixed || 0}
                        onChange={(e) => handleChange('serviceFeeFixed', parseFloat(e.target.value) || 0)}
                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                        min="0"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Pourcentage de frais de service (%)</label>
                      <input
                        type="number"
                        value={settings.serviceFeePercentage || 0}
                        onChange={(e) => handleChange('serviceFeePercentage', parseFloat(e.target.value) || 0)}
                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                        min="0"
                        step="0.1"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Stripe */}
              <div className="bg-white rounded-xl shadow-sm p-6 space-y-4">
                <div className="flex items-center justify-between border-b pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-purple-100 rounded-xl flex items-center justify-center">
                      <span className="text-2xl">💳</span>
                    </div>
                    <div>
                      <h2 className="font-bold text-lg">Stripe</h2>
                      <p className="text-sm text-gray-500">Cartes bancaires internationales</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <a href="https://dashboard.stripe.com/apikeys" target="_blank" rel="noopener noreferrer"
                      className="text-purple-600 hover:text-purple-700 text-sm flex items-center gap-1">
                      Obtenir les clés <ExternalLink size={14} />
                    </a>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input type="checkbox" checked={settings.enableStripe}
                        onChange={(e) => handleChange('enableStripe', e.target.checked)} className="sr-only peer" />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:ring-4 peer-focus:ring-purple-300 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-500"></div>
                    </label>
                  </div>
                </div>

                {settings.enableStripe && (
                  <div className="space-y-4 pt-2">
                    <div className="p-3 bg-purple-50 rounded-lg flex items-start gap-2">
                      <AlertCircle className="text-purple-600 flex-shrink-0 mt-0.5" size={16} />
                      <p className="text-sm text-purple-700">Créez un compte sur <a href="https://stripe.com" target="_blank" className="underline">stripe.com</a> et récupérez vos clés API dans le Dashboard.</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Clé publique (pk_...)</label>
                        <input type="text" value={settings.stripePublicKey || ''}
                          onChange={(e) => handleChange('stripePublicKey', e.target.value)}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500"
                          placeholder="pk_test_..." />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Clé secrète (sk_...)</label>
                        <input type="password" value={settings.stripeSecretKey || ''}
                          onChange={(e) => handleChange('stripeSecretKey', e.target.value)}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500"
                          placeholder="sk_test_..." />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1">Webhook Secret (optionnel)</label>
                        <input type="password" value={settings.stripeWebhookSecret || ''}
                          onChange={(e) => handleChange('stripeWebhookSecret', e.target.value)}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500"
                          placeholder="whsec_..." />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* PayPal */}
              <div className="bg-white rounded-xl shadow-sm p-6 space-y-4">
                <div className="flex items-center justify-between border-b pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center">
                      <span className="text-2xl">🅿️</span>
                    </div>
                    <div>
                      <h2 className="font-bold text-lg">PayPal</h2>
                      <p className="text-sm text-gray-500">Paiement sécurisé PayPal</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <a href="https://developer.paypal.com/dashboard/applications" target="_blank" rel="noopener noreferrer"
                      className="text-blue-600 hover:text-blue-700 text-sm flex items-center gap-1">
                      Obtenir les clés <ExternalLink size={14} />
                    </a>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input type="checkbox" checked={settings.enablePaypal}
                        onChange={(e) => handleChange('enablePaypal', e.target.checked)} className="sr-only peer" />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-500"></div>
                    </label>
                  </div>
                </div>

                {settings.enablePaypal && (
                  <div className="space-y-4 pt-2">
                    <div className="p-3 bg-blue-50 rounded-lg flex items-start gap-2">
                      <AlertCircle className="text-blue-600 flex-shrink-0 mt-0.5" size={16} />
                      <p className="text-sm text-blue-700">Créez une application sur <a href="https://developer.paypal.com" target="_blank" className="underline">developer.paypal.com</a> pour obtenir vos identifiants.</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Client ID</label>
                        <input type="text" value={settings.paypalClientId || ''}
                          onChange={(e) => handleChange('paypalClientId', e.target.value)}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                          placeholder="AX..." />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Client Secret</label>
                        <input type="password" value={settings.paypalClientSecret || ''}
                          onChange={(e) => handleChange('paypalClientSecret', e.target.value)}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                          placeholder="EL..." />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Mode</label>
                        <select value={settings.paypalMode}
                          onChange={(e) => handleChange('paypalMode', e.target.value)}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500">
                          <option value="sandbox">🧪 Sandbox (Test)</option>
                          <option value="live">🚀 Live (Production)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* CinetPay */}
              <div className="bg-white rounded-xl shadow-sm p-6 space-y-4">
                <div className="flex items-center justify-between border-b pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center">
                      <span className="text-2xl">🌍</span>
                    </div>
                    <div>
                      <h2 className="font-bold text-lg">CinetPay</h2>
                      <p className="text-sm text-gray-500">Paiements Mobile Money Afrique</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <a href="https://app.cinetpay.com/user/integration" target="_blank" rel="noopener noreferrer"
                      className="text-green-600 hover:text-green-700 text-sm flex items-center gap-1">
                      Obtenir les clés <ExternalLink size={14} />
                    </a>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input type="checkbox" checked={settings.enableCinetpay}
                        onChange={(e) => handleChange('enableCinetpay', e.target.checked)} className="sr-only peer" />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:ring-4 peer-focus:ring-green-300 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-500"></div>
                    </label>
                  </div>
                </div>

                {settings.enableCinetpay && (
                  <div className="space-y-4 pt-2">
                    <div className="p-3 bg-green-50 rounded-lg flex items-start gap-2">
                      <AlertCircle className="text-green-600 flex-shrink-0 mt-0.5" size={16} />
                      <p className="text-sm text-green-700">CinetPay est idéal pour recevoir des paiements Mobile Money (MTN, Orange, Moov...) dans toute l'Afrique. Créez un compte sur <a href="https://cinetpay.com" target="_blank" className="underline">cinetpay.com</a>.</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">API Key</label>
                        <input type="text" value={settings.cinetpayApiKey || ''}
                          onChange={(e) => handleChange('cinetpayApiKey', e.target.value)}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-green-500"
                          placeholder="12345678..." />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Site ID</label>
                        <input type="text" value={settings.cinetpaySiteId || ''}
                          onChange={(e) => handleChange('cinetpaySiteId', e.target.value)}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-green-500"
                          placeholder="123456" />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Secret Key</label>
                        <input type="password" value={settings.cinetpaySecretKey || ''}
                          onChange={(e) => handleChange('cinetpaySecretKey', e.target.value)}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-green-500"
                          placeholder="..." />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Mode</label>
                        <select value={settings.cinetpayMode}
                          onChange={(e) => handleChange('cinetpayMode', e.target.value)}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-green-500">
                          <option value="test">🧪 Test</option>
                          <option value="live">🚀 Live (Production)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* iKeepay Mobile Money (H2H) */}
              <div className="bg-white rounded-xl shadow-sm p-6 space-y-4 border border-orange-100">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-orange-100 rounded-xl flex items-center justify-center text-orange-600">
                      <Smartphone size={24} />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-bold text-lg text-gray-900">iKeepay Mobile Money (H2H)</h2>
                        <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                          settings.enableIkeepay
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-gray-100 text-gray-600'
                        }`}>
                          {settings.enableIkeepay ? '● Activée' : '○ Désactivée'}
                        </span>
                      </div>
                      <p className="text-sm text-gray-500">Paiements directs Orange, MTN, Wave, Moov, Airtel, Mobicash, Vodacom...</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 self-end sm:self-auto">
                    <a href="https://ikeepay.com" target="_blank" rel="noopener noreferrer"
                      className="text-orange-600 hover:text-orange-700 text-sm flex items-center gap-1 font-medium">
                      Site iKeepay <ExternalLink size={14} />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleToggleIkeepay(!settings.enableIkeepay)}
                      disabled={saving}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        settings.enableIkeepay
                          ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                      }`}
                    >
                      {settings.enableIkeepay ? 'Désactiver' : 'Activer'}
                    </button>
                    <label className="relative inline-flex items-center cursor-pointer" title={settings.enableIkeepay ? 'Désactiver la passerelle' : 'Activer la passerelle'}>
                      <input type="checkbox" checked={!!settings.enableIkeepay}
                        onChange={(e) => handleToggleIkeepay(e.target.checked)} className="sr-only peer" />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:ring-4 peer-focus:ring-orange-300 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-500"></div>
                    </label>
                  </div>
                </div>

                {!settings.enableIkeepay && (
                  <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg text-xs text-gray-600 flex items-center gap-2">
                    <AlertCircle className="text-gray-500 flex-shrink-0" size={16} />
                    <span>La passerelle iKeepay est actuellement <strong>désactivée</strong> pour les clients. Vous pouvez insérer ou modifier votre clé API ci-dessous, puis cliquer sur <strong>Activer</strong>.</span>
                  </div>
                )}

                <div className="space-y-4 pt-2">
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2">
                    <AlertCircle className="text-amber-600 flex-shrink-0 mt-0.5" size={16} />
                    <div className="text-sm text-amber-900 space-y-1">
                      <p><strong>Intégration H2H iKeepay :</strong> Endpoint Live : <code className="bg-amber-100 px-1 py-0.5 rounded text-xs">https://api.ikeepay.com</code></p>
                      <p className="text-xs text-amber-700">Payin (<code className="bg-amber-100 px-1 rounded">/h2h-payin</code>), Payout (<code className="bg-amber-100 px-1 rounded">/h2h-payout</code>), Vérification (<code className="bg-amber-100 px-1 rounded">/h2h-verify/:reference</code>) & Vérification Webhook HMAC SHA-256 (<code className="bg-amber-100 px-1 rounded">X-Ikeepay-Signature</code>).</p>
                    </div>
                  </div>

                  {/* URL de Webhook pour iKeepay */}
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-gray-700 uppercase">
                        URL de Notification Webhook (à copier dans votre console iKeepay)
                      </label>
                      <span className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-medium flex items-center gap-1">
                        <ShieldCheck size={12} /> HMAC SHA-256 actif
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={`${BACKEND_DIRECT_URL}/api/payments/ikeepay/webhook`}
                        className="w-full text-xs bg-white text-gray-700 font-mono px-3 py-2 border rounded select-all"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(`${BACKEND_DIRECT_URL}/api/payments/ikeepay/webhook`);
                          toast.success('URL Webhook copiée !');
                        }}
                        className="px-3 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded text-xs flex items-center gap-1 font-medium whitespace-nowrap"
                      >
                        <Copy size={13} /> Copier
                      </button>
                    </div>
                  </div>

                  {/* Clé Publique iKeepay */}
                  <div className="border border-gray-200 rounded-xl p-4 bg-gray-50 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-sm font-semibold text-gray-800">
                        Clé Publique iKeepay (<span className="font-mono text-xs text-orange-600">PUBLIC_KEY</span>)
                      </label>
                      {settings.ikeepayPublicKey && (
                        <span className="text-xs bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-medium">
                          Renseignée
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={settings.ikeepayPublicKey || ''}
                        onChange={(e) => handleChange('ikeepayPublicKey', e.target.value)}
                        placeholder="Collez ici votre clé publique iKeepay (ex: pk_live_... ou public_key)..."
                        className="flex-1 px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 font-mono text-sm bg-white"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSave(
                          { ...settings, ikeepayPublicKey: (settings.ikeepayPublicKey || '').trim() },
                          'Clé Publique iKeepay enregistrée !'
                        )}
                        className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                      >
                        Enregistrer
                      </button>
                    </div>
                    <p className="text-xs text-gray-500">
                      Optionnelle pour l'API H2H serveur (qui utilise la clé secrète <code className="bg-gray-200 px-1 rounded">x-api-key</code>), mais utile si votre console iKeepay fournit un couple Clé Publique / Clé Secrète.
                    </p>
                  </div>

                  {/* Clé API Secrète - Sécurisée : modifiable / remplaçable uniquement, non copiable */}
                  <div className="border border-gray-200 rounded-xl p-4 bg-gray-50 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Lock size={16} className="text-gray-600" />
                        <label className="block text-sm font-semibold text-gray-800">
                          Clé API Secrète (<span className="font-mono text-xs text-orange-600">x-api-key: SECRET_KEY</span>)
                        </label>
                      </div>
                      {settings.hasIkeepaySecretKey ? (
                        <span className="flex items-center gap-1 text-xs bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-medium">
                          <ShieldCheck size={14} /> Clé active & protégée
                        </span>
                      ) : (
                        <span className="text-xs bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-medium">
                          Aucune clé enregistrée
                        </span>
                      )}
                    </div>

                    {settings.hasIkeepaySecretKey && !isChangingIkeepayKey ? (
                      <div className="space-y-2">
                        <div className="relative">
                          <input
                            type="password"
                            readOnly
                            value="••••••••••••••••••••••••••••••••"
                            onCopy={(e) => {
                              e.preventDefault();
                              toast.warning("Pour des raisons de sécurité, la clé secrète ne peut pas être copiée.");
                            }}
                            onContextMenu={(e) => e.preventDefault()}
                            className="w-full px-4 py-2 bg-gray-100 border border-gray-300 rounded-lg text-gray-500 font-mono select-none cursor-not-allowed"
                          />
                          <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-gray-400">
                            <Lock size={16} />
                          </div>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-gray-500 pt-1">
                          <p>🔒 Cette clé est protégée. Elle ne peut ni être visualisée ni copiée ; vous pouvez uniquement la remplacer.</p>
                          <button
                            type="button"
                            onClick={() => {
                              setIsChangingIkeepayKey(true);
                              setNewIkeepayKey('');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-gray-300 text-gray-700 hover:text-orange-600 hover:border-orange-500 rounded-lg font-medium shadow-sm transition-colors whitespace-nowrap self-start sm:self-auto"
                          >
                            <RefreshCw size={12} /> Changer la clé API
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div>
                          <input
                            type="password"
                            value={isChangingIkeepayKey ? newIkeepayKey : (settings.ikeepaySecretKey || '')}
                            onChange={(e) => {
                              if (isChangingIkeepayKey) {
                                setNewIkeepayKey(e.target.value);
                              } else {
                                handleChange('ikeepaySecretKey', e.target.value);
                              }
                            }}
                            placeholder="Collez ici votre clé secrète iKeepay (SECRET_KEY)..."
                            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 font-mono text-sm bg-white"
                            autoFocus={isChangingIkeepayKey}
                          />
                          <p className="text-xs text-gray-500 mt-1">
                            {isChangingIkeepayKey 
                              ? '⚠️ Saisissez votre nouvelle clé API. Une fois enregistrée, elle remplacera l\'ancienne et sera immédiatement verrouillée.' 
                              : 'Collez votre clé d\'authentification x-api-key fournie par iKeepay puis enregistrez.'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={saving || !(isChangingIkeepayKey ? newIkeepayKey.trim() : (settings.ikeepaySecretKey || '').trim())}
                            onClick={async () => {
                              const keyToSave = (isChangingIkeepayKey ? newIkeepayKey : settings.ikeepaySecretKey || '').trim();
                              if (!keyToSave) return;
                              await handleSave({ ...settings, ikeepaySecretKey: keyToSave }, 'Clé API iKeepay enregistrée et sécurisée !');
                            }}
                            className="px-4 py-1.5 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-xs font-semibold disabled:opacity-50 flex items-center gap-1"
                          >
                            <Check size={14} /> {isChangingIkeepayKey ? 'Enregistrer la nouvelle clé' : 'Enregistrer la clé API'}
                          </button>
                          {isChangingIkeepayKey && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsChangingIkeepayKey(false);
                                setNewIkeepayKey('');
                              }}
                              className="px-3 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-lg text-xs font-medium"
                            >
                              Annuler
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Outils Admin iKeepay : Payout & Vérification */}
                  <div className="border border-gray-200 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowIkeepayTools(!showIkeepayTools)}
                      className="w-full px-4 py-3 bg-gray-50 hover:bg-gray-100 flex items-center justify-between text-sm font-semibold text-gray-800 transition-colors"
                    >
                      <span>⚡ Opérations H2H Administrateur (Retrait Payout & Vérification de transaction)</span>
                      <span className="text-xs text-orange-600">{showIkeepayTools ? 'Masquer ▲' : 'Afficher ▼'}</span>
                    </button>

                    {showIkeepayTools && (
                      <div className="p-4 bg-white border-t grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* Payout H2H */}
                        <form onSubmit={handleAdminIkeepayPayout} className="space-y-3 border rounded-xl p-4 bg-gray-50">
                          <h4 className="font-bold text-sm text-gray-800">💸 Envoyer un Retrait (POST /h2h-payout)</h4>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="number"
                              required
                              min="1"
                              placeholder="Montant (ex: 500)"
                              value={payoutForm.amount}
                              onChange={(e) => setPayoutForm({ ...payoutForm, amount: e.target.value })}
                              className="px-3 py-2 border rounded-lg text-xs bg-white"
                            />
                            <select
                              value={payoutForm.currency}
                              onChange={(e) => setPayoutForm({ ...payoutForm, currency: e.target.value })}
                              className="px-3 py-2 border rounded-lg text-xs bg-white"
                            >
                              <option value="XOF">XOF (UEMOA)</option>
                              <option value="XAF">XAF (CEMAC)</option>
                            </select>
                            <select
                              value={payoutForm.country}
                              onChange={(e) => setPayoutForm({ ...payoutForm, country: e.target.value })}
                              className="px-3 py-2 border rounded-lg text-xs bg-white"
                            >
                              <option value="CI">CI (Côte d'Ivoire)</option>
                              <option value="CM">CM (Cameroun)</option>
                              <option value="SN">SN (Sénégal)</option>
                              <option value="BF">BF (Burkina Faso)</option>
                              <option value="BJ">BJ (Bénin)</option>
                              <option value="ML">ML (Mali)</option>
                              <option value="TG">TG (Togo)</option>
                            </select>
                            <select
                              value={payoutForm.operator}
                              onChange={(e) => setPayoutForm({ ...payoutForm, operator: e.target.value })}
                              className="px-3 py-2 border rounded-lg text-xs bg-white"
                            >
                              <option value="ORANGE">ORANGE</option>
                              <option value="MTN">MTN</option>
                              <option value="WAVE">WAVE</option>
                              <option value="MOOV">MOOV</option>
                              <option value="MOBICASH">MOBICASH</option>
                              <option value="AIRTEL">AIRTEL</option>
                              <option value="VODACOM">VODACOM</option>
                            </select>
                          </div>
                          <input
                            type="tel"
                            required
                            placeholder="Numéro bénéficiaire (ex: 2250700000000)"
                            value={payoutForm.phoneNumber}
                            onChange={(e) => setPayoutForm({ ...payoutForm, phoneNumber: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-xs bg-white"
                          />
                          <input
                            type="text"
                            placeholder="Référence externe (optionnel)"
                            value={payoutForm.reference}
                            onChange={(e) => setPayoutForm({ ...payoutForm, reference: e.target.value })}
                            className="w-full px-3 py-2 border rounded-lg text-xs bg-white"
                          />
                          <button
                            type="submit"
                            disabled={payoutLoading || !settings.enableIkeepay || !settings.hasIkeepaySecretKey}
                            className="w-full py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                          >
                            {payoutLoading ? 'Envoi en cours...' : 'Exécuter le Payout iKeepay'}
                          </button>
                          {payoutResult && (
                            <pre className={`text-[11px] p-2 rounded border overflow-x-auto ${payoutResult.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-800'}`}>
                              {JSON.stringify(payoutResult.ok ? payoutResult.data : payoutResult.error, null, 2)}
                            </pre>
                          )}
                        </form>

                        {/* Verify H2H */}
                        <form onSubmit={handleAdminIkeepayVerify} className="space-y-3 border rounded-xl p-4 bg-gray-50">
                          <h4 className="font-bold text-sm text-gray-800">🔍 Vérifier une transaction (GET /h2h-verify/:ref)</h4>
                          <p className="text-xs text-gray-500">
                            Entrez votre <code className="bg-gray-200 px-1 rounded">external_reference</code> (ex: REF_...) ou <code className="bg-gray-200 px-1 rounded">provider_reference</code> (ex: IKP-H2H-...).
                          </p>
                          <input
                            type="text"
                            required
                            placeholder="Référence transaction..."
                            value={verifyRefInput}
                            onChange={(e) => setVerifyRefInput(e.target.value)}
                            className="w-full px-3 py-2 border rounded-lg text-xs bg-white font-mono"
                          />
                          <button
                            type="submit"
                            disabled={verifyLoading || !settings.enableIkeepay || !settings.hasIkeepaySecretKey}
                            className="w-full py-2 bg-gray-800 hover:bg-gray-900 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                          >
                            {verifyLoading ? 'Vérification...' : 'Vérifier le statut'}
                          </button>
                          {verifyResult && (
                            <pre className={`text-[11px] p-2 rounded border overflow-x-auto ${verifyResult.ok ? 'bg-blue-50 border-blue-200 text-blue-900' : 'bg-red-50 border-red-200 text-red-800'}`}>
                              {JSON.stringify(verifyResult.ok ? verifyResult.data : verifyResult.error, null, 2)}
                            </pre>
                          )}
                        </form>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Cartes Virtuelles Visa/Mastercard (iKeeCard) */}
              <div className="bg-white rounded-xl shadow-sm p-6 space-y-4 border border-indigo-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-indigo-100 rounded-xl flex items-center justify-center text-indigo-600 text-2xl">
                      💳
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-bold text-lg text-gray-900">Cartes Virtuelles Visa / MasterCard (iKeeCard)</h2>
                        <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                          settings.enableIkeecard !== false ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600'
                        }`}>
                          {settings.enableIkeecard !== false ? '● Activé' : '○ Désactivé'}
                        </span>
                      </div>
                      <p className="text-sm text-gray-500">
                        Création, détails, recharge/retrait, gel et paiement par carte virtuelle dans toute la plateforme.
                      </p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.enableIkeecard !== false}
                      onChange={(e) => handleChange('enableIkeecard', e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-gray-200 peer-focus:ring-4 peer-focus:ring-indigo-300 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>

                <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-lg text-xs text-indigo-900 space-y-1">
                  <p>
                    <strong>Endpoint Live :</strong> <code className="bg-indigo-100 px-1 rounded">https://api.ikeepay.com/ikeecard</code> •{' '}
                    <strong>Sandbox :</strong> <code className="bg-indigo-100 px-1 rounded">https://api.ikeepay.com/ikeecard-sandbox</code>
                  </p>
                  <p>
                    <strong>Header :</strong> <code className="bg-indigo-100 px-1 rounded">x-ikeepay-api-key: SECRET_KEY</code> •{' '}
                    <strong>Actions :</strong> <code className="bg-indigo-100 px-1 rounded">create-card</code>, <code className="bg-indigo-100 px-1 rounded">get-details</code>, <code className="bg-indigo-100 px-1 rounded">fund-withdraw</code>, <code className="bg-indigo-100 px-1 rounded">delete-card</code>.
                  </p>
                </div>

                <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 space-y-1.5">
                  <label className="block text-xs font-semibold text-gray-700 uppercase">
                    URL Webhook iKeeCard (card.created, card.updated, transaction.created, card.frozen)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={`${BACKEND_DIRECT_URL}/api/ikeecard/webhook`}
                      className="w-full text-xs bg-white text-gray-700 font-mono px-3 py-2 border rounded select-all"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(`${BACKEND_DIRECT_URL}/api/ikeecard/webhook`);
                        toast.success('URL Webhook iKeeCard copiée !');
                      }}
                      className="px-3 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded text-xs flex items-center gap-1 font-medium whitespace-nowrap"
                    >
                      <Copy size={13} /> Copier
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Environnement iKeeCard</label>
                    <select
                      value={settings.ikeecardMode || 'live'}
                      onChange={(e) => handleChange('ikeecardMode', e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                    >
                      <option value="live">🚀 Live (Production)</option>
                      <option value="sandbox">🧪 Sandbox (Test)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Frais de création carte (USD)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={settings.ikeecardCreationFeeUsd ?? 2.0}
                      onChange={(e) => handleChange('ikeecardCreationFeeUsd', e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Clé secrète iKeeCard dédiée (optionnelle)
                    </label>
                    <input
                      type="password"
                      value={settings.ikeecardSecretKey || ''}
                      onChange={(e) => handleChange('ikeecardSecretKey', e.target.value)}
                      placeholder="Sinon utilise la clé secrète iKeepay"
                      className="w-full px-3 py-2 border rounded-lg text-sm font-mono bg-white"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave(
                      {
                        ...settings,
                        enableIkeecard: settings.enableIkeecard !== false,
                        ikeecardMode: settings.ikeecardMode || 'live',
                        ikeecardCreationFeeUsd: Number(settings.ikeecardCreationFeeUsd ?? 2.0)
                      },
                      'Configuration Cartes Virtuelles iKeeCard enregistrée !'
                    )}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                  >
                    Enregistrer la config iKeeCard
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* International & Conformité (Section 15) */}
          {activeTab === 'international' && (
            <div className="space-y-6">
              <div className="bg-white rounded-xl shadow-sm p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
                  <div>
                    <h2 className="font-bold text-lg text-gray-900">🌍 Extension Internationale, Devises &amp; Séquestre</h2>
                    <p className="text-xs text-gray-500">
                      Contrôlez les pays autorisés/restreints, les taux de change en direct (API FX), le séquestre international et les plafonds AML.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        setSaving(true);
                        const { data } = await axios.post(`${API_URL}/api/settings/fx/sync`, {}, {
                          headers: { Authorization: `Bearer ${user.token}` }
                        });
                        if (data?.rates) {
                          setSettings(prev => ({
                            ...prev,
                            exchangeRates: data.rates,
                            lastFxSyncAt: data.syncedAt
                          }));
                        }
                        refreshSettings();
                        toast.success(data?.message || 'Taux de change synchronisés !');
                      } catch (err) {
                        toast.error(err.response?.data?.message || 'Erreur synchro FX');
                      } finally {
                        setSaving(false);
                      }
                    }}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                  >
                    <RefreshCw size={14} /> Mettre à jour les taux FX en direct
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Pays autorisés (séparés par virgules)
                    </label>
                    <textarea
                      rows={3}
                      value={Array.isArray(settings.allowedOriginCountries) ? settings.allowedOriginCountries.join(', ') : (settings.allowedOriginCountries || '')}
                      onChange={(e) => handleChange('allowedOriginCountries', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                      className="w-full px-3 py-2 border rounded-lg text-xs"
                      placeholder="Cameroun, Chine, Nigeria, Côte d'Ivoire, France, USA..."
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Pays bloqués / restreints (sanctions / fraude)
                    </label>
                    <textarea
                      rows={3}
                      value={Array.isArray(settings.restrictedCountries) ? settings.restrictedCountries.join(', ') : (settings.restrictedCountries || '')}
                      onChange={(e) => handleChange('restrictedCountries', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                      className="w-full px-3 py-2 border rounded-lg text-xs"
                      placeholder="Laissez vide ou listez les pays restreints..."
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 bg-gray-50 p-4 rounded-xl border">
                  {Object.entries(settings.exchangeRates || { XAF: 1, USD: 618, EUR: 655.957, CNY: 85.5, NGN: 0.42 }).map(([code, rate]) => (
                    <div key={code}>
                      <label className="block text-[11px] font-bold text-gray-600 mb-1">1 {code} = XAF</label>
                      <input
                        type="number"
                        step="0.001"
                        value={rate}
                        disabled={code === 'XAF' || code === 'XOF'}
                        onChange={(e) => handleChange('exchangeRates', {
                          ...(settings.exchangeRates || {}),
                          [code]: parseFloat(e.target.value) || 0
                        })}
                        className="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white disabled:bg-gray-100"
                      />
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Séquestre international (jours)</label>
                    <input
                      type="number"
                      min="1"
                      value={settings.internationalEscrowHoldDays ?? 14}
                      onChange={(e) => handleChange('internationalEscrowHoldDays', parseInt(e.target.value) || 14)}
                      className="w-full px-3 py-2 border rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Frais transfrontaliers (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={settings.crossBorderFeePercentage ?? 2}
                      onChange={(e) => handleChange('crossBorderFeePercentage', Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 border rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Marge taux de change (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={settings.fxSpreadPercentage ?? 1.5}
                      onChange={(e) => handleChange('fxSpreadPercentage', Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 border rounded-lg text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Plafond initial vendeur étranger (FCFA)</label>
                    <input
                      type="number"
                      min="0"
                      step="50000"
                      value={settings.newForeignVendorSalesCap ?? 500000}
                      onChange={(e) => handleChange('newForeignVendorSalesCap', Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 border rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Seuil journalier anti-blanchiment AML (FCFA)</label>
                    <input
                      type="number"
                      min="0"
                      step="100000"
                      value={settings.amlDailyLimit ?? 2000000}
                      onChange={(e) => handleChange('amlDailyLimit', Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 border rounded-lg text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-6 pt-2 border-t text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.translationApiEnabled !== false}
                      onChange={(e) => handleChange('translationApiEnabled', e.target.checked)}
                      className="rounded text-orange-500"
                    />
                    <span className="font-semibold text-gray-700">Traduction automatique des fiches produits (FR/EN/ZH/AR/ES/PT)</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.gdprComplianceEnabled !== false}
                      onChange={(e) => handleChange('gdprComplianceEnabled', e.target.checked)}
                      className="rounded text-orange-500"
                    />
                    <span className="font-semibold text-gray-700">Conformité RGPD &amp; Conditions internationales au Checkout</span>
                  </label>
                </div>

                {/* Déploiement progressif & CDN (Sections 15.8 & 15.9) */}
                <div className="pt-4 border-t space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-gray-900">🚀 Stratégie de Déploiement Progressif (Section 15.9)</p>
                      <p className="text-[11px] text-gray-500">Appliquez automatiquement les pays autorisés selon votre phase d'ouverture.</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    {[
                      {
                        id: 'STAGE_1_AFRICA',
                        title: 'Étape 1 : Afrique',
                        desc: 'Cameroun + Nigeria, Côte d\'Ivoire, Ghana, Sénégal',
                        countries: ['Cameroun', 'Nigeria', 'Côte d\'Ivoire', 'Ghana', 'Sénégal', 'Gabon']
                      },
                      {
                        id: 'STAGE_2_ASIA',
                        title: 'Étape 2 : Afrique + Asie / Transitaires',
                        desc: 'Ajoute Chine (entrepôts Guangzhou/Yiwu), Turquie, EAU',
                        countries: ['Cameroun', 'Chine', 'Nigeria', 'Côte d\'Ivoire', 'Ghana', 'Sénégal', 'Turquie', 'Émirats Arabes Unis']
                      },
                      {
                        id: 'STAGE_3_GLOBAL',
                        title: 'Étape 3 : Ouverture Mondiale',
                        desc: 'Afrique + Asie + Europe + Amérique du Nord',
                        countries: ['Cameroun', 'Chine', 'Nigeria', 'Côte d\'Ivoire', 'France', 'Turquie', 'Émirats Arabes Unis', 'USA', 'Ghana', 'Sénégal', 'Royaume-Uni', 'Allemagne', 'Canada', 'Maroc', 'Belgique']
                      }
                    ].map(st => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setSettings(prev => ({ ...prev, rolloutStage: st.id, allowedOriginCountries: st.countries }))}
                        className={`p-3 rounded-xl border text-left transition ${
                          settings.rolloutStage === st.id
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-950 font-semibold shadow-sm'
                            : 'border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <p className="font-bold">{st.title}</p>
                        <p className="text-[11px] text-gray-600 mt-1">{st.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Footer */}
          {activeTab === 'footer' && (
            <div className="bg-white rounded-xl shadow-sm p-6 space-y-6">
              <h2 className="font-bold text-lg border-b pb-4">📝 Informations du Footer</h2>
              <p className="text-sm text-gray-500">Ces informations s'afficheront dans le pied de page de votre site.</p>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    📧 Email de contact
                  </label>
                  <input
                    type="email"
                    value={settings.footerEmail || ''}
                    onChange={(e) => handleChange('footerEmail', e.target.value)}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                    placeholder="contact@myshop.cm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    📱 Numéro de téléphone
                  </label>
                  <input
                    type="tel"
                    value={settings.footerPhone || ''}
                    onChange={(e) => handleChange('footerPhone', e.target.value)}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                    placeholder="+237 6XX XXX XXX"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    📍 Adresse
                  </label>
                  <textarea
                    value={settings.footerAddress || ''}
                    onChange={(e) => handleChange('footerAddress', e.target.value)}
                    rows={2}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                    placeholder="Douala, Cameroun&#10;Rue de la Joie, Akwa"
                  />
                </div>
              </div>

              <div className="p-4 bg-gray-50 rounded-lg border">
                <h3 className="font-medium text-gray-800 mb-2">Aperçu</h3>
                <div className="text-sm text-gray-600 space-y-1">
                  <p>📍 {settings.footerAddress || 'Douala, Cameroun'}</p>
                  <p>📱 {settings.footerPhone || '+237 6XX XXX XXX'}</p>
                  <p>📧 {settings.footerEmail || 'contact@myshop.cm'}</p>
                </div>
              </div>
            </div>
          )}

          {/* SEO */}
          {activeTab === 'seo' && (
            <div className="bg-white rounded-xl shadow-sm p-6 space-y-6">
              <h2 className="font-bold text-lg border-b pb-4">🔍 Optimisation SEO</h2>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Titre Meta (SEO)
                  </label>
                  <input
                    type="text"
                    value={settings.metaTitle || ''}
                    onChange={(e) => handleChange('metaTitle', e.target.value)}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                    placeholder="MonShop - Boutique en ligne"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    {(settings.metaTitle || '').length}/60 caractères recommandés
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Description Meta
                  </label>
                  <textarea
                    value={settings.metaDescription || ''}
                    onChange={(e) => handleChange('metaDescription', e.target.value)}
                    rows={3}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                    placeholder="Description de votre boutique pour les moteurs de recherche..."
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    {(settings.metaDescription || '').length}/160 caractères recommandés
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Settings;
