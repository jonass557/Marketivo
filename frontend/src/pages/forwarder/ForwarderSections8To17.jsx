import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText, ShieldCheck, AlertTriangle, Download, Upload, CheckCircle, Truck,
  Key, RefreshCw, MapPin, UserPlus, Users, MessageSquare, Send, Search, Archive,
  Wallet, DollarSign, ShieldAlert, Star, BarChart3, Settings, Lock, Bell,
  Clock, Camera, Eye, Plus, Trash2, X, ExternalLink, Printer, Edit3
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config/api';
import { useUploadHelper } from './ForwarderSections1To7';

// ======================================================
// COMPOSANT SIGNATURE ÉLECTRONIQUE (HTML5 Canvas)
// ======================================================
const SignaturePad = ({ value, onChange }) => {
  const canvasRef = useRef(null);
  const [drawing, setDrawing] = useState(false);

  const getCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height
    };
  };

  const startDraw = (e) => {
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = getCoords(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDrawing(true);
  };

  const draw = (e) => {
    if (!drawing) return;
    if (e.touches) e.preventDefault();
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => {
    if (!drawing) return;
    setDrawing(false);
    onChange(canvasRef.current.toDataURL('image/png'));
  };

  const clearPad = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    onChange('');
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span>Signature électronique du destinataire</span>
        <button type="button" onClick={clearPad} className="text-red-600 font-semibold hover:underline">
          Effacer
        </button>
      </div>
      <canvas
        ref={canvasRef}
        width={320}
        height={90}
        onMouseDown={startDraw}
        onMouseMove={draw}
        onMouseUp={endDraw}
        onMouseLeave={endDraw}
        onTouchStart={startDraw}
        onTouchMove={draw}
        onTouchEnd={endDraw}
        className="w-full h-24 bg-white border border-dashed border-slate-300 rounded-lg cursor-crosshair touch-none"
      />
      {value && <p className="text-[10px] text-emerald-600 font-bold">✓ Signature enregistrée</p>}
    </div>
  );
};

// ======================================================
// SECTION 8 : FORMALITÉS DOUANIÈRES
// ======================================================
const CUSTOMS_STATUS_OPTIONS = [
  { value: 'DOCUMENTS_PENDING', label: 'Documents en attente' },
  { value: 'DOCUMENTS_INCOMPLETE', label: 'Documents incomplets' },
  { value: 'IN_PROGRESS', label: 'Déclaration en cours' },
  { value: 'IN_INSPECTION', label: 'En inspection' },
  { value: 'TAX_PAYMENT_REQUIRED', label: 'Taxes à payer' },
  { value: 'CLEARED', label: 'Dédouanement terminé' },
  { value: 'RELEASED', label: 'Marchandise libérée' },
  { value: 'CUSTOMS_BLOCKED', label: 'Blocage douanier' }
];

