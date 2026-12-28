import React, { useState, useContext, useEffect } from 'react';
import { Link, useLocation, useNavigate, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  FolderTree,
  Image,
  Settings,
  LogOut,
  Menu,
  X,
  Bell,
  Search,
  ChevronDown,
  Store,
  FileText,
  MessageSquare,
  ShieldAlert,
  CreditCard,
  Handshake,
  Wallet,
  Smartphone,
  Plane,
  Truck
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import BackButton from '../../components/BackButton';

const AdminLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(true);
  const { user, logout, refreshUser } = useContext(AuthContext);
  const location = useLocation();
  const navigate = useNavigate();

  // Vérifier les permissions à chaque changement de page et périodiquement
  useEffect(() => {
    const checkPermissions = async () => {
      if (!user?.token) {
        navigate('/admin/login');
        return;
      }

      try {
        // Vérifier le rôle actuel depuis le serveur
        const { data } = await axios.get(`${API_URL}/api/users/profile`, {
          headers: { Authorization: `Bearer ${user.token}` }
        });
        
        if (data.role !== 'ADMIN' && data.role !== 'SUPER_ADMIN') {
          setIsAuthorized(false);
          // Mettre à jour les données locales
          if (refreshUser) refreshUser();
        } else {
          setIsAuthorized(true);
        }
      } catch (error) {
        console.error('Erreur vérification permissions:', error);
        if (error.response?.status === 401) {
          logout();
          navigate('/admin/login');
        }
      }
    };

    checkPermissions();
    
    // Vérifier les permissions toutes les 30 secondes
    const interval = setInterval(checkPermissions, 30000);
    return () => clearInterval(interval);
  }, [user, location.pathname, navigate, logout, refreshUser]);

  // Vérifier si l'utilisateur est admin - rediriger sinon
  useEffect(() => {
    if (!user) {
      navigate('/admin/login');
    } else if (user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN') {
      setIsAuthorized(false);
    }
  }, [user, navigate]);

  // Si l'utilisateur n'est pas admin, afficher un message d'accès refusé
  if (!user || !isAuthorized || (user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN')) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="bg-white p-8 rounded-xl shadow-lg text-center max-w-md">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="text-red-500" size={32} />
          </div>
          <h1 className="text-xl font-bold text-gray-800 mb-2">Accès refusé</h1>
          <p className="text-gray-500 mb-6">
            Vous n'avez pas les permissions nécessaires pour accéder au dashboard administrateur.
          </p>
          <Link
            to="/"
            className="inline-block px-6 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600"
          >
            Retour à l'accueil
          </Link>
        </div>
      </div>
    );
  }

  const [openGroups, setOpenGroups] = useState({
    pilotage: true,
    marketplace: true,
    ventes: true,
    config: true
  });

  const toggleGroup = (key) => {
    setOpenGroups(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const menuGroups = [
    {
      key: 'pilotage',
      title: 'Pilotage & Paiements',
      items: [
        { path: '/admin', icon: LayoutDashboard, label: 'Dashboard', exact: true },
        { path: '/admin/wallet', icon: Wallet, label: 'Portefeuille & Retraits' },
        { path: '/admin/virtual-cards', icon: CreditCard, label: 'Cartes Virtuelles' },
        { path: '/admin/settings?tab=payment', icon: Smartphone, label: 'Paiements & iKeepay', matchTab: 'payment' },
      ]
    },
    {
      key: 'marketplace',
      title: 'Marketplace',
      items: [
        { path: '/admin/vendors', icon: Store, label: 'Vendeurs & KYC' },
        { path: '/admin/forwarders', icon: Plane, label: 'Transitaires & Fret' },
        { path: '/admin/subscriptions', icon: CreditCard, label: 'Plans & Abonnements' },
        { path: '/admin/products', icon: Package, label: 'Produits' },
        { path: '/admin/categories', icon: FolderTree, label: 'Catégories' },
      ]
    },
    {
      key: 'ventes',
      title: 'Ventes & Clients',
      items: [
        { path: '/admin/orders', icon: ShoppingCart, label: 'Commandes' },
        { path: '/admin/local-cod', icon: Truck, label: 'Livreurs & COD Local' },
        { path: '/admin/disputes', icon: ShieldAlert, label: 'Litiges & Remb.' },
        { path: '/admin/users', icon: Users, label: 'Utilisateurs' },
        { path: '/admin/reviews', icon: MessageSquare, label: 'Avis clients' },
      ]
    },
    {
      key: 'config',
      title: 'Contenu & Paramètres',
      items: [
        { path: '/admin/banners', icon: Image, label: 'Bannières' },
        { path: '/admin/pages', icon: FileText, label: 'Pages Statiques' },
        { path: '/admin/blogs', icon: FileText, label: 'Blog' },
        { path: '/admin/partners', icon: Handshake, label: 'Partenaires' },
        { path: '/admin/chat', icon: MessageSquare, label: 'Modération Chat' },
        { path: '/admin/settings?tab=general', icon: Settings, label: 'Paramètres', matchTab: 'general' },
      ]
    }
  ];

  const currentTab = new URLSearchParams(location.search).get('tab');

  const isActive = (item) => {
    const cleanPath = item.path.split('?')[0];
    if (item.exact) return location.pathname === cleanPath;
    if (cleanPath === '/admin/settings' && location.pathname === '/admin/settings') {
      if (item.matchTab === 'payment') return currentTab === 'payment';
      if (item.matchTab === 'general') return currentTab !== 'payment';
    }
    return location.pathname.startsWith(cleanPath);
  };

  const handleLogout = () => {
    logout();
    navigate('/admin/login');
  };

  const renderSidebarNav = (isCollapsed = false, onNavigate = null) => (
    <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
      {menuGroups.map((group) => {
        const isGroupOpen = openGroups[group.key] !== false;
        return (
          <div key={group.key} className="space-y-1">
            {!isCollapsed && (
              <button
                type="button"
                onClick={() => toggleGroup(group.key)}
                className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-gray-400 hover:text-gray-200 transition-colors"
              >
                <span>{group.title}</span>
                <ChevronDown
                  size={14}
                  className={`transition-transform duration-200 ${isGroupOpen ? '' : '-rotate-90'}`}
                />
              </button>
            )}
            {(isCollapsed || isGroupOpen) && (
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item);
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      title={isCollapsed ? item.label : undefined}
                      onClick={() => { if (onNavigate) onNavigate(); }}
                      className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                        active
                          ? 'bg-orange-500 text-white font-semibold shadow-sm'
                          : 'text-gray-300 hover:bg-gray-800 hover:text-white'
                      }`}
                    >
                      <Icon size={18} className="flex-shrink-0" />
                      {!isCollapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-gray-100 flex">
      {/* Sidebar Desktop */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 h-screen bg-gray-900 text-white transition-all duration-300 ${
          sidebarOpen ? 'w-64' : 'w-20'
        } hidden lg:flex flex-col`}
      >
        {/* Logo */}
        <div className="h-16 flex-shrink-0 flex items-center justify-between px-4 border-b border-gray-800">
          <Link to="/admin" className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 bg-orange-500 rounded-lg flex items-center justify-center flex-shrink-0">
              <Store size={24} />
            </div>
            {sidebarOpen && <span className="font-bold text-xl truncate">Marketivo</span>}
          </Link>
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 hover:bg-gray-800 rounded"
            title={sidebarOpen ? 'Réduire le menu' : 'Déplier le menu'}
          >
            <Menu size={20} />
          </button>
        </div>

        {/* Navigation scrollable */}
        {renderSidebarNav(!sidebarOpen)}

        {/* Retour au site (footer fixe sans chevauchement) */}
        <div className="flex-shrink-0 border-t border-gray-800 p-3 bg-gray-900">
          <Link
            to="/"
            className="flex items-center gap-3 px-3 py-2 text-sm text-gray-300 hover:bg-gray-800 hover:text-white rounded-lg transition-colors"
          >
            <Store size={18} className="flex-shrink-0" />
            {sidebarOpen && <span>Voir le site</span>}
          </Link>
        </div>
      </aside>

      {/* Mobile Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="absolute left-0 top-0 bottom-0 w-72 bg-gray-900 text-white flex flex-col h-full">
            {/* Header */}
            <div className="h-16 flex-shrink-0 flex items-center justify-between px-4 border-b border-gray-800">
              <Link to="/admin" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-3">
                <div className="w-10 h-10 bg-orange-500 rounded-lg flex items-center justify-center">
                  <Store size={24} />
                </div>
                <span className="font-bold text-xl">Marketivo</span>
              </Link>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 hover:bg-gray-800 rounded"
              >
                <X size={20} />
              </button>
            </div>

            {/* Navigation scrollable */}
            {renderSidebarNav(false, () => setMobileMenuOpen(false))}

            {/* Footer mobile */}
            <div className="flex-shrink-0 border-t border-gray-800 p-3 bg-gray-900">
              <Link
                to="/"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 px-3 py-2 text-sm text-gray-300 hover:bg-gray-800 hover:text-white rounded-lg transition-colors"
              >
                <Store size={18} />
                <span>Voir le site</span>
              </Link>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div
        className={`flex-1 transition-all duration-300 ${
          sidebarOpen ? 'lg:ml-64' : 'lg:ml-20'
        }`}
      >
        {/* Top Header */}
        <header className="h-16 bg-white shadow-sm flex items-center justify-between px-4 lg:px-6 sticky top-0 z-40">
          {/* Left */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 hover:bg-gray-100 rounded"
            >
              <Menu size={24} />
            </button>
            <BackButton fallback="/admin" />

            {/* Search */}
            <div className="hidden md:flex items-center bg-gray-100 rounded-lg px-3 py-2">
              <Search size={18} className="text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher..."
                className="bg-transparent border-0 focus:outline-none ml-2 w-64"
              />
            </div>
          </div>

          {/* Right */}
          <div className="flex items-center gap-4">
            {/* Notifications */}
            <button className="relative p-2 hover:bg-gray-100 rounded-full">
              <Bell size={20} className="text-gray-600" />
              <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full"></span>
            </button>

            {/* Profile */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-orange-500 rounded-full flex items-center justify-center text-white font-bold">
                {user?.fullName?.charAt(0).toUpperCase() || 'A'}
              </div>
              <div className="hidden md:block">
                <p className="font-medium text-sm">{user?.fullName || 'Admin'}</p>
                <p className="text-xs text-gray-500">Administrateur</p>
              </div>
              <button
                onClick={handleLogout}
                className="p-2 hover:bg-red-50 rounded text-red-500"
                title="Déconnexion"
              >
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
