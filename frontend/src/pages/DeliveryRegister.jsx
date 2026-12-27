import React, { useState, useEffect, useContext } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Truck, User, Phone, Mail, MapPin, ShieldCheck, Upload, CheckCircle,
  Lock, Bike, Building2, FileText, Camera, Loader, AlertCircle
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../config/api';
import AuthContext from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { INTERNATIONAL_COUNTRIES } from '../utils/intlFormat';

const DeliveryRegister = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const planPaymentRef = searchParams.get('paymentRef') || '';
  const toast = useToast();
  const { login } = useContext(AuthContext);

  const [loading, setLoading] = useState(false);
  const [uploadingField, setUploadingField] = useState('');
  const [shops, setShops] = useState([]);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    avatar: '',
    phone: '',
    email: '',
    password: '',
    confirmPassword: '',
    birthDate: '',
    country: 'Cameroun',
    city: 'Douala',
    quarter: '',
    address: '',
    driverCategory: 'INDEPENDENT',
    ownerVendor: '',
    companyOrShopName: '',
    vehicleType: 'MOTO',
    vehiclePlateNumber: '',
    coverageZones: 'Akwa, Bonapriso, Bonamoussadi, Deido',
    experience: '',
    availabilitySchedule: 'Lundi - Samedi, 08h00 - 20h00',
    idDocumentNumber: '',
    idDocumentUrl: '',
    driverLicenseUrl: '',
    vehicleDocsUrl: '',
    vehiclePhotoUrl: '',
    otherDocsUrls: [],
    payoutChannel: 'MTN_MOMO',
    payoutNumber: '',
    payoutName: ''
  });

  useEffect(() => {
    axios.get(`${API_URL}/api/local-cod/drivers/registration-meta`)
      .then((res) => setShops(res.data?.shops || []))
      .catch(() => {});
  }, []);

  const uploadDoc = async (field, file, isArray = false) => {
    if (!file) return;
    try {
      setUploadingField(field);
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await axios.post(`${API_URL}/api/local-cod/drivers/upload-doc`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (data?.url) {
        if (isArray) {
          setForm((p) => ({ ...p, [field]: [...(p[field] || []), data.url] }));
        } else {
          setForm((p) => ({ ...p, [field]: data.url }));
        }
        toast.success('Document téléversé avec succès');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors du téléversement');
    } finally {
      setUploadingField('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      setError('Les mots de passe ne correspondent pas');
      return;
    }
    if (form.password.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères');
      return;
    }
    if (form.driverCategory === 'VENDOR_ATTACHED' && !form.ownerVendor && !form.companyOrShopName.trim()) {
      setError('Précisez la boutique ou l\'entreprise à laquelle vous êtes rattaché');
      return;
    }

    try {
      setLoading(true);
      const payload = {
        fullName: form.fullName,
        avatar: form.avatar,
        phone: form.phone,
        email: form.email,
        password: form.password,
        birthDate: form.birthDate,
        country: form.country,
        city: form.city,
        quarter: form.quarter,
        address: form.address,
        driverCategory: form.driverCategory,
        ownerVendor: form.driverCategory === 'VENDOR_ATTACHED' && form.ownerVendor ? form.ownerVendor : null,
        companyOrShopName: form.companyOrShopName,
        vehicleType: form.vehicleType,
        vehiclePlateNumber: form.vehiclePlateNumber,
        coverageZones: form.coverageZones.split(',').map((z) => z.trim()).filter(Boolean),
        experience: form.experience,
        availabilitySchedule: form.availabilitySchedule,
        idDocumentNumber: form.idDocumentNumber,
        idDocumentUrl: form.idDocumentUrl,
        driverLicenseUrl: form.driverLicenseUrl,
        vehicleDocsUrl: form.vehicleDocsUrl,
        vehiclePhotoUrl: form.vehiclePhotoUrl,
        otherDocsUrls: form.otherDocsUrls,
        payoutAccount: {
          channel: form.payoutChannel,
          accountNumber: form.payoutNumber || form.phone,
          accountName: form.payoutName || form.fullName
        },
        planPaymentRef: planPaymentRef || undefined
      };

      const { data } = await axios.post(`${API_URL}/api/local-cod/drivers/register`, payload);
      login(data);
      setCreated(true);
      toast.success('Inscription livreur enregistrée ! En attente de validation.');
    } catch (err) {
      const msg = err.response?.data?.message || 'Erreur lors de la création du compte livreur';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  if (created) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center px-4 py-12 bg-slate-50">
        <div className="max-w-md w-full bg-white rounded-3xl shadow-sm border p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
            <CheckCircle size={36} />
          </div>
          <h1 className="text-xl font-black text-slate-900">Dossier livreur soumis !</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Votre compte livreur est actuellement en statut <strong>« En attente de validation »</strong>.
            Conformément aux règles de sécurité du marketplace, vous ne recevrez aucune mission avant la vérification de vos pièces par l'administrateur.
          </p>
          <button
            type="button"
            onClick={() => navigate('/delivery/dashboard')}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-sm"
          >
            Accéder à mon espace livreur
          </button>
        </div>
      </div>
    );
  }

  const DocUploadBox = ({ label, field, value, required = false }) => (
    <label className="border-2 border-dashed border-slate-200 hover:border-emerald-400 rounded-xl p-3 flex flex-col items-center justify-center text-center cursor-pointer transition bg-slate-50/70">
      {uploadingField === field ? (
        <Loader size={18} className="animate-spin text-emerald-600 mb-1" />
      ) : value ? (
        <CheckCircle size={18} className="text-emerald-600 mb-1" />
      ) : (
        <Upload size={18} className="text-slate-400 mb-1" />
      )}
      <span className="text-[11px] font-bold text-slate-700">{label} {required && '*'}</span>
      <span className="text-[10px] text-slate-400 mt-0.5 truncate max-w-full">
        {uploadingField === field ? 'Téléversement...' : (value ? '✓ Document joint (cliquer pour remplacer)' : 'JPG, PNG ou PDF')}
      </span>
      <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadDoc(field, e.target.files?.[0])} />
    </label>
  );

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="bg-gradient-to-r from-emerald-800 to-teal-700 text-white rounded-3xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2.5 rounded-2xl bg-white/15">
              <Truck size={26} />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black">Devenir Livreur Partenaire ou Boutique</h1>
              <p className="text-xs sm:text-sm text-emerald-100">
                Livrez des commandes locales, encaissez les paiements à la livraison (COD) et gérez vos revenus en temps réel.
              </p>
            </div>
          </div>
          <div className="mt-3 bg-white/10 border border-white/20 rounded-xl px-4 py-2 text-xs flex items-center gap-2">
            <ShieldCheck size={16} className="flex-shrink-0 text-amber-300" />
            <span>Toute inscription est soumise à validation administrative (KYC &amp; documents véhicule) avant réception des missions.</span>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-4 text-xs font-bold flex items-center gap-2">
            <AlertCircle size={16} /> {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* 1. Informations personnelles */}
          <div className="bg-white rounded-2xl border p-6 space-y-4">
            <h2 className="font-black text-slate-900 text-sm flex items-center gap-2">
              <User size={16} className="text-emerald-600" /> 1. Informations personnelles
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nom complet *</label>
                <input required type="text" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Ex: Jean Marc Nguema" className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Numéro de téléphone *</label>
                <input required type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+237 6XX XX XX XX" className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Adresse e-mail *</label>
                <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="livreur@exemple.cm" className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Date de naissance</label>
                <input type="date" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Pays *</label>
                <select value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className="w-full px-3 py-2 border rounded-xl bg-white">
                  {INTERNATIONAL_COUNTRIES.map((c) => <option key={c.code} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Ville *</label>
                <input required type="text" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Douala" className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Quartier *</label>
                <input required type="text" value={form.quarter} onChange={(e) => setForm({ ...form, quarter: e.target.value })} placeholder="Akwa, Bastos..." className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold text-slate-700 block mb-1">Adresse complète</label>
                <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Rue, repère de domicile..." className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Mot de passe *</label>
                <input required type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Minimum 6 caractères" className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Confirmer mot de passe *</label>
                <input required type="password" value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} placeholder="Répéter le mot de passe" className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <div>
                <DocUploadBox label="Photo de profil" field="avatar" value={form.avatar} />
              </div>
            </div>
          </div>

          {/* 2. Informations professionnelles */}
          <div className="bg-white rounded-2xl border p-6 space-y-4">
            <h2 className="font-black text-slate-900 text-sm flex items-center gap-2">
              <Bike size={16} className="text-indigo-600" /> 2. Informations professionnelles &amp; Véhicule
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Catégorie de livreur *</label>
                <select value={form.driverCategory} onChange={(e) => setForm({ ...form, driverCategory: e.target.value })} className="w-full px-3 py-2 border rounded-xl bg-white font-semibold">
                  <option value="INDEPENDENT">Livreur indépendant (Marketplace)</option>
                  <option value="VENDOR_ATTACHED">Livreur rattaché à une boutique / vendeur</option>
                </select>
              </div>
              {form.driverCategory === 'VENDOR_ATTACHED' && (
                <>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Boutique partenaire</label>
                    <select value={form.ownerVendor} onChange={(e) => setForm({ ...form, ownerVendor: e.target.value })} className="w-full px-3 py-2 border rounded-xl bg-white">
                      <option value="">— Sélectionner une boutique —</option>
                      {shops.map((s) => <option key={s._id} value={s._id}>{s.shopName} ({s.city || 'Cameroun'})</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Ou nom entreprise / boutique</label>
                    <input type="text" value={form.companyOrShopName} onChange={(e) => setForm({ ...form, companyOrShopName: e.target.value })} placeholder="Nom boutique / société" className="w-full px-3 py-2 border rounded-xl" />
                  </div>
                </>
              )}
              <div>
                <label className="font-bold text-slate-700 block mb-1">Moyen de transport *</label>
                <select value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value })} className="w-full px-3 py-2 border rounded-xl bg-white">
                  <option value="MOTO">Moto</option>
                  <option value="VOITURE">Voiture</option>
                  <option value="VELO">Vélo</option>
                  <option value="CAMIONNETTE">Camionnette</option>
                  <option value="AUTRE">Autre</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Numéro d'immatriculation</label>
                <input type="text" value={form.vehiclePlateNumber} onChange={(e) => setForm({ ...form, vehiclePlateNumber: e.target.value })} placeholder="Ex: LT 458 AB" className="w-full px-3 py-2 border rounded-xl uppercase" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Disponibilités</label>
                <input type="text" value={form.availabilitySchedule} onChange={(e) => setForm({ ...form, availabilitySchedule: e.target.value })} placeholder="Lun-Sam 08h-20h" className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold text-slate-700 block mb-1">Zones / quartiers desservis (séparés par virgule)</label>
                <input type="text" value={form.coverageZones} onChange={(e) => setForm({ ...form, coverageZones: e.target.value })} placeholder="Akwa, Bonanjo, Deido, Makepe..." className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Expérience professionnelle</label>
                <input type="text" value={form.experience} onChange={(e) => setForm({ ...form, experience: e.target.value })} placeholder="Ex: 2 ans en livraison urbaine" className="w-full px-3 py-2 border rounded-xl" />
              </div>
            </div>
          </div>

          {/* 3. Documents de vérification & Paiement */}
          <div className="bg-white rounded-2xl border p-6 space-y-4">
            <h2 className="font-black text-slate-900 text-sm flex items-center gap-2">
              <FileText size={16} className="text-amber-600" /> 3. Documents de vérification &amp; Coordonnées de paiement
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Numéro pièce d'identité (CNI / Passeport) *</label>
                <input required type="text" value={form.idDocumentNumber} onChange={(e) => setForm({ ...form, idDocumentNumber: e.target.value })} placeholder="Numéro CNI ou Passeport" className="w-full px-3 py-2 border rounded-xl" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Compte de rémunération</label>
                <select value={form.payoutChannel} onChange={(e) => setForm({ ...form, payoutChannel: e.target.value })} className="w-full px-3 py-2 border rounded-xl bg-white">
                  <option value="MTN_MOMO">MTN Mobile Money</option>
                  <option value="ORANGE_MONEY">Orange Money</option>
                  <option value="BANK">Virement Bancaire</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Numéro MoMo / Compte versement</label>
                <input type="text" value={form.payoutNumber} onChange={(e) => setForm({ ...form, payoutNumber: e.target.value })} placeholder={form.phone || '6XXXXXXXX'} className="w-full px-3 py-2 border rounded-xl" />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <DocUploadBox label="Pièce d'identité (CNI)" field="idDocumentUrl" value={form.idDocumentUrl} required />
              <DocUploadBox label="Permis de conduire" field="driverLicenseUrl" value={form.driverLicenseUrl} />
              <DocUploadBox label="Documents véhicule / Carte grise" field="vehicleDocsUrl" value={form.vehicleDocsUrl} />
              <DocUploadBox label="Photo du véhicule" field="vehiclePhotoUrl" value={form.vehiclePhotoUrl} />
            </div>

            <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex items-center gap-2 px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold text-slate-700 cursor-pointer">
                <Camera size={14} /> Ajouter autre justificatif ({form.otherDocsUrls.length})
                <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadDoc('otherDocsUrls', e.target.files?.[0], true)} />
              </label>
              <span className="text-slate-400">Déjà inscrit ? <Link to="/login" className="text-emerald-700 font-bold underline">Se connecter</Link></span>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || Boolean(uploadingField)}
            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white rounded-2xl font-black text-sm shadow-sm transition flex items-center justify-center gap-2"
          >
            {loading ? <Loader size={18} className="animate-spin" /> : <CheckCircle size={18} />}
            {loading ? 'Création du dossier en cours...' : 'Soumettre mon inscription livreur'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default DeliveryRegister;
