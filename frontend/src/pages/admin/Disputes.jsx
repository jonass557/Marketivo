import React, { useState, useEffect, useContext } from 'react';
import { ShieldAlert, CheckCircle, XCircle, RefreshCw, Loader, DollarSign } from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import AuthContext from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';

const Disputes = () => {
  const { user } = useContext(AuthContext);
  const { formatPrice } = useSettings();
  const toast = useToast();

  const [disputes, setDisputes] = useState([]);
  const [fraudData, setFraudData] = useState({ reports: [], flaggedOrders: [], duplicateUsers: [] });
  const [activeSection, setActiveSection] = useState('disputes'); // 'disputes' | 'fraud'
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [resolveModal, setResolveModal] = useState(null);
  const [resolveForm, setResolveForm] = useState({
    decision: 'REFUND_FULL',
    refundAmount: 0,
    note: ''
  });
  const [submitting, setSubmitting] = useState(false);

  const authHeaders = { headers: { Authorization: `Bearer ${user?.token}` } };

  const fetchDisputes = async () => {
    if (!user?.token) return;
    try {
      setLoading(true);
      const [dispRes, fraudRes] = await Promise.all([
        axios.get(`${API_URL}/api/disputes`, {
          params: { status: statusFilter },
          ...authHeaders
        }),
        axios.get(`${API_URL}/api/disputes/fraud-reports`, authHeaders).catch(() => ({ data: { reports: [], flaggedOrders: [], duplicateUsers: [] } }))
      ]);
      setDisputes(Array.isArray(dispRes.data) ? dispRes.data : []);
      if (fraudRes?.data) setFraudData(fraudRes.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur chargement des litiges');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDisputes();
  }, [user, statusFilter]);

  const openResolveModal = (dispute) => {
    setResolveModal(dispute);
    setResolveForm({
      decision: 'REFUND_FULL',
      refundAmount: dispute.order?.totalAmount || 0,
      note: ''
    });
  };

  const handleResolve = async (e) => {
    e.preventDefault();
    if (!resolveModal) return;
    try {
      setSubmitting(true);
      const { data } = await axios.put(
        `${API_URL}/api/disputes/${resolveModal._id}/resolve`,
        resolveForm,
        authHeaders
      );
      toast.success(data.message || 'Litige résolu');
      setResolveModal(null);
      fetchDisputes();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la résolution');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <ShieldAlert className="text-red-500" /> Gestion des Litiges & Remboursements
          </h1>
          <p className="text-sm text-gray-500">
            Arbitrez les litiges acheteurs/vendeurs et déclenchez les remboursements ou la libération du séquestre.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveSection('disputes')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${activeSection === 'disputes' ? 'bg-red-600 text-white' : 'bg-white border text-gray-700'}`}
          >
            Litiges ({disputes.length})
          </button>
          <button
            onClick={() => setActiveSection('fraud')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${activeSection === 'fraud' ? 'bg-amber-600 text-white' : 'bg-white border text-gray-700'}`}
          >
            Anti-Fraude &amp; Contrefaçons ({(fraudData.reports?.length || 0) + (fraudData.flaggedOrders?.length || 0) + (fraudData.duplicateUsers?.length || 0)})
          </button>
          <button
            onClick={fetchDisputes}
            className="inline-flex items-center gap-2 px-3 py-2 border rounded-xl text-sm font-medium bg-white hover:bg-gray-50"
          >
          <RefreshCw size={15} /> Actualiser
        </button>
        </div>
      </div>

      {activeSection === 'fraud' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border p-4 space-y-2">
              <h3 className="font-bold text-sm text-gray-900">⚠️ Commandes à risque élevé ({fraudData.flaggedOrders?.length || 0})</h3>
              {(fraudData.flaggedOrders || []).length === 0 ? (
                <p className="text-xs text-gray-400">Aucune commande à risque détectée.</p>
              ) : fraudData.flaggedOrders.map(o => (
                <div key={o._id} className="p-2.5 bg-amber-50 rounded-lg text-xs border border-amber-200 flex justify-between">
                  <div>
                    <p className="font-bold">{o.orderNumber} ({o.destinationCountry})</p>
                    <p className="text-amber-800">{(o.fraudFlags || []).join(', ')} • Score: {o.fraudRiskScore}</p>
                  </div>
                  <span className="font-bold">{formatPrice(o.totalAmount)}</span>
                </div>
              ))}
            </div>
            <div className="bg-white rounded-xl border p-4 space-y-2">
              <h3 className="font-bold text-sm text-gray-900">👥 Doublons de comptes détectés ({fraudData.duplicateUsers?.length || 0})</h3>
              {(fraudData.duplicateUsers || []).length === 0 ? (
                <p className="text-xs text-gray-400">Aucun doublon détecté.</p>
              ) : fraudData.duplicateUsers.map(u => (
                <div key={u._id} className="p-2.5 bg-red-50 rounded-lg text-xs border border-red-200">
                  <p className="font-bold">{u.fullName} ({u.country})</p>
                  <p className="text-gray-600">{u.email} • {u.phone}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border p-4 space-y-3">
            <h3 className="font-bold text-sm text-gray-900">🚫 Signalements de contrefaçons &amp; produits suspects ({fraudData.reports?.length || 0})</h3>
            {(fraudData.reports || []).length === 0 ? (
              <p className="text-xs text-gray-400">Aucun signalement enregistré.</p>
            ) : fraudData.reports.map(r => (
              <div key={r._id} className="p-3 bg-gray-50 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-gray-900">{r.product?.name || 'Produit'} • {r.reportType} ({r.status})</p>
                  <p className="text-gray-600">{r.reason} — {r.description}</p>
                  <p className="text-[11px] text-gray-400">Signalé par {r.reporter?.fullName}</p>
                </div>
                {r.status === 'OPEN' && (
                  <div className="flex gap-2">
                    <button
                      onClick={async () => {
                        await axios.put(`${API_URL}/api/disputes/fraud-reports/${r._id}`, { status: 'CONFIRMED_TAKEDOWN', rejectProduct: true }, authHeaders);
                        toast.success('Contrefaçon confirmée — produit retiré');
                        fetchDisputes();
                      }}
                      className="px-3 py-1.5 bg-red-600 text-white rounded-lg font-bold"
                    >
                      Retirer le produit
                    </button>
                    <button
                      onClick={async () => {
                        await axios.put(`${API_URL}/api/disputes/fraud-reports/${r._id}`, { status: 'DISMISSED' }, authHeaders);
                        fetchDisputes();
                      }}
                      className="px-3 py-1.5 bg-gray-200 text-gray-700 rounded-lg font-bold"
                    >
                      Classer
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filtres */}
      <div className="bg-white rounded-xl p-4 shadow-sm flex flex-wrap gap-2">
        {[
          { val: 'ALL', label: 'Tous' },
          { val: 'OPEN', label: 'Ouverts' },
          { val: 'UNDER_REVIEW', label: 'En examen' },
          { val: 'RESOLVED_BUYER_REFUNDED', label: 'Remboursés' },
          { val: 'RESOLVED_VENDOR_PAID', label: 'Fonds libérés vendeur' },
          { val: 'REJECTED', label: 'Rejetés' }
        ].map((f) => (
          <button
            key={f.val}
            onClick={() => setStatusFilter(f.val)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              statusFilter === f.val ? 'bg-orange-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader className="w-8 h-8 animate-spin text-orange-500" />
        </div>
      ) : disputes.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-gray-100">
          <CheckCircle size={44} className="mx-auto text-emerald-400 mb-3" />
          <p className="text-gray-500 font-medium">Aucun litige dans cette catégorie.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {disputes.map((d) => (
            <div key={d._id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-gray-900">
                      Commande #{d.order?.orderNumber || d.order?._id?.slice(-8)}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      d.status === 'OPEN' || d.status === 'UNDER_REVIEW'
                        ? 'bg-red-100 text-red-700'
                        : d.status === 'RESOLVED_BUYER_REFUNDED'
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}>
                      {d.status}
                    </span>
                    <span className="text-xs bg-gray-100 px-2 py-0.5 rounded-full text-gray-600 font-medium">
                      {d.reason}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    Acheteur : <strong>{d.buyer?.fullName || d.buyer?.email}</strong> • Vendeur : <strong>{d.vendor?.shopName}</strong> • Montant : <strong>{formatPrice(d.order?.totalAmount)}</strong>
                  </p>
                </div>

                {(d.status === 'OPEN' || d.status === 'UNDER_REVIEW') && (
                  <button
                    onClick={() => openResolveModal(d)}
                    className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                  >
                    <DollarSign size={14} /> Trancher / Rembourser
                  </button>
                )}
              </div>

              <div className="bg-gray-50 rounded-xl p-3 text-sm text-gray-700 space-y-2">
                <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                  <span className="px-2 py-0.5 rounded bg-gray-200 text-gray-800">
                    Ouvert par : {d.openedByRole || 'BUYER'}
                  </span>
                  {d.isCrossBorder && (
                    <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">✈️ International / Tripartite</span>
                  )}
                  {d.payoutFrozen && (
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">🔒 Reversement gelé</span>
                  )}
                </div>
                <p>{d.description}</p>
                {((d.evidencePhotos && d.evidencePhotos.length > 0) || (d.attachments && d.attachments.length > 0)) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {[...new Set([...(d.evidencePhotos || []), ...(d.attachments || [])])].map((url, idx) => (
                      <a key={idx} href={url} target="_blank" rel="noopener noreferrer" className="text-xs px-2.5 py-1 bg-white border border-blue-200 text-blue-700 rounded-lg font-semibold hover:bg-blue-50">
                        📎 Preuve #{idx + 1}
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {(d.status === 'OPEN' || d.status === 'UNDER_REVIEW') && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const txt = e.currentTarget.msg.value.trim();
                    if (!txt) return;
                    const formEl = e.currentTarget;
                    try {
                      await axios.post(`${API_URL}/api/disputes/${d._id}/messages`, { text: txt }, authHeaders);
                      formEl.reset();
                      toast.success('Message envoyé aux parties');
                      fetchDisputes();
                    } catch (err) {
                      toast.error('Erreur envoi message');
                    }
                  }}
                  className="flex gap-2 text-xs"
                >
                  <input name="msg" type="text" placeholder="Contacter l'acheteur, le vendeur ou le transitaire..." className="flex-1 px-3 py-1.5 border rounded-xl" />
                  <button type="submit" className="px-3 py-1.5 bg-gray-900 text-white rounded-xl font-bold">
                    Envoyer
                  </button>
                </form>
              )}

              {d.resolution?.decision && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900">
                  <strong>Décision :</strong> {d.resolution.decision}
                  {d.resolution.refundAmount > 0 ? ` — Remboursement : ${formatPrice(d.resolution.refundAmount)}` : ''}
                  {d.resolution.note ? ` — Note : ${d.resolution.note}` : ''}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Modal Résolution */}
      {resolveModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h3 className="text-lg font-bold text-gray-900 mb-3">Résoudre le litige</h3>
            <p className="text-xs text-gray-500 mb-4">
              Commande #{resolveModal.order?.orderNumber || resolveModal.order?._id?.slice(-8)} — Montant total : {formatPrice(resolveModal.order?.totalAmount)}
            </p>
            <form onSubmit={handleResolve} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Décision</label>
                <select
                  value={resolveForm.decision}
                  onChange={(e) => setResolveForm({ ...resolveForm, decision: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                >
                  <option value="REFUND_FULL">Remboursement intégral de l'acheteur</option>
                  <option value="REFUND_PARTIAL">Remboursement partiel de l'acheteur</option>
                  <option value="RELEASE_FUNDS">Libérer les fonds au vendeur</option>
                  <option value="DISMISSED">Rejeter le litige</option>
                </select>
              </div>
              {resolveForm.decision === 'REFUND_PARTIAL' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Montant remboursé (FCFA)</label>
                  <input
                    type="number"
                    min={0}
                    max={resolveModal.order?.totalAmount || 99999999}
                    value={resolveForm.refundAmount}
                    onChange={(e) => setResolveForm({ ...resolveForm, refundAmount: Number(e.target.value) })}
                    className="w-full px-3 py-2 border rounded-xl text-sm"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Note de résolution</label>
                <textarea
                  rows={3}
                  value={resolveForm.note}
                  onChange={(e) => setResolveForm({ ...resolveForm, note: e.target.value })}
                  placeholder="Justification de la décision..."
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResolveModal(null)} className="px-4 py-2 border rounded-xl text-xs font-semibold">
                  Annuler
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 bg-orange-600 text-white rounded-xl text-xs font-bold">
                  {submitting ? 'Traitement...' : 'Confirmer la décision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Disputes;