export const CustomsSection = ({ shipments = [], token, toast, formatPrice, onRefresh }) => {
  const { uploading, uploadFile } = useUploadHelper(token, toast);
  const [selectedId, setSelectedId] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    status: 'IN_PROGRESS',
    handlerType: 'FORWARDER',
    brokerName: '',
    brokerLicenseNumber: '',
    dutiesAndTaxesPaidXaf: '',
    taxReceiptUrl: '',
    declarationDocUrl: '',
    notes: '',
    extraFeeAmount: '',
    extraFeeReason: ''
  });
  const [extraDoc, setExtraDoc] = useState({ type: 'COMMERCIAL_INVOICE', name: '', url: '' });

  const selected = shipments.find((s) => s._id === selectedId) || shipments[0] || null;

  useEffect(() => {
    if (selected) {
      setSelectedId(selected._id);
      setForm({
        status: selected.customsClearance?.status || 'DOCUMENTS_PENDING',
        handlerType: selected.customsClearance?.handlerType || 'FORWARDER',
        brokerName: selected.customsClearance?.brokerName || '',
        brokerLicenseNumber: selected.customsClearance?.brokerLicenseNumber || '',
        dutiesAndTaxesPaidXaf: selected.customsClearance?.dutiesAndTaxesPaidXaf || '',
        taxReceiptUrl: selected.customsClearance?.taxReceiptUrl || '',
        declarationDocUrl: selected.customsClearance?.declarationDocUrl || '',
        notes: selected.customsClearance?.notes || '',
        extraFeeAmount: '',
        extraFeeReason: ''
      });
    }
  }, [selected?._id]);

  const filtered = shipments.filter((s) =>
    statusFilter === 'ALL' ? true : (s.customsClearance?.status || 'DOCUMENTS_PENDING') === statusFilter
  );

  const handleSaveCustoms = async (e) => {
    e.preventDefault();
    if (!selected) return;
    try {
      setSaving(true);
      await axios.put(`${API_URL}/api/shipments/${selected._id}/customs`, {
        ...form,
        dutiesAndTaxesPaidXaf: Number(form.dutiesAndTaxesPaidXaf) || 0,
        extraFeeAmount: Number(form.extraFeeAmount) || 0
      }, { headers: { Authorization: `Bearer ${token}` } });
      toast.success('Formalités douanières mises à jour et acheteur notifié');
      setForm((p) => ({ ...p, extraFeeAmount: '', extraFeeReason: '' }));
      onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour douane');
    } finally {
      setSaving(false);
    }
  };

  const handleAttachDoc = async (e) => {
    e.preventDefault();
    if (!selected || !extraDoc.url) {
      toast.error('Veuillez téléverser un document');
      return;
    }
    try {
      await axios.post(`${API_URL}/api/shipments/${selected._id}/documents`, {
        name: extraDoc.name || extraDoc.type,
        type: extraDoc.type,
        url: extraDoc.url
      }, { headers: { Authorization: `Bearer ${token}` } });
      toast.success('Document ajouté au dossier douanier');
      setExtraDoc({ type: 'COMMERCIAL_INVOICE', name: '', url: '' });
      onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur ajout document');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap gap-2 items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setStatusFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold ${statusFilter === 'ALL' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}
          >
            Tous ({shipments.length})
          </button>
          {CUSTOMS_STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setStatusFilter(opt.value)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold ${statusFilter === opt.value ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-600'}`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Liste des dossiers */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 max-h-[650px] overflow-y-auto">
          <h3 className="font-bold text-sm text-slate-900 mb-2">Dossiers douaniers</h3>
          {filtered.map((s) => {
            const cStatus = s.customsClearance?.status || 'DOCUMENTS_PENDING';
            const blocked = cStatus === 'CUSTOMS_BLOCKED';
            return (
              <button
                key={s._id}
                onClick={() => setSelectedId(s._id)}
                className={`w-full text-left p-3 rounded-xl border transition ${
                  selected?._id === s._id ? 'border-indigo-500 bg-indigo-50/70' : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-xs text-slate-900">{s.folderNumber || s.reference}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    blocked ? 'bg-red-100 text-red-700' :
                    ['CLEARED', 'RELEASED'].includes(cStatus) ? 'bg-emerald-100 text-emerald-700' :
                    'bg-amber-100 text-amber-800'
                  }`}>
                    {CUSTOMS_STATUS_OPTIONS.find((o) => o.value === cStatus)?.label || cStatus}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  {s.buyer?.fullName} • {s.originCountry || 'CN'} → {s.destinationCountry || 'CM'}
                </p>
                <p className="text-[10px] text-slate-400">
                  {s.customsClearance?.handlerType === 'LICENSED_BROKER' ? `Déclarant : ${s.customsClearance?.brokerName || 'Agréé'}` : 'Géré par le transitaire'}
                </p>
              </button>
            );
          })}
          {filtered.length === 0 && <p className="text-xs text-slate-400 py-6 text-center">Aucun dossier douanier.</p>}
        </div>

        {/* Formulaire détaillé douane */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          {selected ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">Douane — {selected.folderNumber || selected.reference}</h3>
                  <p className="text-xs text-slate-500">
                    Régime : <strong>{selected.customsClearance?.customsMode || 'DAP'}</strong> • Taxes enregistrées : <strong>{formatPrice(selected.customsClearance?.dutiesAndTaxesPaidXaf || 0)}</strong>
                  </p>
                </div>
                {selected.customsClearance?.status === 'CUSTOMS_BLOCKED' && (
                  <span className="px-3 py-1.5 bg-red-100 text-red-700 rounded-xl text-xs font-extrabold flex items-center gap-1.5">
                    <AlertTriangle size={14} /> BLOCAGE DOUANIER SIGNALÉ
                  </span>
                )}
              </div>

              <form onSubmit={handleSaveCustoms} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Statut formalités</label>
                    <select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))} className="w-full px-3 py-2 border rounded-xl bg-white">
                      {CUSTOMS_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Frais &amp; droits de dédouanement (FCFA)</label>
                    <input type="number" min="0" value={form.dutiesAndTaxesPaidXaf} onChange={(e) => setForm((p) => ({ ...p, dutiesAndTaxesPaidXaf: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
                  </div>
                </div>

                {/* Distinction Transitaire vs Déclarant en douane agréé */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <label className="font-bold text-slate-800 block">Prise en charge des formalités douanières</label>
                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" checked={form.handlerType === 'FORWARDER'} onChange={() => setForm((p) => ({ ...p, handlerType: 'FORWARDER' }))} />
                      <span className="font-semibold">Réalisées par le transitaire lui-même</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" checked={form.handlerType === 'LICENSED_BROKER'} onChange={() => setForm((p) => ({ ...p, handlerType: 'LICENSED_BROKER' }))} />
                      <span className="font-semibold">Confiées à un déclarant en douane agréé</span>
                    </label>
                  </div>
                  {form.handlerType === 'LICENSED_BROKER' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <input type="text" placeholder="Nom du déclarant agréé / Cabinet" value={form.brokerName} onChange={(e) => setForm((p) => ({ ...p, brokerName: e.target.value }))} className="px-3 py-2 border rounded-xl bg-white" />
                      <input type="text" placeholder="Numéro d'agrément douanier" value={form.brokerLicenseNumber} onChange={(e) => setForm((p) => ({ ...p, brokerLicenseNumber: e.target.value }))} className="px-3 py-2 border rounded-xl bg-white" />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 border border-dashed border-indigo-300 rounded-xl flex items-center justify-between gap-2">
                    <label className="cursor-pointer font-semibold text-indigo-700 flex items-center gap-1.5">
                      <Upload size={14} /> {form.declarationDocUrl ? '✓ Déclaration douanière jointe' : 'Joindre déclaration douanière'}
                      <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setForm((p) => ({ ...p, declarationDocUrl: u })))} />
                    </label>
                    {form.declarationDocUrl && (
                      <a href={form.declarationDocUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline flex items-center gap-1">
                        <Download size={12} /> Voir
                      </a>
                    )}
                  </div>
                  <div className="p-3 border border-dashed border-orange-300 rounded-xl flex items-center justify-between gap-2">
                    <label className="cursor-pointer font-semibold text-orange-700 flex items-center gap-1.5">
                      <Upload size={14} /> {form.taxReceiptUrl ? '✓ Quittance taxes jointe' : 'Joindre justificatif paiement taxes'}
                      <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setForm((p) => ({ ...p, taxReceiptUrl: u })))} />
                    </label>
                    {form.taxReceiptUrl && (
                      <a href={form.taxReceiptUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline flex items-center gap-1">
                        <Download size={12} /> Voir
                      </a>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input type="number" min="0" placeholder="Frais douaniers suppl. à approuver (FCFA)" value={form.extraFeeAmount} onChange={(e) => setForm((p) => ({ ...p, extraFeeAmount: e.target.value }))} className="px-3 py-2 border rounded-xl" />
                  <input type="text" placeholder="Motif des frais supplémentaires" value={form.extraFeeReason} onChange={(e) => setForm((p) => ({ ...p, extraFeeReason: e.target.value }))} className="px-3 py-2 border rounded-xl" />
                </div>

                <textarea rows={2} placeholder="Observations douanières / message à l'acheteur..." value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />

                <button type="submit" disabled={saving || uploading} className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold disabled:opacity-50">
                  {saving ? 'Enregistrement...' : 'Enregistrer & Notifier l\'acheteur'}
                </button>
              </form>

              {/* Documents attachés & ajout de factures commerciales / transport */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <h4 className="font-bold text-xs uppercase text-slate-600">Documents douaniers &amp; Factures commerciales</h4>
                <div className="flex flex-wrap gap-2">
                  {selected.vendorPreparation?.commercialInvoiceUrl && (
                    <a href={selected.vendorPreparation.commercialInvoiceUrl} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 bg-indigo-50 text-indigo-700 rounded-lg text-xs font-bold flex items-center gap-1">
                      <Download size={12} /> Facture commerciale vendeur
                    </a>
                  )}
                  {(selected.documents || []).map((d, i) => (
                    <a key={i} href={d.url} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 bg-slate-100 text-slate-800 rounded-lg text-xs font-semibold flex items-center gap-1">
                      <Download size={12} /> {d.name} ({d.type || d.docType})
                    </a>
                  ))}
                </div>
                <form onSubmit={handleAttachDoc} className="flex flex-wrap gap-2 items-center text-xs">
                  <select value={extraDoc.type} onChange={(e) => setExtraDoc((p) => ({ ...p, type: e.target.value }))} className="px-2.5 py-2 border rounded-xl bg-white">
                    <option value="COMMERCIAL_INVOICE">Facture commerciale</option>
                    <option value="BILL_OF_LADING">Document de transport / B/L</option>
                    <option value="CUSTOMS_DECLARATION">Déclaration / Mainlevée douane</option>
                    <option value="PACKING_LIST">Liste de colisage</option>
                  </select>
                  <input type="text" placeholder="Nom du document" value={extraDoc.name} onChange={(e) => setExtraDoc((p) => ({ ...p, name: e.target.value }))} className="px-3 py-2 border rounded-xl" />
                  <label className="px-3 py-2 border border-dashed border-slate-300 rounded-xl cursor-pointer font-semibold">
                    {extraDoc.url ? '✓ Prêt' : 'Téléverser fichier'}
                    <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setExtraDoc((p) => ({ ...p, url: u })))} />
                  </label>
                  <button type="submit" disabled={!extraDoc.url || uploading} className="px-4 py-2 bg-slate-900 text-white rounded-xl font-bold disabled:opacity-50">
                    Ajouter document
                  </button>
                </form>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-400 text-center py-12">Sélectionnez un dossier pour gérer ses formalités douanières.</p>
          )}
        </div>
      </div>
    </div>
  );
};

// ======================================================
// SECTIONS 9 & 11 : LIVRAISONS LOCALES & CONFIRMATION OTP
// ======================================================
export const DeliveriesSection = ({ shipments = [], drivers = [], token, toast, formatPrice, onRefresh }) => {
  const { uploading, uploadFile } = useUploadHelper(token, toast);
  const [selectedId, setSelectedId] = useState('');
  const [planForm, setPlanForm] = useState({
    deliveryOption: 'HOME_DELIVERY',
    agencyAddress: '',
    driverRecordId: '',
    localDriverName: '',
    localDriverPhone: '',
    deliveryAgentUserId: '',
    localDeliveryFeeXaf: '',
    estimatedDeliveryDate: ''
  });
  const [otpInput, setOtpInput] = useState('');
  const [proofPhotoUrl, setProofPhotoUrl] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [failReason, setFailReason] = useState('');
  const [failNote, setFailNote] = useState('');
  const [busy, setBusy] = useState(false);

  const deliverable = shipments.filter((s) => !['CANCELLED', 'WAITING_FORWARDER_CHOICE'].includes(s.status));
  const selected = deliverable.find((s) => s._id === selectedId) || deliverable[0] || null;

  useEffect(() => {
    if (selected) {
      setSelectedId(selected._id);
      setPlanForm({
        deliveryOption: selected.localDelivery?.deliveryOption || 'HOME_DELIVERY',
        agencyAddress: selected.localDelivery?.agencyAddress || '',
        driverRecordId: selected.localDelivery?.driverRecordId || '',
        localDriverName: selected.localDelivery?.localDriverName || '',
        localDriverPhone: selected.localDelivery?.localDriverPhone || '',
        deliveryAgentUserId: selected.localDelivery?.deliveryAgentUserId || '',
        localDeliveryFeeXaf: selected.localDelivery?.localDeliveryFeeXaf || '',
        estimatedDeliveryDate: selected.localDelivery?.estimatedDeliveryDate || ''
      });
    }
  }, [selected?._id]);

  const onSelectDriverRecord = (recId) => {
    const drv = drivers.find((d) => d._id === recId);
    if (drv) {
      setPlanForm((p) => ({
        ...p,
        driverRecordId: drv._id,
        deliveryAgentUserId: drv.user?._id || drv.user || '',
        localDriverName: drv.fullName,
        localDriverPhone: drv.phone
      }));
    } else {
      setPlanForm((p) => ({ ...p, driverRecordId: '', deliveryAgentUserId: '' }));
    }
  };

  const handlePlanDelivery = async (e) => {
    e.preventDefault();
    if (!selected) return;
    try {
      setBusy(true);
      await axios.put(`${API_URL}/api/shipments/${selected._id}/local-delivery`, {
        ...planForm,
        localDeliveryFeeXaf: Number(planForm.localDeliveryFeeXaf) || 0
      }, { headers: { Authorization: `Bearer ${token}` } });
      toast.success('Livraison locale planifiée & code OTP envoyé à l\'acheteur');
      onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur planification livraison');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!selected) return;
    try {
      setBusy(true);
      await axios.post(`${API_URL}/api/shipments/${selected._id}/confirm-delivery`, {
        deliveryCode: otpInput.trim(),
        deliveryProofPhotoUrl: proofPhotoUrl,
        signatureDataUrl
      }, { headers: { Authorization: `Bearer ${token}` } });
      toast.success('Code OTP vérifié côté serveur ! Livraison confirmée.');
      setOtpInput('');
      setProofPhotoUrl('');
      setSignatureDataUrl('');
      onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Code OTP invalide');
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (!selected) return;
    try {
      setBusy(true);
      await axios.post(`${API_URL}/api/shipments/${selected._id}/otp/resend`, {}, { headers: { Authorization: `Bearer ${token}` } });
      toast.success('Un nouveau code OTP a été envoyé à l\'acheteur');
      onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible de renvoyer le code OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleFailedAttempt = async (e) => {
    e.preventDefault();
    if (!selected || !failReason.trim()) return;
    try {
      setBusy(true);
      await axios.post(`${API_URL}/api/shipments/${selected._id}/delivery-attempt`, {
        reason: failReason.trim(),
        note: failNote.trim()
      }, { headers: { Authorization: `Bearer ${token}` } });
      toast.success('Tentative de livraison infructueuse enregistrée');
      setFailReason('');
      setFailNote('');
      onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur enregistrement tentative');
    } finally {
      setBusy(false);
    }
  };

  const isLocked = selected?.otpLockedUntil && new Date(selected.otpLockedUntil) > new Date();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 max-h-[700px] overflow-y-auto">
        <h3 className="font-bold text-sm text-slate-900 mb-2">Colis &amp; Livraisons finales ({deliverable.length})</h3>
        {deliverable.map((s) => (
          <button
            key={s._id}
            onClick={() => setSelectedId(s._id)}
            className={`w-full text-left p-3 rounded-xl border transition ${
              selected?._id === s._id ? 'border-indigo-500 bg-indigo-50/70' : 'border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-xs">{s.folderNumber || s.reference}</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{s.status}</span>
            </div>
            <p className="text-[11px] text-slate-600 mt-1">{s.buyer?.fullName} • {s.buyer?.phone || s.shippingAddress?.phone}</p>
            <p className="text-[10px] text-slate-400">{s.localDelivery?.localDriverName ? `Livreur : ${s.localDelivery.localDriverName}` : 'Livreur non affecté'}</p>
          </button>
        ))}
      </div>

      <div className="lg:col-span-2 space-y-6">
        {selected ? (
          <>
            {/* Infos destinataire & Planification */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">Planification Livraison — {selected.folderNumber || selected.reference}</h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Destinataire : <strong>{selected.buyer?.fullName}</strong> ({selected.buyer?.phone || selected.shippingAddress?.phone}) • {selected.shippingAddress?.city}, {selected.shippingAddress?.street}
                  </p>
                </div>
                {selected.localDelivery?.localDeliveryFeeXaf > 0 && (
                  <span className="px-3 py-1 bg-indigo-50 text-indigo-700 rounded-full text-xs font-bold">
                    Frais : {formatPrice(selected.localDelivery.localDeliveryFeeXaf)}
                  </span>
                )}
              </div>

              <form onSubmit={handlePlanDelivery} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Mode de livraison</label>
                    <select value={planForm.deliveryOption} onChange={(e) => setPlanForm((p) => ({ ...p, deliveryOption: e.target.value }))} className="w-full px-3 py-2 border rounded-xl bg-white">
                      <option value="HOME_DELIVERY">Livraison à domicile</option>
                      <option value="AGENCY_PICKUP">Retrait en agence</option>
                      <option value="COLLECTION_POINT">Retrait en point de collecte</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Date planifiée</label>
                    <input type="text" placeholder="Ex: 28/12/2026" value={planForm.estimatedDeliveryDate} onChange={(e) => setPlanForm((p) => ({ ...p, estimatedDeliveryDate: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Frais de livraison (FCFA)</label>
                    <input type="number" min="0" value={planForm.localDeliveryFeeXaf} onChange={(e) => setPlanForm((p) => ({ ...p, localDeliveryFeeXaf: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
                  </div>
                </div>

                {planForm.deliveryOption === 'HOME_DELIVERY' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Affecter un de vos livreurs</label>
                      <select value={planForm.driverRecordId} onChange={(e) => onSelectDriverRecord(e.target.value)} className="w-full px-3 py-2 border rounded-xl bg-white">
                        <option value="">— Saisie manuelle —</option>
                        {drivers.filter((d) => d.isActive).map((d) => (
                          <option key={d._id} value={d._id}>{d.fullName} ({d.city} • {d.vehicleType})</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Nom du livreur</label>
                      <input type="text" value={planForm.localDriverName} onChange={(e) => setPlanForm((p) => ({ ...p, localDriverName: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Téléphone livreur</label>
                      <input type="text" value={planForm.localDriverPhone} onChange={(e) => setPlanForm((p) => ({ ...p, localDriverPhone: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
                    </div>
                  </div>
                ) : (
                  <input type="text" placeholder="Adresse complète de l'agence ou du point de collecte" value={planForm.agencyAddress} onChange={(e) => setPlanForm((p) => ({ ...p, agencyAddress: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
                )}

                <button type="submit" disabled={busy} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold">
                  Planifier / Mettre à jour &amp; Générer OTP acheteur
                </button>
              </form>
            </div>

            {/* Confirmation OTP + Preuve photo + Signature */}
            {!['DELIVERED', 'COMPLETED'].includes(selected.status) ? (
              <div className="bg-white border border-emerald-200 rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                      <Key className="text-emerald-600" size={18} /> Confirmation sécurisée par Code OTP (Section 11)
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Le code secret n&apos;est visible que par l&apos;acheteur. Saisissez le code communiqué lors de la remise.
                    </p>
                  </div>
                  <button type="button" onClick={handleResendOtp} disabled={busy} className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1">
                    <RefreshCw size={13} /> Renvoyer un nouveau code OTP
                  </button>
                </div>

                {isLocked && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-bold">
                    Blocage temporaire après plusieurs tentatives erronées jusqu&apos;à {new Date(selected.otpLockedUntil).toLocaleTimeString('fr-FR')}. Renvoyez un code pour réinitialiser.
                  </div>
                )}

                <form onSubmit={handleVerifyOtp} className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                    <div className="space-y-3">
                      <input
                        type="text"
                        maxLength={6}
                        placeholder="Code OTP à 6 chiffres"
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value)}
                        className="w-full px-4 py-2.5 border border-slate-300 rounded-xl font-mono text-base tracking-widest text-center"
                        required
                      />
                      <label className="block px-3 py-2 border border-dashed border-emerald-300 rounded-xl text-center font-semibold text-emerald-700 cursor-pointer hover:bg-emerald-50">
                        <Camera size={14} className="inline mr-1" />
                        {proofPhotoUrl ? '✓ Photo de réception jointe' : 'Ajouter photo de réception'}
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], setProofPhotoUrl)} />
                      </label>
                    </div>
                    <SignaturePad value={signatureDataUrl} onChange={setSignatureDataUrl} />
                  </div>

                  <button type="submit" disabled={busy || uploading || otpInput.trim().length !== 6} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold disabled:opacity-50">
                    Valider le code OTP &amp; Confirmer la livraison
                  </button>
                </form>

                {/* Tentative infructueuse */}
                <form onSubmit={handleFailedAttempt} className="pt-4 border-t border-slate-100 flex flex-wrap gap-2 items-center text-xs">
                  <input type="text" placeholder="Motif tentative infructueuse (client absent...)" value={failReason} onChange={(e) => setFailReason(e.target.value)} className="flex-1 min-w-[200px] px-3 py-2 border rounded-xl" />
                  <input type="text" placeholder="Note complémentaire" value={failNote} onChange={(e) => setFailNote(e.target.value)} className="px-3 py-2 border rounded-xl" />
                  <button type="submit" disabled={busy || !failReason.trim()} className="px-4 py-2 bg-amber-100 hover:bg-amber-200 text-amber-800 rounded-xl font-bold">
                    Signaler échec livraison
                  </button>
                </form>
              </div>
            ) : (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-800 font-bold flex items-center justify-between">
                <span>✓ Colis remis et confirmé par OTP ({selected.localDelivery?.confirmedAt ? new Date(selected.localDelivery.confirmedAt).toLocaleString('fr-FR') : 'Validé'})</span>
                {selected.localDelivery?.signatureDataUrl && (
                  <img src={selected.localDelivery.signatureDataUrl} alt="Signature" className="h-10 bg-white rounded border px-1" />
                )}
              </div>
            )}

            {/* Historique des validations OTP & tentatives */}
            {((selected.otpValidationHistory || []).length > 0 || (selected.localDelivery?.failedAttempts || []).length > 0) && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
                <h4 className="font-bold text-slate-800">Historique des validations OTP &amp; tentatives</h4>
                {(selected.otpValidationHistory || []).map((v, i) => (
                  <div key={i} className="flex justify-between p-2 rounded-lg bg-slate-50">
                    <span className={v.success ? 'text-emerald-700 font-bold' : 'text-red-600 font-semibold'}>
                      {v.success ? '✓ OTP Validé' : `✗ Échec (${v.note})`}
                    </span>
                    <span className="text-slate-400">{new Date(v.attemptedAt).toLocaleString('fr-FR')}</span>
                  </div>
                ))}
                {(selected.localDelivery?.failedAttempts || []).map((fa, i) => (
                  <div key={`fa-${i}`} className="flex justify-between p-2 rounded-lg bg-amber-50">
                    <span className="text-amber-800 font-semibold">⚠ Tentative infructueuse : {fa.reason}</span>
                    <span className="text-slate-400">{new Date(fa.attemptedAt).toLocaleString('fr-FR')}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-400 text-center py-12">Aucune livraison locale active.</p>
        )}
      </div>
    </div>
  );
};

// ======================================================
// SECTION 10 : GESTION DES LIVREURS DU TRANSITAIRE
// ======================================================
export const DriversSection = ({ drivers = [], token, toast, onRefresh }) => {
  const { uploading, uploadFile } = useUploadHelper(token, toast);
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState({
    fullName: '', email: '', password: '', photo: '', phone: '',
    idDocumentNumber: '', idDocumentUrl: '', city: '', vehicleType: 'MOTO', address: ''
  });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      if (editingId) {
        await axios.put(`${API_URL}/api/forwarder-hub/drivers/${editingId}`, form, {
          headers: { Authorization: `Bearer ${token}` }
        });
        toast.success('Livreur mis à jour');
      } else {
        await axios.post(`${API_URL}/api/forwarder-hub/drivers`, form, {
          headers: { Authorization: `Bearer ${token}` }
        });
        toast.success('Livreur créé avec son espace personnel restreint !');
      }
      setEditingId('');
      setForm({ fullName: '', email: '', password: '', photo: '', phone: '', idDocumentNumber: '', idDocumentUrl: '', city: '', vehicleType: 'MOTO', address: '' });
      onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur enregistrement livreur');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (drv) => {
    try {
      await axios.put(`${API_URL}/api/forwarder-hub/drivers/${drv._id}`, { isActive: !drv.isActive }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.success(drv.isActive ? 'Compte livreur suspendu' : 'Compte livreur réactivé');
      onRefresh();
    } catch (err) {
      toast.error('Erreur mise à jour statut');
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
            <UserPlus size={18} className="text-indigo-600" />
            {editingId ? 'Modifier le livreur' : 'Ajouter un livreur dédié'}
          </h3>
          {editingId && (
            <button type="button" onClick={() => { setEditingId(''); setForm({ fullName: '', email: '', password: '', photo: '', phone: '', idDocumentNumber: '', idDocumentUrl: '', city: '', vehicleType: 'MOTO', address: '' }); }} className="text-slate-500 underline">
              Annuler modification
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input type="text" required placeholder="Nom complet *" value={form.fullName} onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))} className="px-3 py-2 border rounded-xl" />
          <input type="text" required placeholder="Téléphone *" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} className="px-3 py-2 border rounded-xl" />
          {!editingId && (
            <>
              <input type="email" required placeholder="Email connexion livreur *" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} className="px-3 py-2 border rounded-xl" />
              <input type="password" required placeholder="Mot de passe initial *" value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} className="px-3 py-2 border rounded-xl" />
            </>
          )}
          <input type="text" required placeholder="Ville de travail *" value={form.city} onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))} className="px-3 py-2 border rounded-xl" />
          <select value={form.vehicleType} onChange={(e) => setForm((p) => ({ ...p, vehicleType: e.target.value }))} className="px-3 py-2 border rounded-xl bg-white">
            <option value="MOTO">Moto</option>
            <option value="VOITURE">Voiture</option>
            <option value="CAMIONNETTE">Camionnette</option>
            <option value="VELO">Vélo</option>
            <option value="AUTRE">Autre</option>
          </select>
          <input type="text" placeholder="N° Pièce d'identité (CNI/Passeport)" value={form.idDocumentNumber} onChange={(e) => setForm((p) => ({ ...p, idDocumentNumber: e.target.value }))} className="px-3 py-2 border rounded-xl" />
          <input type="text" placeholder="Adresse complète" value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} className="px-3 py-2 border rounded-xl" />
        </div>
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <div className="flex flex-wrap gap-2">
            <label className="px-3 py-2 border border-dashed border-slate-300 rounded-xl cursor-pointer font-semibold">
              {form.photo ? '✓ Photo profil' : 'Uploader photo'}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setForm((p) => ({ ...p, photo: u })))} />
            </label>
            <label className="px-3 py-2 border border-dashed border-slate-300 rounded-xl cursor-pointer font-semibold">
              {form.idDocumentUrl ? '✓ Pièce ID jointe' : 'Uploader pièce d\'identité'}
              <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setForm((p) => ({ ...p, idDocumentUrl: u })))} />
            </label>
          </div>
          <button type="submit" disabled={saving || uploading} className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold">
            {saving ? 'Enregistrement...' : editingId ? 'Mettre à jour' : 'Créer le compte livreur'}
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {drivers.map((d) => (
          <div key={d._id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                  {d.photo ? <img src={d.photo} alt={d.fullName} className="w-full h-full object-cover" /> : <Users size={20} className="text-slate-400" />}
                </div>
                <div>
                  <h4 className="font-extrabold text-sm text-slate-900">{d.fullName}</h4>
                  <p className="text-xs text-slate-500">{d.phone} • {d.city}</p>
                  <p className="text-[11px] text-slate-400">{d.email}</p>
                </div>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${d.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                {d.isActive ? 'Actif' : 'Suspendu'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-xl p-2 text-xs">
              <div><p className="text-[10px] text-slate-500">Assignées</p><p className="font-extrabold">{d.totalAssigned || 0}</p></div>
              <div><p className="text-[10px] text-slate-500">Livrées</p><p className="font-extrabold text-emerald-600">{d.totalDelivered || 0}</p></div>
              <div><p className="text-[10px] text-slate-500">Moyen</p><p className="font-bold">{d.vehicleType}</p></div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={() => {
                  setEditingId(d._id);
                  setForm({
                    fullName: d.fullName, email: d.email, password: '', photo: d.photo || '', phone: d.phone,
                    idDocumentNumber: d.idDocumentNumber || '', idDocumentUrl: d.idDocumentUrl || '',
                    city: d.city, vehicleType: d.vehicleType || 'MOTO', address: d.address || ''
                  });
                }}
                className="text-indigo-600 font-bold hover:underline flex items-center gap-1"
              >
                <Edit3 size={12} /> Modifier
              </button>
              <button
                type="button"
                onClick={() => toggleActive(d)}
                className={`px-3 py-1 rounded-lg font-bold ${d.isActive ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}
              >
                {d.isActive ? 'Suspendre' : 'Réactiver'}
              </button>
            </div>
          </div>
        ))}
        {drivers.length === 0 && (
          <div className="col-span-full bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center text-sm text-slate-400">
            Aucun livreur enregistré. Ajoutez vos livreurs pour leur affecter les remises finales.
          </div>
        )}
      </div>
    </div>
  );
};

// ======================================================
// SECTION 12 : MESSAGERIE INTÉGRÉE (Dossiers + Direct)
// ======================================================
export const MessagingSection = ({ shipments = [], user, token, toast, onRefresh }) => {
  const { uploading, uploadFile } = useUploadHelper(token, toast);
  const [mode, setMode] = useState('shipments'); // 'shipments' | 'direct'
  const [contacts, setContacts] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [activeConv, setActiveConv] = useState(null);
  const [directMsgs, setDirectMsgs] = useState([]);
  const [archivedIds, setArchivedIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem('fwd_archived_chats') || '[]'); } catch { return []; }
  });
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedShipId, setSelectedShipId] = useState(shipments[0]?._id || '');
  const [msgText, setMsgText] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [sending, setSending] = useState(false);

  const selectedShip = shipments.find((s) => s._id === selectedShipId) || shipments[0] || null;

  const loadDirect = async () => {
    try {
      const [cRes, convRes] = await Promise.all([
        axios.get(`${API_URL}/api/forwarder-hub/contacts`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${API_URL}/api/chat/conversations`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      setContacts(cRes.data || []);
      setConversations(convRes.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => { loadDirect(); }, []);

  const openConversation = async (conv) => {
    setActiveConv(conv);
    try {
      const { data } = await axios.get(`${API_URL}/api/chat/conversations/${conv._id}/messages`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setDirectMsgs(data.messages || data || []);
    } catch (err) {
      toast.error('Impossible de charger les messages');
    }
  };

  const startDirectWith = async (recipientId) => {
    try {
      const { data } = await axios.post(`${API_URL}/api/chat/conversations`, { recipientId }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setMode('direct');
      await loadDirect();
      await openConversation(data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur ouverture conversation');
    }
  };

  const toggleArchive = (id) => {
    const next = archivedIds.includes(id) ? archivedIds.filter((x) => x !== id) : [...archivedIds, id];
    setArchivedIds(next);
    localStorage.setItem('fwd_archived_chats', JSON.stringify(next));
  };

  const handleSendShipmentMsg = async (e) => {
    e.preventDefault();
    if (!selectedShip || (!msgText.trim() && !attachmentUrl)) return;
    try {
      setSending(true);
      await axios.post(`${API_URL}/api/shipments/${selectedShip._id}/messages`, {
        text: msgText.trim() || 'Pièce jointe envoyée',
        attachments: attachmentUrl ? [attachmentUrl] : []
      }, { headers: { Authorization: `Bearer ${token}` } });
      setMsgText('');
      setAttachmentUrl('');
      onRefresh();
    } catch (err) {
      toast.error('Erreur envoi message');
    } finally {
      setSending(false);
    }
  };

  const handleSendDirectMsg = async (e) => {
    e.preventDefault();
    if (!activeConv || (!msgText.trim() && !attachmentUrl)) return;
    try {
      setSending(true);
      await axios.post(`${API_URL}/api/chat/conversations/${activeConv._id}/messages`, {
        text: msgText.trim(),
        type: attachmentUrl ? 'image' : 'text',
        attachment: attachmentUrl || null
      }, { headers: { Authorization: `Bearer ${token}` } });
      setMsgText('');
      setAttachmentUrl('');
      await openConversation(activeConv);
    } catch (err) {
      toast.error('Erreur envoi message direct');
    } finally {
      setSending(false);
    }
  };

  const filteredShipments = shipments.filter((s) => {
    const isArch = archivedIds.includes(s._id);
    if (showArchived ? !isArch : isArch) return false;
    const q = search.toLowerCase();
    return !q || (s.folderNumber || s.reference || '').toLowerCase().includes(q) || s.buyer?.fullName?.toLowerCase().includes(q) || s.vendor?.fullName?.toLowerCase().includes(q);
  });

  const filteredConvs = conversations.filter((c) => {
    const isArch = archivedIds.includes(c._id);
    if (showArchived ? !isArch : isArch) return false;
    const q = search.toLowerCase();
    return !q || c.otherParticipant?.fullName?.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap gap-3 items-center justify-between">
        <div className="flex gap-2">
          <button onClick={() => setMode('shipments')} className={`px-4 py-2 rounded-xl text-xs font-bold ${mode === 'shipments' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}`}>
            Fils Tripartites Dossiers ({shipments.length})
          </button>
          <button onClick={() => setMode('direct')} className={`px-4 py-2 rounded-xl text-xs font-bold ${mode === 'direct' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}`}>
            Messagerie Directe (Acheteurs / Vendeurs / Livreurs / Admins)
          </button>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" placeholder="Rechercher..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 pr-3 py-1.5 border rounded-xl text-xs" />
          </div>
          <button onClick={() => setShowArchived((p) => !p)} className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 ${showArchived ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
            <Archive size={13} /> {showArchived ? 'Archives' : 'Actifs'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 max-h-[560px] overflow-y-auto">
          {mode === 'shipments' ? (
            filteredShipments.map((s) => (
              <div key={s._id} onClick={() => setSelectedShipId(s._id)} className={`p-3 rounded-xl border cursor-pointer transition ${selectedShip?._id === s._id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-xs">{s.folderNumber || s.reference}</span>
                  <button type="button" onClick={(e) => { e.stopPropagation(); toggleArchive(s._id); }} className="text-slate-400 hover:text-amber-600" title="Archiver/Désarchiver">
                    <Archive size={13} />
                  </button>
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">{s.buyer?.fullName} ↔ {s.vendor?.fullName}</p>
                <p className="text-[10px] text-slate-400">{(s.threePartyMessages || s.messages || []).length} message(s)</p>
              </div>
            ))
          ) : (
            <div className="space-y-4">
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400 mb-2">Conversations ({filteredConvs.length})</p>
                <div className="space-y-1.5">
                  {filteredConvs.map((c) => (
                    <div key={c._id} onClick={() => openConversation(c)} className={`p-2.5 rounded-xl border cursor-pointer flex items-center justify-between ${activeConv?._id === c._id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200'}`}>
                      <div>
                        <p className="text-xs font-bold text-slate-900">{c.otherParticipant?.fullName || 'Contact'}</p>
                        <p className="text-[10px] text-slate-500">{c.otherParticipant?.role} • {c.lastMessage?.text?.slice(0, 32)}</p>
                      </div>
                      <button type="button" onClick={(e) => { e.stopPropagation(); toggleArchive(c._id); }} className="text-slate-400 hover:text-amber-600">
                        <Archive size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400 mb-2">Démarrer avec un contact</p>
                <div className="space-y-1.5">
                  {contacts.filter((c) => !search || c.name?.toLowerCase().includes(search.toLowerCase())).map((c) => (
                    <button key={c.userId} type="button" onClick={() => startDirectWith(c.userId)} className="w-full text-left p-2 rounded-xl border border-slate-100 hover:bg-slate-50 flex items-center justify-between text-xs">
                      <span><strong>{c.name}</strong> <span className="text-[10px] text-slate-400">({c.roleLabel}{c.shipmentRef ? ` • ${c.shipmentRef}` : ''})</span></span>
                      <MessageSquare size={13} className="text-indigo-600" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl flex flex-col h-[560px]">
          {mode === 'shipments' && selectedShip ? (
            <>
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-sm text-slate-900">Messagerie dossier {selectedShip.folderNumber || selectedShip.reference}</h4>
                  <p className="text-[11px] text-slate-500">Acheteur : {selectedShip.buyer?.fullName} • Vendeur : {selectedShip.vendor?.fullName}</p>
                </div>
                <Link to={`/shipments/${selectedShip._id}`} className="text-xs text-indigo-600 font-bold hover:underline">Ouvrir dossier</Link>
              </div>
              <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-50/50">
                {(selectedShip.threePartyMessages || selectedShip.messages || []).map((m, i) => (
                  <div key={i} className={`flex flex-col ${m.senderRole === 'FORWARDER' ? 'items-end' : 'items-start'}`}>
                    <span className="text-[10px] font-bold text-slate-500 mb-0.5">{m.senderName} ({m.senderRole})</span>
                    <div className={`max-w-[80%] px-3.5 py-2 rounded-2xl text-xs ${m.senderRole === 'FORWARDER' ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-800'}`}>
                      <p>{m.text}</p>
                      {(m.attachments || []).map((att, ai) => (
                        <a key={ai} href={att} target="_blank" rel="noopener noreferrer" className="underline block mt-1 text-[11px]">📎 Voir pièce jointe</a>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <form onSubmit={handleSendShipmentMsg} className="p-3 border-t border-slate-100 flex gap-2 items-center text-xs">
                <label className="p-2 border rounded-xl cursor-pointer text-slate-600 hover:bg-slate-50" title="Photo ou document">
                  <Upload size={15} />
                  <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], setAttachmentUrl)} />
                </label>
                <input type="text" placeholder={attachmentUrl ? '✓ Fichier prêt — Ajoutez un message...' : 'Message tripartite (acheteur & vendeur)...'} value={msgText} onChange={(e) => setMsgText(e.target.value)} className="flex-1 px-3 py-2 border rounded-xl" />
                <button type="submit" disabled={sending || uploading} className="px-4 py-2 bg-indigo-600 text-white rounded-xl font-bold flex items-center gap-1">
                  <Send size={13} /> Envoyer
                </button>
              </form>
            </>
          ) : mode === 'direct' && activeConv ? (
            <>
              <div className="p-4 border-b border-slate-100">
                <h4 className="font-bold text-sm text-slate-900">{activeConv.otherParticipant?.fullName}</h4>
                <p className="text-[11px] text-slate-500">{activeConv.otherParticipant?.role}</p>
              </div>
              <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-50/50">
                {directMsgs.map((m, i) => {
                  const isMe = (m.sender?._id || m.sender) === user._id;
                  return (
                    <div key={i} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                      <div className={`max-w-[80%] px-3.5 py-2 rounded-2xl text-xs ${isMe ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-800'}`}>
                        {m.text && <p>{m.text}</p>}
                        {m.attachment && <a href={m.attachment} target="_blank" rel="noopener noreferrer" className="underline block mt-1">📎 Pièce jointe</a>}
                      </div>
                    </div>
                  );
                })}
              </div>
              <form onSubmit={handleSendDirectMsg} className="p-3 border-t border-slate-100 flex gap-2 items-center text-xs">
                <label className="p-2 border rounded-xl cursor-pointer text-slate-600 hover:bg-slate-50">
                  <Upload size={15} />
                  <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], setAttachmentUrl)} />
                </label>
                <input type="text" placeholder="Écrire un message direct..." value={msgText} onChange={(e) => setMsgText(e.target.value)} className="flex-1 px-3 py-2 border rounded-xl" />
                <button type="submit" disabled={sending || uploading} className="px-4 py-2 bg-indigo-600 text-white rounded-xl font-bold flex items-center gap-1">
                  <Send size={13} /> Envoyer
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
              Sélectionnez un dossier ou un contact pour communiquer.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ======================================================
// SECTION 13 : GESTION FINANCIÈRE & RETRAITS
// ======================================================
export const FinancesSection = ({ finances, token, toast, formatPrice, onRefresh }) => {
  const [withdrawForm, setWithdrawForm] = useState({
    amount: '', operator: 'MTN', country: 'CM', settlementCurrency: 'XAF', phoneNumber: finances?.payoutDetails?.accountNumber || ''
  });
  const [withdrawing, setWithdrawing] = useState(false);
  const [myCards, setMyCards] = useState([]);

  useEffect(() => {
    if (!token) return;
    axios.get(`${API_URL}/api/ikeecard/my-cards`, { headers: { Authorization: `Bearer ${token}` } })
      .then(({ data }) => setMyCards((data?.cards || []).filter((c) => c.status !== 'frozen' && c.status !== 'failed')))
      .catch(() => {});
  }, [token]);

  const summary = finances?.summary || {};
  const available = summary.availableBalance || 0;

  const handleWithdraw = async (e) => {
    e.preventDefault();
    try {
      setWithdrawing(true);
      const { data } = await axios.post(`${API_URL}/api/wallet/forwarder/withdraw`, {
        ...withdrawForm,
        amount: Number(withdrawForm.amount)
      }, { headers: { Authorization: `Bearer ${token}` } });
      toast.success(data.message || 'Demande de retrait soumise');
      setWithdrawForm((p) => ({ ...p, amount: '' }));
      onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors du retrait');
    } finally {
      setWithdrawing(false);
    }
  };

  const printInvoice = (row) => {
    const win = window.open('', '_blank', 'width=720,height=560');
    if (!win) return;
    win.document.write(`
      <html><head><title>Justificatif ${row.reference}</title>
      <style>body{font-family:Arial,sans-serif;padding:30px;color:#0f172a}table{width:100%;border-collapse:collapse;margin-top:20px}td,th{border:1px solid #cbd5e1;padding:10px;text-align:left}</style>
      </head><body>
      <h2>Relevé de Prestation Transit — ${row.reference}</h2>
      <p>Acheteur : ${row.buyerName || '-'} • Statut : ${row.status}</p>
      <table>
        <tr><th>Prestation brute</th><td>${formatPrice(row.grossTransitFee)}</td></tr>
        <tr><th>Commission marketplace</th><td>${formatPrice(row.commission)}</td></tr>
        <tr><th>Net transitaire</th><td><strong>${formatPrice(row.netAmount)}</strong></td></tr>
        <tr><th>Statut règlement</th><td>${row.escrowStatus}</td></tr>
      </table>
      <script>window.print();</script></body></html>
    `);
    win.document.close();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold text-slate-500">Revenus totaux (Net)</p>
          <p className="text-xl font-black text-slate-900 mt-1">{formatPrice(summary.totalRevenue || 0)}</p>
          <p className="text-[11px] text-slate-400">Ce mois : {formatPrice(summary.monthlyRevenue || 0)}</p>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold text-emerald-700">Disponible au reversement</p>
          <p className="text-xl font-black text-emerald-700 mt-1">{formatPrice(available)}</p>
          <p className="text-[11px] text-emerald-600">Payé : {formatPrice(summary.paidOutBalance || 0)}</p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold text-amber-800">En attente validation (Séquestre)</p>
          <p className="text-xl font-black text-amber-700 mt-1">{formatPrice(summary.pendingBalance || 0)}</p>
          <p className="text-[11px] text-amber-600">Facturé : {formatPrice(summary.invoicedAmountXaf || 0)}</p>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold text-red-700">Montants gelés (Litiges)</p>
          <p className="text-xl font-black text-red-700 mt-1">{formatPrice(summary.frozenDisputedBalance || 0)}</p>
          <p className="text-[11px] text-red-600">Commissions : {formatPrice(summary.totalCommissions || 0)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleWithdraw} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-xs">
          <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2"><Wallet size={17} className="text-emerald-600" /> Demander un retrait</h3>
          <p className="text-slate-500">Solde disponible : <strong className="text-emerald-700">{formatPrice(available)}</strong></p>
          <input type="number" required min="500" placeholder="Montant à retirer (FCFA)" value={withdrawForm.amount} onChange={(e) => setWithdrawForm((p) => ({ ...p, amount: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
          <div className="grid grid-cols-2 gap-2">
            <select value={withdrawForm.operator} onChange={(e) => setWithdrawForm((p) => ({ ...p, operator: e.target.value }))} className="px-3 py-2 border rounded-xl bg-white">
              <option value="MTN">MTN MoMo</option>
              <option value="ORANGE">Orange Money</option>
              <option value="WAVE">Wave</option>
              <option value="BANK_TRANSFER">Virement bancaire / Wise</option>
              <option value="IKEECARD">💳 Carte Virtuelle (iKeeCard)</option>
            </select>
            <select value={withdrawForm.settlementCurrency} onChange={(e) => setWithdrawForm((p) => ({ ...p, settlementCurrency: e.target.value }))} className="px-3 py-2 border rounded-xl bg-white">
              <option value="XAF">XAF</option>
              <option value="XOF">XOF</option>
              <option value="EUR">EUR</option>
              <option value="USD">USD</option>
            </select>
          </div>
          {withdrawForm.operator === 'IKEECARD' ? (
            myCards.length > 0 ? (
              <select
                required
                value={withdrawForm.phoneNumber}
                onChange={(e) => setWithdrawForm((p) => ({ ...p, phoneNumber: e.target.value, virtualCardId: e.target.value }))}
                className="w-full px-3 py-2 border rounded-xl bg-white"
              >
                <option value="">Sélectionner votre carte virtuelle iKeeCard...</option>
                {myCards.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.brand} •••• {c.last4 || '****'} (${Number(c.balance || 0).toFixed(2)})
                  </option>
                ))}
              </select>
            ) : (
              <Link to="/virtual-cards" className="block text-center py-2 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-xl font-bold">
                + Créer une Carte Virtuelle iKeeCard
              </Link>
            )
          ) : (
            <input type="text" required placeholder="Numéro MoMo ou IBAN" value={withdrawForm.phoneNumber} onChange={(e) => setWithdrawForm((p) => ({ ...p, phoneNumber: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
          )}
          <button type="submit" disabled={withdrawing || available <= 0} className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold disabled:opacity-50">
            {withdrawing ? 'Traitement...' : 'Confirmer le retrait'}
          </button>
        </form>

        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 overflow-x-auto">
          <h3 className="font-extrabold text-sm text-slate-900 mb-3">Paiements &amp; Commissions par commande</h3>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="p-2 text-left">Dossier</th>
                <th className="p-2 text-left">Prestation</th>
                <th className="p-2 text-left">Commission</th>
                <th className="p-2 text-left">Net</th>
                <th className="p-2 text-left">Séquestre</th>
                <th className="p-2 text-right">Facture</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(finances?.perOrderBreakdown || []).map((row) => (
                <tr key={row.shipmentId}>
                  <td className="p-2 font-mono font-bold">{row.reference}</td>
                  <td className="p-2">{formatPrice(row.grossTransitFee)}</td>
                  <td className="p-2 text-red-600">-{formatPrice(row.commission)}</td>
                  <td className="p-2 font-bold">{formatPrice(row.netAmount)}</td>
                  <td className="p-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      row.isDisputed ? 'bg-red-100 text-red-700' :
                      row.escrowStatus === 'RELEASED_TO_FORWARDER' ? 'bg-emerald-100 text-emerald-700' :
                      'bg-amber-100 text-amber-800'
                    }`}>{row.isDisputed ? 'GELÉ (LITIGE)' : row.escrowStatus}</span>
                  </td>
                  <td className="p-2 text-right">
                    <button type="button" onClick={() => printInvoice(row)} className="text-indigo-600 hover:underline font-bold inline-flex items-center gap-1">
                      <Printer size={12} /> PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ======================================================
// SECTION 14 : GESTION DES LITIGES ET RÉCLAMATIONS
// ======================================================
export const DisputesSection = ({ shipments = [], token, toast, onRefresh }) => {
  const { uploading, uploadFile } = useUploadHelper(token, toast);
  const [replyText, setReplyText] = useState({});
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [newDispute, setNewDispute] = useState({ shipmentId: '', reason: 'DAMAGED_PARCEL', description: '', evidenceUrls: [] });

  const disputed = shipments.filter((s) => s.status === 'DISPUTED' || s.dispute?.isOpen);

  const handleRespond = async (shipmentId) => {
    const text = (replyText[shipmentId] || '').trim();
    if (!text && !evidenceUrl) return;
    try {
      await axios.post(`${API_URL}/api/shipments/${shipmentId}/messages`, {
        text: text || 'Preuve justificative ajoutée au litige',
        attachments: evidenceUrl ? [evidenceUrl] : []
      }, { headers: { Authorization: `Bearer ${token}` } });
      toast.success('Réponse et preuves enregistrées de manière immuable');
      setReplyText((p) => ({ ...p, [shipmentId]: '' }));
      setEvidenceUrl('');
      onRefresh();
    } catch (err) {
      toast.error('Erreur envoi réponse litige');
    }
  };

  const handleOpenDispute = async (e) => {
    e.preventDefault();
    if (!newDispute.shipmentId || !newDispute.description.trim()) return;
    try {
      await axios.post(`${API_URL}/api/shipments/${newDispute.shipmentId}/dispute`, newDispute, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.success('Litige soumis à l\'administration (preuves verrouillées)');
      setNewDispute({ shipmentId: '', reason: 'DAMAGED_PARCEL', description: '', evidenceUrls: [] });
      onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur ouverture litige');
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 font-semibold">
        Règle de conformité : Les preuves de prise en charge, de transport et de livraison sont immuables. Seule l&apos;administration peut clôturer un litige après instruction.
      </div>

      <form onSubmit={handleOpenDispute} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-xs">
        <h3 className="font-extrabold text-sm text-slate-900">Signaler un incident / Ouvrir une réclamation</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select required value={newDispute.shipmentId} onChange={(e) => setNewDispute((p) => ({ ...p, shipmentId: e.target.value }))} className="px-3 py-2 border rounded-xl bg-white">
            <option value="">— Dossier concerné —</option>
            {shipments.filter((s) => !s.dispute?.isOpen).map((s) => <option key={s._id} value={s._id}>{s.folderNumber || s.reference} ({s.buyer?.fullName})</option>)}
          </select>
          <select value={newDispute.reason} onChange={(e) => setNewDispute((p) => ({ ...p, reason: e.target.value }))} className="px-3 py-2 border rounded-xl bg-white">
            <option value="LOST_PARCEL">Colis perdu</option>
            <option value="DAMAGED_PARCEL">Colis endommagé</option>
            <option value="DELAY">Retard de livraison</option>
            <option value="WRONG_PRODUCT">Produit non conforme</option>
            <option value="CUSTOMS_BLOCKED">Marchandise bloquée</option>
            <option value="FEE_DISPUTED">Frais supplémentaires contestés</option>
            <option value="NOT_RECEIVED">Livraison non reçue</option>
          </select>
          <label className="px-3 py-2 border border-dashed border-red-300 rounded-xl cursor-pointer text-center font-bold text-red-700">
            Preuves jointes ({newDispute.evidenceUrls.length})
            <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setNewDispute((p) => ({ ...p, evidenceUrls: [...p.evidenceUrls, u] })))} />
          </label>
        </div>
        <div className="flex gap-2">
          <input type="text" required placeholder="Description circonstanciée du litige..." value={newDispute.description} onChange={(e) => setNewDispute((p) => ({ ...p, description: e.target.value }))} className="flex-1 px-3 py-2 border rounded-xl" />
          <button type="submit" disabled={uploading} className="px-4 py-2 bg-red-600 text-white rounded-xl font-bold">Ouvrir litige</button>
        </div>
      </form>

      <div className="space-y-4">
        {disputed.map((s) => (
          <div key={s._id} className="bg-white border border-red-200 rounded-2xl p-5 space-y-3 text-xs">
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <h4 className="font-extrabold text-sm text-red-900">Litige {s.folderNumber || s.reference} — {s.dispute?.reason}</h4>
                <p className="text-slate-600 mt-0.5">{s.dispute?.description}</p>
              </div>
              <Link to={`/shipments/${s._id}`} className="px-3 py-1.5 bg-slate-900 text-white rounded-xl font-bold h-fit">Voir dossier complet</Link>
            </div>
            {s.dispute?.resolutionNote && (
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl font-bold text-indigo-900">
                Décision administration : {s.dispute.resolutionNote} ({s.dispute.adminDecision})
              </div>
            )}
            <div className="flex flex-wrap gap-2 items-center pt-2 border-t border-slate-100">
              <label className="px-3 py-2 border border-dashed rounded-xl cursor-pointer font-semibold">
                {evidenceUrl ? '✓ Preuve prête' : 'Joindre preuve prise en charge / transport'}
                <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], setEvidenceUrl)} />
              </label>
              <input type="text" placeholder="Répondre à l'acheteur et à l'administrateur..." value={replyText[s._id] || ''} onChange={(e) => setReplyText((p) => ({ ...p, [s._id]: e.target.value }))} className="flex-1 min-w-[200px] px-3 py-2 border rounded-xl" />
              <button type="button" onClick={() => handleRespond(s._id)} disabled={uploading} className="px-4 py-2 bg-red-600 text-white rounded-xl font-bold">
                Envoyer réponse
              </button>
            </div>
          </div>
        ))}
        {disputed.length === 0 && <p className="text-center text-sm text-slate-400 py-8">Aucun litige actif sur vos dossiers.</p>}
      </div>
    </div>
  );
};

// ======================================================
// SECTION 15 : AVIS ET ÉVALUATIONS
// ======================================================
export const ReviewsSection = ({ profile, reports }) => {
  const summary = reports?.summary || {};
  const reviews = profile?.reviews || [];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold text-slate-500">Note moyenne</p>
          <p className="text-2xl font-black text-amber-500 mt-1">{(profile?.rating || 5).toFixed(1)} ★</p>
          <p className="text-[11px] text-slate-400">{reviews.length} avis vérifiés</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold text-slate-500">Commandes terminées</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{profile?.completedShipments || summary.completedOrders || 0}</p>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold text-emerald-700">Taux livraison réussie</p>
          <p className="text-2xl font-black text-emerald-700 mt-1">{summary.deliverySuccessRate ?? 100}%</p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold text-amber-800">Taux de retard</p>
          <p className="text-2xl font-black text-amber-700 mt-1">{summary.delayRate ?? 0}%</p>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
          <p className="text-[11px] font-bold text-red-700">Taux de réclamation</p>
          <p className="text-2xl font-black text-red-700 mt-1">{summary.claimRate ?? 0}%</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <h3 className="font-extrabold text-sm text-slate-900">Historique des évaluations acheteurs</h3>
        {reviews.slice().reverse().map((r, i) => (
          <div key={i} className="p-4 rounded-xl bg-slate-50 border border-slate-100 flex justify-between gap-4">
            <div>
              <p className="font-bold text-xs text-slate-900">{r.userName || 'Acheteur vérifié'}</p>
              <p className="text-xs text-slate-600 mt-1">{r.comment || 'Aucun commentaire écrit'}</p>
            </div>
            <div className="text-right shrink-0">
              <span className="text-amber-500 font-black text-sm">{'★'.repeat(r.rating || 5)}</span>
              <p className="text-[10px] text-slate-400 mt-1">{r.createdAt ? new Date(r.createdAt).toLocaleDateString('fr-FR') : ''}</p>
            </div>
          </div>
        ))}
        {reviews.length === 0 && <p className="text-xs text-slate-400 py-8 text-center">Aucune évaluation reçue pour le moment.</p>}
      </div>
    </div>
  );
};

// ======================================================
// SECTION 16 : RAPPORTS & EXPORT EXCEL / PDF
// ======================================================
export const ReportsSection = ({ reports, formatPrice }) => {
  const s = reports?.summary || {};
  const byPeriod = reports?.byPeriod || [];
  const byCountry = reports?.byCountry || [];
  const byMode = reports?.byMode || [];
  const drivers = reports?.driverPerformance || [];

  const exportExcelCsv = () => {
    const rows = [
      ['Indicateur', 'Valeur'],
      ['Expéditions totales', s.totalShipments || 0],
      ['Taux livraison réussie (%)', s.deliverySuccessRate || 0],
      ['Taux colis endommagés (%)', s.damagedRate || 0],
      ['Nombre de litiges', s.disputesCount || 0],
      ['Délai moyen livraison (jours)', s.avgDeliveryDays || 0],
      [],
      ['Période', 'Expéditions', 'Revenus'],
      ...byPeriod.map((r) => [r.month, r.shipments, r.revenue]),
      [],
      ['Pays destination', 'Expéditions', 'Revenus'],
      ...byCountry.map((r) => [r.country, r.shipments, r.revenue]),
      [],
      ['Livreur', 'Assignées', 'Livrées', 'Taux (%)'],
      ...drivers.map((d) => [d.fullName, d.totalAssigned, d.totalDelivered, d.successRate])
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rapport-transitaire-${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const win = window.open('', '_blank', 'width=860,height=700');
    if (!win) return;
    win.document.write(`
      <html><head><title>Rapport Analytique Transitaire</title>
      <style>body{font-family:Arial,sans-serif;padding:24px;color:#0f172a}table{width:100%;border-collapse:collapse;margin:14px 0}th,td{border:1px solid #cbd5e1;padding:8px;font-size:12px;text-align:left}th{background:#f1f5f9}</style>
      </head><body>
      <h2>Rapport d'Activité Transitaire (${new Date().toLocaleDateString('fr-FR')})</h2>
      <p>Expéditions : ${s.totalShipments || 0} • Livraison réussie : ${s.deliverySuccessRate || 0}% • Colis endommagés : ${s.damagedRate || 0}% • Litiges : ${s.disputesCount || 0} • Délai moyen : ${s.avgDeliveryDays || 0} j</p>
      <h3>Par Pays</h3>
      <table><tr><th>Pays</th><th>Expéditions</th><th>Revenus</th></tr>${byCountry.map((c) => `<tr><td>${c.country}</td><td>${c.shipments}</td><td>${formatPrice(c.revenue)}</td></tr>`).join('')}</table>
      <h3>Performance Livreurs</h3>
      <table><tr><th>Livreur</th><th>Assignées</th><th>Livrées</th><th>Taux</th></tr>${drivers.map((d) => `<tr><td>${d.fullName}</td><td>${d.totalAssigned}</td><td>${d.totalDelivered}</td><td>${d.successRate}%</td></tr>`).join('')}</table>
      <script>window.print();</script></body></html>
    `);
    win.document.close();
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-extrabold text-sm text-slate-900">Rapports &amp; Indicateurs de performance</h3>
          <p className="text-xs text-slate-500">Délai moyen de livraison : <strong>{s.avgDeliveryDays || 0} jour(s)</strong> • Colis endommagés : <strong>{s.damagedRate || 0}%</strong></p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={exportExcelCsv} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Download size={14} /> Exporter Excel (.xls)
          </button>
          <button type="button" onClick={exportPdf} className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Printer size={14} /> Exporter PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h4 className="font-bold text-sm text-slate-900 mb-3">Expéditions &amp; Revenus par période</h4>
          <table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Mois</th><th className="p-2 text-right">Expéditions</th><th className="p-2 text-right">Revenus</th></tr></thead>
            <tbody className="divide-y">{byPeriod.map((r) => <tr key={r.month}><td className="p-2 font-bold">{r.month}</td><td className="p-2 text-right">{r.shipments}</td><td className="p-2 text-right">{formatPrice(r.revenue)}</td></tr>)}</tbody>
          </table>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h4 className="font-bold text-sm text-slate-900 mb-3">Par pays de destination</h4>
          <table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Pays</th><th className="p-2 text-right">Expéditions</th><th className="p-2 text-right">Revenus</th></tr></thead>
            <tbody className="divide-y">{byCountry.map((r) => <tr key={r.country}><td className="p-2 font-bold">{r.country}</td><td className="p-2 text-right">{r.shipments}</td><td className="p-2 text-right">{formatPrice(r.revenue)}</td></tr>)}</tbody>
          </table>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h4 className="font-bold text-sm text-slate-900 mb-3">Modes de transport utilisés</h4>
          <table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Mode</th><th className="p-2 text-right">Nombre</th></tr></thead>
            <tbody className="divide-y">{byMode.map((m) => <tr key={m.mode}><td className="p-2 font-bold">{m.mode}</td><td className="p-2 text-right">{m.count}</td></tr>)}</tbody>
          </table>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h4 className="font-bold text-sm text-slate-900 mb-3">Performance des livreurs</h4>
          <table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Livreur</th><th className="p-2 text-right">Assignées</th><th className="p-2 text-right">Livrées</th><th className="p-2 text-right">Réussite</th></tr></thead>
            <tbody className="divide-y">{drivers.map((d, i) => <tr key={i}><td className="p-2 font-bold">{d.fullName}</td><td className="p-2 text-right">{d.totalAssigned}</td><td className="p-2 text-right">{d.totalDelivered}</td><td className="p-2 text-right font-bold text-emerald-600">{d.successRate}%</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ======================================================
// SECTION 17 & 20 : PARAMÈTRES, SÉCURITÉ & JOURNAL AUDIT
// ======================================================
export const SettingsSection = ({ profile, token, toast, onRefresh }) => {
  const { uploading, uploadFile } = useUploadHelper(token, toast);
  const [form, setForm] = useState({
    companyName: profile?.companyName || '',
    description: profile?.description || '',
    logo: profile?.logo || '',
    phone: profile?.phone || '',
    whatsapp: profile?.whatsapp || '',
    email: profile?.email || '',
    headquarters: profile?.headquarters || '',
    servedCountriesText: (profile?.servedCountries || []).join(', '),
    services: profile?.services || ['AIR_FREIGHT', 'SEA_FREIGHT', 'CUSTOMS_CLEARANCE', 'LOCAL_DELIVERY'],
    routes: profile?.routes || [],
    payoutDetails: profile?.payoutDetails || { method: 'MOBILE_MONEY', accountName: '', accountNumber: '', bankName: '', operator: 'MTN', country: 'CM' },
    twoFactorEnabled: Boolean(profile?.twoFactorEnabled),
    notificationPreferences: profile?.notificationPreferences || { dashboard: true, email: true, sms: true, push: true },
    businessRegistrationNumber: profile?.businessRegistrationNumber || '',
    transportLicenseDoc: profile?.transportLicenseDoc || '',
    managerIdDoc: profile?.managerIdDoc || '',
    extraFeesConfig: profile?.extraFeesConfig || {
      packagingFeeXaf: 0,
      storagePerDayXaf: 0,
      customsHandlingFeeXaf: 0,
      insurancePercentage: 0
    },
    customsPricingConfig: profile?.customsPricingConfig || {
      ddpEnabled: false,
      ddpFixedFeeXaf: 0,
      ddpPercentage: 0,
      ddpNote: '',
      dapEnabled: false,
      dapFixedFeeXaf: 0,
      dapPercentage: 0,
      dapNote: ''
    },
    internationalCarriers: profile?.internationalCarriers || [],
    goodsTypePricing: profile?.goodsTypePricing || [],
    currentPassword: '',
    newPassword: ''
  });
  const [auditLogs, setAuditLogs] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    axios.get(`${API_URL}/api/forwarder-hub/audit-logs`, { headers: { Authorization: `Bearer ${token}` } })
      .then(({ data }) => setAuditLogs(data || []))
      .catch(() => {});
  }, [profile?._id]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      await axios.put(`${API_URL}/api/forwarder-hub/settings`, {
        ...form,
        servedCountries: form.servedCountriesText.split(',').map((s) => s.trim()).filter(Boolean)
      }, { headers: { Authorization: `Bearer ${token}` } });
      toast.success('Paramètres et préférences enregistrés (journalisés)');
      setForm((p) => ({ ...p, currentPassword: '', newPassword: '' }));
      onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur sauvegarde paramètres');
    } finally {
      setSaving(false);
    }
  };

  const addRoute = () => setForm((p) => ({
    ...p,
    routes: [...p.routes, { originCountry: 'CN', destinationCountry: 'CM', destinationCity: 'Douala', mode: 'AIR_FREIGHT', pricePerKg: 7500, pricePerCbm: 350000, minBillingAmount: 15000, estimatedDaysMin: 7, estimatedDaysMax: 12 }]
  }));

  const updateRoute = (idx, key, val) => setForm((p) => ({
    ...p,
    routes: p.routes.map((r, i) => (i === idx ? { ...r, [key]: val } : r))
  }));

  const toggleService = (svc) => setForm((p) => ({
    ...p,
    services: p.services.includes(svc) ? p.services.filter((s) => s !== svc) : [...p.services, svc]
  }));

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Nom de l&apos;entreprise</label>
            <input type="text" required value={form.companyName} onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Pays desservis (séparés par virgule)</label>
            <input type="text" placeholder="CN, CM, CI, SN, FR" value={form.servedCountriesText} onChange={(e) => setForm((p) => ({ ...p, servedCountriesText: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Téléphone professionnel</label>
            <input type="text" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">WhatsApp</label>
            <input type="text" value={form.whatsapp} onChange={(e) => setForm((p) => ({ ...p, whatsapp: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Email professionnel</label>
            <input type="email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Siège social</label>
            <input type="text" value={form.headquarters} onChange={(e) => setForm((p) => ({ ...p, headquarters: e.target.value }))} className="w-full px-3 py-2 border rounded-xl" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {form.logo && <img src={form.logo} alt="Logo" className="w-12 h-12 rounded-xl object-cover border" />}
          <label className="px-3 py-2 border border-dashed rounded-xl cursor-pointer font-bold">
            Changer Logo entreprise
            <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setForm((p) => ({ ...p, logo: u })))} />
          </label>
          <input type="text" placeholder="RCCM / Registre de commerce" value={form.businessRegistrationNumber} onChange={(e) => setForm((p) => ({ ...p, businessRegistrationNumber: e.target.value }))} className="px-3 py-2 border rounded-xl" />
          <label className="px-3 py-2 border border-dashed rounded-xl cursor-pointer font-semibold">
            {form.transportLicenseDoc ? '✓ Agrément douane' : 'Document agrément'}
            <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setForm((p) => ({ ...p, transportLicenseDoc: u })))} />
          </label>
          <label className="px-3 py-2 border border-dashed rounded-xl cursor-pointer font-semibold">
            {form.managerIdDoc ? '✓ CNI / Passeport Gérant' : 'Joindre CNI / Passeport'}
            <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadFile(e.target.files?.[0], (u) => setForm((p) => ({ ...p, managerIdDoc: u })))} />
          </label>
        </div>

        {/* Frais annexes configurables uniquement par le Transitaire (optionnels) */}
        <div className="p-4 bg-blue-50/60 border border-blue-200 rounded-xl space-y-2">
          <label className="font-bold text-slate-900 block">Frais appliqués par votre agence sur chaque livraison (Optionnels — laissez à 0 si non appliqués)</label>
          <p className="text-[11px] text-slate-600">Aucun de ces frais n'est obligatoire. Tous les frais que vous configurez ici s'affichent automatiquement à l'acheteur avant qu'il ne vous choisisse.</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div>
              <span className="text-[11px] font-semibold text-slate-700 block mb-1">Emballage (FCFA)</span>
              <input
                type="number"
                min="0"
                value={form.extraFeesConfig?.packagingFeeXaf ?? 0}
                onChange={(e) => setForm((p) => ({ ...p, extraFeesConfig: { ...(p.extraFeesConfig || {}), packagingFeeXaf: Number(e.target.value) || 0 } }))}
                className="w-full px-3 py-2 border rounded-xl bg-white"
              />
            </div>
            <div>
              <span className="text-[11px] font-semibold text-slate-700 block mb-1">Stockage / jour (FCFA)</span>
              <input
                type="number"
                min="0"
                value={form.extraFeesConfig?.storagePerDayXaf ?? 0}
                onChange={(e) => setForm((p) => ({ ...p, extraFeesConfig: { ...(p.extraFeesConfig || {}), storagePerDayXaf: Number(e.target.value) || 0 } }))}
                className="w-full px-3 py-2 border rounded-xl bg-white"
              />
            </div>
            <div>
              <span className="text-[11px] font-semibold text-slate-700 block mb-1">Frais dossier / douane (FCFA)</span>
              <input
                type="number"
                min="0"
                value={form.extraFeesConfig?.customsHandlingFeeXaf ?? 0}
                onChange={(e) => setForm((p) => ({ ...p, extraFeesConfig: { ...(p.extraFeesConfig || {}), customsHandlingFeeXaf: Number(e.target.value) || 0 } }))}
                className="w-full px-3 py-2 border rounded-xl bg-white"
              />
            </div>
            <div>
              <span className="text-[11px] font-semibold text-slate-700 block mb-1">Assurance (%)</span>
              <input
                type="number"
                min="0"
                max="25"
                step="0.5"
                value={form.extraFeesConfig?.insurancePercentage ?? 0}
                onChange={(e) => setForm((p) => ({ ...p, extraFeesConfig: { ...(p.extraFeesConfig || {}), insurancePercentage: Number(e.target.value) || 0 } }))}
                className="w-full px-3 py-2 border rounded-xl bg-white"
              />
            </div>
          </div>
        </div>

        {/* Frais DDP & DAP configurables et optionnels */}
        <div className="p-4 bg-indigo-50/60 border border-indigo-200 rounded-xl space-y-3">
          <div>
            <label className="font-bold text-slate-900 block">Frais DDP &amp; DAP (Optionnels — configurables uniquement par le transitaire)</label>
            <p className="text-[11px] text-slate-600">Activez et ajustez vos frais DDP (taxes incluses) et/ou DAP (formalités à l'arrivée) si vous les appliquez. Laissez décoché si non applicable.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white border rounded-xl p-3 space-y-2">
              <label className="flex items-center gap-2 font-bold text-indigo-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.customsPricingConfig?.ddpEnabled)}
                  onChange={(e) => setForm((p) => ({ ...p, customsPricingConfig: { ...(p.customsPricingConfig || {}), ddpEnabled: e.target.checked } }))}
                />
                <span>Activer les frais DDP (Dédouanement &amp; taxes inclus)</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[11px] text-slate-600 block mb-0.5">Frais fixe DDP (FCFA)</span>
                  <input
                    type="number"
                    min="0"
                    value={form.customsPricingConfig?.ddpFixedFeeXaf ?? 0}
                    onChange={(e) => setForm((p) => ({ ...p, customsPricingConfig: { ...(p.customsPricingConfig || {}), ddpFixedFeeXaf: Number(e.target.value) || 0 } }))}
                    className="w-full px-2.5 py-1.5 border rounded-lg"
                  />
                </div>
                <div>
                  <span className="text-[11px] text-slate-600 block mb-0.5">Pourcentage DDP (%)</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={form.customsPricingConfig?.ddpPercentage ?? 0}
                    onChange={(e) => setForm((p) => ({ ...p, customsPricingConfig: { ...(p.customsPricingConfig || {}), ddpPercentage: Number(e.target.value) || 0 } }))}
                    className="w-full px-2.5 py-1.5 border rounded-lg"
                  />
                </div>
              </div>
              <input
                type="text"
                placeholder="Note DDP visible par l'acheteur (optionnel)"
                value={form.customsPricingConfig?.ddpNote || ''}
                onChange={(e) => setForm((p) => ({ ...p, customsPricingConfig: { ...(p.customsPricingConfig || {}), ddpNote: e.target.value } }))}
                className="w-full px-2.5 py-1.5 border rounded-lg"
              />
            </div>

            <div className="bg-white border rounded-xl p-3 space-y-2">
              <label className="flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.customsPricingConfig?.dapEnabled)}
                  onChange={(e) => setForm((p) => ({ ...p, customsPricingConfig: { ...(p.customsPricingConfig || {}), dapEnabled: e.target.checked } }))}
                />
                <span>Activer les frais DAP (Frais dossier / transit DAP)</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[11px] text-slate-600 block mb-0.5">Frais fixe DAP (FCFA)</span>
                  <input
                    type="number"
                    min="0"
                    value={form.customsPricingConfig?.dapFixedFeeXaf ?? 0}
                    onChange={(e) => setForm((p) => ({ ...p, customsPricingConfig: { ...(p.customsPricingConfig || {}), dapFixedFeeXaf: Number(e.target.value) || 0 } }))}
                    className="w-full px-2.5 py-1.5 border rounded-lg"
                  />
                </div>
                <div>
                  <span className="text-[11px] text-slate-600 block mb-0.5">Pourcentage DAP (%)</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={form.customsPricingConfig?.dapPercentage ?? 0}
                    onChange={(e) => setForm((p) => ({ ...p, customsPricingConfig: { ...(p.customsPricingConfig || {}), dapPercentage: Number(e.target.value) || 0 } }))}
                    className="w-full px-2.5 py-1.5 border rounded-lg"
                  />
                </div>
              </div>
              <input
                type="text"
                placeholder="Note DAP visible par l'acheteur (optionnel)"
                value={form.customsPricingConfig?.dapNote || ''}
                onChange={(e) => setForm((p) => ({ ...p, customsPricingConfig: { ...(p.customsPricingConfig || {}), dapNote: e.target.value } }))}
                className="w-full px-2.5 py-1.5 border rounded-lg"
              />
            </div>
          </div>
        </div>

        {/* Transporteurs Internationaux choisis / ajoutés par le transitaire (Optionnels) */}
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label className="font-bold text-slate-900 block">Transporteurs Internationaux (Optionnels)</label>
              <p className="text-[11px] text-slate-600">Ajoutez ou sélectionnez les transporteurs internationaux que vous proposez (DHL, FedEx, UPS, EMS, Cargo dédié...). Non obligatoire.</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['DHL Express', 'FedEx Priority', 'UPS Worldwide', 'EMS / Poste'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setForm((p) => ({
                    ...p,
                    internationalCarriers: [...(p.internationalCarriers || []), { code: preset.split(' ')[0].toUpperCase(), name: preset, mode: 'EXPRESS', feeXaf: 0, estimatedDays: '4-7 jours', enabled: true, notes: '' }]
                  }))}
                  className="px-2.5 py-1 bg-white border hover:bg-indigo-50 text-indigo-700 rounded-lg font-bold text-[11px]"
                >
                  + {preset.split(' ')[0]}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setForm((p) => ({
                  ...p,
                  internationalCarriers: [...(p.internationalCarriers || []), { code: '', name: '', mode: 'AIR_FREIGHT', feeXaf: 0, estimatedDays: '7-12 jours', enabled: true, notes: '' }]
                }))}
                className="px-3 py-1 bg-slate-900 text-white rounded-lg font-bold flex items-center gap-1"
              >
                <Plus size={12} /> Autre transporteur
              </button>
            </div>
          </div>
          {(form.internationalCarriers || []).length === 0 ? (
            <p className="text-[11px] text-slate-400">Aucun transporteur international supplémentaire configuré (non obligatoire).</p>
          ) : (
            <div className="space-y-2">
              {form.internationalCarriers.map((c, idx) => (
                <div key={idx} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center bg-white p-2 rounded-xl border">
                  <input
                    type="text"
                    placeholder="Nom transporteur"
                    value={c.name || ''}
                    onChange={(e) => setForm((p) => ({
                      ...p,
                      internationalCarriers: p.internationalCarriers.map((it, i) => i === idx ? { ...it, name: e.target.value, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]+/g, '_') } : it)
                    }))}
                    className="sm:col-span-3 px-2 py-1.5 border rounded-lg"
                  />
                  <select
                    value={c.mode || 'AIR_FREIGHT'}
                    onChange={(e) => setForm((p) => ({
                      ...p,
                      internationalCarriers: p.internationalCarriers.map((it, i) => i === idx ? { ...it, mode: e.target.value } : it)
                    }))}
                    className="sm:col-span-2 px-2 py-1.5 border rounded-lg bg-white"
                  >
                    <option value="AIR_FREIGHT">Aérien</option>
                    <option value="SEA_FREIGHT">Maritime</option>
                    <option value="LAND_FREIGHT">Terrestre</option>
                    <option value="EXPRESS">Express</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    placeholder="Frais (FCFA)"
                    value={c.feeXaf ?? 0}
                    onChange={(e) => setForm((p) => ({
                      ...p,
                      internationalCarriers: p.internationalCarriers.map((it, i) => i === idx ? { ...it, feeXaf: Number(e.target.value) || 0 } : it)
                    }))}
                    className="sm:col-span-2 px-2 py-1.5 border rounded-lg font-bold"
                  />
                  <input
                    type="text"
                    placeholder="Délai (ex: 5-8 j)"
                    value={c.estimatedDays || ''}
                    onChange={(e) => setForm((p) => ({
                      ...p,
                      internationalCarriers: p.internationalCarriers.map((it, i) => i === idx ? { ...it, estimatedDays: e.target.value } : it)
                    }))}
                    className="sm:col-span-2 px-2 py-1.5 border rounded-lg"
                  />
                  <label className="sm:col-span-2 flex items-center gap-1 text-[11px] font-semibold">
                    <input
                      type="checkbox"
                      checked={c.enabled !== false}
                      onChange={(e) => setForm((p) => ({
                        ...p,
                        internationalCarriers: p.internationalCarriers.map((it, i) => i === idx ? { ...it, enabled: e.target.checked } : it)
                      }))}
                    />
                    Actif
                  </label>
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, internationalCarriers: p.internationalCarriers.filter((_, i) => i !== idx) }))}
                    className="sm:col-span-1 text-red-600 flex justify-center"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Frais par kg selon le type de marchandise */}
        <div className="p-4 bg-emerald-50/50 border border-emerald-200 rounded-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label className="font-bold text-slate-900 block">Tarifs par kg selon le type de marchandise</label>
              <p className="text-[11px] text-slate-600">Définissez un tarif au kg spécifique par catégorie de colis (Standard, Électronique / Batterie, Cosmétiques / Liquides, Textile, Fragile...).</p>
            </div>
            <button
              type="button"
              onClick={() => setForm((p) => ({
                ...p,
                goodsTypePricing: [...(p.goodsTypePricing || []), { goodsType: 'Standard', mode: 'AIR_FREIGHT', pricePerKgXaf: 8500, minWeightKg: 1, notes: '' }]
              }))}
              className="px-3 py-1 bg-emerald-600 text-white rounded-lg font-bold flex items-center gap-1"
            >
              <Plus size={12} /> Ajouter tarif marchandise
            </button>
          </div>
          {(form.goodsTypePricing || []).length === 0 ? (
            <p className="text-[11px] text-slate-400">Aucun tarif par type de marchandise défini (le tarif standard du trajet s'applique).</p>
          ) : (
            <div className="space-y-2">
              {form.goodsTypePricing.map((g, idx) => (
                <div key={idx} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center bg-white p-2 rounded-xl border">
                  <input
                    type="text"
                    placeholder="Type marchandise (ex: Électronique)"
                    value={g.goodsType || ''}
                    onChange={(e) => setForm((p) => ({
                      ...p,
                      goodsTypePricing: p.goodsTypePricing.map((it, i) => i === idx ? { ...it, goodsType: e.target.value } : it)
                    }))}
                    className="sm:col-span-3 px-2 py-1.5 border rounded-lg font-semibold"
                  />
                  <select
                    value={g.mode || 'AIR_FREIGHT'}
                    onChange={(e) => setForm((p) => ({
                      ...p,
                      goodsTypePricing: p.goodsTypePricing.map((it, i) => i === idx ? { ...it, mode: e.target.value } : it)
                    }))}
                    className="sm:col-span-2 px-2 py-1.5 border rounded-lg bg-white"
                  >
                    <option value="AIR_FREIGHT">Aérien</option>
                    <option value="SEA_FREIGHT">Maritime</option>
                    <option value="LAND_FREIGHT">Terrestre</option>
                    <option value="EXPRESS">Express</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    placeholder="Prix / kg (FCFA)"
                    value={g.pricePerKgXaf ?? 0}
                    onChange={(e) => setForm((p) => ({
                      ...p,
                      goodsTypePricing: p.goodsTypePricing.map((it, i) => i === idx ? { ...it, pricePerKgXaf: Number(e.target.value) || 0 } : it)
                    }))}
                    className="sm:col-span-2 px-2 py-1.5 border rounded-lg font-bold"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    placeholder="Min kg"
                    value={g.minWeightKg ?? 1}
                    onChange={(e) => setForm((p) => ({
                      ...p,
                      goodsTypePricing: p.goodsTypePricing.map((it, i) => i === idx ? { ...it, minWeightKg: Number(e.target.value) || 0 } : it)
                    }))}
                    className="sm:col-span-2 px-2 py-1.5 border rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Note"
                    value={g.notes || ''}
                    onChange={(e) => setForm((p) => ({
                      ...p,
                      goodsTypePricing: p.goodsTypePricing.map((it, i) => i === idx ? { ...it, notes: e.target.value } : it)
                    }))}
                    className="sm:col-span-2 px-2 py-1.5 border rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, goodsTypePricing: p.goodsTypePricing.filter((_, i) => i !== idx) }))}
                    className="sm:col-span-1 text-red-600 flex justify-center"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Services */}
        <div>
          <label className="font-bold text-slate-700 block mb-2">Services proposés &amp; Modes de transport</label>
          <div className="flex flex-wrap gap-2">
            {['AIR_FREIGHT', 'SEA_FREIGHT', 'LAND_FREIGHT', 'EXPRESS', 'GROUPAGE', 'CUSTOMS_CLEARANCE', 'LOCAL_DELIVERY', 'INSURANCE', 'STORAGE'].map((svc) => (
              <button key={svc} type="button" onClick={() => toggleService(svc)} className={`px-3 py-1.5 rounded-lg font-bold ${form.services.includes(svc) ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                {svc}
              </button>
            ))}
          </div>
        </div>

        {/* Trajets & Tarifs */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="font-bold text-slate-700">Trajets disponibles &amp; Tarifs</label>
            <button type="button" onClick={addRoute} className="px-3 py-1 bg-slate-900 text-white rounded-lg font-bold flex items-center gap-1"><Plus size={12} /> Ajouter trajet</button>
          </div>
          {form.routes.map((r, idx) => (
            <div key={idx} className="grid grid-cols-2 sm:grid-cols-8 gap-2 items-center bg-slate-50 p-2 rounded-xl">
              <input type="text" placeholder="Origine" value={r.originCountry} onChange={(e) => updateRoute(idx, 'originCountry', e.target.value)} className="px-2 py-1.5 border rounded-lg bg-white" />
              <input type="text" placeholder="Pays dest." value={r.destinationCountry} onChange={(e) => updateRoute(idx, 'destinationCountry', e.target.value)} className="px-2 py-1.5 border rounded-lg bg-white" />
              <input type="text" placeholder="Ville dest." value={r.destinationCity || 'Douala'} onChange={(e) => updateRoute(idx, 'destinationCity', e.target.value)} className="px-2 py-1.5 border rounded-lg bg-white" />
              <select value={r.mode} onChange={(e) => updateRoute(idx, 'mode', e.target.value)} className="px-2 py-1.5 border rounded-lg bg-white">
                <option value="AIR_FREIGHT">Aérien</option>
                <option value="SEA_FREIGHT">Maritime</option>
                <option value="LAND_FREIGHT">Terrestre</option>
                <option value="EXPRESS">Express</option>
              </select>
              <input type="number" placeholder="XAF/kg" value={r.pricePerKg ?? r.pricePerKgXaf ?? 0} onChange={(e) => updateRoute(idx, 'pricePerKg', Number(e.target.value))} className="px-2 py-1.5 border rounded-lg bg-white" />
              <input type="number" placeholder="XAF/m3" value={r.pricePerCbm ?? r.pricePerCbmXaf ?? 0} onChange={(e) => updateRoute(idx, 'pricePerCbm', Number(e.target.value))} className="px-2 py-1.5 border rounded-lg bg-white" />
              <input type="number" placeholder="Min XAF" value={r.minBillingAmount ?? r.minChargeXaf ?? 0} onChange={(e) => updateRoute(idx, 'minBillingAmount', Number(e.target.value))} className="px-2 py-1.5 border rounded-lg bg-white" />
              <button type="button" onClick={() => setForm((p) => ({ ...p, routes: p.routes.filter((_, i) => i !== idx) }))} className="text-red-600 font-bold"><Trash2 size={14} /></button>
            </div>
          ))}
        </div>

        {/* Coordonnées financières */}
        <div className="p-4 bg-slate-50 rounded-xl space-y-2">
          <label className="font-bold text-slate-800 block">Coordonnées financières de reversement</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select value={form.payoutDetails.method} onChange={(e) => setForm((p) => ({ ...p, payoutDetails: { ...p.payoutDetails, method: e.target.value } }))} className="px-3 py-2 border rounded-xl bg-white">
              <option value="MOBILE_MONEY">Mobile Money</option>
              <option value="BANK_TRANSFER">Virement bancaire</option>
              <option value="WISE">Wise / Payoneer</option>
            </select>
            <input type="text" placeholder="Titulaire du compte" value={form.payoutDetails.accountName} onChange={(e) => setForm((p) => ({ ...p, payoutDetails: { ...p.payoutDetails, accountName: e.target.value } }))} className="px-3 py-2 border rounded-xl bg-white" />
            <input type="text" placeholder="Numéro MoMo / IBAN" value={form.payoutDetails.accountNumber} onChange={(e) => setForm((p) => ({ ...p, payoutDetails: { ...p.payoutDetails, accountNumber: e.target.value } }))} className="px-3 py-2 border rounded-xl bg-white" />
          </div>
        </div>

        {/* Sécurité, 2FA & Préférences notifications */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 border rounded-xl space-y-2">
            <h4 className="font-bold text-slate-800 flex items-center gap-1.5"><Lock size={14} /> Mot de passe &amp; 2FA</h4>
            <label className="flex items-center gap-2 font-semibold cursor-pointer">
              <input type="checkbox" checked={form.twoFactorEnabled} onChange={(e) => setForm((p) => ({ ...p, twoFactorEnabled: e.target.checked }))} />
              Activer l&apos;authentification à deux facteurs (2FA)
            </label>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <input type="password" placeholder="Mot de passe actuel" value={form.currentPassword} onChange={(e) => setForm((p) => ({ ...p, currentPassword: e.target.value }))} className="px-3 py-2 border rounded-xl" />
              <input type="password" placeholder="Nouveau mot de passe" value={form.newPassword} onChange={(e) => setForm((p) => ({ ...p, newPassword: e.target.value }))} className="px-3 py-2 border rounded-xl" />
            </div>
          </div>
          <div className="p-4 border rounded-xl space-y-2">
            <h4 className="font-bold text-slate-800 flex items-center gap-1.5"><Bell size={14} /> Préférences de notifications</h4>
            <div className="grid grid-cols-2 gap-2 pt-1">
              {['dashboard', 'email', 'sms', 'push'].map((ch) => (
                <label key={ch} className="flex items-center gap-2 font-semibold uppercase cursor-pointer">
                  <input type="checkbox" checked={Boolean(form.notificationPreferences[ch])} onChange={(e) => setForm((p) => ({ ...p, notificationPreferences: { ...p.notificationPreferences, [ch]: e.target.checked } }))} />
                  {ch}
                </label>
              ))}
            </div>
          </div>
        </div>

        <button type="submit" disabled={saving || uploading} className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold">
          {saving ? 'Sauvegarde...' : 'Enregistrer les paramètres'}
        </button>
      </form>

      {/* Journal d'audit sécurité (Section 20) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 text-xs">
        <h3 className="font-extrabold text-sm text-slate-900">Journal d&apos;Audit des opérations sensibles</h3>
        {auditLogs.slice(0, 15).map((log) => (
          <div key={log._id} className="flex justify-between p-2 rounded-lg bg-slate-50">
            <span><strong>{log.action}</strong> — {log.details || log.entityType}</span>
            <span className="text-slate-400">{new Date(log.createdAt).toLocaleString('fr-FR')}</span>
          </div>
        ))}
        {auditLogs.length === 0 && <p className="text-slate-400">Aucune action sensible journalisée pour l&apos;instant.</p>}
      </div>
    </div>
  );
};
