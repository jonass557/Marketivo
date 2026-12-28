import React, { useState, useEffect, useContext } from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard, Inbox, FileText, Package, Warehouse, Globe, FileCheck2,
  Truck, Users, MessageSquare, Wallet, ShieldAlert, Star, BarChart3, Settings,
  Bell, Menu, X, RefreshCw, ShieldCheck, AlertTriangle, LogOut, Check, Upload
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import {
  useUploadHelper,
  OverviewSection,
  RequestsSection,
  QuotesSection,
  ParcelsSection,
  WarehousesSection,
  InternationalShipmentsSection
} from './ForwarderSections1To7';
import {
  CustomsSection,
  DeliveriesSection,
  DriversSection,
  MessagingSection,
  FinancesSection,
  DisputesSection,
  ReviewsSection,
  ReportsSection,
  SettingsSection
} from './ForwarderSections8To17';

const SIDEBAR_ITEMS = [
  { id: 'overview', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'requests', label: "Demandes d'expédition", icon: Inbox, badgeKey: 'requests' },
  { id: 'quotes', label: 'Devis', icon: FileText, badgeKey: 'quotes' },
  { id: 'parcels', label: 'Gestion des colis', icon: Package },
  { id: 'warehouses', label: 'Entrepôts', icon: Warehouse },
  { id: 'shipments', label: 'Expéditions internationales', icon: Globe },
  { id: 'customs', label: 'Formalités douanières', icon: FileCheck2, badgeKey: 'customs' },
  { id: 'deliveries', label: 'Livraisons', icon: Truck, badgeKey: 'deliveries' },
  { id: 'drivers', label: 'Gestion des livreurs', icon: Users },
  { id: 'messaging', label: 'Messagerie', icon: MessageSquare, badgeKey: 'messaging' },
  { id: 'finances', label: 'Finances et paiements', icon: Wallet },
  { id: 'disputes', label: 'Litiges et réclamations', icon: ShieldAlert, badgeKey: 'disputes' },
  { id: 'reviews', label: 'Avis et évaluations', icon: Star },
  { id: 'reports', label: 'Rapports et statistiques', icon: BarChart3 },
  { id: 'settings', label: 'Paramètres', icon: Settings }
];

