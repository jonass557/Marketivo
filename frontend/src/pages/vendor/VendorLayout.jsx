import React, { useState, useContext, useEffect } from 'react';
import { Link, useLocation, useNavigate, Outlet } from 'react-router-dom';
import {
  LayoutDashboard, Package, ShoppingCart, MessageCircle, BarChart3,
  CreditCard, Settings, LogOut, Menu, X, Bell, Store, Plus, ChevronDown, Home, Wallet, Tag, Truck, FolderTree
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import BackButton from '../../components/BackButton';

const VendorLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [vendorData, setVendorData] = useState(null);
  const [shops, setShops] = useState([]);
  const [maxShopsPerVendor, setMaxShopsPerVendor] = useState(3);
  const [showCreateShopModal, setShowCreateShopModal] = useState(false);
  const [newShopForm, setNewShopForm] = useState({ shopName: '', city: '', phone: '', description: '' });
  const [creatingShop, setCreatingShop] = useState(false);
  const [shopError, setShopError] = useState('');
  const { user, logout } = useContext(AuthContext);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (user.role !== 'VENDOR') {
      navigate('/vendor/register');
      return;
    }
    fetchVendorProfile();
  }, [user, navigate]);

  const fetchVendorProfile = async () => {
    try {
      const headers = { Authorization: `Bearer ${user.token}` };
      const [meRes, shopsRes] = await Promise.allSettled([
        axios.get(`${API_URL}/api/vendors/me`, { headers }),
        axios.get(`${API_URL}/api/vendors/shops`, { headers })
      ]);
      if (meRes.status === 'fulfilled') {
        setVendorData(meRes.value.data);
      }
      if (shopsRes.status === 'fulfilled' && shopsRes.value?.data) {
        setShops(shopsRes.value.data.shops || []);
        setMaxShopsPerVendor(shopsRes.value.data.maxShopsPerVendor || 3);
      }
    } catch (err) {
      console.error('Erreur chargement profil vendeur:', err);
    }
  };

  const handleSwitchShop = async (shopId) => {
    if (!shopId || shopId === (vendorData?._id || vendorData?.id)) return;
    try {
      await axios.put(`${API_URL}/api/vendors/shops/${shopId}/switch`, {}, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      await fetchVendorProfile();
    } catch (err) {
      console.error('Erreur changement boutique:', err);
    }
  };

  const handleCreateAdditionalShop = async (e) => {
    e.preventDefault();
    setShopError('');
    try {
      setCreatingShop(true);
      await axios.post(`${API_URL}/api/vendors/shops`, newShopForm, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setShowCreateShopModal(false);
      setNewShopForm({ shopName: '', city: '', phone: '', description: '' });
      await fetchVendorProfile();
    } catch (err) {
      setShopError(err.response?.data?.message || 'Impossible de créer la boutique');
    } finally {
      setCreatingShop(false);
    }
  };

  const menuItems = [
    { path: '/vendor/dashboard', icon: LayoutDashboard, label: 'Tableau de bord', exact: true },
    { path: '/vendor/dashboard/products', icon: Package, label: 'Produits' },
    { path: '/vendor/dashboard/categories', icon: FolderTree, label: 'Catégories' },
    { path: '/vendor/dashboard/orders', icon: ShoppingCart, label: 'Commandes' },
    { path: '/vendor/dashboard/local-cod', icon: Truck, label: 'Livreurs & COD Local' },
    { path: '/vendor/dashboard/coupons', icon: Tag, label: 'Codes Promo' },
    { path: '/vendor/dashboard/wallet', icon: Wallet, label: 'Portefeuille & Retraits' },
    { path: '/vendor/dashboard/messages', icon: MessageCircle, label: 'Messages' },
    { path: '/vendor/dashboard/subscription', icon: CreditCard, label: 'Abonnement' },
    { path: '/vendor/dashboard/settings', icon: Settings, label: 'Paramètres' },
  ];

  const isActive = (path, exact = false) => {
    if (exact) return location.pathname === path;
    return location.pathname.startsWith(path);
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  if (!user || user.role !== 'VENDOR') return null;

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Sidebar Desktop */}
      <aside className={`fixed inset-y-0 left-0 z-50 h-screen bg-white border-r transition-all duration-300 ${
        sidebarOpen ? 'w-64' : 'w-20'
      } hidden lg:flex flex-col`}>
        <div className="h-16 flex-shrink-0 flex items-center justify-between px-4 border-b">
          <Link to="/vendor/dashboard" className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center flex-shrink-0">
              <Store size={22} className="text-white" />
            </div>
            {sidebarOpen && (
              <div className="min-w-0">
                <span className="font-bold text-gray-800 text-sm block truncate">{vendorData?.shopName || 'Ma Boutique'}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${
                  vendorData?.status === 'APPROVED' ? 'bg-green-100 text-green-700' :
                  vendorData?.status === 'PENDING' ? 'bg-yellow-100 text-yellow-700' :
                  'bg-red-100 text-red-700'
                }`}>
                  {vendorData?.status === 'APPROVED' ? 'Actif' :
                   vendorData?.status === 'PENDING' ? 'En attente' : vendorData?.status}
                </span>
              </div>
            )}
          </Link>
          <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-1 hover:bg-gray-100 rounded">
            <Menu size={20} className="text-gray-500" />
          </button>
        </div>

        {/* Sélecteur Multi-Boutiques */}
        {sidebarOpen && (
          <div className="p-3 border-b bg-gray-50/70 space-y-2 flex-shrink-0">
            <div className="flex items-center justify-between text-[11px] font-bold text-gray-500 uppercase">
              <span>Mes boutiques ({shops.length || 1}/{maxShopsPerVendor})</span>
              {shops.length < maxShopsPerVendor && (
                <button
                  type="button"
                  onClick={() => setShowCreateShopModal(true)}
                  className="text-blue-600 hover:underline font-bold"
                >
                  + Créer
                </button>
              )}
            </div>
            {shops.length > 1 && (
              <select
                value={vendorData?._id || vendorData?.id || ''}
                onChange={(e) => handleSwitchShop(e.target.value)}
                className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-semibold bg-white text-gray-800"
              >
                {shops.map(s => (
                  <option key={s._id || s.id} value={s._id || s.id}>
                    {s.shopName}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path, item.exact);
            return (
              <Link key={item.path} to={item.path}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors text-sm ${
                  active ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-600 hover:bg-gray-100'
                }`}>
                <Icon size={20} className="flex-shrink-0" />
                {sidebarOpen && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="flex-shrink-0 border-t p-3 space-y-1 bg-white">
          {vendorData?.slug && (
            <Link to={`/shop/${vendorData.slug}`} target="_blank"
              className="flex items-center gap-2 px-3 py-2 text-gray-500 hover:bg-gray-100 rounded-xl text-sm">
              <Home size={18} className="flex-shrink-0" />
              {sidebarOpen && <span>Voir ma boutique</span>}
            </Link>
          )}
          <Link to="/"
            className="flex items-center gap-2 px-3 py-2 text-gray-500 hover:bg-gray-100 rounded-xl text-sm">
            <Store size={18} className="flex-shrink-0" />
            {sidebarOpen && <span>Retour au site</span>}
          </Link>
        </div>
      </aside>

      {/* Mobile Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
          <aside className="absolute left-0 top-0 bottom-0 w-72 bg-white flex flex-col h-full">
            <div className="h-16 flex-shrink-0 flex items-center justify-between px-4 border-b">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center">
                  <Store size={22} className="text-white" />
                </div>
                <span className="font-bold text-gray-800 text-sm">{vendorData?.shopName || 'Ma Boutique'}</span>
              </div>
              <button onClick={() => setMobileMenuOpen(false)} className="p-1 hover:bg-gray-100 rounded">
                <X size={20} />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {menuItems.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.path, item.exact);
                return (
                  <Link key={item.path} to={item.path} onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors text-sm ${
                      active ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-600 hover:bg-gray-100'
                    }`}>
                    <Icon size={20} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'lg:ml-64' : 'lg:ml-20'}`}>
        <header className="h-16 bg-white border-b flex items-center justify-between px-4 lg:px-6 sticky top-0 z-40">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileMenuOpen(true)} className="lg:hidden p-2 hover:bg-gray-100 rounded">
              <Menu size={24} />
            </button>
            <BackButton fallback="/vendor/dashboard" />
            <h2 className="text-lg font-semibold text-gray-800 hidden sm:block">
              {menuItems.find(m => isActive(m.path, m.exact))?.label || 'Tableau de bord'}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/vendor/dashboard/products/new"
              className="hidden sm:flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-blue-700">
              <Plus size={16} /> Ajouter produit
            </Link>
            <button className="relative p-2 hover:bg-gray-100 rounded-full">
              <Bell size={20} className="text-gray-600" />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 bg-blue-600 rounded-full flex items-center justify-center text-white font-bold text-sm">
                {user?.fullName?.charAt(0).toUpperCase()}
              </div>
              <button onClick={handleLogout} className="p-2 hover:bg-red-50 rounded text-red-500" title="Déconnexion">
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </header>

        <main className="p-4 lg:p-6">
          <Outlet
            key={vendorData?._id || vendorData?.id || 'vendor-outlet'}
            context={{ vendorData, shops, maxShopsPerVendor, fetchVendorProfile, handleSwitchShop, openCreateShopModal: () => setShowCreateShopModal(true) }}
          />
        </main>
      </div>

      {/* Modal Créer une boutique supplémentaire */}
      {showCreateShopModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold text-gray-900">Créer une nouvelle boutique ({shops.length}/{maxShopsPerVendor})</h3>
              <button type="button" onClick={() => setShowCreateShopModal(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>
            {shopError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs">{shopError}</div>
            )}
            <form onSubmit={handleCreateAdditionalShop} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Nom de la nouvelle boutique *</label>
                <input
                  type="text"
                  required
                  value={newShopForm.shopName}
                  onChange={(e) => setNewShopForm({ ...newShopForm, shopName: e.target.value })}
                  placeholder="Ex: Ma Boutique Tech"
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Ville</label>
                  <input
                    type="text"
                    value={newShopForm.city}
                    onChange={(e) => setNewShopForm({ ...newShopForm, city: e.target.value })}
                    placeholder="Douala, Yaoundé..."
                    className="w-full px-3 py-2 border rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Téléphone</label>
                  <input
                    type="tel"
                    value={newShopForm.phone}
                    onChange={(e) => setNewShopForm({ ...newShopForm, phone: e.target.value })}
                    placeholder="+2376..."
                    className="w-full px-3 py-2 border rounded-xl text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={newShopForm.description}
                  onChange={(e) => setNewShopForm({ ...newShopForm, description: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateShopModal(false)} className="px-4 py-2 border rounded-xl text-xs font-semibold">
                  Annuler
                </button>
                <button type="submit" disabled={creatingShop} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold disabled:opacity-50">
                  {creatingShop ? 'Création...' : 'Créer la boutique'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default VendorLayout;
