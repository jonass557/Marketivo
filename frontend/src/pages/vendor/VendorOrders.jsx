import React, { useState, useEffect, useContext } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ShoppingCart, Clock, CheckCircle, Truck, XCircle, Eye, Plane, Upload, PackageCheck, ExternalLink } from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

import VendorLocalCodPanel from './VendorLocalCodPanel';

const VendorOrders = () => {
  const { user } = useContext(AuthContext);
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const initialScope = ['LOCAL_COD', 'ALL', 'LOCAL', 'INTERNATIONAL'].includes(searchParams.get('scope'))
    ? searchParams.get('scope')
    : 'LOCAL_COD';
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [scopeFilter, setScopeFilter] = useState(initialScope); // 'LOCAL_COD' | 'ALL' | 'LOCAL' | 'INTERNATIONAL'

  useEffect(() => {
    const sc = searchParams.get('scope');
    if (['LOCAL_COD', 'ALL', 'LOCAL', 'INTERNATIONAL'].includes(sc)) {
      setScopeFilter(sc);
    }
  }, [searchParams]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [trackingForm, setTrackingForm] = useState({ status: 'IN_TRANSIT', carrier: 'DHL', trackingNumber: '', location: '' });
  const [trackingSaving, setTrackingSaving] = useState(false);

  // Étape 5 : Préparation & mise en expédition marchandise (Commande internationale)
  const [prepForm, setPrepForm] = useState({
    availabilityConfirmed: true,
    conformityChecked: true,
    packagingConfirmed: true,
    weightKg: '',
    lengthCm: '',
    widthCm: '',
    heightCm: '',
    photos: [],
    commercialInvoiceUrl: '',
    packingListUrl: '',
    notes: ''
  });
  const [prepUploading, setPrepUploading] = useState(false);
  const [prepSaving, setPrepSaving] = useState(false);

  const handleUploadPrepFile = async (e, field) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setPrepUploading(true);
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await axios.post(`${API_URL}/api/upload/file`, fd, {
        headers: {
          Authorization: `Bearer ${user.token}`,
          'Content-Type': 'multipart/form-data'
        }
      });
      const url = data.url || data.fileUrl;
      if (url) {
        if (field === 'photos') {
          setPrepForm(prev => ({ ...prev, photos: [...prev.photos, url] }));
        } else {
          setPrepForm(prev => ({ ...prev, [field]: url }));
        }
        toast.success('Fichier ajouté');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de l\'upload');
    } finally {
      setPrepUploading(false);
      e.target.value = '';
    }
  };

  const handleVendorMarkReady = async (shipmentId) => {
    try {
      setPrepSaving(true);
      const { data } = await axios.put(`${API_URL}/api/shipments/${shipmentId}/vendor-ready`, prepForm, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      toast.success(data.message || 'Marchandise déclarée prête pour expédition !');
      fetchOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la validation');
    } finally {
      setPrepSaving(false);
    }
  };

  const handleSaveTracking = async (orderId) => {
    try {
      setTrackingSaving(true);
      await axios.put(`${API_URL}/api/orders/${orderId}/tracking`, trackingForm, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      fetchOrders();
      alert('Suivi d\'expédition mis à jour !');
    } catch (err) {
      alert(err.response?.data?.message || 'Erreur lors de la mise à jour du suivi');
    } finally {
      setTrackingSaving(false);
    }
  };

  useEffect(() => { fetchOrders(); }, [page, filter]);

  const fetchOrders = async () => {
    try {
      const { data } = await axios.get(`${API_URL}/api/vendors/me/orders?status=${filter}&page=${page}&limit=20`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      setOrders(data.orders || []);
      setTotalPages(data.pages || 1);
    } catch (err) {
      console.error('Erreur:', err);
    } finally {
      setLoading(false);
    }
  };

  const formatPrice = (p) => new Intl.NumberFormat('fr-CM').format(p) + ' FCFA';
  const formatDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });

  const statusConfig = {
    PENDING: { label: 'En attente', color: 'bg-yellow-100 text-yellow-700', icon: Clock },
    CONFIRMED: { label: 'Confirmée', color: 'bg-blue-100 text-blue-700', icon: CheckCircle },
    PROCESSING: { label: 'En préparation', color: 'bg-indigo-100 text-indigo-700', icon: Truck },
    SHIPPED: { label: 'Expédiée', color: 'bg-purple-100 text-purple-700', icon: Truck },
    IN_TRANSIT: { label: 'En transit intl', color: 'bg-cyan-100 text-cyan-700', icon: Plane },
    CUSTOMS_CLEARANCE: { label: 'En douane', color: 'bg-amber-100 text-amber-700', icon: Plane },
    OUT_FOR_DELIVERY: { label: 'En livraison', color: 'bg-orange-100 text-orange-700', icon: Truck },
    DELIVERED: { label: 'Livrée', color: 'bg-green-100 text-green-700', icon: CheckCircle },
    COMPLETED: { label: 'Terminée', color: 'bg-emerald-100 text-emerald-800', icon: CheckCircle },
    CANCELLED: { label: 'Annulée', color: 'bg-red-100 text-red-700', icon: XCircle },
  };

  const displayedOrders = orders.filter((o) => {
    if (scopeFilter === 'INTERNATIONAL') return Boolean(o.isInternationalOrder);
    if (scopeFilter === 'LOCAL') return !o.isInternationalOrder;
    return true;
  });

  const filters = [
    { value: '', label: 'Toutes' },
    { value: 'PENDING', label: 'En attente' },
    { value: 'CONFIRMED', label: 'Confirmées' },
    { value: 'DELIVERED', label: 'Livrées' },
    { value: 'CANCELLED', label: 'Annulées' },
  ];

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold text-gray-800">Mes Commandes</h2>

      {/* Filtres */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {filters.map(f => (
            <button key={f.value} onClick={() => { setFilter(f.value); setPage(1); }}
              className={`px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
                filter === f.value ? 'bg-blue-600 text-white' : 'bg-white border text-gray-600 hover:bg-gray-50'
              }`}>
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5 bg-white border rounded-xl p-1 text-xs">
          {[
            { val: 'LOCAL_COD', label: '💵 Commandes locales (COD)' },
            { val: 'ALL', label: 'Toutes' },
            { val: 'LOCAL', label: '🚚 Locales (historique)' },
            { val: 'INTERNATIONAL', label: '✈️ Internationales (Transitaire)' }
          ].map(tab => (
            <button
              key={tab.val}
              onClick={() => setScopeFilter(tab.val)}
              className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                scopeFilter === tab.val ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {scopeFilter === 'LOCAL_COD' ? (
        <VendorLocalCodPanel token={user.token} toast={toast} formatPrice={formatPrice} />
      ) : loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      ) : displayedOrders.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-xl border">
          <ShoppingCart size={48} className="text-gray-300 mx-auto mb-4" />
          <h3 className="font-semibold text-gray-600">Aucune commande</h3>
          <p className="text-gray-400 text-sm mt-1">Vos commandes apparaîtront ici</p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayedOrders.map(order => {
            const status = statusConfig[order.status] || statusConfig.PENDING;
            const StatusIcon = status.icon;
            return (
              <div key={order._id || order.id} className="bg-white rounded-xl border p-4 hover:shadow-sm transition-shadow">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${status.color}`}>
                      <StatusIcon size={18} />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-sm text-gray-800">
                          Commande #{order.orderNumber || (order._id || order.id)?.slice(-8).toUpperCase()}
                        </p>
                        {order.isInternationalOrder ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
                            ✈️ Internationale ({order.originCountry || 'Étranger'} ➔ {order.destinationCountry})
                          </span>
                        ) : !order.isDigitalOnly ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            🚚 Locale (Livreur)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                            ⚡ Digitale
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {order.user?.fullName} • {formatDate(order.createdAt)}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-2">
                        {order.items?.map((item, i) => (
                          <span key={i} className="text-xs bg-gray-100 px-2 py-0.5 rounded">
                            {item.product?.name || 'Produit'} x{item.quantity}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                    <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${status.color}`}>
                      {status.label}
                    </span>
                    <span className="font-bold text-sm text-gray-800">{formatPrice(order.totalAmount)}</span>
                    <button onClick={() => setSelectedOrder(selectedOrder === order._id ? null : order._id)}
                      className="p-1.5 hover:bg-gray-100 rounded-lg">
                      <Eye size={16} className="text-gray-500" />
                    </button>
                  </div>
                </div>

                {/* Détails expandables */}
                {selectedOrder === (order._id || order.id) && (
                  <div className="mt-4 pt-4 border-t space-y-2">
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <span className="text-gray-500">Client:</span>
                        <span className="ml-2 font-medium">{order.user?.fullName || order.guestCheckout?.name}</span>
                      </div>
                      <div>
                        <span className="text-gray-500">Téléphone:</span>
                        <span className="ml-2 font-medium">{order.phone || order.user?.phone || '-'}</span>
                      </div>
                      <div>
                        <span className="text-gray-500">Adresse:</span>
                        <span className="ml-2 font-medium">{order.shippingAddress} ({order.destinationCountry || 'Cameroun'})</span>
                      </div>
                      <div>
                        <span className="text-gray-500">Paiement:</span>
                        <span className="ml-2 font-medium">{order.paymentMethod}</span>
                      </div>
                    </div>

                    {/* Étape 5 : Préparation marchandise par le vendeur (Commande internationale avec transitaire) */}
                    {order.isInternationalOrder && order.shipmentFolder && (
                      <div className="mt-3 p-4 bg-indigo-50 border border-indigo-200 rounded-xl space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                              <PackageCheck size={15} className="text-indigo-600" />
                              Étape 5 : Préparation marchandise pour le Transitaire ({order.shipmentFolder.folderNumber})
                            </h4>
                            <p className="text-[11px] text-indigo-800 mt-0.5">
                              Entrepôt transitaire : <strong>{order.shipmentFolder.selectedWarehouse?.name}</strong> • Code marquage colis :{' '}
                              <code className="bg-white px-1.5 py-0.5 rounded font-bold">{order.shipmentFolder.selectedWarehouse?.markingCode}</code>
                            </p>
                          </div>
                          <Link
                            to={`/shipments/${order.shipmentFolder._id}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg text-xs font-bold"
                          >
                            <ExternalLink size={13} /> Dossier tripartite complet
                          </Link>
                        </div>

                        {order.shipmentFolder.vendorPreparation?.readyAt ? (
                          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-900">
                            ✓ Marchandise déjà déclarée prête le {formatDate(order.shipmentFolder.vendorPreparation.readyAt)} ({order.shipmentFolder.vendorPreparation.weightKg} kg). Le transitaire a été notifié.
                          </div>
                        ) : (
                          <div className="bg-white rounded-lg p-3 border border-indigo-100 space-y-3 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <label className="flex items-center gap-1.5 cursor-pointer">
                                <input type="checkbox" checked={prepForm.availabilityConfirmed} onChange={(e) => setPrepForm(p => ({ ...p, availabilityConfirmed: e.target.checked }))} />
                                <span>Disponibilité confirmée</span>
                              </label>
                              <label className="flex items-center gap-1.5 cursor-pointer">
                                <input type="checkbox" checked={prepForm.conformityChecked} onChange={(e) => setPrepForm(p => ({ ...p, conformityChecked: e.target.checked }))} />
                                <span>Conformité vérifiée</span>
                              </label>
                              <label className="flex items-center gap-1.5 cursor-pointer">
                                <input type="checkbox" checked={prepForm.packagingConfirmed} onChange={(e) => setPrepForm(p => ({ ...p, packagingConfirmed: e.target.checked }))} />
                                <span>Colis emballé &amp; marqué</span>
                              </label>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              <input type="number" step="0.1" placeholder="Poids (kg)" value={prepForm.weightKg} onChange={(e) => setPrepForm(p => ({ ...p, weightKg: e.target.value }))} className="px-2.5 py-1.5 border rounded-lg" />
                              <input type="number" placeholder="Longueur (cm)" value={prepForm.lengthCm} onChange={(e) => setPrepForm(p => ({ ...p, lengthCm: e.target.value }))} className="px-2.5 py-1.5 border rounded-lg" />
                              <input type="number" placeholder="Largeur (cm)" value={prepForm.widthCm} onChange={(e) => setPrepForm(p => ({ ...p, widthCm: e.target.value }))} className="px-2.5 py-1.5 border rounded-lg" />
                              <input type="number" placeholder="Hauteur (cm)" value={prepForm.heightCm} onChange={(e) => setPrepForm(p => ({ ...p, heightCm: e.target.value }))} className="px-2.5 py-1.5 border rounded-lg" />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <label className="flex items-center justify-center gap-1.5 px-3 py-2 border border-dashed border-indigo-300 rounded-lg cursor-pointer hover:bg-indigo-50 text-indigo-700 font-semibold">
                                <Upload size={14} /> Photos produit/colis ({prepForm.photos.length})
                                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadPrepFile(e, 'photos')} />
                              </label>
                              <label className="flex items-center justify-center gap-1.5 px-3 py-2 border border-dashed border-indigo-300 rounded-lg cursor-pointer hover:bg-indigo-50 text-indigo-700 font-semibold">
                                <Upload size={14} /> {prepForm.commercialInvoiceUrl ? '✓ Facture jointe' : 'Facture commerciale'}
                                <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => handleUploadPrepFile(e, 'commercialInvoiceUrl')} />
                              </label>
                              <label className="flex items-center justify-center gap-1.5 px-3 py-2 border border-dashed border-indigo-300 rounded-lg cursor-pointer hover:bg-indigo-50 text-indigo-700 font-semibold">
                                <Upload size={14} /> {prepForm.packingListUrl ? '✓ Packing list jointe' : 'Documents / Colisage'}
                                <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => handleUploadPrepFile(e, 'packingListUrl')} />
                              </label>
                            </div>
                            <button
                              type="button"
                              disabled={prepSaving || prepUploading}
                              onClick={() => handleVendorMarkReady(order.shipmentFolder._id)}
                              className="w-full sm:w-auto px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold disabled:opacity-50"
                            >
                              {prepSaving ? 'Enregistrement...' : 'Marchandise prête pour expédition'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Suivi transporteur international (Section 15.4) */}
                    {!order.isDigitalOnly && (
                      <div className="mt-3 p-3 bg-blue-50/70 rounded-xl border border-blue-100 space-y-2">
                        <p className="text-xs font-bold text-blue-900">
                          🚚 Expédition &amp; Numéro de suivi {order.isInternationalOrder ? '(Obligatoire pour envoi international)' : ''}
                        </p>
                        {order.trackingNumber && (
                          <p className="text-xs text-blue-800">
                            Suivi actuel : <strong>{order.carrier}</strong> — <code>{order.trackingNumber}</code>
                          </p>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                          <select
                            value={trackingForm.status}
                            onChange={(e) => setTrackingForm(prev => ({ ...prev, status: e.target.value }))}
                            className="px-2.5 py-1.5 border rounded-lg bg-white"
                          >
                            <option value="PROCESSING">En préparation</option>
                            <option value="SHIPPED">Expédiée (SHIPPED)</option>
                            <option value="IN_TRANSIT">En transit international</option>
                            <option value="CUSTOMS_CLEARANCE">En douane</option>
                            <option value="OUT_FOR_DELIVERY">En cours de livraison</option>
                          </select>
                          <select
                            value={trackingForm.carrier}
                            onChange={(e) => setTrackingForm(prev => ({ ...prev, carrier: e.target.value }))}
                            className="px-2.5 py-1.5 border rounded-lg bg-white"
                          >
                            <option value="DHL">DHL Express</option>
                            <option value="FEDEX">FedEx</option>
                            <option value="UPS">UPS</option>
                            <option value="EMS">EMS / Poste</option>
                            <option value="PARTNER_HUB">Hub Douala / Transitaire</option>
                          </select>
                          <input
                            type="text"
                            value={trackingForm.trackingNumber}
                            onChange={(e) => setTrackingForm(prev => ({ ...prev, trackingNumber: e.target.value }))}
                            placeholder="N° de suivi (Tracking)..."
                            className="px-2.5 py-1.5 border rounded-lg bg-white"
                          />
                          <button
                            type="button"
                            disabled={trackingSaving}
                            onClick={() => handleSaveTracking(order._id || order.id)}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold disabled:opacity-50"
                          >
                            {trackingSaving ? 'Envoi...' : 'Mettre à jour suivi'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex justify-center gap-2">
          {Array.from({ length: totalPages }, (_, i) => (
            <button key={i} onClick={() => setPage(i + 1)}
              className={`w-8 h-8 rounded-lg text-sm ${page === i + 1 ? 'bg-blue-600 text-white' : 'bg-white border text-gray-600'}`}>
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default VendorOrders;