const ForwarderDashboard = () => {
  const { user, logout } = useContext(AuthContext);
  const { formatPrice } = useSettings();
  const toast = useToast();
  const token = user?.token;
  const { uploading, uploadFile } = useUploadHelper(token, toast);

  const [activeTab, setActiveTab] = useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [needsRegistration, setNeedsRegistration] = useState(false);

  // Données centralisées du hub transitaire
  const [overview, setOverview] = useState(null);
  const [profile, setProfile] = useState(null);
  const [shipments, setShipments] = useState([]);
  const [requests, setRequests] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [parcels, setParcels] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [finances, setFinances] = useState(null);
  const [reports, setReports] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [preselectedQuoteShipment, setPreselectedQuoteShipment] = useState(null);

  // Formulaire onboarding KYC initial (si profil inexistant)
  const [regForm, setRegForm] = useState({
    companyName: '',
    email: user?.email || '',
    phone: user?.phone || '',
    whatsapp: '',
    headquarters: 'Douala, Cameroun',
    description: '',
    businessRegistrationNumber: '',
    transportLicenseDoc: '',
    managerIdDoc: '',
    warehouseCity: 'Guangzhou',
    warehouseCountry: 'Chine',
    warehouseAddress: '',
    originCountry: 'CN',
    destinationCountry: 'CM',
    pricePerKgXaf: 7500
  });
  const [registering, setRegistering] = useState(false);

  const authCfg = { headers: { Authorization: `Bearer ${token}` } };

  const loadAll = async () => {
    if (!token) return;
    try {
      setLoading(true);
      const ovRes = await axios.get(`${API_URL}/api/forwarder-hub/overview`, authCfg);
      setOverview(ovRes.data);
      setProfile(ovRes.data.profile);
      setNeedsRegistration(false);

      const [shipRes, reqRes, qRes, pRes, dRes, fRes, rRes, nRes] = await Promise.all([
        axios.get(`${API_URL}/api/shipments/my`, authCfg).catch(() => ({ data: [] })),
        axios.get(`${API_URL}/api/forwarder-hub/requests`, authCfg).catch(() => ({ data: [] })),
        axios.get(`${API_URL}/api/forwarder-hub/quotes`, authCfg).catch(() => ({ data: [] })),
        axios.get(`${API_URL}/api/forwarder-hub/parcels`, authCfg).catch(() => ({ data: [] })),
        axios.get(`${API_URL}/api/forwarder-hub/drivers`, authCfg).catch(() => ({ data: [] })),
        axios.get(`${API_URL}/api/forwarder-hub/finances`, authCfg).catch(() => ({ data: null })),
        axios.get(`${API_URL}/api/forwarder-hub/reports`, authCfg).catch(() => ({ data: null })),
        axios.get(`${API_URL}/api/notifications/my`, authCfg).catch(() => ({ data: [] }))
      ]);

      setShipments(shipRes.data || []);
      setRequests(reqRes.data || []);
      setQuotes(qRes.data || []);
      setParcels(pRes.data || []);
      setDrivers(dRes.data || []);
      setFinances(fRes.data);
      setReports(rRes.data);
      setNotifications(nRes.data?.notifications || ovRes.data.notifications || []);
    } catch (err) {
      if (err.response?.status === 404) {
        setNeedsRegistration(true);
      } else {
        toast.error(err.response?.data?.message || 'Erreur chargement espace transitaire');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [token]);

  // Handlers Section 3 : Demandes d'expédition
  const handleRespondRequest = async (shipmentId, action, payload = {}) => {
    try {
      await axios.put(`${API_URL}/api/forwarder-hub/requests/${shipmentId}/respond`, { action, ...payload }, authCfg);
      toast.success(
        action === 'ACCEPT' ? 'Demande acceptée' :
        action === 'REJECT' ? 'Demande refusée' :
        'Demande d\'informations envoyée à l\'acheteur'
      );
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action impossible');
    }
  };

  // Handlers Section 4 : Devis
  const handleSaveQuote = async (payload) => {
    try {
      await axios.post(`${API_URL}/api/forwarder-hub/quotes`, payload, authCfg);
      toast.success(payload.sendNow ? 'Devis créé et envoyé à l\'acheteur !' : 'Devis sauvegardé en brouillon');
      setPreselectedQuoteShipment(null);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur création devis');
    }
  };

  const handleUpdateQuote = async (quoteId, payload) => {
    try {
      await axios.put(`${API_URL}/api/forwarder-hub/quotes/${quoteId}`, payload, authCfg);
      toast.success('Devis mis à jour');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour devis');
    }
  };

  const handleDeleteQuote = async (quoteId) => {
    try {
      await axios.delete(`${API_URL}/api/forwarder-hub/quotes/${quoteId}`, authCfg);
      toast.success('Devis supprimé');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible de supprimer ce devis');
    }
  };

  // Handlers Section 5 : Colis
  const handleCreateParcel = async (payload) => {
    try {
      await axios.post(`${API_URL}/api/forwarder-hub/parcels`, payload, authCfg);
      toast.success('Colis enregistré avec QR code unique');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur enregistrement colis');
    }
  };

  const handleUpdateParcel = async (parcelId, payload) => {
    try {
      await axios.put(`${API_URL}/api/forwarder-hub/parcels/${parcelId}`, payload, authCfg);
      toast.success('Colis mis à jour');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour colis');
    }
  };

  const handleConsolidateParcels = async (parcelIds, note) => {
    try {
      await axios.post(`${API_URL}/api/forwarder-hub/parcels/consolidate`, { parcelIds, note }, authCfg);
      toast.success('Colis regroupés avec succès');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible de regrouper ces colis');
    }
  };

  // Handlers Section 6 : Entrepôts
  const handleSaveWarehouse = async (index, warehouse) => {
    try {
      await axios.post(`${API_URL}/api/forwarder-hub/warehouses`, { warehouse, index }, authCfg);
      toast.success(index !== undefined && index !== null ? 'Entrepôt mis à jour' : 'Entrepôt ajouté');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur entrepôt');
    }
  };

  const handleDeleteWarehouse = async (index) => {
    try {
      await axios.delete(`${API_URL}/api/forwarder-hub/warehouses/${index}`, authCfg);
      toast.success('Entrepôt supprimé');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur suppression entrepôt');
    }
  };

  // Handlers Section 7 : Expéditions internationales
  const handleSaveTransport = async (payload) => {
    try {
      await axios.put(`${API_URL}/api/forwarder-hub/transport`, payload, authCfg);
      toast.success('Expédition internationale configurée');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur configuration transport');
    }
  };

  const handleUpdateShipmentStatus = async (shipmentId, payload) => {
    try {
      await axios.put(`${API_URL}/api/shipments/${shipmentId}/status`, payload, authCfg);
      toast.success('Statut d\'expédition mis à jour & historisé');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour statut');
    }
  };

  const handleSyncTracking = async (shipmentId) => {
    try {
      const { data } = await axios.post(`${API_URL}/api/forwarder-hub/transport/${shipmentId}/sync`, {}, authCfg);
      toast.success(data.message || 'Suivi transporteur synchronisé');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur synchronisation suivi');
    }
  };

  // Notifications
  const markNotifRead = async (notifId) => {
    try {
      await axios.put(`${API_URL}/api/notifications/my/${notifId}/read`, {}, authCfg);
      setNotifications((prev) => prev.map((n) => (n._id === notifId ? { ...n, read: true, isRead: true } : n)));
    } catch { /* ignore */ }
  };

  const markAllNotifsRead = async () => {
    try {
      await axios.put(`${API_URL}/api/notifications/my/read-all`, {}, authCfg);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true, isRead: true })));
    } catch { /* ignore */ }
  };

  // Onboarding
  const handleRegisterForwarder = async (e) => {
    e.preventDefault();
    try {
      setRegistering(true);
      await axios.post(`${API_URL}/api/forwarders/register`, {
        companyName: regForm.companyName,
        email: regForm.email,
        phone: regForm.phone,
        whatsapp: regForm.whatsapp,
        headquarters: regForm.headquarters,
        description: regForm.description,
        businessRegistrationNumber: regForm.businessRegistrationNumber,
        transportLicenseDoc: regForm.transportLicenseDoc,
        managerIdDoc: regForm.managerIdDoc,
        servedCountries: [regForm.originCountry, regForm.destinationCountry],
        warehouses: [{
          name: `Entrepôt ${regForm.warehouseCity}`,
          city: regForm.warehouseCity,
          country: regForm.warehouseCountry,
          address: regForm.warehouseAddress || `${regForm.warehouseCity}, ${regForm.warehouseCountry}`,
          contactPhone: regForm.phone || '+237000000000'
        }],
        routes: [{
          originCountry: regForm.originCountry,
          destinationCountry: regForm.destinationCountry,
          destinationCity: 'Douala',
          mode: 'AIR_FREIGHT',
          pricePerKg: Number(regForm.pricePerKgXaf) || 7500,
          pricePerCbm: 350000,
          minBillingAmount: 15000,
          estimatedDaysMin: 7,
          estimatedDaysMax: 12
        }]
      }, authCfg);
      toast.success('Profil transitaire soumis pour validation administrateur');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur inscription transitaire');
    } finally {
      setRegistering(false);
    }
  };

  if (loading && !overview && !needsRegistration) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-600 font-bold text-sm">
          <RefreshCw className="animate-spin text-indigo-600" size={20} /> Chargement du Workspace Transitaire...
        </div>
      </div>
    );
  }

  if (needsRegistration) {
    return (
      <div className="min-h-screen bg-slate-50 py-10 px-4">
        <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-3xl p-8 space-y-6 shadow-sm">
          <div>
            <span className="px-3 py-1 bg-indigo-50 text-indigo-700 rounded-full text-xs font-extrabold">Onboarding KYC Transitaire</span>
            <h1 className="text-2xl font-black text-slate-900 mt-2">Créer votre profil Transitaire International</h1>
            <p className="text-xs text-slate-500 mt-1">
              Renseignez vos documents légaux (RCCM, agrément douanier, pièce du gérant) et votre premier entrepôt. Votre compte sera vérifié par l&apos;administrateur avant réception des commandes.
            </p>
          </div>
          <form onSubmit={handleRegisterForwarder} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input type="text" required placeholder="Nom de l'agence / entreprise *" value={regForm.companyName} onChange={(e) => setRegForm((p) => ({ ...p, companyName: e.target.value }))} className="px-3 py-2.5 border rounded-xl" />
              <input type="text" required placeholder="N° Registre de Commerce (RCCM) *" value={regForm.businessRegistrationNumber} onChange={(e) => setRegForm((p) => ({ ...p, businessRegistrationNumber: e.target.value }))} className="px-3 py-2.5 border rounded-xl" />
              <input type="email" required placeholder="Email professionnel *" value={regForm.email} onChange={(e) => setRegForm((p) => ({ ...p, email: e.target.value }))} className="px-3 py-2.5 border rounded-xl" />
              <input type="text" required placeholder="Téléphone *" value={regForm.phone} onChange={(e) => setRegForm((p) => ({ ...p, phone: e.target.value }))} className="px-3 py-2.5 border rounded-xl" />
              <input type="text" placeholder="Pays/Ville entrepôt principal (ex: Guangzhou)" value={regForm.warehouseCity} onChange={(e) => setRegForm((p) => ({ ...p, warehouseCity: e.target.value }))} className="px-3 py-2.5 border rounded-xl" />
              <input type="text" placeholder="Adresse complète entrepôt" value={regForm.warehouseAddress} onChange={(e) => setRegForm((p) => ({ ...p, warehouseAddress: e.target.value }))} className="px-3 py-2.5 border rounded-xl" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="p-3 border border-dashed rounded-xl cursor-pointer font-bold text-indigo-700 text-center">
                <Upload size={14} className="inline mr-1" />
                {regForm.transportLicenseDoc ? '✓ Agrément / Licence joint' : 'Joindre licence transport / douane'}
                <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setRegForm((p) => ({ ...p, transportLicenseDoc: u })))} />
              </label>
              <label className="p-3 border border-dashed rounded-xl cursor-pointer font-bold text-indigo-700 text-center">
                <Upload size={14} className="inline mr-1" />
                {regForm.managerIdDoc ? '✓ Pièce gérant jointe' : 'Joindre CNI / Passeport gérant'}
                <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setRegForm((p) => ({ ...p, managerIdDoc: u })))} />
              </label>
            </div>
            <textarea rows={2} placeholder="Présentation de votre agence de transit..." value={regForm.description} onChange={(e) => setRegForm((p) => ({ ...p, description: e.target.value }))} className="w-full px-3 py-2.5 border rounded-xl" />
            <button type="submit" disabled={registering || uploading} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-extrabold">
              {registering ? 'Soumission en cours...' : 'Soumettre mon dossier KYC transitaire'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const unreadNotifsCount = notifications.filter((n) => !(n.read ?? n.isRead)).length;
  const unreadCounts = overview?.unreadCounts || {};
  const isApproved = profile?.status === 'APPROVED';

  const currentTabMeta = SIDEBAR_ITEMS.find((i) => i.id === activeTab) || SIDEBAR_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Sidebar Desktop + Drawer Mobile (Section 19 exact 15 rubriques) */}
      <aside className={`fixed inset-y-0 left-0 z-40 w-72 bg-slate-900 text-white flex flex-col transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center font-black shrink-0 overflow-hidden">
              {profile?.logo ? <img src={profile.logo} alt={profile.companyName} className="w-full h-full object-cover" /> : (profile?.companyName?.[0] || 'T')}
            </div>
            <div className="min-w-0">
              <p className="font-extrabold text-sm truncate flex items-center gap-1">
                {profile?.companyName || 'Transitaire'}
                {profile?.isVerified && <ShieldCheck size={14} className="text-sky-400 shrink-0" />}
              </p>
              <p className="text-[11px] text-slate-400 truncate">Espace Logistique Intl.</p>
            </div>
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden text-slate-400 hover:text-white"><X size={20} /></button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const badge = item.badgeKey ? (unreadCounts[item.badgeKey] || 0) : 0;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => { setActiveTab(item.id); setMobileMenuOpen(false); }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
                  active ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon size={16} className="shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {badge > 0 && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${active ? 'bg-white text-indigo-700' : 'bg-amber-500 text-slate-950'}`}>
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2 text-xs">
          <Link to="/" className="block w-full text-center py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold">
            Retour au Marketplace
          </Link>
          <button onClick={logout} className="w-full py-2 rounded-xl text-red-400 hover:bg-red-950/50 font-bold flex items-center justify-center gap-1.5">
            <LogOut size={14} /> Déconnexion
          </button>
        </div>
      </aside>

      {/* Overlay mobile */}
      {mobileMenuOpen && (
        <div onClick={() => setMobileMenuOpen(false)} className="fixed inset-0 bg-black/50 z-30 lg:hidden" />
      )}

      {/* Contenu principal */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setMobileMenuOpen(true)} className="lg:hidden p-2 rounded-xl bg-slate-100 text-slate-700">
              <Menu size={18} />
            </button>
            <div className="min-w-0">
              <h1 className="font-black text-base sm:text-lg text-slate-900 truncate">{currentTabMeta.label}</h1>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                Statut compte : <strong className={isApproved ? 'text-emerald-600' : 'text-amber-600'}>{profile?.status || 'PENDING'}</strong>
                {' • '}Note : <strong>{(profile?.rating || 5).toFixed(1)}★</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 relative">
            <button onClick={loadAll} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600" title="Actualiser">
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <button onClick={() => setNotifDrawerOpen((p) => !p)} className="relative p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700" title="Notifications">
              <Bell size={16} />
              {unreadNotifsCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 bg-red-600 text-white text-[10px] font-black rounded-full">
                  {unreadNotifsCount}
                </span>
              )}
            </button>

            {notifDrawerOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-xl p-4 z-50 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-extrabold text-xs text-slate-900">Notifications ({unreadNotifsCount} non lues)</h4>
                  <button onClick={markAllNotifsRead} className="text-[11px] text-indigo-600 font-bold hover:underline flex items-center gap-1">
                    <Check size={12} /> Tout marquer lu
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto space-y-2">
                  {notifications.slice(0, 15).map((n) => (
                    <div
                      key={n._id}
                      onClick={() => markNotifRead(n._id)}
                      className={`p-2.5 rounded-xl border text-xs cursor-pointer ${(n.read ?? n.isRead) ? 'bg-white border-slate-100 text-slate-500' : 'bg-indigo-50/70 border-indigo-200 text-slate-900 font-semibold'}`}
                    >
                      <p>{n.title}</p>
                      <p className="text-[11px] opacity-80">{n.message}</p>
                    </div>
                  ))}
                  {notifications.length === 0 && <p className="text-xs text-slate-400 text-center py-4">Aucune notification.</p>}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="p-4 sm:p-6 space-y-6 flex-1">
          {!isApproved && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
              <div className="flex items-start gap-3">
                <AlertTriangle className="text-amber-600 shrink-0 mt-0.5" size={18} />
                <div>
                  <p className="font-extrabold">Compte &amp; KYC en attente de validation administrative ({profile?.status} • KYC : {profile?.kycStatus || 'PENDING'})</p>
                  <p className="mt-0.5">
                    Fournissez vos documents KYC (RCCM, licence de transport/douane, pièce d&apos;identité du gérant) dans vos Paramètres. Vous recevrez un e-mail dès que l&apos;administrateur activera votre compte pour recevoir les commandes.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold shrink-0"
              >
                Compléter mes documents KYC →
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewSection overview={overview} formatPrice={formatPrice} onGoTab={setActiveTab} />
          )}

          {activeTab === 'requests' && (
            <RequestsSection
              requests={requests}
              onRespond={handleRespondRequest}
              onOpenQuoteForShipment={(req) => { setPreselectedQuoteShipment(req); setActiveTab('quotes'); }}
              loading={loading}
            />
          )}

          {activeTab === 'quotes' && (
            <QuotesSection
              quotes={quotes}
              shipments={shipments}
              preselectedShipment={preselectedQuoteShipment}
              onSaveQuote={handleSaveQuote}
              onUpdateQuote={handleUpdateQuote}
              onDeleteQuote={handleDeleteQuote}
              formatPrice={formatPrice}
            />
          )}

          {activeTab === 'parcels' && (
            <ParcelsSection
              parcels={parcels}
              shipments={shipments}
              warehouses={profile?.warehouses || []}
              onCreateParcel={handleCreateParcel}
              onUpdateParcel={handleUpdateParcel}
              onConsolidate={handleConsolidateParcels}
              token={token}
              toast={toast}
            />
          )}

          {activeTab === 'warehouses' && (
            <WarehousesSection
              warehouses={profile?.warehouses || []}
              parcels={parcels}
              onSaveWarehouse={handleSaveWarehouse}
              onDeleteWarehouse={handleDeleteWarehouse}
            />
          )}

          {activeTab === 'shipments' && (
            <InternationalShipmentsSection
              shipments={shipments}
              onSaveTransport={handleSaveTransport}
              onUpdateStatus={handleUpdateShipmentStatus}
              onSyncTracking={handleSyncTracking}
              token={token}
              toast={toast}
            />
          )}

          {activeTab === 'customs' && (
            <CustomsSection shipments={shipments} token={token} toast={toast} formatPrice={formatPrice} onRefresh={loadAll} />
          )}

          {activeTab === 'deliveries' && (
            <DeliveriesSection shipments={shipments} drivers={drivers} token={token} toast={toast} formatPrice={formatPrice} onRefresh={loadAll} />
          )}

          {activeTab === 'drivers' && (
            <DriversSection drivers={drivers} token={token} toast={toast} onRefresh={loadAll} />
          )}

          {activeTab === 'messaging' && (
            <MessagingSection shipments={shipments} user={user} token={token} toast={toast} onRefresh={loadAll} />
          )}

          {activeTab === 'finances' && (
            <FinancesSection finances={finances} token={token} toast={toast} formatPrice={formatPrice} onRefresh={loadAll} />
          )}

          {activeTab === 'disputes' && (
            <DisputesSection shipments={shipments} token={token} toast={toast} onRefresh={loadAll} />
          )}

          {activeTab === 'reviews' && (
            <ReviewsSection profile={profile} reports={reports} />
          )}

          {activeTab === 'reports' && (
            <ReportsSection reports={reports} formatPrice={formatPrice} />
          )}

          {activeTab === 'settings' && (
            <SettingsSection profile={profile} token={token} toast={toast} onRefresh={loadAll} />
          )}
        </main>
      </div>
    </div>
  );
};

export default ForwarderDashboard;
