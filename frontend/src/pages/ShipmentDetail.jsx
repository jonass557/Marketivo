import React, { useState, useEffect, useContext, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { 
  Package, Plane, Ship, ShieldCheck, MapPin, Phone, 
  Clock, CheckCircle2, AlertCircle, ArrowLeft, Send, 
  FileText, Camera, Upload, Key, Check, DollarSign, 
  ExternalLink, User, MessageCircle, AlertTriangle
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../config/api';
import AuthContext from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';

const STATUS_LABELS = {
  WAITING_FORWARDER_CHOICE: { label: 'En attente choix transitaire', color: 'bg-yellow-100 text-yellow-800' },
  FORWARDER_SELECTED: { label: 'Transitaire choisi', color: 'bg-blue-100 text-blue-800' },
  QUOTE_ACCEPTED: { label: 'Devis accepté & Séquestré', color: 'bg-indigo-100 text-indigo-800' },
  IN_TRANSIT_TO_WAREHOUSE: { label: 'Prêt vendeur / En route entrepôt', color: 'bg-amber-100 text-amber-800' },
  PICKED_UP: { label: 'Colis récupéré par le transitaire', color: 'bg-violet-100 text-violet-800' },
  RECEIVED_AT_WAREHOUSE: { label: 'Vérifié à l\'entrepôt transitaire', color: 'bg-purple-100 text-purple-800' },
  WAITING_DEPARTURE: { label: 'En attente d\'expédition', color: 'bg-sky-100 text-sky-800' },
  PREPARING: { label: 'En préparation / Emballage', color: 'bg-sky-100 text-sky-800' },
  SHIPPED: { label: 'Expédié', color: 'bg-blue-100 text-blue-800' },
  IN_TRANSIT: { label: 'En transit international', color: 'bg-cyan-100 text-cyan-800' },
  ARRIVED_DESTINATION: { label: 'Arrivé au pays de destination', color: 'bg-teal-100 text-teal-800' },
  CUSTOMS_CLEARING: { label: 'En cours de dédouanement', color: 'bg-orange-100 text-orange-800' },
  CUSTOMS_CLEARED: { label: 'Dédouané / Marchandise libérée', color: 'bg-lime-100 text-lime-800' },
  READY_FOR_PICKUP_OR_DELIVERY: { label: 'En attente de livraison locale / Retrait', color: 'bg-emerald-100 text-emerald-800' },
  DELIVERED: { label: 'Livré (OTP confirmé)', color: 'bg-emerald-100 text-emerald-800' },
  COMPLETED: { label: 'Terminée (Paiements libérés)', color: 'bg-emerald-200 text-emerald-900' },
  DISPUTED: { label: 'En litige (Fonds gelés)', color: 'bg-red-100 text-red-800' },
  CANCELLED: { label: 'Annulé', color: 'bg-gray-100 text-gray-800' }
};

const ShipmentDetail = () => {
  const { id } = useParams();
  const { user } = useContext(AuthContext);
  const { socket } = useSocket();
  const { formatPrice } = useSettings();
  const toast = useToast();
  const messagesEndRef = useRef(null);

  const [shipment, setShipment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Messages tripartites
  const [messageText, setMessageText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Formulaire de pesée (transitaire)
  const [intakeWeight, setIntakeWeight] = useState('');
  const [intakeLength, setIntakeLength] = useState('');
  const [intakeWidth, setIntakeWidth] = useState('');
  const [intakeHeight, setIntakeHeight] = useState('');
  const [intakePhotoUrl, setIntakePhotoUrl] = useState('');
  const [intakeFinalQuote, setIntakeFinalQuote] = useState('');
  const [intakeLoading, setIntakeLoading] = useState(false);

  // Code de confirmation de remise
  const [deliveryCodeInput, setDeliveryCodeInput] = useState('');
  const [deliveryLoading, setDeliveryLoading] = useState(false);

  // Mise à jour de statut (transitaire / admin)
  const [newStatus, setNewStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [statusLocation, setStatusLocation] = useState('');
  const [statusTrackingNumber, setStatusTrackingNumber] = useState('');
  const [statusLoading, setStatusLoading] = useState(false);

  // Ajout de document
  const [docName, setDocName] = useState('');
  const [docType, setDocType] = useState('PACKING_LIST');
  const [docUrl, setDocUrl] = useState('');
  const [docLoading, setDocLoading] = useState(false);

  // Étape 5..11 : États complémentaires (Préparation vendeur, Vérif entrepôt, Douane, Livraison locale, Finalisation)
  const [intakeExtra, setIntakeExtra] = useState({
    orderMatchVerified: true,
    quantityVerified: true,
    packagingCondition: 'GOOD',
    anomalyReported: false,
    anomalyNotes: '',
    shipmentReference: ''
  });
  const [statusProofUrl, setStatusProofUrl] = useState('');
  const [customsForm, setCustomsForm] = useState({
    status: 'IN_PROGRESS',
    dutiesAndTaxesPaidXaf: '',
    taxReceiptUrl: '',
    declarationDocUrl: '',
    notes: '',
    extraFeeAmount: '',
    extraFeeReason: ''
  });
  const [localDelivForm, setLocalDelivForm] = useState({
    deliveryOption: 'HOME_DELIVERY',
    agencyAddress: '',
    localDriverName: '',
    localDriverPhone: '',
    estimatedDeliveryDate: ''
  });
  const [deliveryProofPhotoUrl, setDeliveryProofPhotoUrl] = useState('');
  const [finalizing, setFinalizing] = useState(false);
  const [vendorReadyForm, setVendorReadyForm] = useState({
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
  const [vendorReadySaving, setVendorReadySaving] = useState(false);
  const [uploadingAny, setUploadingAny] = useState(false);
  const [fwdRating, setFwdRating] = useState(5);
  const [fwdComment, setFwdComment] = useState('');
  const [fwdReviewSent, setFwdReviewSent] = useState(false);
  const [formalQuotes, setFormalQuotes] = useState([]);
  const [buyerVirtualCards, setBuyerVirtualCards] = useState([]);
  const [selectedTransitCardId, setSelectedTransitCardId] = useState('');
  const [payingTransitCard, setPayingTransitCard] = useState(false);

  useEffect(() => {
    if (!user?.token) return;
    axios.get(`${API_URL}/api/ikeecard/my-cards`, { headers: { Authorization: `Bearer ${user.token}` } })
      .then(({ data }) => {
        const active = (data?.cards || []).filter((c) => c.status !== 'frozen' && c.status !== 'failed');
        setBuyerVirtualCards(active);
        if (active.length > 0) setSelectedTransitCardId(active[0]._id);
      })
      .catch(() => {});
  }, [user?.token]);

  const handlePayTransitWithVirtualCard = async () => {
    if (!shipment?._id || !selectedTransitCardId) {
      toast.error('Veuillez sélectionner une carte virtuelle active');
      return;
    }
    try {
      setPayingTransitCard(true);
      const { data } = await axios.post(`${API_URL}/api/ikeecard/pay-shipment`, {
        shipmentId: shipment._id,
        cardId: selectedTransitCardId
      }, { headers: { Authorization: `Bearer ${user.token}` } });
      toast.success(data.message || 'Frais de transit réglés par Carte Virtuelle iKeeCard !');
      fetchShipment();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur paiement transit par carte virtuelle');
    } finally {
      setPayingTransitCard(false);
    }
  };

  const uploadSingleFile = async (file, onSuccess) => {
    if (!file) return;
    try {
      setUploadingAny(true);
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await axios.post(`${API_URL}/api/upload`, fd, {
        headers: {
          Authorization: `Bearer ${user.token}`,
          'Content-Type': 'multipart/form-data'
        }
      });
      const url = data.url || data.fileUrl;
      if (url) {
        onSuccess(url);
        toast.success('Fichier téléversé avec succès');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur upload fichier');
    } finally {
      setUploadingAny(false);
    }
  };

  useEffect(() => {
    fetchShipment();
  }, [id]);

  useEffect(() => {
    if (!socket || !shipment?._id) return;

    socket.emit('joinShipment', shipment._id);

    const handleThreePartyMsg = ({ message }) => {
      setShipment(prev => prev ? {
        ...prev,
        threePartyMessages: [...(prev.threePartyMessages || []), message]
      } : prev);
      scrollToBottom();
    };

    const handleStatusUpdate = (updatedShipment) => {
      setShipment(prev => ({ ...prev, ...updatedShipment }));
      toast.info('Le statut du dossier a été mis à jour.');
    };

    socket.on('threePartyMessageReceived', handleThreePartyMsg);
    socket.on('shipmentStatusUpdated', handleStatusUpdate);
    socket.on('shipmentDelivered', handleStatusUpdate);

    return () => {
      socket.emit('leaveShipment', shipment._id);
      socket.off('threePartyMessageReceived', handleThreePartyMsg);
      socket.off('shipmentStatusUpdated', handleStatusUpdate);
      socket.off('shipmentDelivered', handleStatusUpdate);
    };
  }, [socket, shipment?._id]);

  useEffect(() => {
    scrollToBottom();
  }, [shipment?.threePartyMessages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const fetchShipment = async () => {
    try {
      setLoading(true);
      setError('');
      const config = {
        headers: { Authorization: `Bearer ${user?.token}` }
      };
      const [shipRes, quotesRes] = await Promise.all([
        axios.get(`${API_URL}/api/shipments/${id}`, config),
        axios.get(`${API_URL}/api/forwarder-hub/quotes/shipment/${id}`, config).catch(() => ({ data: [] }))
      ]);
      const data = shipRes.data;
      setShipment(data);
      setFormalQuotes(quotesRes.data || []);
      setIntakeWeight(data.actualWeightKg || data.estimatedWeightKg || '');
      setIntakeFinalQuote(data.quote?.finalAmount || '');
    } catch (err) {
      console.error('Erreur chargement dossier:', err);
      setError(err.response?.data?.message || 'Impossible d\'accéder à ce dossier d\'expédition.');
    } finally {
      setLoading(false);
    }
  };

  // Envoi d'un message tripartite
  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!messageText.trim() || sendingMsg) return;

    try {
      setSendingMsg(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      await axios.post(`${API_URL}/api/shipments/${shipment._id}/messages`, {
        text: messageText
      }, config);
      setMessageText('');
    } catch (err) {
      toast.error('Erreur lors de l\'envoi du message');
    } finally {
      setSendingMsg(false);
    }
  };

  // Validation du devis par l'acheteur
  const handleAcceptQuote = async () => {
    try {
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.put(`${API_URL}/api/shipments/${shipment._id}/accept-quote`, {
        paymentMethod: 'momo'
      }, config);
      setShipment(data.shipment);
      toast.success('Devis accepté ! Fonds de transit bloqués en séquestre.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la validation du devis');
    }
  };

  const handleRespondFormalQuote = async (quoteId, accept) => {
    const rejectionReason = accept ? '' : (window.prompt('Motif du refus du devis (optionnel) :') || '');
    try {
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      await axios.put(`${API_URL}/api/forwarder-hub/quotes/${quoteId}/respond`, {
        accept,
        rejectionReason
      }, config);
      toast.success(accept ? 'Devis formel accepté et sécurisé en séquestre.' : 'Devis refusé.');
      fetchShipment();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la réponse au devis');
    }
  };

  const handleResendOtp = async () => {
    try {
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.post(`${API_URL}/api/shipments/${shipment._id}/otp/resend`, {}, config);
      toast.success(data.message || 'Un nouveau code OTP a été généré.');
      fetchShipment();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible de renvoyer le code OTP');
    }
  };

  // Décision du vendeur sur l'entrepôt du transitaire (Section 16.8)
  const handleVendorDecision = async (accept) => {
    const note = accept ? '' : (window.prompt('Motif du refus d\'expédition vers cet entrepôt (optionnel) :') || '');
    try {
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.put(`${API_URL}/api/shipments/${shipment._id}/vendor-decision`, {
        accept,
        note
      }, config);
      setShipment(data.shipment);
      toast.success(accept ? 'Expédition vers l\'entrepôt confirmée.' : 'Refus enregistré, l\'acheteur a été notifié.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de l\'enregistrement de la décision');
    }
  };

  // Proposition de frais supplémentaires par le transitaire (Section 16.6)
  const handleProposeAdditionalFee = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const reason = form.reason.value.trim();
    const amount = Number(form.amount.value);
    if (!reason || !amount || amount <= 0) {
      toast.error('Veuillez indiquer un motif et un montant valide.');
      return;
    }
    try {
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.post(`${API_URL}/api/shipments/${shipment._id}/additional-fees`, {
        reason,
        amount
      }, config);
      setShipment(data.shipment);
      form.reset();
      toast.success('Frais supplémentaires proposés à l\'acheteur pour validation.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la proposition des frais');
    }
  };

  // Réponse de l'acheteur sur les frais supplémentaires (Section 16.6)
  const handleRespondAdditionalFee = async (feeId, approve) => {
    try {
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.put(`${API_URL}/api/shipments/${shipment._id}/additional-fees/${feeId}`, {
        approve
      }, config);
      setShipment(data.shipment);
      toast.success(approve ? 'Frais supplémentaires approuvés et ajoutés au total.' : 'Frais supplémentaires refusés.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la réponse aux frais');
    }
  };

  // Ouverture d'un litige tripartite (Étape 12 - avec preuves justificatives)
  const [disputeEvidenceUrls, setDisputeEvidenceUrls] = useState([]);
  const handleOpenShipmentDispute = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const reason = form.reason.value;
    const description = form.description.value.trim();
    if (!description) {
      toast.error('Veuillez décrire le motif du litige.');
      return;
    }
    try {
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.post(`${API_URL}/api/shipments/${shipment._id}/dispute`, {
        reason,
        description,
        evidenceUrls: disputeEvidenceUrls
      }, config);
      setShipment(data.shipment);
      setDisputeEvidenceUrls([]);
      form.reset();
      toast.success(data.message || 'Litige tripartite ouvert. Les reversements sont gelés en attente d\'examen.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de l\'ouverture du litige');
    }
  };

  // Enregistrement pesée et photos à l'entrepôt
  const handleWarehouseIntakeSubmit = async (e) => {
    e.preventDefault();
    try {
      setIntakeLoading(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.put(`${API_URL}/api/shipments/${shipment._id}/warehouse-intake`, {
        actualWeightKg: intakeWeight,
        lengthCm: intakeLength,
        widthCm: intakeWidth,
        heightCm: intakeHeight,
        warehousePhotos: intakePhotoUrl ? [intakePhotoUrl] : [],
        finalQuoteAmount: intakeFinalQuote,
        ...intakeExtra
      }, config);
      setShipment(data.shipment);
      toast.success('Réception et inspection à l\'entrepôt enregistrées !');
      setIntakePhotoUrl('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de l\'enregistrement de la pesée');
    } finally {
      setIntakeLoading(false);
    }
  };

  // Étape 5 : Vendeur déclare marchandise prête pour expédition
  const handleVendorReadySubmit = async (e) => {
    e.preventDefault();
    try {
      setVendorReadySaving(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.put(`${API_URL}/api/shipments/${shipment._id}/vendor-ready`, vendorReadyForm, config);
      setShipment(data.shipment);
      toast.success(data.message || 'Marchandise prête pour expédition !');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur validation préparation vendeur');
    } finally {
      setVendorReadySaving(false);
    }
  };

  // Étape 8 : Dédouanement par le transitaire
  const handleCustomsSubmit = async (e) => {
    e.preventDefault();
    try {
      setStatusLoading(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.put(`${API_URL}/api/shipments/${shipment._id}/customs`, customsForm, config);
      setShipment(data.shipment);
      toast.success(data.message || 'Dédouanement mis à jour');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur mise à jour douane');
    } finally {
      setStatusLoading(false);
    }
  };

  // Étape 9 : Organisation de la livraison locale finale
  const handleLocalDeliverySubmit = async (e) => {
    e.preventDefault();
    try {
      setStatusLoading(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.put(`${API_URL}/api/shipments/${shipment._id}/local-delivery`, localDelivForm, config);
      setShipment(data.shipment);
      toast.success(data.message || 'Livraison locale programmée et client notifié !');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur programmation livraison locale');
    } finally {
      setStatusLoading(false);
    }
  };

  // Étape 11 : Clôture définitive ("Terminée") et reversement des fonds
  const handleFinalizeOrder = async () => {
    try {
      setFinalizing(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.post(`${API_URL}/api/shipments/${shipment._id}/finalize`, {}, config);
      setShipment(data.shipment);
      toast.success(data.message || 'Commande terminée et paiements reversés !');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible de finaliser');
    } finally {
      setFinalizing(false);
    }
  };

  // Évaluation transitaire après clôture
  const handleForwarderReview = async (e) => {
    e.preventDefault();
    if (!shipment.forwarder?._id) return;
    try {
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      await axios.post(`${API_URL}/api/forwarders/${shipment.forwarder._id}/reviews`, {
        rating: fwdRating,
        comment: fwdComment,
        shipmentId: shipment._id
      }, config);
      setFwdReviewSent(true);
      toast.success('Merci ! Votre évaluation du transitaire a été enregistrée.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur enregistrement avis');
    }
  };

  // Changement de statut (transitaire / admin)
  const handleStatusChangeSubmit = async (e) => {
    e.preventDefault();
    if (!newStatus) return;
    try {
      setStatusLoading(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.put(`${API_URL}/api/shipments/${shipment._id}/status`, {
        status: newStatus,
        location: statusLocation,
        note: statusNote,
        trackingNumber: statusTrackingNumber,
        proofUrl: statusProofUrl
      }, config);
      setShipment(data.shipment);
      toast.success(`Statut mis à jour vers ${newStatus}`);
      setNewStatus('');
      setStatusNote('');
      setStatusLocation('');
      setStatusProofUrl('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de la mise à jour du statut');
    } finally {
      setStatusLoading(false);
    }
  };

  // Confirmation de livraison avec code secret
  const handleConfirmDelivery = async (e) => {
    e.preventDefault();
    try {
      setDeliveryLoading(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.post(`${API_URL}/api/shipments/${shipment._id}/confirm-delivery`, {
        deliveryCode: deliveryCodeInput,
        deliveryProofPhotoUrl
      }, config);
      setShipment(data.shipment);
      toast.success(data.message || 'Livraison OTP validée avec succès !');
      setDeliveryCodeInput('');
      setDeliveryProofPhotoUrl('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Code de livraison invalide');
    } finally {
      setDeliveryLoading(false);
    }
  };

  // Upload de document
  const handleUploadDoc = async (e) => {
    e.preventDefault();
    if (!docName || !docUrl) return;
    try {
      setDocLoading(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      const { data } = await axios.post(`${API_URL}/api/shipments/${shipment._id}/documents`, {
        name: docName,
        type: docType,
        url: docUrl
      }, config);
      setShipment(prev => ({
        ...prev,
        documents: [...(prev.documents || []), data.document]
      }));
      toast.success('Document ajouté au dossier');
      setDocName('');
      setDocUrl('');
    } catch (err) {
      toast.error('Erreur lors de l\'ajout du document');
    } finally {
      setDocLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-gray-500">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="font-medium">Chargement du dossier d'expédition...</p>
      </div>
    );
  }

  if (error || !shipment) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
        <h2 className="text-2xl font-bold text-gray-800 mb-2">Accès refusé ou dossier introuvable</h2>
        <p className="text-gray-500 mb-6">{error || "Vous n'avez pas les droits nécessaires pour consulter ce dossier."}</p>
        <Link
          to="/orders"
          className="inline-flex items-center px-5 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Retour à mes commandes
        </Link>
      </div>
    );
  }

  const currentUserId = (user?._id || user?.id)?.toString();
  const isBuyer = shipment.buyer?._id?.toString() === currentUserId || shipment.buyer?.toString() === currentUserId;
  const isVendor = user?.role === 'VENDOR' || (shipment.vendor?.user && (shipment.vendor.user?._id || shipment.vendor.user)?.toString() === currentUserId);
  const isForwarder = user?.role === 'FORWARDER' || (shipment.forwarder?.user && (shipment.forwarder.user?._id || shipment.forwarder.user)?.toString() === currentUserId);
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';

  const statusConfig = STATUS_LABELS[shipment.status] || { label: shipment.status, color: 'bg-gray-100 text-gray-800' };

  return (
    <div className="bg-gray-50 min-h-screen py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Navigation retour */}
        <div className="mb-6 flex items-center justify-between">
          <Link
            to="/orders"
            className="inline-flex items-center text-sm font-medium text-gray-500 hover:text-blue-600 transition"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            Mes commandes
          </Link>
          <div className="flex items-center space-x-2">
            <span className="text-xs text-gray-400">Créé le {new Date(shipment.createdAt).toLocaleDateString('fr-FR')}</span>
          </div>
        </div>

        {/* Header Dossier */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-8 mb-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center space-x-3">
                <span className="text-xs uppercase font-extrabold tracking-wider px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                  Dossier d'expédition Fret
                </span>
                <span className={`text-xs font-bold px-3 py-1 rounded-full ${statusConfig.color}`}>
                  {statusConfig.label}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-2 font-mono">
                {shipment.folderNumber}
              </h1>
              <p className="text-xs text-gray-500 mt-1">
                Associé à la commande <strong>#{shipment.order?.orderNumber || shipment.order?._id?.slice(-8)}</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="bg-slate-50 px-4 py-2.5 rounded-xl border border-slate-200 text-xs">
                <span className="text-gray-400 block">Mode de Fret</span>
                <span className="font-bold text-gray-900 flex items-center mt-0.5">
                  {shipment.transportMode === 'AIR_FREIGHT' ? (
                    <>
                      <Plane className="w-4 h-4 mr-1 text-blue-600" /> Fret Aérien
                    </>
                  ) : (
                    <>
                      <Ship className="w-4 h-4 mr-1 text-emerald-600" /> Fret Maritime
                    </>
                  )}
                </span>
              </div>

              {shipment.trackingNumber && (
                <div className="bg-slate-50 px-4 py-2.5 rounded-xl border border-slate-200 text-xs">
                  <span className="text-gray-400 block">N° Suivi International</span>
                  <span className="font-mono font-bold text-gray-900 mt-0.5 block">
                    {shipment.trackingNumber}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ALERTE CODE SECRET OTP DE LIVRAISON & CLÔTURE (Étapes 10 & 11) */}
        {!['COMPLETED', 'CANCELLED'].includes(shipment.status) && (
          <div className="mb-8 space-y-4">
            {isBuyer ? (
              <div className="bg-gradient-to-r from-amber-500 to-orange-500 text-white rounded-2xl p-6 shadow-md space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center space-x-2">
                      <Key className="w-6 h-6 text-white" />
                      <h3 className="text-lg font-extrabold">Étape 10 : Code OTP de Confirmation de Livraison</h3>
                    </div>
                    <p className="text-xs text-amber-100 mt-1 max-w-xl">
                      Ne communiquez ce code au livreur / transitaire <strong>qu'après réception et inspection physique du colis</strong>. Après remise, confirmez la conformité ou signalez un problème avant clôture définitive.
                    </p>
                  </div>
                  <div className="bg-white/20 backdrop-blur-md px-6 py-3 rounded-xl border border-white/30 text-center space-y-2">
                    <div>
                      <span className="text-xs uppercase tracking-wider block text-white/80 font-semibold">Code OTP unique</span>
                      <span className="text-3xl font-black font-mono tracking-widest text-white">
                        {shipment.deliveryConfirmationCode}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleResendOtp}
                      className="text-[11px] font-bold underline text-white/95 hover:text-white"
                    >
                      Régénérer / Renvoyer un code OTP
                    </button>
                  </div>
                </div>
                {shipment.status === 'DELIVERED' && !shipment.dispute?.isOpen && (
                  <div className="bg-white text-gray-900 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs">
                      <p className="font-bold text-emerald-700">✓ Colis livré — Vérifiez votre marchandise</p>
                      <p className="text-gray-600 mt-0.5">
                        Si tout est conforme, clôturez la commande (statut « Terminée ») pour libérer les paiements. Sinon, ouvrez un litige ci-dessous avant le {shipment.claimWindowEndsAt ? new Date(shipment.claimWindowEndsAt).toLocaleDateString('fr-FR') : 'fin du délai'}.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={finalizing}
                      onClick={handleFinalizeOrder}
                      className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
                    >
                      {finalizing ? 'Finalisation...' : 'Confirmer conformité & Terminer la commande'}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white rounded-2xl shadow-sm border border-emerald-200 p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-bold text-gray-900 flex items-center">
                      <Key className="w-5 h-5 text-emerald-600 mr-2" />
                      Étape 10 : Valider la remise physique par Code OTP acheteur
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">
                      Demandez à l'acheteur son code secret OTP à 6 chiffres lors de la remise du colis (domicile ou agence) et joignez une preuve photo.
                    </p>
                  </div>

                  <form onSubmit={handleConfirmDelivery} className="flex flex-wrap items-center gap-2">
                    <label className="px-3 py-2 border border-dashed border-emerald-300 rounded-lg text-xs text-emerald-700 font-semibold cursor-pointer hover:bg-emerald-50">
                      <Upload className="w-3.5 h-3.5 inline mr-1" />
                      {deliveryProofPhotoUrl ? '✓ Preuve jointe' : 'Photo preuve'}
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadSingleFile(e.target.files?.[0], setDeliveryProofPhotoUrl)} />
                    </label>
                    <input
                      type="text"
                      maxLength="6"
                      placeholder="Code OTP 6 chiffres"
                      value={deliveryCodeInput}
                      onChange={(e) => setDeliveryCodeInput(e.target.value)}
                      className="py-2 px-3 border border-gray-300 rounded-lg text-sm font-mono tracking-wider text-center focus:ring-2 focus:ring-emerald-500 focus:outline-none w-40"
                    />
                    <button
                      type="submit"
                      disabled={deliveryLoading || deliveryCodeInput.length !== 6}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center disabled:opacity-50"
                    >
                      {deliveryLoading ? 'Validation...' : 'Valider OTP'}
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ÉTAPE 11 TERMINÉE & ÉVALUATION DU TRANSITAIRE */}
        {shipment.status === 'COMPLETED' && (
          <div className="mb-8 bg-emerald-50 border border-emerald-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-emerald-900">✓ Commande Terminée — Paiements &amp; Commissions reversés</h3>
                <p className="text-xs text-emerald-800 mt-0.5">
                  Livraison vérifiée et clôturée. Le vendeur, le transitaire et les commissions marketplace ont été crédités conformément aux conditions.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-bold">TERMINÉE</span>
            </div>
            {isBuyer && shipment.forwarder && !fwdReviewSent && (
              <form onSubmit={handleForwarderReview} className="bg-white rounded-xl p-4 border border-emerald-200 flex flex-wrap items-center gap-3 text-xs">
                <span className="font-bold text-gray-800">Évaluer le transitaire ({shipment.forwarder.companyName}) :</span>
                <select value={fwdRating} onChange={(e) => setFwdRating(Number(e.target.value))} className="px-2.5 py-1.5 border rounded-lg bg-white font-bold">
                  {[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} ★</option>)}
                </select>
                <input
                  type="text"
                  placeholder="Votre avis sur les délais et le service..."
                  value={fwdComment}
                  onChange={(e) => setFwdComment(e.target.value)}
                  className="flex-1 min-w-[200px] px-3 py-1.5 border rounded-lg"
                />
                <button type="submit" className="px-4 py-1.5 bg-emerald-600 text-white rounded-lg font-bold">
                  Envoyer l'avis
                </button>
              </form>
            )}
          </div>
        )}

        {/* Paiement des frais de transit par Carte Virtuelle iKeeCard si non encore réglé */}
        {isBuyer && shipment.transitPaymentStatus === 'UNPAID' && (shipment.quote?.finalAmount || shipment.quote?.initialEstimate) > 0 && (
          <div className="mb-6 bg-indigo-50 border border-indigo-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div>
              <h3 className="font-extrabold text-sm text-indigo-950">💳 Régler les frais de transit par Carte Virtuelle Visa / MasterCard (iKeeCard)</h3>
              <p className="text-indigo-800 mt-0.5">
                Montant du devis / transit : <strong>{formatPrice(shipment.quote?.finalAmount || shipment.quote?.initialEstimate || 0)}</strong>
              </p>
            </div>
            {buyerVirtualCards.length === 0 ? (
              <Link to="/virtual-cards" className="px-4 py-2 bg-indigo-600 text-white rounded-xl font-bold">
                + Créer une Carte Virtuelle iKeeCard
              </Link>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedTransitCardId}
                  onChange={(e) => setSelectedTransitCardId(e.target.value)}
                  className="px-3 py-2 border border-indigo-300 rounded-xl bg-white font-semibold"
                >
                  {buyerVirtualCards.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.brand} •••• {c.last4 || '****'} (${Number(c.balance || 0).toFixed(2)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={payingTransitCard}
                  onClick={handlePayTransitWithVirtualCard}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold disabled:opacity-50"
                >
                  {payingTransitCard ? 'Paiement...' : 'Payer par Carte Virtuelle'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Grille principale : Colonne gauche (Suivi + Entrepôt + Photos) / Colonne droite (Messagerie + Actions) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Colonne gauche (2 tiers) */}
          <div className="lg:col-span-2 space-y-8">
            
            {/* Marquage Colis & Entrepôt en Chine (Section 16.4) */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-8">
              <h2 className="text-lg font-bold text-gray-900 mb-4 pb-2 border-b border-gray-100 flex items-center">
                <MapPin className="w-5 h-5 mr-2 text-blue-600" />
                Adresse de Livraison & Code de Marquage Chine
              </h2>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase font-extrabold text-amber-900">
                    Code de Marquage à inscrire sur le colis :
                  </span>
                  <span className="font-mono text-base font-black px-3 py-1 bg-white rounded-lg border border-amber-300 text-amber-900">
                    {shipment.selectedWarehouse?.markingCode || 'MKV-GZ-COLIS'}
                  </span>
                </div>
                <p className="text-[11px] text-amber-800 mt-1">
                  Ce code permet à l'équipe de l'entrepôt à {shipment.selectedWarehouse?.city || 'Guangzhou'} d'identifier instantanément votre colis dès son arrivée.
                </p>
              </div>

              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 text-xs text-gray-700 font-mono space-y-1">
                <p className="font-bold text-gray-900">{shipment.selectedWarehouse?.name}</p>
                <p>Adresse : {shipment.selectedWarehouse?.address}, {shipment.selectedWarehouse?.city}, {shipment.selectedWarehouse?.country}</p>
                <p>Téléphone Contact : {shipment.selectedWarehouse?.contactPhone}</p>
              </div>
            </div>

            {/* Mesures réelles & Photos d'inspection à l'entrepôt (Section 16.4) */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-8">
              <div className="flex items-center justify-between mb-4 pb-2 border-b border-gray-100">
                <h2 className="text-lg font-bold text-gray-900 flex items-center">
                  <Camera className="w-5 h-5 mr-2 text-indigo-600" />
                  Pesée Réelle & Photos d'Inspection à l'Entrepôt
                </h2>
                {shipment.actualWeightKg > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                    Pesée certifiée
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                  <span className="text-[11px] text-gray-400 uppercase font-semibold block">Poids réel</span>
                  <span className="text-base font-extrabold text-gray-900">
                    {shipment.actualWeightKg ? `${shipment.actualWeightKg} kg` : `${shipment.estimatedWeightKg || 1} kg (est.)`}
                  </span>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                  <span className="text-[11px] text-gray-400 uppercase font-semibold block">Dimensions</span>
                  <span className="text-xs font-bold text-gray-900 block mt-1">
                    {shipment.actualDimensionsCm?.length ? `${shipment.actualDimensionsCm.length}x${shipment.actualDimensionsCm.width}x${shipment.actualDimensionsCm.height} cm` : 'Non mesuré'}
                  </span>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                  <span className="text-[11px] text-gray-400 uppercase font-semibold block">Volume m³</span>
                  <span className="text-base font-extrabold text-gray-900">
                    {shipment.actualVolumeCbm ? `${shipment.actualVolumeCbm} m³` : '-'}
                  </span>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                  <span className="text-[11px] text-gray-400 uppercase font-semibold block">Devis Transit</span>
                  <span className="text-base font-extrabold text-blue-700">
                    {formatPrice(shipment.quote?.finalAmount || shipment.quote?.initialEstimate || 0)}
                  </span>
                </div>
              </div>

              {/* Photos réelles */}
              {shipment.warehousePhotos && shipment.warehousePhotos.length > 0 ? (
                <div>
                  <span className="text-xs font-bold text-gray-700 block mb-2">Photos du colis physique reçu en Chine :</span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {shipment.warehousePhotos.map((photo, pIdx) => (
                      <a
                        key={pIdx}
                        href={photo}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="aspect-square rounded-xl overflow-hidden border border-gray-200 relative group"
                      >
                        <img src={photo} alt={`Colis reçu ${pIdx + 1}`} className="w-full h-full object-cover group-hover:scale-105 transition" />
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition text-white text-xs">
                          <ExternalLink className="w-4 h-4 mr-1" /> Agrandir
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-6 bg-slate-50 rounded-xl border border-dashed border-gray-300 text-gray-400 text-xs">
                  Aucune photo disponible pour l'instant. Le transitaire enverra les photos dès réception du colis à l'entrepôt international.
                </div>
              )}

              {/* Formulaire ÉTAPE 5 : Préparation par le Vendeur */}
              {(isVendor || isAdmin) && !shipment.vendorPreparation?.readyAt && (
                <form onSubmit={handleVendorReadySubmit} className="bg-indigo-50 border border-indigo-200 rounded-2xl p-6 space-y-3 mb-6">
                  <h3 className="font-bold text-sm text-indigo-950">
                    Étape 5 (Vendeur) : Préparation &amp; Mise à disposition pour expédition
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={vendorReadyForm.availabilityConfirmed} onChange={(e) => setVendorReadyForm(p => ({ ...p, availabilityConfirmed: e.target.checked }))} />
                      <span>Disponibilité confirmée</span>
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={vendorReadyForm.conformityChecked} onChange={(e) => setVendorReadyForm(p => ({ ...p, conformityChecked: e.target.checked }))} />
                      <span>Conformité vérifiée</span>
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={vendorReadyForm.packagingConfirmed} onChange={(e) => setVendorReadyForm(p => ({ ...p, packagingConfirmed: e.target.checked }))} />
                      <span>Colis emballé</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <input type="number" step="0.1" placeholder="Poids (kg)" value={vendorReadyForm.weightKg} onChange={(e) => setVendorReadyForm(p => ({ ...p, weightKg: e.target.value }))} className="px-2.5 py-1.5 border rounded-lg bg-white" />
                    <input type="number" placeholder="L (cm)" value={vendorReadyForm.lengthCm} onChange={(e) => setVendorReadyForm(p => ({ ...p, lengthCm: e.target.value }))} className="px-2.5 py-1.5 border rounded-lg bg-white" />
                    <input type="number" placeholder="l (cm)" value={vendorReadyForm.widthCm} onChange={(e) => setVendorReadyForm(p => ({ ...p, widthCm: e.target.value }))} className="px-2.5 py-1.5 border rounded-lg bg-white" />
                    <input type="number" placeholder="h (cm)" value={vendorReadyForm.heightCm} onChange={(e) => setVendorReadyForm(p => ({ ...p, heightCm: e.target.value }))} className="px-2.5 py-1.5 border rounded-lg bg-white" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <label className="px-3 py-2 bg-white border border-dashed border-indigo-300 rounded-lg cursor-pointer text-center font-semibold text-indigo-700">
                      Photos emballage ({vendorReadyForm.photos.length})
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadSingleFile(e.target.files?.[0], (url) => setVendorReadyForm(p => ({ ...p, photos: [...p.photos, url] })))} />
                    </label>
                    <label className="px-3 py-2 bg-white border border-dashed border-indigo-300 rounded-lg cursor-pointer text-center font-semibold text-indigo-700">
                      {vendorReadyForm.commercialInvoiceUrl ? '✓ Facture jointe' : 'Joindre facture commerciale'}
                      <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadSingleFile(e.target.files?.[0], (url) => setVendorReadyForm(p => ({ ...p, commercialInvoiceUrl: url })))} />
                    </label>
                    <button type="submit" disabled={vendorReadySaving || uploadingAny} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold disabled:opacity-50">
                      {vendorReadySaving ? 'Envoi...' : 'Marchandise prête pour expédition'}
                    </button>
                  </div>
                </form>
              )}

              {/* Formulaire de réception pour le transitaire / admin (Étape 6) */}
              {(isForwarder || isAdmin) && (
                <form onSubmit={handleWarehouseIntakeSubmit} className="mt-6 pt-6 border-t border-gray-100 space-y-4">
                  <h3 className="font-bold text-xs uppercase text-gray-700 tracking-wider">
                    Étape 6 (Transitaire) : Récupération, Contrôle &amp; Pesée Réelle
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={intakeExtra.orderMatchVerified} onChange={(e) => setIntakeExtra(p => ({ ...p, orderMatchVerified: e.target.checked }))} />
                      <span>Conforme à la commande</span>
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={intakeExtra.quantityVerified} onChange={(e) => setIntakeExtra(p => ({ ...p, quantityVerified: e.target.checked }))} />
                      <span>Quantité vérifiée</span>
                    </label>
                    <select value={intakeExtra.packagingCondition} onChange={(e) => setIntakeExtra(p => ({ ...p, packagingCondition: e.target.value }))} className="px-2 py-1 border rounded-lg bg-white">
                      <option value="GOOD">Emballage : Bon état</option>
                      <option value="MINOR_DAMAGE">Emballage : Légèrement abîmé</option>
                      <option value="DAMAGED">Emballage : Endommagé (Anomalie)</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <input
                      type="text"
                      placeholder="Réf. expédition"
                      value={intakeExtra.shipmentReference}
                      onChange={(e) => setIntakeExtra(p => ({ ...p, shipmentReference: e.target.value }))}
                      className="py-1.5 px-2 border border-gray-300 rounded-lg text-xs"
                    />
                    <input
                      type="number"
                      step="0.1"
                      placeholder="Poids réel (kg)"
                      value={intakeWeight}
                      onChange={(e) => setIntakeWeight(e.target.value)}
                      className="py-1.5 px-2 border border-gray-300 rounded-lg text-xs"
                    />
                    <input
                      type="number"
                      placeholder="L (cm)"
                      value={intakeLength}
                      onChange={(e) => setIntakeLength(e.target.value)}
                      className="py-1.5 px-2 border border-gray-300 rounded-lg text-xs"
                    />
                    <input
                      type="number"
                      placeholder="l (cm)"
                      value={intakeWidth}
                      onChange={(e) => setIntakeWidth(e.target.value)}
                      className="py-1.5 px-2 border border-gray-300 rounded-lg text-xs"
                    />
                    <input
                      type="number"
                      placeholder="h (cm)"
                      value={intakeHeight}
                      onChange={(e) => setIntakeHeight(e.target.value)}
                      className="py-1.5 px-2 border border-gray-300 rounded-lg text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="py-1.5 px-3 border border-dashed border-indigo-300 rounded-lg text-xs text-center font-semibold text-indigo-700 cursor-pointer hover:bg-indigo-50">
                      <Upload className="w-3.5 h-3.5 inline mr-1" />
                      {intakePhotoUrl ? '✓ Photo prête' : 'Uploader photo colis reçu'}
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadSingleFile(e.target.files?.[0], setIntakePhotoUrl)} />
                    </label>
                    <input
                      type="url"
                      placeholder="Ou URL photo colis..."
                      value={intakePhotoUrl}
                      onChange={(e) => setIntakePhotoUrl(e.target.value)}
                      className="py-1.5 px-3 border border-gray-300 rounded-lg text-xs"
                    />
                    <input
                      type="number"
                      placeholder="Devis final (FCFA)"
                      value={intakeFinalQuote}
                      onChange={(e) => setIntakeFinalQuote(e.target.value)}
                      className="py-1.5 px-3 border border-gray-300 rounded-lg text-xs"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <label className="flex items-center gap-1.5 text-red-700 font-semibold">
                      <input type="checkbox" checked={intakeExtra.anomalyReported} onChange={(e) => setIntakeExtra(p => ({ ...p, anomalyReported: e.target.checked }))} />
                      <span>Signaler une anomalie</span>
                    </label>
                    {intakeExtra.anomalyReported && (
                      <input
                        type="text"
                        placeholder="Précisez l'anomalie constatée..."
                        value={intakeExtra.anomalyNotes}
                        onChange={(e) => setIntakeExtra(p => ({ ...p, anomalyNotes: e.target.value }))}
                        className="flex-1 px-2.5 py-1.5 border border-red-300 rounded-lg"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={intakeLoading || uploadingAny}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition"
                    >
                      {intakeLoading ? 'Enregistrement...' : 'Valider prise en charge & pesée'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Devis formels détaillés du transitaire (Cahier Section 4) */}
            {formalQuotes.length > 0 && (
              <div className="bg-white border border-indigo-200 rounded-2xl p-6 space-y-4">
                <h3 className="font-bold text-indigo-950 text-base">Devis professionnels détaillés du transitaire</h3>
                {formalQuotes.map((fq) => (
                  <div key={fq._id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-extrabold text-slate-900">{fq.quoteNumber}</span>
                        <span className="ml-2 text-slate-500">Mode : {fq.transportMode} • Délai estimé : {fq.estimatedDays} j</span>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${
                        fq.status === 'ACCEPTED' ? 'bg-emerald-100 text-emerald-700' :
                        fq.status === 'REJECTED' ? 'bg-red-100 text-red-700' :
                        'bg-amber-100 text-amber-800'
                      }`}>
                        {fq.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-600">
                      <span>Collecte : <strong>{formatPrice(fq.collectionFee)}</strong></span>
                      <span>Fret intl. : <strong>{formatPrice(fq.internationalFreightFee)}</strong></span>
                      <span>Manutention : <strong>{formatPrice(fq.handlingFee)}</strong></span>
                      <span>Entreposage : <strong>{formatPrice(fq.warehousingFee)}</strong></span>
                      <span>Douane : <strong>{formatPrice(fq.customsClearanceFee)}</strong></span>
                      <span>Livraison locale : <strong>{formatPrice(fq.localDeliveryFee)}</strong></span>
                      <span>Assurance : <strong>{formatPrice(fq.insuranceFee)}</strong></span>
                      <span className="text-indigo-700 font-extrabold">TOTAL : {formatPrice(fq.totalAmount)}</span>
                    </div>
                    {fq.transportConditions && <p className="text-[11px] text-slate-500">Conditions : {fq.transportConditions}</p>}
                    {isBuyer && ['SENT', 'PENDING'].includes(fq.status) && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleRespondFormalQuote(fq._id, true)}
                          className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold"
                        >
                          Accepter le devis &amp; Bloquer en séquestre
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondFormalQuote(fq._id, false)}
                          className="px-4 py-1.5 bg-red-100 hover:bg-red-200 text-red-700 rounded-lg font-bold"
                        >
                          Refuser
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Validation du Devis par l'Acheteur (Section 16.6) */}
            {isBuyer && !shipment.quote?.isAcceptedByBuyer && (
              <div className="bg-blue-50 border border-blue-200 rounded-2xl p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-bold text-blue-900 text-base">Validation du devis de transit</h3>
                    <p className="text-xs text-blue-700 mt-1">
                      Montant du transit calculé : <strong>{formatPrice(shipment.quote?.finalAmount || shipment.quote?.initialEstimate)}</strong>.
                      Les fonds seront sécurisés en séquestre jusqu'à la remise en mains propres.
                    </p>
                  </div>
                  <button
                    onClick={handleAcceptQuote}
                    className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm whitespace-nowrap"
                  >
                    Valider le devis & Bloquer en Séquestre
                  </button>
                </div>
              </div>
            )}

            {/* Décision du Vendeur sur l'entrepôt du transitaire (Section 16.8) */}
            {(shipment.vendorAcceptedWarehouse === null || shipment.vendorAcceptedWarehouse === undefined) ? (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-bold text-amber-900 text-sm">Confirmation d'expédition vendeur (Section 16.8)</h3>
                    <p className="text-xs text-amber-700 mt-1">
                      Le vendeur doit confirmer l'acceptation de l'envoi du colis vers l'entrepôt du transitaire sélectionné.
                    </p>
                  </div>
                  {(isVendor || isAdmin) && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleVendorDecision(true)}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition"
                      >
                        Accepter l'envoi à cet entrepôt
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVendorDecision(false)}
                        className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition"
                      >
                        Refuser
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : shipment.vendorAcceptedWarehouse === true ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-5 py-3 text-xs text-emerald-800 font-semibold">
                Expédition vers l'entrepôt du transitaire confirmée par le vendeur.
              </div>
            ) : (
              <div className="bg-red-50 border border-red-200 rounded-2xl px-5 py-4 text-xs text-red-800">
                <p className="font-bold">Le vendeur a refusé d'expédier vers cet entrepôt.</p>
                {shipment.vendorWarehouseDecisionNote && (
                  <p className="mt-1 text-red-700">Motif : {shipment.vendorWarehouseDecisionNote}</p>
                )}
              </div>
            )}

            {/* Frais supplémentaires en attente / approuvés (Section 16.6) */}
            {((shipment.quote?.additionalFees && shipment.quote.additionalFees.length > 0) || isForwarder || isAdmin) && (
              <div className="bg-white border border-gray-200 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-gray-900 text-sm">Frais supplémentaires (Section 16.6)</h3>
                  {shipment.insuranceSelected && (
                    <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700">
                      Assurance incluse ({formatPrice(shipment.insuranceFeeXaf || 0)})
                    </span>
                  )}
                </div>

                {shipment.quote?.additionalFees && shipment.quote.additionalFees.length > 0 ? (
                  <div className="space-y-2.5">
                    {shipment.quote.additionalFees.map((fee) => (
                      <div key={fee._id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-gray-50 border border-gray-200">
                        <div>
                          <p className="text-xs font-bold text-gray-900">{fee.reason}</p>
                          <p className="text-xs text-gray-600 mt-0.5">
                            Montant : <strong>{formatPrice(fee.amount)}</strong>
                            {' · '}
                            <span className={fee.isApproved ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                              {fee.isApproved ? 'Approuvé par l\'acheteur' : 'En attente de validation acheteur'}
                            </span>
                          </p>
                        </div>
                        {!fee.isApproved && (isBuyer || isAdmin) && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleRespondAdditionalFee(fee._id, true)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition"
                            >
                              Valider et ajouter au total
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRespondAdditionalFee(fee._id, false)}
                              className="px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-700 rounded-lg text-xs font-bold transition"
                            >
                              Refuser
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-500">Aucun frais supplémentaire facturé sur ce dossier.</p>
                )}

                {(isForwarder || isAdmin) && (
                  <form onSubmit={handleProposeAdditionalFee} className="pt-3 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      name="reason"
                      type="text"
                      required
                      placeholder="Motif (ex: Surpoids réel, stockage, douane)"
                      className="sm:col-span-1 px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                    <input
                      name="amount"
                      type="number"
                      min="100"
                      required
                      placeholder="Montant (XAF)"
                      className="px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 bg-gray-900 hover:bg-gray-800 text-white rounded-xl text-xs font-bold transition"
                    >
                      Proposer à l'acheteur
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Litige tripartite (Section 16.8) */}
            {(shipment.dispute?.isOpen || shipment.status === 'DISPUTED') ? (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-red-900 text-sm">Litige tripartite ouvert</h3>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-red-100 text-red-800">
                    {shipment.dispute?.reason || 'LITIGE'}
                  </span>
                </div>
                {shipment.dispute?.description && (
                  <p className="text-xs text-red-800">{shipment.dispute.description}</p>
                )}
                {shipment.dispute?.resolutionNote && (
                  <p className="text-xs font-semibold text-gray-800 pt-1">
                    Décision de l'administration : {shipment.dispute.resolutionNote}
                  </p>
                )}
              </div>
            ) : (isBuyer || isVendor || isForwarder) && (
              <details className="bg-white border border-gray-200 rounded-2xl p-5 group">
                <summary className="cursor-pointer text-xs font-bold text-gray-700 hover:text-red-600 transition select-none">
                  Étape 12 : Signaler un problème / Ouvrir un litige (acheteur, vendeur ou transitaire)
                </summary>
                <form onSubmit={handleOpenShipmentDispute} className="mt-4 space-y-3 pt-3 border-t border-gray-100">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Motif du litige</label>
                    <select
                      name="reason"
                      defaultValue="DELAY"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs bg-white focus:ring-2 focus:ring-red-500 focus:outline-none"
                    >
                      <option value="WRONG_PRODUCT">Produit différent de celui commandé</option>
                      <option value="DEFECTIVE">Produit défectueux</option>
                      <option value="DAMAGED_PARCEL">Colis endommagé</option>
                      <option value="LOST_PARCEL">Colis perdu</option>
                      <option value="DELAY">Retard de livraison anormal</option>
                      <option value="FEE_DISPUTED">Frais supplémentaires non annoncés</option>
                      <option value="NOT_RECEIVED">Livraison non reçue</option>
                      <option value="OTHER">Autre motif</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Description détaillée</label>
                    <textarea
                      name="description"
                      rows={3}
                      required
                      placeholder="Décrivez précisément le problème constaté et vos demandes..."
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-red-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="px-3 py-1.5 border border-dashed border-red-300 rounded-lg text-xs text-red-700 font-semibold cursor-pointer hover:bg-red-50">
                      <Upload className="w-3.5 h-3.5 inline mr-1" />
                      Joindre des preuves (photos, factures, captures) — {disputeEvidenceUrls.length} fichier(s)
                      <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadSingleFile(e.target.files?.[0], (u) => setDisputeEvidenceUrls(p => [...p, u]))} />
                    </label>
                    <button
                      type="submit"
                      disabled={uploadingAny}
                      className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition disabled:opacity-50"
                    >
                      Ouvrir le litige &amp; Geler le versement
                    </button>
                  </div>
                </form>
              </details>
            )}

            {/* Historique du Suivi (14 Statuts) */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-8">
              <h2 className="text-lg font-bold text-gray-900 mb-6 flex items-center">
                <Clock className="w-5 h-5 mr-2 text-teal-600" />
                Journal des Étapes d'Acheminement
              </h2>

              <div className="space-y-4">
                <p className="text-[11px] text-gray-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  🔒 Journal immuable : aucune étape, preuve ou document historique ne peut être modifié ou supprimé.
                </p>
                {shipment.trackingUpdates?.slice().reverse().map((update, idx) => (
                  <div key={idx} className="flex items-start space-x-3 text-xs">
                    <div className="w-2.5 h-2.5 rounded-full bg-blue-600 flex-shrink-0 mt-1" />
                    <div className="flex-grow">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-gray-900">
                          {STATUS_LABELS[update.status]?.label || update.status}
                        </span>
                        <span className="text-gray-400">
                          {new Date(update.timestamp).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                        </span>
                      </div>
                      {update.location && (
                        <span className="text-gray-500 font-medium block mt-0.5">📍 {update.location}</span>
                      )}
                      <p className="text-gray-600 mt-0.5">{update.note}</p>
                      {update.proofUrl && (
                        <a href={update.proofUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 mt-1 text-blue-600 font-semibold hover:underline">
                          <ExternalLink className="w-3 h-3" /> Voir la preuve justificative
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Formulaire de mise à jour de statut (Transitaire / Admin - Étape 7) */}
              {(isForwarder || isAdmin) && (
                <form onSubmit={handleStatusChangeSubmit} className="mt-8 pt-6 border-t border-gray-100 space-y-3">
                  <h3 className="font-bold text-xs uppercase text-gray-700 tracking-wider">
                    Étape 7 : Mettre à jour le statut du transport international
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value)}
                      className="py-1.5 px-3 border border-gray-300 rounded-lg text-xs bg-white"
                    >
                      <option value="">Sélectionner nouveau statut...</option>
                      <option value="PICKED_UP">1. Colis récupéré</option>
                      <option value="WAITING_DEPARTURE">2. En attente d'expédition</option>
                      <option value="PREPARING">3. En préparation / Emballage</option>
                      <option value="SHIPPED">4. Expédié</option>
                      <option value="IN_TRANSIT">5. En transit international</option>
                      <option value="ARRIVED_DESTINATION">6. Arrivé au pays de destination</option>
                      <option value="CUSTOMS_CLEARING">7. En cours de dédouanement</option>
                      <option value="CUSTOMS_CLEARED">8. Dédouané</option>
                      <option value="READY_FOR_PICKUP_OR_DELIVERY">9. En attente de livraison locale</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Lieu actuel (ex: Aéroport Douala)"
                      value={statusLocation}
                      onChange={(e) => setStatusLocation(e.target.value)}
                      className="py-1.5 px-3 border border-gray-300 rounded-lg text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      placeholder="Note d'information destinataire..."
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                      className="py-1.5 px-3 border border-gray-300 rounded-lg text-xs"
                    />
                    <input
                      type="text"
                      placeholder="N° de suivi transporteur (ex: LTA...)"
                      value={statusTrackingNumber}
                      onChange={(e) => setStatusTrackingNumber(e.target.value)}
                      className="py-1.5 px-3 border border-gray-300 rounded-lg text-xs"
                    />
                    <label className="py-1.5 px-3 border border-dashed border-teal-300 rounded-lg text-xs text-center font-semibold text-teal-700 cursor-pointer hover:bg-teal-50">
                      <Upload className="w-3.5 h-3.5 inline mr-1" />
                      {statusProofUrl ? '✓ Preuve jointe' : 'Joindre preuve (photo/doc)'}
                      <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadSingleFile(e.target.files?.[0], setStatusProofUrl)} />
                    </label>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={statusLoading || !newStatus || uploadingAny}
                      className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold transition"
                    >
                      {statusLoading ? 'Mise à jour...' : 'Mettre à jour le statut'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* ÉTAPE 8 & 9 : DÉDOUANEMENT ET LIVRAISON LOCALE FINALE */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-8 space-y-6">
              <div>
                <h2 className="text-lg font-bold text-gray-900 mb-2">
                  Étape 8 : Dédouanement ({shipment.customsClearance?.customsMode || 'DAP'})
                </h2>
                <p className="text-xs text-gray-600">
                  {shipment.customsClearance?.responsibilityNote || 'Régime douanier appliqué à l\'importation.'}
                  {' • '}Prise en charge : <strong>{shipment.customsClearance?.handlerType === 'LICENSED_BROKER' ? `Déclarant agréé (${shipment.customsClearance?.brokerName || 'N/A'})` : 'Transitaire'}</strong>
                  {' • '}Statut actuel : <strong className="text-indigo-700">{shipment.customsClearance?.status || 'DOCUMENTS_PENDING'}</strong>
                  {shipment.customsClearance?.dutiesAndTaxesPaidXaf > 0 && (
                    <> • Droits enregistrés : <strong>{formatPrice(shipment.customsClearance.dutiesAndTaxesPaidXaf)}</strong></>
                  )}
                </p>
                {shipment.customsClearance?.taxReceiptUrl && (
                  <a href={shipment.customsClearance.taxReceiptUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-600 font-bold mt-2 hover:underline">
                    <ExternalLink className="w-3.5 h-3.5" /> Consulter la quittance des droits &amp; taxes
                  </a>
                )}

                {(isForwarder || isAdmin) && (
                  <form onSubmit={handleCustomsSubmit} className="mt-4 pt-4 border-t border-gray-100 space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select value={customsForm.status} onChange={(e) => setCustomsForm(p => ({ ...p, status: e.target.value }))} className="px-3 py-2 border rounded-lg bg-white">
                        <option value="DOCUMENTS_PENDING">Documents en attente</option>
                        <option value="DOCUMENTS_INCOMPLETE">Documents incomplets</option>
                        <option value="IN_PROGRESS">Déclaration en cours</option>
                        <option value="IN_INSPECTION">En inspection</option>
                        <option value="TAX_PAYMENT_REQUIRED">Taxes à régler</option>
                        <option value="CLEARED">Dédouanement terminé</option>
                        <option value="RELEASED">Marchandise libérée</option>
                        <option value="CUSTOMS_BLOCKED">Blocage douanier</option>
                      </select>
                      <input type="number" placeholder="Droits & taxes payés (FCFA)" value={customsForm.dutiesAndTaxesPaidXaf} onChange={(e) => setCustomsForm(p => ({ ...p, dutiesAndTaxesPaidXaf: e.target.value }))} className="px-3 py-2 border rounded-lg" />
                      <label className="px-3 py-2 border border-dashed border-orange-300 rounded-lg text-center font-semibold text-orange-700 cursor-pointer hover:bg-orange-50">
                        {customsForm.taxReceiptUrl ? '✓ Justificatif douane prêt' : 'Uploader justificatif taxes'}
                        <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => uploadSingleFile(e.target.files?.[0], (u) => setCustomsForm(p => ({ ...p, taxReceiptUrl: u })))} />
                      </label>
                    </div>
                    <input type="text" placeholder="Notes formalités douanières..." value={customsForm.notes} onChange={(e) => setCustomsForm(p => ({ ...p, notes: e.target.value }))} className="w-full px-3 py-2 border rounded-lg" />
                    <button type="submit" disabled={statusLoading || uploadingAny} className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg font-bold">
                      Enregistrer dédouanement / libération
                    </button>
                  </form>
                )}
              </div>

              <div className="pt-6 border-t border-gray-100">
                <h2 className="text-lg font-bold text-gray-900 mb-2">
                  Étape 9 : Organisation de la livraison locale
                </h2>
                {shipment.localDelivery?.deliveryOption ? (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-950 space-y-1">
                    <p>
                      Mode : <strong>{shipment.localDelivery.deliveryOption === 'AGENCY_PICKUP' ? 'Retrait en agence / point de collecte' : 'Livraison à domicile'}</strong>
                    </p>
                    {shipment.localDelivery.agencyAddress && <p>Agence : {shipment.localDelivery.agencyAddress}</p>}
                    {shipment.localDelivery.localDriverName && (
                      <p>Livreur assigné : <strong>{shipment.localDelivery.localDriverName}</strong> ({shipment.localDelivery.localDriverPhone})</p>
                    )}
                    {shipment.localDelivery.estimatedDeliveryDate && <p>Date estimée : <strong>{shipment.localDelivery.estimatedDeliveryDate}</strong></p>}
                  </div>
                ) : (
                  <p className="text-xs text-gray-500">En attente de programmation après dédouanement.</p>
                )}

                {(isForwarder || isAdmin) && (
                  <form onSubmit={handleLocalDeliverySubmit} className="mt-4 space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select value={localDelivForm.deliveryOption} onChange={(e) => setLocalDelivForm(p => ({ ...p, deliveryOption: e.target.value }))} className="px-3 py-2 border rounded-lg bg-white">
                        <option value="HOME_DELIVERY">Livraison à domicile</option>
                        <option value="AGENCY_PICKUP">Retrait en agence / Point de collecte</option>
                      </select>
                      <input type="text" placeholder="Date estimée de livraison (ex: 24/12/2026)" value={localDelivForm.estimatedDeliveryDate} onChange={(e) => setLocalDelivForm(p => ({ ...p, estimatedDeliveryDate: e.target.value }))} className="px-3 py-2 border rounded-lg" />
                    </div>
                    {localDelivForm.deliveryOption === 'AGENCY_PICKUP' ? (
                      <input type="text" placeholder="Adresse complète de l'agence de retrait..." value={localDelivForm.agencyAddress} onChange={(e) => setLocalDelivForm(p => ({ ...p, agencyAddress: e.target.value }))} className="w-full px-3 py-2 border rounded-lg" />
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input type="text" placeholder="Nom du livreur local" value={localDelivForm.localDriverName} onChange={(e) => setLocalDelivForm(p => ({ ...p, localDriverName: e.target.value }))} className="px-3 py-2 border rounded-lg" />
                        <input type="tel" placeholder="Téléphone du livreur" value={localDelivForm.localDriverPhone} onChange={(e) => setLocalDelivForm(p => ({ ...p, localDriverPhone: e.target.value }))} className="px-3 py-2 border rounded-lg" />
                      </div>
                    )}
                    <button type="submit" disabled={statusLoading} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">
                      Notifier l'acheteur (Colis prêt pour livraison + Code OTP)
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Documents du Dossier */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-8">
              <h2 className="text-lg font-bold text-gray-900 mb-4 pb-2 border-b border-gray-100 flex items-center">
                <FileText className="w-5 h-5 mr-2 text-gray-600" />
                Documents d'Expédition (Packing List, LTA, Connaissement B/L)
              </h2>

              {shipment.documents && shipment.documents.length > 0 ? (
                <div className="space-y-2 mb-4">
                  {shipment.documents.map((doc, dIdx) => (
                    <div key={dIdx} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                      <div>
                        <span className="font-bold text-gray-900 block">{doc.name}</span>
                        <span className="text-gray-400 text-[11px]">{doc.type}</span>
                      </div>
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1 bg-white border border-gray-300 rounded-lg text-blue-600 font-semibold hover:bg-gray-50 transition"
                      >
                        Consulter
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-gray-400 mb-4">Aucun document attaché pour le moment.</p>
              )}

              {/* Formulaire ajout doc */}
              <form onSubmit={handleUploadDoc} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-gray-100">
                <input
                  type="text"
                  placeholder="Nom du document"
                  value={docName}
                  onChange={(e) => setDocName(e.target.value)}
                  className="py-1.5 px-3 border border-gray-300 rounded-lg text-xs"
                />
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="py-1.5 px-3 border border-gray-300 rounded-lg text-xs bg-white"
                >
                  <option value="PACKING_LIST">Liste de colisage (Packing list)</option>
                  <option value="AIR_WAYBILL">Lettre de transport aérien (LTA)</option>
                  <option value="BILL_OF_LADING">Connaissement maritime (B/L)</option>
                  <option value="COMMERCIAL_INVOICE">Facture commerciale</option>
                  <option value="CUSTOMS_DECLARATION">Déclaration douanière</option>
                  <option value="OTHER">Autre document</option>
                </select>
                <div className="flex gap-2">
                  <input
                    type="url"
                    placeholder="URL doc..."
                    value={docUrl}
                    onChange={(e) => setDocUrl(e.target.value)}
                    className="py-1.5 px-3 border border-gray-300 rounded-lg text-xs flex-grow"
                  />
                  <button
                    type="submit"
                    disabled={docLoading || !docName || !docUrl}
                    className="px-3 py-1.5 bg-gray-800 hover:bg-gray-900 text-white rounded-lg text-xs font-semibold disabled:opacity-50"
                  >
                    Ajouter
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Colonne droite (1 tiers) : Messagerie Tripartite In-Dossier (Section 16.4) */}
          <div>
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden flex flex-col h-[700px] sticky top-24">
              
              {/* Header Messagerie */}
              <div className="p-4 border-b border-gray-100 bg-slate-50 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-gray-900 text-sm flex items-center">
                    <MessageCircle className="w-4 h-4 mr-1.5 text-blue-600" />
                    Messagerie Tripartite
                  </h3>
                  <span className="text-[11px] text-gray-500">
                    Acheteur • Vendeur • Transitaire
                  </span>
                </div>
                <span className="w-2 h-2 rounded-full bg-emerald-500" title="En direct" />
              </div>

              {/* Liste des messages */}
              <div className="flex-grow p-4 overflow-y-auto space-y-3 bg-gray-50/50">
                {(!shipment.threePartyMessages || shipment.threePartyMessages.length === 0) ? (
                  <div className="text-center py-12 text-gray-400 text-xs">
                    Posez vos questions sur l'acheminement, la préparation du carton ou le dédouanement. Toutes les parties ont accès à cette conversation.
                  </div>
                ) : (
                  shipment.threePartyMessages.map((msg, mIdx) => {
                    const isMe = msg.sender?._id?.toString() === user?._id?.toString() || msg.sender?.toString() === user?._id?.toString();

                    const roleBadges = {
                      BUYER: 'bg-blue-100 text-blue-800',
                      VENDOR: 'bg-emerald-100 text-emerald-800',
                      FORWARDER: 'bg-purple-100 text-purple-800',
                      ADMIN: 'bg-red-100 text-red-800'
                    };

                    return (
                      <div
                        key={mIdx}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-center space-x-1.5 mb-1 text-[10px] text-gray-400">
                          <span className="font-semibold text-gray-700">{msg.senderName}</span>
                          <span className={`px-1.5 py-0.2 rounded font-bold ${roleBadges[msg.senderRole] || 'bg-gray-100'}`}>
                            {msg.senderRole}
                          </span>
                          <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs ${
                            isMe
                              ? 'bg-blue-600 text-white rounded-br-none'
                              : 'bg-white border border-gray-200 text-gray-800 rounded-bl-none shadow-sm'
                          }`}
                        >
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Formulaire d'envoi */}
              <form onSubmit={handleSendMessage} className="p-3 border-t border-gray-200 bg-white flex items-center space-x-2">
                <input
                  type="text"
                  placeholder="Écrire un message tripartite..."
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  className="flex-grow py-2 px-3 border border-gray-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingMsg || !messageText.trim()}
                  className="p-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};

export default ShipmentDetail;
