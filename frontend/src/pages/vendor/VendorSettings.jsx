import React, { useState, useContext, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Save, Store, Upload, Camera, Globe, Facebook, Instagram, Twitter,
  Youtube, Linkedin, Smartphone, Banknote, CreditCard, Truck, ShieldCheck,
  ShieldAlert, ShieldX, Copy, Check, Palette, Sparkles, ExternalLink, Loader, Trash2
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';

import { INTERNATIONAL_COUNTRIES } from '../../utils/intlFormat';

const VendorSettings = () => {
  const { user } = useContext(AuthContext);
  const { vendorData, shops = [], maxShopsPerVendor = 3, fetchVendorProfile, handleSwitchShop, openCreateShopModal } = useOutletContext();
  const [loading, setLoading] = useState(false);
  const [uploadingField, setUploadingField] = useState(null); // 'banner' | 'logo' | null
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const [copiedShop, setCopiedShop] = useState(false);
  const [copiedBoutique, setCopiedBoutique] = useState(false);
  const [customDomainInput, setCustomDomainInput] = useState('');
  const [domainLoading, setDomainLoading] = useState(false);
  const [domainMsg, setDomainMsg] = useState('');

  // KYC state
  const [kycForm, setKycForm] = useState({
    idDocument: '',
    selfie: '',
    kycBusinessDocument: '',
    kycAddressProof: '',
    kycDocuments: [],
    notes: ''
  });
  const [kycLoading, setKycLoading] = useState(false);
  const [kycSuccess, setKycSuccess] = useState('');
  const [kycError, setKycError] = useState('');

  const [form, setForm] = useState({
    shopName: '',
    tagline: '',
    accentColor: '#f97316',
    description: '',
    phone: '',
    whatsapp: '',
    address: '',
    city: '',
    country: 'Cameroun',
    residenceCountry: 'Cameroun',
    originCountry: 'Cameroun',
    preferredCurrency: 'XAF',
    preferredSettlementCurrency: 'XAF',
    payoutMethod: 'MOBILE_MONEY',
    logo: '',
    banner: '',
    socialLinks: { facebook: '', instagram: '', twitter: '', tiktok: '', youtube: '', linkedin: '', website: '' },
    acceptedPayments: ['cod'],
    physicalDeliveryConfig: {
      defaultDeliveryMethod: '',
      modes: {
        STANDARD: { enabled: true, price: 2000, label: 'Livraison Standard', estimatedDays: '24h - 48h' },
        EXPRESS: { enabled: true, price: 3500, label: 'Livraison Express', estimatedDays: 'Le jour même' },
        PICKUP: { enabled: true, price: 0, label: 'Retrait en boutique / Point relais', estimatedDays: 'Immédiat' }
      }
    }
  });

  useEffect(() => {
    if (vendorData) {
      const cfg = vendorData.physicalDeliveryConfig || {};
      const modes = cfg.modes || {};
      setForm({
        shopName: vendorData.shopName || '',
        tagline: vendorData.tagline || '',
        accentColor: vendorData.accentColor || '#f97316',
        description: vendorData.description || '',
        phone: vendorData.phone || '',
        whatsapp: vendorData.whatsapp || '',
        address: vendorData.address || '',
        city: vendorData.city || '',
        country: vendorData.country || 'Cameroun',
        residenceCountry: vendorData.residenceCountry || vendorData.country || 'Cameroun',
        originCountry: vendorData.originCountry || vendorData.country || 'Cameroun',
        preferredCurrency: vendorData.preferredCurrency || 'XAF',
        preferredSettlementCurrency: vendorData.preferredSettlementCurrency || vendorData.preferredCurrency || 'XAF',
        payoutMethod: vendorData.payoutMethod || 'MOBILE_MONEY',
        logo: vendorData.logo || '',
        banner: vendorData.banner || '',
        socialLinks: {
          facebook: vendorData.socialLinks?.facebook || '',
          instagram: vendorData.socialLinks?.instagram || '',
          twitter: vendorData.socialLinks?.twitter || '',
          tiktok: vendorData.socialLinks?.tiktok || '',
          youtube: vendorData.socialLinks?.youtube || '',
          linkedin: vendorData.socialLinks?.linkedin || '',
          website: vendorData.socialLinks?.website || ''
        },
        acceptedPayments: vendorData.acceptedPayments?.length ? vendorData.acceptedPayments : ['cod'],
        physicalDeliveryConfig: {
          defaultDeliveryMethod: cfg.defaultDeliveryMethod || '',
          modes: {
            STANDARD: {
              enabled: modes.STANDARD?.enabled !== false,
              price: modes.STANDARD?.price ?? 2000,
              label: modes.STANDARD?.label || 'Livraison Standard',
              estimatedDays: modes.STANDARD?.estimatedDays || '24h - 48h'
            },
            EXPRESS: {
              enabled: modes.EXPRESS?.enabled !== false,
              price: modes.EXPRESS?.price ?? 3500,
              label: modes.EXPRESS?.label || 'Livraison Express',
              estimatedDays: modes.EXPRESS?.estimatedDays || 'Le jour même'
            },
            PICKUP: {
              enabled: modes.PICKUP?.enabled !== false,
              price: modes.PICKUP?.price ?? 0,
              label: modes.PICKUP?.label || 'Retrait en boutique / Point relais',
              estimatedDays: modes.PICKUP?.estimatedDays || 'Immédiat'
            }
          }
        }
      });

      if (vendorData.customDomain !== undefined) {
        setCustomDomainInput(vendorData.customDomain || '');
      }

      if (vendorData.kycIdDocument || vendorData.kycSelfie || vendorData.idDocument || vendorData.kycBusinessDocument || vendorData.kycAddressProof || (vendorData.kycDocuments && vendorData.kycDocuments.length > 0)) {
        setKycForm(prev => ({
          ...prev,
          idDocument: vendorData.kycIdDocument || vendorData.idDocument || '',
          selfie: vendorData.kycSelfie || '',
          kycBusinessDocument: vendorData.kycBusinessDocument || '',
          kycAddressProof: vendorData.kycAddressProof || '',
          kycDocuments: Array.isArray(vendorData.kycDocuments) ? vendorData.kycDocuments : [],
          notes: vendorData.kycNotes || ''
        }));
      }
    }
  }, [vendorData]);

  const togglePayment = (method) => {
    setForm(prev => {
      const current = prev.acceptedPayments || [];
      const updated = current.includes(method)
        ? current.filter(m => m !== method)
        : [...current, method];
      return { ...prev, acceptedPayments: updated };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await axios.put(`${API_URL}/api/vendors/me`, form, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setSuccess('Profil et boutique mis à jour avec succès !');
      if (fetchVendorProfile) fetchVendorProfile();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Erreur');
    } finally {
      setLoading(false);
    }
  };

  const handleImageUpload = async (e, field) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('image', file);
    setUploadingField(field);
    setError('');
    setSuccess('');
    try {
      const { data } = await axios.post(`${API_URL}/api/upload`, formData, {
        headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'multipart/form-data' }
      });
      const uploadedUrl = data.url || data.secure_url || '';
      if (!uploadedUrl) throw new Error('URL image manquante');
      setForm(prev => ({ ...prev, [field]: uploadedUrl }));
      await axios.put(`${API_URL}/api/vendors/me`, { [field]: uploadedUrl }, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setSuccess(field === 'banner' ? 'Bannière uploadée et enregistrée !' : 'Logo uploadé et enregistré !');
      if (fetchVendorProfile) fetchVendorProfile();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.response?.data?.message || "Erreur lors de l'upload de l'image");
    } finally {
      setUploadingField(null);
      e.target.value = '';
    }
  };

  const handleDeleteShopImage = async (field) => {
    const label = field === 'banner' ? 'la bannière' : 'le logo';
    if (!window.confirm(`Supprimer ${label} de votre boutique ?`)) return;
    setUploadingField(field);
    setError('');
    try {
      setForm(prev => ({ ...prev, [field]: '' }));
      await axios.put(`${API_URL}/api/vendors/me`, { [field]: '' }, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setSuccess(field === 'banner' ? 'Bannière supprimée !' : 'Logo supprimé !');
      if (fetchVendorProfile) fetchVendorProfile();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.response?.data?.message || `Impossible de supprimer ${label}`);
    } finally {
      setUploadingField(null);
    }
  };

  const handleKycFileUpload = async (e, field) => {
    const file = e.target.files[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    setKycLoading(true);
    setKycError('');
    try {
      const { data } = await axios.post(`${API_URL}/api/upload/file`, formData, {
        headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'multipart/form-data' }
      });
      const uploadedUrl = data.url || data.fileUrl || data.secure_url || '';
      if (!uploadedUrl) {
        throw new Error('URL du fichier non reçue après upload');
      }
      if (field === 'extraDoc') {
        setKycForm(prev => ({
          ...prev,
          kycDocuments: [
            ...(prev.kycDocuments || []),
            { label: file.name || 'Document supplémentaire', url: uploadedUrl, fileName: file.name || '' }
          ]
        }));
      } else {
        setKycForm(prev => ({ ...prev, [field]: uploadedUrl }));
      }
    } catch (err) {
      setKycError(err.response?.data?.message || err.message || "Erreur lors de l'envoi du document");
    } finally {
      setKycLoading(false);
    }
  };

  const handleKycSubmit = async (e) => {
    e.preventDefault();
    if (!kycForm.idDocument || !kycForm.selfie) {
      setKycError("Veuillez fournir à la fois votre pièce d'identité et votre photo selfie.");
      return;
    }
    setKycLoading(true);
    setKycError('');
    setKycSuccess('');
    try {
      await axios.post(`${API_URL}/api/vendors/kyc`, {
        kycIdDocument: kycForm.idDocument,
        idDocument: kycForm.idDocument,
        kycSelfie: kycForm.selfie,
        selfie: kycForm.selfie,
        kycBusinessDocument: kycForm.kycBusinessDocument || '',
        kycAddressProof: kycForm.kycAddressProof || '',
        kycDocuments: kycForm.kycDocuments || [],
        kycNotes: kycForm.notes || '',
        notes: kycForm.notes || ''
      }, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setKycSuccess('Dossier KYC soumis avec succès ! Un administrateur va examiner tous vos documents.');
      if (fetchVendorProfile) fetchVendorProfile();
    } catch (err) {
      setKycError(err.response?.data?.message || 'Erreur lors de la soumission KYC');
    } finally {
      setKycLoading(false);
    }
  };

  const copyToClipboard = (text, type) => {
    navigator.clipboard.writeText(text);
    if (type === 'shop') {
      setCopiedShop(true);
      setTimeout(() => setCopiedShop(false), 2000);
    } else {
      setCopiedBoutique(true);
      setTimeout(() => setCopiedBoutique(false), 2000);
    }
  };

  const countries = INTERNATIONAL_COUNTRIES.map(c => c.name);

  const kycStatus = vendorData?.kycStatus || 'NOT_SUBMITTED';

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-12">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Paramètres de la boutique</h2>
        <p className="text-sm text-gray-500">Personnalisez votre boutique en ligne et gérez votre conformité.</p>
      </div>

      {success && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-sm font-medium">{success}</div>}
      {error && <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-xl text-sm font-medium">{error}</div>}

      {/* 1. LIENS PERSONNALISÉS DE LA BOUTIQUE (Modèle Chariow) */}
      {vendorData?.slug && (
        <div className="bg-gradient-to-r from-blue-900 to-indigo-900 text-white rounded-2xl p-5 shadow-lg space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="text-amber-300" size={20} />
              <h3 className="font-bold text-base">Vos liens uniques de boutique</h3>
            </div>
            <a
              href={`/shop/${vendorData.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs bg-white/20 hover:bg-white/30 text-white px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors"
            >
              Visiter <ExternalLink size={13} />
            </a>
          </div>
          <p className="text-xs text-blue-200">
            Partagez ces liens à vos clients sur WhatsApp, Facebook, TikTok ou par email pour vendre vos produits physiques et digitaux.
          </p>
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between bg-black/30 rounded-xl px-3 py-2 text-xs">
              <span className="font-mono text-blue-100 truncate mr-2">{window.location.origin}/shop/{vendorData.slug}</span>
              <button
                type="button"
                onClick={() => copyToClipboard(`${window.location.origin}/shop/${vendorData.slug}`, 'shop')}
                className="flex items-center gap-1 bg-white/20 hover:bg-white/30 text-white px-2.5 py-1 rounded-lg flex-shrink-0 transition-colors"
              >
                {copiedShop ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                {copiedShop ? 'Copié !' : 'Copier'}
              </button>
            </div>
            <div className="flex items-center justify-between bg-black/30 rounded-xl px-3 py-2 text-xs">
              <span className="font-mono text-blue-100 truncate mr-2">{window.location.origin}/boutique/{vendorData.slug}</span>
              <button
                type="button"
                onClick={() => copyToClipboard(`${window.location.origin}/boutique/${vendorData.slug}`, 'boutique')}
                className="flex items-center gap-1 bg-white/20 hover:bg-white/30 text-white px-2.5 py-1 rounded-lg flex-shrink-0 transition-colors"
              >
                {copiedBoutique ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                {copiedBoutique ? 'Copié !' : 'Copier'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1B. MULTI-BOUTIQUES & NOM DE DOMAINE PERSONNALISÉ */}
      <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div>
            <h3 className="font-bold text-gray-900 text-base flex items-center gap-2">
              <Globe className="text-blue-600" size={18} />
              Mes Boutiques ({shops.length || 1}/{maxShopsPerVendor}) & Domaine Personnalisé
            </h3>
            <p className="text-xs text-gray-500">
              Gérez vos différentes boutiques et connectez un nom de domaine personnalisé à votre boutique active.
            </p>
          </div>
          {shops.length < maxShopsPerVendor && openCreateShopModal && (
            <button
              type="button"
              onClick={openCreateShopModal}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold"
            >
              + Créer une nouvelle boutique
            </button>
          )}
        </div>

        {shops.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {shops.map(s => {
              const sid = s._id || s.id;
              const isCurrent = sid === (vendorData?._id || vendorData?.id);
              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() => handleSwitchShop && handleSwitchShop(sid)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                    isCurrent
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {s.shopName} {isCurrent ? '✓ (Active)' : ''}
                </button>
              );
            })}
          </div>
        )}

        <div className="bg-gray-50 rounded-xl border border-gray-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-gray-800">
              Nom de domaine personnalisé pour « {vendorData?.shopName} »
            </label>
            <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
              vendorData?.customDomainStatus === 'VERIFIED'
                ? 'bg-emerald-100 text-emerald-700'
                : vendorData?.customDomainStatus === 'PENDING_DNS'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-gray-200 text-gray-600'
            }`}>
              {vendorData?.customDomainStatus === 'VERIFIED'
                ? '✓ Domaine vérifié'
                : vendorData?.customDomainStatus === 'PENDING_DNS'
                ? '⏳ En attente DNS'
                : 'Aucun domaine connecté'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={customDomainInput}
              onChange={(e) => setCustomDomainInput(e.target.value)}
              placeholder="Ex: boutique.mondomaine.com"
              className="flex-1 px-3 py-2 border rounded-xl text-sm bg-white font-mono"
            />
            <button
              type="button"
              disabled={domainLoading}
              onClick={async () => {
                try {
                  setDomainLoading(true); setDomainMsg('');
                  const { data } = await axios.put(`${API_URL}/api/vendors/me/domain`, { customDomain: customDomainInput }, {
                    headers: { Authorization: `Bearer ${user.token}` }
                  });
                  setDomainMsg(data.message || 'Domaine enregistré');
                  if (fetchVendorProfile) fetchVendorProfile();
                } catch (err) {
                  setDomainMsg(err.response?.data?.message || 'Erreur domaine');
                } finally {
                  setDomainLoading(false);
                }
              }}
              className="px-4 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold disabled:opacity-50"
            >
              Enregistrer domaine
            </button>
            {vendorData?.customDomain && (
              <button
                type="button"
                disabled={domainLoading}
                onClick={async () => {
                  try {
                    setDomainLoading(true); setDomainMsg('');
                    const { data } = await axios.post(`${API_URL}/api/vendors/me/domain/verify`, {}, {
                      headers: { Authorization: `Bearer ${user.token}` }
                    });
                    setDomainMsg(data.message || 'Vérification effectuée');
                    if (fetchVendorProfile) fetchVendorProfile();
                  } catch (err) {
                    setDomainMsg(err.response?.data?.message || 'Erreur vérification DNS');
                  } finally {
                    setDomainLoading(false);
                  }
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
              >
                Vérifier DNS
              </button>
            )}
          </div>

          <div className="text-[11px] text-gray-600 bg-white border rounded-lg p-3 space-y-1">
            <p className="font-semibold text-gray-800">Configuration DNS requise chez votre hébergeur (Namecheap, OVH, Cloudflare...) :</p>
            <p>• Pour un sous-domaine (<code className="bg-gray-100 px-1 rounded">boutique.mondomaine.com</code>) : créez un enregistrement <strong>CNAME</strong> pointant vers <code className="bg-gray-100 px-1 rounded font-bold">cname.vercel-dns.com</code>.</p>
            <p>• Pour un domaine racine (<code className="bg-gray-100 px-1 rounded">mondomaine.com</code>) : créez un enregistrement <strong>A</strong> pointant vers <code className="bg-gray-100 px-1 rounded font-bold">76.76.21.21</code>.</p>
          </div>

          {domainMsg && (
            <p className="text-xs font-semibold text-blue-700">{domainMsg}</p>
          )}
        </div>
      </div>

      {/* 2. MODULE VÉRIFICATION D'IDENTITÉ (KYC) */}
      <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-4">
        <div className="flex items-start justify-between flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-xl ${
              kycStatus === 'VERIFIED' ? 'bg-emerald-100 text-emerald-700' :
              kycStatus === 'PENDING' ? 'bg-amber-100 text-amber-700' :
              kycStatus === 'REJECTED' ? 'bg-red-100 text-red-700' :
              'bg-blue-100 text-blue-700'
            }`}>
              {kycStatus === 'VERIFIED' ? <ShieldCheck size={24} /> :
               kycStatus === 'REJECTED' ? <ShieldX size={24} /> :
               <ShieldAlert size={24} />}
            </div>
            <div>
              <h3 className="font-bold text-gray-900 text-base">Vérification d'identité (KYC Vendeur)</h3>
              <p className="text-xs text-gray-500">Conforme au Cahier des Charges Marketivo</p>
            </div>
          </div>

          <span className={`text-xs px-3 py-1.5 rounded-full font-bold uppercase tracking-wider ${
            kycStatus === 'VERIFIED' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' :
            kycStatus === 'PENDING' ? 'bg-amber-100 text-amber-800 border border-amber-300' :
            kycStatus === 'REJECTED' ? 'bg-red-100 text-red-800 border border-red-300' :
            'bg-gray-100 text-gray-700 border border-gray-300'
          }`}>
            {kycStatus === 'VERIFIED' ? '✓ Compte Vérifié' :
             kycStatus === 'PENDING' ? '⏳ En cours de validation' :
             kycStatus === 'REJECTED' ? '✕ Dossier Rejeté' :
             '⚠️ Non soumis'}
          </span>
        </div>

        {/* Message d'information KYC */}
        {kycStatus !== 'VERIFIED' && (
          <div className={`p-4 rounded-xl text-xs space-y-1 ${
            kycStatus === 'PENDING' ? 'bg-amber-50 text-amber-900 border border-amber-200' :
            kycStatus === 'REJECTED' ? 'bg-red-50 text-red-900 border border-red-200' :
            'bg-blue-50 text-blue-900 border border-blue-200'
          }`}>
            <p className="font-semibold text-sm">
              {kycStatus === 'PENDING' ? 'Votre dossier est en cours d’examen par l’administration' :
               kycStatus === 'REJECTED' ? `Votre dossier a été rejeté : ${vendorData?.kycRejectionReason || 'Veuillez soumettre des documents plus lisibles'}` :
               'Information importante concernant les retraits de fonds'}
            </p>
            <p>
              Vous pouvez publier vos produits physiques et digitaux dès maintenant. Cependant, vos <strong>retraits de fonds restent bloqués</strong> tant que votre pièce d'identité et votre selfie n'ont pas été vérifiés par l'administrateur.
            </p>
          </div>
        )}

        {kycSuccess && <div className="bg-emerald-50 text-emerald-800 px-4 py-3 rounded-xl text-xs font-semibold">{kycSuccess}</div>}
        {kycError && <div className="bg-red-50 text-red-600 px-4 py-3 rounded-xl text-xs font-semibold">{kycError}</div>}

        {kycStatus !== 'VERIFIED' && (
          <form onSubmit={handleKycSubmit} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Document d'identité */}
              <div className="border border-dashed border-gray-300 rounded-xl p-4 bg-gray-50 flex flex-col justify-between">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    1. Pièce d'identité (CNI, Passeport, Récépissé) *
                  </label>
                  <p className="text-[11px] text-gray-500 mb-3">Photo recto/verso lisible ou PDF (max 25 Mo)</p>
                </div>
                {kycForm.idDocument ? (
                  <div className="space-y-2">
                    <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-700 flex items-center justify-between">
                      <span className="truncate">Document chargé</span>
                      <a href={kycForm.idDocument} target="_blank" rel="noopener noreferrer" className="underline font-semibold">Voir</a>
                    </div>
                    <label className="block text-center text-xs text-blue-600 cursor-pointer hover:underline">
                      Remplacer le document
                      <input type="file" className="hidden" onChange={(e) => handleKycFileUpload(e, 'idDocument')} />
                    </label>
                  </div>
                ) : (
                  <label className="w-full flex flex-col items-center justify-center p-4 border border-gray-200 rounded-xl bg-white hover:bg-gray-50 cursor-pointer transition-colors">
                    <Upload size={22} className="text-gray-400 mb-1" />
                    <span className="text-xs font-medium text-gray-700">Choisir la pièce d'identité</span>
                    <input type="file" className="hidden" onChange={(e) => handleKycFileUpload(e, 'idDocument')} />
                  </label>
                )}
              </div>

              {/* Photo Selfie */}
              <div className="border border-dashed border-gray-300 rounded-xl p-4 bg-gray-50 flex flex-col justify-between">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    2. Photo Selfie du vendeur *
                  </label>
                  <p className="text-[11px] text-gray-500 mb-3">Votre visage bien éclairé tenant votre pièce d'identité</p>
                </div>
                {kycForm.selfie ? (
                  <div className="space-y-2">
                    <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-700 flex items-center justify-between">
                      <span className="truncate">Selfie chargé</span>
                      <a href={kycForm.selfie} target="_blank" rel="noopener noreferrer" className="underline font-semibold">Voir</a>
                    </div>
                    <label className="block text-center text-xs text-blue-600 cursor-pointer hover:underline">
                      Remplacer le selfie
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleKycFileUpload(e, 'selfie')} />
                    </label>
                  </div>
                ) : (
                  <label className="w-full flex flex-col items-center justify-center p-4 border border-gray-200 rounded-xl bg-white hover:bg-gray-50 cursor-pointer transition-colors">
                    <Camera size={22} className="text-gray-400 mb-1" />
                    <span className="text-xs font-medium text-gray-700">Prendre / Choisir un selfie</span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleKycFileUpload(e, 'selfie')} />
                  </label>
                )}
              </div>

              {/* 3. Registre de commerce / Justificatif d'activité */}
              <div className="border border-dashed border-gray-300 rounded-xl p-4 bg-gray-50 flex flex-col justify-between">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    3. Registre de Commerce / Justificatif pro (optionnel)
                  </label>
                  <p className="text-[11px] text-gray-500 mb-3">RCCM, patente ou attestation d'entreprise (image ou PDF)</p>
                </div>
                {kycForm.kycBusinessDocument ? (
                  <div className="space-y-2">
                    <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-700 flex items-center justify-between">
                      <span className="truncate">Justificatif pro chargé</span>
                      <a href={kycForm.kycBusinessDocument} target="_blank" rel="noopener noreferrer" className="underline font-semibold">Voir</a>
                    </div>
                    <label className="block text-center text-xs text-blue-600 cursor-pointer hover:underline">
                      Remplacer le document
                      <input type="file" className="hidden" onChange={(e) => handleKycFileUpload(e, 'kycBusinessDocument')} />
                    </label>
                  </div>
                ) : (
                  <label className="w-full flex flex-col items-center justify-center p-4 border border-gray-200 rounded-xl bg-white hover:bg-gray-50 cursor-pointer transition-colors">
                    <Upload size={22} className="text-gray-400 mb-1" />
                    <span className="text-xs font-medium text-gray-700">Ajouter un justificatif pro</span>
                    <input type="file" className="hidden" onChange={(e) => handleKycFileUpload(e, 'kycBusinessDocument')} />
                  </label>
                )}
              </div>

              {/* 4. Justificatif de domicile */}
              <div className="border border-dashed border-gray-300 rounded-xl p-4 bg-gray-50 flex flex-col justify-between">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    4. Justificatif de domicile (optionnel)
                  </label>
                  <p className="text-[11px] text-gray-500 mb-3">Facture eau/électricité, bail ou attestation de résidence</p>
                </div>
                {kycForm.kycAddressProof ? (
                  <div className="space-y-2">
                    <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-700 flex items-center justify-between">
                      <span className="truncate">Justificatif domicile chargé</span>
                      <a href={kycForm.kycAddressProof} target="_blank" rel="noopener noreferrer" className="underline font-semibold">Voir</a>
                    </div>
                    <label className="block text-center text-xs text-blue-600 cursor-pointer hover:underline">
                      Remplacer le document
                      <input type="file" className="hidden" onChange={(e) => handleKycFileUpload(e, 'kycAddressProof')} />
                    </label>
                  </div>
                ) : (
                  <label className="w-full flex flex-col items-center justify-center p-4 border border-gray-200 rounded-xl bg-white hover:bg-gray-50 cursor-pointer transition-colors">
                    <Upload size={22} className="text-gray-400 mb-1" />
                    <span className="text-xs font-medium text-gray-700">Ajouter un justificatif</span>
                    <input type="file" className="hidden" onChange={(e) => handleKycFileUpload(e, 'kycAddressProof')} />
                  </label>
                )}
              </div>
            </div>

            {/* Pièces complémentaires & Note */}
            <div className="border border-gray-200 rounded-xl p-4 bg-gray-50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-gray-700">Autres pièces justificatives (optionnel)</span>
                <label className="px-3 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 cursor-pointer">
                  + Ajouter un fichier
                  <input type="file" className="hidden" onChange={(e) => handleKycFileUpload(e, 'extraDoc')} />
                </label>
              </div>
              {Array.isArray(kycForm.kycDocuments) && kycForm.kycDocuments.length > 0 && (
                <div className="space-y-1.5">
                  {kycForm.kycDocuments.map((doc, idx) => (
                    <div key={idx} className="flex items-center justify-between bg-white px-3 py-1.5 rounded-lg border text-xs">
                      <span className="truncate font-medium text-gray-700">{doc.label || doc.fileName || `Document #${idx + 1}`}</span>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <a href={doc.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">Voir</a>
                        <button
                          type="button"
                          onClick={() => setKycForm(prev => ({
                            ...prev,
                            kycDocuments: prev.kycDocuments.filter((_, i) => i !== idx)
                          }))}
                          className="text-red-500 hover:underline"
                        >
                          Retirer
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Note pour l'administrateur (optionnel)</label>
                <input
                  type="text"
                  value={kycForm.notes || ''}
                  onChange={(e) => setKycForm(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="Ex: N° CNI, précisions sur l'activité..."
                  className="w-full px-3 py-2 border rounded-lg text-xs bg-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={kycLoading || !kycForm.idDocument || !kycForm.selfie}
              className="w-full bg-blue-600 text-white py-2.5 rounded-xl text-xs font-bold hover:bg-blue-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
            >
              <ShieldCheck size={16} />
              {kycLoading ? 'Envoi du dossier...' : kycStatus === 'REJECTED' ? 'Soumettre un nouveau dossier KYC' : 'Soumettre mes documents pour validation'}
            </button>
          </form>
        )}

        {kycStatus === 'VERIFIED' && (kycForm.idDocument || kycForm.selfie || (kycForm.kycDocuments && kycForm.kycDocuments.length > 0)) && (
          <div className="pt-2 border-t text-xs text-gray-600 flex flex-wrap gap-3">
            {kycForm.idDocument && <a href={kycForm.idDocument} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">Pièce d'identité envoyée</a>}
            {kycForm.selfie && <a href={kycForm.selfie} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">Selfie envoyé</a>}
            {kycForm.kycBusinessDocument && <a href={kycForm.kycBusinessDocument} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">Justificatif pro</a>}
            {kycForm.kycAddressProof && <a href={kycForm.kycAddressProof} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">Justificatif domicile</a>}
          </div>
        )}
      </div>

      {/* 3. FORMULAIRE PRINCIPAL DE LA BOUTIQUE */}
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-gray-200 p-6 space-y-5 shadow-sm">
        <h3 className="font-bold text-gray-800 text-base flex items-center gap-2">
          <Store size={18} className="text-orange-500" />
          Identité visuelle et informations
        </h3>

        {/* Banner */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-xs font-semibold text-gray-700">Bannière de la boutique</label>
            {uploadingField === 'banner' && (
              <span className="text-xs font-semibold text-orange-600 flex items-center gap-1.5">
                <Loader size={14} className="animate-spin" /> Upload de la bannière en cours...
              </span>
            )}
          </div>
          <div className="relative h-40 bg-gray-100 rounded-xl overflow-hidden border border-gray-200">
            {form.banner ? (
              <img src={form.banner} alt="Bannière boutique" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 text-xs">
                <Camera size={24} className="mb-1" />
                <span>Aucune bannière définie</span>
              </div>
            )}
            {uploadingField === 'banner' ? (
              <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center text-white gap-2">
                <Loader size={26} className="animate-spin text-orange-400" />
                <span className="text-xs font-bold">Téléversement de la bannière en cours...</span>
              </div>
            ) : (
              <div className="absolute bottom-2 right-2 flex items-center gap-2">
                <label className="bg-white/95 hover:bg-white rounded-xl px-3 py-1.5 shadow-md flex items-center gap-1.5 text-xs font-bold text-gray-800 cursor-pointer">
                  <Camera size={14} className="text-orange-500" />
                  {form.banner ? 'Modifier' : 'Ajouter bannière'}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, 'banner')} />
                </label>
                {form.banner && (
                  <button
                    type="button"
                    onClick={() => handleDeleteShopImage('banner')}
                    className="bg-red-600 hover:bg-red-700 text-white rounded-xl px-3 py-1.5 shadow-md flex items-center gap-1 text-xs font-bold"
                  >
                    <Trash2 size={14} /> Supprimer
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Logo et Couleur d'accent */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-semibold text-gray-700">Logo de la boutique</label>
              {uploadingField === 'logo' && (
                <span className="text-[11px] font-semibold text-orange-600 flex items-center gap-1">
                  <Loader size={12} className="animate-spin" /> Upload...
                </span>
              )}
            </div>
            <div className="flex items-center gap-4">
              <div className="relative w-20 h-20 bg-gray-100 rounded-xl overflow-hidden border flex-shrink-0">
                {form.logo ? (
                  <img src={form.logo} alt="Logo boutique" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-orange-600 flex items-center justify-center">
                    <Store size={28} className="text-white" />
                  </div>
                )}
                {uploadingField === 'logo' && (
                  <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                    <Loader size={20} className="animate-spin text-white" />
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <label className="px-3 py-1.5 bg-gray-900 hover:bg-black text-white rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                    <Upload size={13} /> {form.logo ? 'Modifier' : 'Ajouter logo'}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, 'logo')} />
                  </label>
                  {form.logo && (
                    <button
                      type="button"
                      disabled={uploadingField === 'logo'}
                      onClick={() => handleDeleteShopImage('logo')}
                      className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-lg text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Trash2 size={13} /> Supprimer
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-gray-500">Format recommandé: 300x300px, carré.</p>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-2 flex items-center gap-1.5">
              <Palette size={14} className="text-orange-500" />
              Couleur thématique de la boutique (Chariow Style)
            </label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={form.accentColor}
                onChange={(e) => setForm({ ...form, accentColor: e.target.value })}
                className="w-12 h-10 rounded-lg cursor-pointer border border-gray-300 p-0.5"
              />
              <span className="font-mono text-xs uppercase text-gray-600 bg-gray-100 px-2 py-1 rounded">
                {form.accentColor}
              </span>
              <div
                className="h-7 w-20 rounded-md text-[10px] text-white flex items-center justify-center font-bold shadow-sm"
                style={{ backgroundColor: form.accentColor }}
              >
                Aperçu
              </div>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">Nom de la boutique *</label>
          <input
            type="text"
            value={form.shopName}
            onChange={(e) => setForm({ ...form, shopName: e.target.value })}
            className="w-full px-4 py-2.5 border rounded-xl focus:ring-2 focus:ring-orange-500 text-sm"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">Slogan ou phrase d'accroche (Tagline)</label>
          <input
            type="text"
            value={form.tagline}
            placeholder="Ex: Formations et ressources exclusives pour créateurs africains"
            onChange={(e) => setForm({ ...form, tagline: e.target.value })}
            className="w-full px-4 py-2.5 border rounded-xl focus:ring-2 focus:ring-orange-500 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">Description</label>
          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-4 py-2.5 border rounded-xl focus:ring-2 focus:ring-orange-500 text-sm"
            rows={3}
            placeholder="Décrivez votre boutique, vos spécialités et vos engagements..."
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Téléphone de contact *</label>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-4 py-2.5 border rounded-xl focus:ring-2 focus:ring-orange-500 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Numéro WhatsApp</label>
            <input
              type="tel"
              value={form.whatsapp}
              placeholder="+237 6XXXXXXXX"
              onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
              className="w-full px-4 py-2.5 border rounded-xl focus:ring-2 focus:ring-orange-500 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">Adresse physique / Siège</label>
          <input
            type="text"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="w-full px-4 py-2.5 border rounded-xl focus:ring-2 focus:ring-orange-500 text-sm"
            placeholder="Ex: Akwa, Face Salle des Fêtes"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Ville</label>
            <input
              type="text"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full px-4 py-2.5 border rounded-xl focus:ring-2 focus:ring-orange-500 text-sm"
              placeholder="Douala, Yaoundé..."
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Pays de résidence</label>
            <select
              value={form.country}
              onChange={(e) => setForm({ ...form, country: e.target.value, residenceCountry: e.target.value })}
              className="w-full px-4 py-2.5 border rounded-xl focus:ring-2 focus:ring-orange-500 bg-white text-sm"
            >
              {countries.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>

        {/* Paramètres internationaux du vendeur (Sections 15.1 - 15.3) */}
        <div className="bg-blue-50/60 border border-blue-100 rounded-xl p-4 space-y-3">
          <p className="text-xs font-bold text-blue-900">🌍 Commerce International, Devise &amp; Règlement</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Pays d'expédition</label>
              <select
                value={form.originCountry}
                onChange={(e) => setForm({ ...form, originCountry: e.target.value })}
                className="w-full px-3 py-2 border rounded-xl bg-white text-xs"
              >
                {countries.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Devise des prix / règlement</label>
              <select
                value={form.preferredSettlementCurrency}
                onChange={(e) => setForm({ ...form, preferredCurrency: e.target.value, preferredSettlementCurrency: e.target.value })}
                className="w-full px-3 py-2 border rounded-xl bg-white text-xs"
              >
                {['XAF', 'XOF', 'CNY', 'NGN', 'USD', 'EUR', 'GBP', 'MAD', 'CAD', 'TRY', 'AED'].map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Mode de retrait par défaut</label>
              <select
                value={form.payoutMethod}
                onChange={(e) => setForm({ ...form, payoutMethod: e.target.value })}
                className="w-full px-3 py-2 border rounded-xl bg-white text-xs"
              >
                <option value="MOBILE_MONEY">Mobile Money</option>
                <option value="BANK_TRANSFER">Virement bancaire international</option>
                <option value="WISE">Wise</option>
                <option value="PAYONEER">Payoneer</option>
              </select>
            </div>
          </div>
          {vendorData?.originCountry && vendorData.originCountry !== 'Cameroun' && (
            <p className="text-[11px] text-blue-800">
              ℹ️ Vendeur international ({vendorData.originCountry}) : fournissez passeport/CNI, selfie, registre de commerce et justificatif de domicile dans le bloc KYC ci-dessus pour débloquer vos retraits.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-orange-500 text-white py-3 rounded-xl font-bold hover:bg-orange-600 disabled:opacity-50 flex items-center justify-center gap-2 shadow transition-colors text-sm"
        >
          <Save size={18} /> {loading ? 'Enregistrement en cours...' : 'Enregistrer les paramètres'}
        </button>
      </form>

      {/* 4. RÉSEAUX SOCIAUX */}
      <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4 shadow-sm">
        <h3 className="font-bold text-gray-800 flex items-center gap-2 text-base">
          <Globe size={18} className="text-orange-500" /> Réseaux sociaux & Liens
        </h3>
        <p className="text-xs text-gray-500">Ajoutez vos liens officiels pour rassurer vos acheteurs et développer votre communauté.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { key: 'facebook', label: 'Facebook', icon: <Facebook size={16} className="text-blue-600" />, placeholder: 'https://facebook.com/...' },
            { key: 'instagram', label: 'Instagram', icon: <Instagram size={16} className="text-pink-500" />, placeholder: 'https://instagram.com/...' },
            { key: 'twitter', label: 'X (Twitter)', icon: <Twitter size={16} className="text-gray-800" />, placeholder: 'https://x.com/...' },
            { key: 'tiktok', label: 'TikTok', icon: <span className="text-sm">🎵</span>, placeholder: 'https://tiktok.com/@...' },
            { key: 'youtube', label: 'YouTube', icon: <Youtube size={16} className="text-red-600" />, placeholder: 'https://youtube.com/...' },
            { key: 'linkedin', label: 'LinkedIn', icon: <Linkedin size={16} className="text-blue-700" />, placeholder: 'https://linkedin.com/in/...' },
            { key: 'website', label: 'Site web', icon: <Globe size={16} className="text-gray-600" />, placeholder: 'https://monsite.com' },
          ].map(s => (
            <div key={s.key} className="flex items-center gap-2">
              <span className="flex-shrink-0 w-8 h-8 flex items-center justify-center bg-gray-50 rounded-lg border">{s.icon}</span>
              <input
                type="url"
                placeholder={s.placeholder}
                value={form.socialLinks[s.key] || ''}
                onChange={(e) => setForm(prev => ({ ...prev, socialLinks: { ...prev.socialLinks, [s.key]: e.target.value } }))}
                className="flex-1 px-3 py-2 border rounded-lg text-xs focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
              />
            </div>
          ))}
        </div>
        <button
          onClick={async () => {
            setLoading(true); setError(''); setSuccess('');
            try {
              await axios.put(`${API_URL}/api/vendors/me`, { socialLinks: form.socialLinks }, {
                headers: { Authorization: `Bearer ${user.token}` }
              });
              setSuccess('Réseaux sociaux mis à jour !');
              if (fetchVendorProfile) fetchVendorProfile();
              setTimeout(() => setSuccess(''), 3000);
            } catch (err) { setError(err.response?.data?.message || 'Erreur'); }
            finally { setLoading(false); }
          }}
          disabled={loading}
          className="w-full bg-gray-800 text-white py-2.5 rounded-xl font-semibold hover:bg-gray-900 disabled:opacity-50 flex items-center justify-center gap-2 text-xs transition-colors"
        >
          <Save size={16} /> Enregistrer les réseaux sociaux
        </button>
      </div>

      {/* 5. MODES DE PAIEMENT */}
      <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4 shadow-sm">
        <h3 className="font-bold text-gray-800 flex items-center gap-2 text-base">
          <CreditCard size={18} className="text-orange-500" /> Modes de paiement acceptés
        </h3>
        <p className="text-xs text-gray-500">Sélectionnez les modes de paiement que vos clients peuvent utiliser.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { id: 'momo_mtn', label: 'MTN Mobile Money', icon: <Smartphone size={18} className="text-yellow-500" />, desc: 'Paiement direct via MTN MoMo' },
            { id: 'momo_orange', label: 'Orange Money', icon: <Smartphone size={18} className="text-orange-500" />, desc: 'Paiement direct via Orange Money' },
            { id: 'cod', label: 'Paiement à la livraison', icon: <Truck size={18} className="text-green-600" />, desc: 'Pour produits physiques uniquement' },
            { id: 'bank_transfer', label: 'Virement bancaire', icon: <Banknote size={18} className="text-blue-600" />, desc: 'Transfert bancaire manuel' },
          ].map(pm => (
            <label key={pm.id}
              className={`flex items-center gap-3 p-3 border-2 rounded-xl cursor-pointer transition-all ${
                (form.acceptedPayments || []).includes(pm.id)
                  ? 'border-orange-400 bg-orange-50'
                  : 'border-gray-200 hover:border-orange-200'
              }`}
            >
              <input type="checkbox" className="sr-only"
                checked={(form.acceptedPayments || []).includes(pm.id)}
                onChange={() => togglePayment(pm.id)}
              />
              <span className="flex-shrink-0">{pm.icon}</span>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-xs text-gray-900">{pm.label}</p>
                <p className="text-[11px] text-gray-500 truncate">{pm.desc}</p>
              </div>
              <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                (form.acceptedPayments || []).includes(pm.id) ? 'border-orange-500 bg-orange-500' : 'border-gray-300'
              }`}>
                {(form.acceptedPayments || []).includes(pm.id) && <span className="text-white text-xs">✓</span>}
              </div>
            </label>
          ))}
        </div>
        <button
          onClick={async () => {
            setLoading(true); setError(''); setSuccess('');
            try {
              await axios.put(`${API_URL}/api/vendors/me`, { acceptedPayments: form.acceptedPayments }, {
                headers: { Authorization: `Bearer ${user.token}` }
              });
              setSuccess('Modes de paiement mis à jour !');
              if (fetchVendorProfile) fetchVendorProfile();
              setTimeout(() => setSuccess(''), 3000);
            } catch (err) { setError(err.response?.data?.message || 'Erreur'); }
            finally { setLoading(false); }
          }}
          disabled={loading}
          className="w-full bg-gray-800 text-white py-2.5 rounded-xl font-semibold hover:bg-gray-900 disabled:opacity-50 flex items-center justify-center gap-2 text-xs transition-colors"
        >
          <Save size={16} /> Enregistrer les modes de paiement
        </button>
      </div>

      {/* 6. MODES ET TARIFS DE LIVRAISON PHYSIQUE (Configurables par vendeur) */}
      <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-gray-800 flex items-center gap-2 text-base">
              <Truck size={18} className="text-blue-600" /> Modes et tarifs de livraison physique
            </h3>
            <p className="text-xs text-gray-500">
              Configurez vos modes de livraison et leurs tarifs pour vos produits physiques. Si aucun mode par défaut n'est sélectionné, aucun frais ne s'affichera dans le panier et l'acheteur choisira lui-même au moment du paiement.
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1">
            Mode de livraison physique par défaut (optionnel)
          </label>
          <select
            value={form.physicalDeliveryConfig?.defaultDeliveryMethod || ''}
            onChange={(e) => setForm(prev => ({
              ...prev,
              physicalDeliveryConfig: {
                ...prev.physicalDeliveryConfig,
                defaultDeliveryMethod: e.target.value
              }
            }))}
            className="w-full px-3 py-2.5 border rounded-xl text-xs bg-white font-semibold"
          >
            <option value="">Aucun par défaut (le client choisira librement son mode au checkout)</option>
            {form.physicalDeliveryConfig?.modes?.STANDARD?.enabled && (
              <option value="STANDARD">
                Standard par défaut ({form.physicalDeliveryConfig.modes.STANDARD.price || 0} FCFA)
              </option>
            )}
            {form.physicalDeliveryConfig?.modes?.EXPRESS?.enabled && (
              <option value="EXPRESS">
                Express par défaut ({form.physicalDeliveryConfig.modes.EXPRESS.price || 0} FCFA)
              </option>
            )}
            {form.physicalDeliveryConfig?.modes?.PICKUP?.enabled && (
              <option value="PICKUP">
                Retrait en boutique par défaut ({form.physicalDeliveryConfig.modes.PICKUP.price || 0} FCFA)
              </option>
            )}
          </select>
        </div>

        <div className="space-y-3">
          {[
            { key: 'STANDARD', title: 'Livraison Standard', hint: 'À domicile / bureau' },
            { key: 'EXPRESS', title: 'Livraison Express', hint: 'Prioritaire le jour même' },
            { key: 'PICKUP', title: 'Retrait en boutique / Point relais', hint: 'Remise en main propre' }
          ].map(({ key, title, hint }) => {
            const modeCfg = form.physicalDeliveryConfig?.modes?.[key] || { enabled: true, price: 0, label: title, estimatedDays: '' };
            return (
              <div key={key} className={`p-4 rounded-xl border-2 transition ${modeCfg.enabled ? 'border-blue-200 bg-blue-50/30' : 'border-gray-200 bg-gray-50 opacity-75'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(modeCfg.enabled)}
                      onChange={(e) => {
                        const enabled = e.target.checked;
                        setForm(prev => ({
                          ...prev,
                          physicalDeliveryConfig: {
                            ...prev.physicalDeliveryConfig,
                            defaultDeliveryMethod: (!enabled && prev.physicalDeliveryConfig?.defaultDeliveryMethod === key)
                              ? ''
                              : prev.physicalDeliveryConfig?.defaultDeliveryMethod,
                            modes: {
                              ...prev.physicalDeliveryConfig?.modes,
                              [key]: { ...modeCfg, enabled }
                            }
                          }
                        }));
                      }}
                      className="rounded text-blue-600"
                    />
                    <span className="font-bold text-xs text-gray-900">{title}</span>
                    <span className="text-[11px] text-gray-500">({hint})</span>
                  </label>
                </div>

                {modeCfg.enabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block text-gray-600 font-semibold mb-1">Nom affiché</label>
                      <input
                        type="text"
                        value={modeCfg.label || ''}
                        onChange={(e) => setForm(prev => ({
                          ...prev,
                          physicalDeliveryConfig: {
                            ...prev.physicalDeliveryConfig,
                            modes: {
                              ...prev.physicalDeliveryConfig?.modes,
                              [key]: { ...modeCfg, label: e.target.value }
                            }
                          }
                        }))}
                        className="w-full px-3 py-1.5 border rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-gray-600 font-semibold mb-1">Tarif (FCFA)</label>
                      <input
                        type="number"
                        min="0"
                        value={modeCfg.price ?? 0}
                        onChange={(e) => setForm(prev => ({
                          ...prev,
                          physicalDeliveryConfig: {
                            ...prev.physicalDeliveryConfig,
                            modes: {
                              ...prev.physicalDeliveryConfig?.modes,
                              [key]: { ...modeCfg, price: Math.max(0, Number(e.target.value) || 0) }
                            }
                          }
                        }))}
                        className="w-full px-3 py-1.5 border rounded-lg bg-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-gray-600 font-semibold mb-1">Délai estimé</label>
                      <input
                        type="text"
                        value={modeCfg.estimatedDays || ''}
                        onChange={(e) => setForm(prev => ({
                          ...prev,
                          physicalDeliveryConfig: {
                            ...prev.physicalDeliveryConfig,
                            modes: {
                              ...prev.physicalDeliveryConfig?.modes,
                              [key]: { ...modeCfg, estimatedDays: e.target.value }
                            }
                          }
                        }))}
                        placeholder="Ex: 24h - 48h"
                        className="w-full px-3 py-1.5 border rounded-lg bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={async () => {
            setLoading(true); setError(''); setSuccess('');
            try {
              await axios.put(`${API_URL}/api/vendors/me`, {
                physicalDeliveryConfig: form.physicalDeliveryConfig
              }, {
                headers: { Authorization: `Bearer ${user.token}` }
              });
              setSuccess('Modes et tarifs de livraison enregistrés !');
              if (fetchVendorProfile) fetchVendorProfile();
              setTimeout(() => setSuccess(''), 3000);
            } catch (err) {
              setError(err.response?.data?.message || 'Erreur lors de la sauvegarde');
            } finally {
              setLoading(false);
            }
          }}
          disabled={loading}
          className="w-full bg-blue-600 text-white py-2.5 rounded-xl font-bold hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2 text-xs transition-colors"
        >
          <Save size={16} /> Enregistrer les modes de livraison physique
        </button>
      </div>
    </div>
  );
};

export default VendorSettings;
