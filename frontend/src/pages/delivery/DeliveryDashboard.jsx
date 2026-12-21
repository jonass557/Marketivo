import React, { useState, useEffect, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Truck, Package, CheckCircle, MapPin, Phone, User, Search,
  RefreshCw, KeyRound, Loader, LogOut, ShieldCheck
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';

const STATUS_BADGE = {
  PENDING: { label: 'En attente', cls: 'bg-amber-100 text-amber-800' },
  CONFIRMED: { label: 'Confirmée', cls: 'bg-blue-100 text-blue-800' },
  PROCESSING: { label: 'En préparation', cls: 'bg-indigo-100 text-indigo-800' },
  SHIPPED: { label: 'Expédiée', cls: 'bg-cyan-100 text-cyan-800' },
  OUT_FOR_DELIVERY: { label: 'En cours de livraison', cls: 'bg-orange-100 text-orange-800' },
  DELIVERED: { label: 'Livrée', cls: 'bg-emerald-100 text-emerald-800' },
  COMPLETED: { label: 'Terminée', cls: 'bg-emerald-200 text-emerald-900' },
};

const DeliveryDashboard = () => {
  const { user, logout } = useContext(AuthContext);
  const { formatPrice } = useSettings();
  const toast = useToast();
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [scopeFilter, setScopeFilter] = useState('ALL'); // 'ALL' | 'LOCAL' | 'INTERNATIONAL'
  const [search, setSearch] = useState('');
  const [codeInputs, setCodeInputs] = useState({});
  const [updatingId, setUpdatingId] = useState(null);

  const allowedRoles = ['DELIVERY_AGENT', 'FORWARDER', 'ADMIN', 'SUPER_ADMIN'];
  const isAuthorized = user && allowedRoles.includes(user.role);

  const fetchDeliveryOrders = async () => {
    if (!user?.token || !isAuthorized) return;
    try {
      setLoading(true);
      const { data } = await axios.get(`${API_URL}/api/orders/delivery/list`, {
        params: { status: statusFilter, scope: scopeFilter, search },
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement des livraisons');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDeliveryOrders();
  }, [user, statusFilter, scopeFilter]);

  const handleUpdateStatus = async (order, nextStatus, deliveryCode = '') => {
    const orderId = order.id || order._id;
    try {
      setUpdatingId(orderId);
      if (nextStatus === 'DELIVERED' && order.isInternationalOrder && order.shipmentFolder?._id) {
        const { data } = await axios.post(`${API_URL}/api/shipments/${order.shipmentFolder._id}/confirm-delivery`, {
          deliveryCode
        }, {
          headers: { Authorization: `Bearer ${user.token}` }
        });
        toast.success(data.message || 'Remise internationale OTP validée !');
      } else {
        const { data } = await axios.put(`${API_URL}/api/orders/${orderId}/delivery-status`, {
          status: nextStatus,
          deliveryCode
        }, {
          headers: { Authorization: `Bearer ${user.token}` }
        });
        toast.success(data.message || 'Livraison mise à jour');
      }
      fetchDeliveryOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible de mettre à jour le statut');
    } finally {
      setUpdatingId(null);
    }
  };

  if (!user) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center">
        <Truck className="w-12 h-12 text-orange-500 mb-3" />
        <h2 className="text-xl font-bold mb-2">Connexion Livreur requise</h2>
        <Link to="/login" className="px-5 py-2.5 bg-orange-600 text-white rounded-xl font-bold text-sm">
          Se connecter
        </Link>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center">
        <ShieldCheck className="w-12 h-12 text-red-500 mb-3" />
        <h2 className="text-xl font-bold mb-2">Accès réservé aux Livreurs</h2>
        <p className="text-sm text-gray-500 mb-4">Votre compte actuel ({user.role}) n'est pas autorisé à accéder au tableau de bord livreur.</p>
        <Link to="/" className="px-5 py-2.5 bg-gray-900 text-white rounded-xl font-bold text-sm">
          Retour à l'accueil
        </Link>
      </div>
    );
  }

  const pendingCount = orders.filter(o => o.status !== 'DELIVERED').length;
  const deliveredCount = orders.filter(o => o.status === 'DELIVERED').length;
  const outCount = orders.filter(o => o.status === 'OUT_FOR_DELIVERY').length;

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-6xl mx-auto px-4 space-y-6">
        <div className="bg-gradient-to-r from-gray-900 to-slate-800 text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
          <div>
            <div className="inline-flex items-center gap-2 bg-orange-500/20 text-orange-300 text-xs font-bold px-3 py-1 rounded-full mb-2">
              <Truck size={14} /> ESPACE LIVREUR MARKETIVO
            </div>
            <h1 className="text-2xl font-extrabold">Tableau de bord Livraisons</h1>
            <p className="text-sm text-slate-300 mt-1">
              Connecté en tant que <strong>{user.fullName}</strong> ({user.email})
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchDeliveryOrders}
              className="px-3 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw size={14} /> Actualiser
            </button>
            <button
              onClick={() => { logout(); navigate('/login'); }}
              className="px-3 py-2 bg-red-600 hover:bg-red-700 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <LogOut size={14} /> Déconnexion
            </button>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
            <p className="text-xs font-semibold text-gray-500 uppercase">Colis à livrer</p>
            <p className="text-2xl font-extrabold text-gray-900 mt-1">{pendingCount}</p>
          </div>
          <div className="bg-white rounded-2xl p-5 border border-orange-100 shadow-sm">
            <p className="text-xs font-semibold text-orange-600 uppercase">En cours de tournée</p>
            <p className="text-2xl font-extrabold text-orange-600 mt-1">{outCount}</p>
          </div>
          <div className="bg-white rounded-2xl p-5 border border-emerald-100 shadow-sm">
            <p className="text-xs font-semibold text-emerald-600 uppercase">Livrés avec succès</p>
            <p className="text-2xl font-extrabold text-emerald-600 mt-1">{deliveredCount}</p>
          </div>
        </div>

        {/* Filtres */}
        <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-3">
          <div className="flex flex-wrap gap-2 border-b border-gray-100 pb-3">
            {[
              { val: 'ALL', label: 'Toutes les livraisons' },
              { val: 'LOCAL', label: '🚚 Commandes Locales (Acheteur • Vendeur • Livreur)' },
              { val: 'INTERNATIONAL', label: '✈️ Remises Finales Internationales (Dédouanées)' }
            ].map((sc) => (
              <button
                key={sc.val}
                onClick={() => setScopeFilter(sc.val)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  scopeFilter === sc.val ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-3 items-center justify-between">
          <div className="flex flex-wrap gap-2">
            {[
              { val: 'ALL', label: 'Tous' },
              { val: 'PENDING', label: 'En attente' },
              { val: 'CONFIRMED', label: 'Confirmées' },
              { val: 'OUT_FOR_DELIVERY', label: 'En tournée' },
              { val: 'DELIVERED', label: 'Livrées' }
            ].map((tab) => (
              <button
                key={tab.val}
                onClick={() => setStatusFilter(tab.val)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                  statusFilter === tab.val ? 'bg-orange-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && fetchDeliveryOrders()}
                placeholder="N° commande, ville, tél..."
                className="pl-9 pr-3 py-1.5 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <button
              onClick={fetchDeliveryOrders}
              className="px-3 py-1.5 bg-gray-900 text-white rounded-xl text-xs font-semibold"
            >
              Chercher
            </button>
          </div>
          </div>
        </div>

        {/* Liste des livraisons */}
        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader className="w-8 h-8 animate-spin text-orange-500" />
          </div>
        ) : orders.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-gray-100">
            <Package size={44} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 font-medium">Aucune commande physique correspondante.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const id = order.id || order._id;
              const badge = STATUS_BADGE[order.status] || { label: order.status, cls: 'bg-gray-100 text-gray-700' };
              return (
                <div key={id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-gray-900">
                          #{order.orderNumber || id.slice(-8)}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          order.isInternationalOrder ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {order.isInternationalOrder ? '✈️ Internationale (Remise finale)' : '🚚 Locale'}
                        </span>
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">
                          {order.paymentMethod === 'cod' ? 'Paiement à la livraison' : `Payé (${order.paymentMethod})`}
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 mt-1">
                        Créée le {new Date(order.createdAt).toLocaleString('fr-FR')}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-extrabold text-orange-600">{formatPrice(order.totalAmount)}</p>
                      <p className="text-xs text-gray-500">{order.items?.length || 0} article(s)</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div className="space-y-1.5">
                      <p className="flex items-center gap-2 text-gray-800 font-semibold">
                        <User size={15} className="text-gray-400" />
                        {order.user?.fullName || order.guestCheckout?.name || 'Client'}
                      </p>
                      <p className="flex items-center gap-2 text-gray-600 text-xs">
                        <Phone size={14} className="text-gray-400" />
                        {order.phone || order.user?.phone || 'Non renseigné'}
                      </p>
                      <p className="flex items-center gap-2 text-gray-600 text-xs">
                        <MapPin size={14} className="text-orange-500" />
                        {order.city ? `${order.city} — ` : ''}{order.shippingAddress}
                      </p>
                    </div>

                    <div className="bg-gray-50 rounded-xl p-3 text-xs space-y-1">
                      <p className="font-bold text-gray-700">Articles à remettre :</p>
                      {(order.items || []).filter(i => i.productType !== 'DIGITAL').map((item, idx) => (
                        <p key={idx} className="text-gray-600">
                          • {item.quantity}x {item.name} ({formatPrice(item.price)})
                        </p>
                      ))}
                    </div>
                  </div>

                  {order.status !== 'DELIVERED' && order.status !== 'COMPLETED' && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-100">
                      <div className="flex flex-wrap gap-2">
                        {order.status !== 'OUT_FOR_DELIVERY' && (
                          <button
                            disabled={updatingId === id}
                            onClick={() => handleUpdateStatus(order, 'OUT_FOR_DELIVERY')}
                            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
                          >
                            Démarrer la livraison
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {order.requiresDeliveryCode && (
                          <div className="relative">
                            <KeyRound size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                              type="text"
                              maxLength={6}
                              placeholder="Code OTP client (6 chiffres)"
                              value={codeInputs[id] || ''}
                              onChange={(e) => setCodeInputs({ ...codeInputs, [id]: e.target.value })}
                              className="pl-8 pr-3 py-2 border rounded-xl text-xs w-48 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                          </div>
                        )}
                        <button
                          disabled={updatingId === id}
                          onClick={() => handleUpdateStatus(order, 'DELIVERED', codeInputs[id] || '')}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <CheckCircle size={14} /> Confirmer la remise OTP
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default DeliveryDashboard;
