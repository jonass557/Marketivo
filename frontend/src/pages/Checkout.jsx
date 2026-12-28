import React, { useState, useContext, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ShoppingBag, MapPin, Phone, CreditCard, Truck, CheckCircle, ArrowLeft, MessageCircle, Loader, ExternalLink, Star, X, Smartphone, AlertCircle, RefreshCw, Zap, Download, Tag, Check, ShieldCheck, Printer, FileText, Plane, Ship, Globe } from 'lucide-react';
import CartContext from '../context/CartContext';
import AuthContext from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useSettings } from '../context/SettingsContext';
import axios from 'axios';
import API_URL from '../config/api';
import { FALLBACK_IMAGE_SVG, safeImage } from '../data/defaultData';
import { INTERNATIONAL_COUNTRIES, getCountryMeta } from '../utils/intlFormat';

const Checkout = () => {
  const navigate = useNavigate();
  const { cartItems, cartTotal, clearCart } = useContext(CartContext);
  const { user } = useContext(AuthContext);
  const { formatPrice, settings, buyerCurrency } = useSettings();
  const toast = useToast();
  
  const [loading, setLoading] = useState(false);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [error, setError] = useState('');
  const [orderSuccess, setOrderSuccess] = useState(null);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [createdOrderId, setCreatedOrderId] = useState(null);

  // Mode de livraison physique (Cahier des charges 4.5) - vide par défaut sauf si le vendeur en a défini un
  const [deliveryMethod, setDeliveryMethod] = useState(''); // '' | 'STANDARD' | 'EXPRESS' | 'PICKUP'

  // Code promo / Coupon
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState('');

  // Facture modale
  const [invoiceModal, setInvoiceModal] = useState(false);
  const [invoiceData, setInvoiceData] = useState(null);
  
  // État spécifique pour le paiement Mobile Money (iKeepay)
  const [ikeepayDetails, setIkeepayDetails] = useState({
    country: 'CM',
    operator: 'ORANGE',
    phone: '',
    otp: ''
  });
  const [ikeepayModalOpen, setIkeepayModalOpen] = useState(false);
  const [ikeepayStatus, setIkeepayStatus] = useState('idle'); // 'idle' | 'pending' | 'success' | 'failed' | 'timeout'
  const [ikeepayReference, setIkeepayReference] = useState('');
  const [ikeepayFormattedPhone, setIkeepayFormattedPhone] = useState('');
  const [ikeepayPaymentLink, setIkeepayPaymentLink] = useState('');
  const [ikeepayCheckLoading, setIkeepayCheckLoading] = useState(false);

  // État pour le modal d'avis
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewProductIndex, setReviewProductIndex] = useState(0);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewedProducts, setReviewedProducts] = useState([]);
  const [orderedProducts, setOrderedProducts] = useState([]);

  // Extension internationale & Transitaires (Section 15 & 16)
  const [forwardersList, setForwardersList] = useState([]);
  const [selectedForwarderId, setSelectedForwarderId] = useState('');
  const [autoAssignForwarder, setAutoAssignForwarder] = useState(false);
  const [isExternalForwarder, setIsExternalForwarder] = useState(false);
  const [insuranceSelected, setInsuranceSelected] = useState(false);
  const [externalForwarderDetails, setExternalForwarderDetails] = useState({
    companyName: '',
    contactName: '',
    phone: '',
    warehouseAddress: '',
    instructions: ''
  });
  const [forwarderTransportMode, setForwarderTransportMode] = useState('AIR_FREIGHT');
  const [selectedGoodsType, setSelectedGoodsType] = useState('');
  const [selectedCarrierCode, setSelectedCarrierCode] = useState('');
  const [myVirtualCards, setMyVirtualCards] = useState([]);
  const [selectedVirtualCardId, setSelectedVirtualCardId] = useState('');
  const [ikeecardUsdRate, setIkeecardUsdRate] = useState(618);
  const [createdShipmentId, setCreatedShipmentId] = useState(null);
  const [destinationCountry, setDestinationCountry] = useState(user?.country || user?.originCountry || 'Cameroun');
  const [shippingMode, setShippingMode] = useState('LOCAL');
  const [carrier, setCarrier] = useState('');
  const [customsMode, setCustomsMode] = useState('DAP');
  const [intlQuote, setIntlQuote] = useState(null);
  const [gdprConsent, setGdprConsent] = useState(true);
  
  const userScopeKey = user?.id || user?._id || 'guest';

  // Charger les données sauvegardées depuis localStorage (isolé par utilisateur)
  const getSavedFormData = () => {
    try {
      if (localStorage.getItem('checkoutFormData')) {
        localStorage.removeItem('checkoutFormData');
      }
      const saved = localStorage.getItem(`checkoutFormData_${userScopeKey}`);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error('Erreur chargement formData:', e);
    }
    return null;
  };

  useEffect(() => {
    if (user?.country || user?.originCountry) {
      setDestinationCountry(user.country || user.originCountry);
    }
  }, [user?.country, user?.originCountry]);

  const savedData = getSavedFormData();
  
  const [formData, setFormData] = useState({
    fullName: savedData?.fullName || user?.fullName || '',
    email: savedData?.email || user?.email || '',
    phone: savedData?.phone || '',
    address: savedData?.address || '',
    quarter: savedData?.quarter || '',
    addressDirections: savedData?.addressDirections || '',
    city: savedData?.city || 'Douala',
    postalCode: savedData?.postalCode || '',
    notes: savedData?.notes || '',
    paymentMethod: savedData?.paymentMethod || ''
  });

  // Hybride Chariow + Jumia : détection des produits digitaux et commandes internationales vs locales
  const isDigitalOnly = cartItems.length > 0 && cartItems.every(item => item.productType === 'DIGITAL');
  const hasDigitalItems = cartItems.some(item => item.productType === 'DIGITAL');
  const primaryOriginCountry = (
    cartItems.find(item => item.productType !== 'DIGITAL')?.originCountry ||
    cartItems.find(item => item.productType !== 'DIGITAL')?.vendor?.country ||
    'Cameroun'
  );
  const hasInternationalItems = !isDigitalOnly && cartItems.some(item => {
    if (item.productType === 'DIGITAL') return false;
    const itemOrigin = String(item.originCountry || item.vendor?.country || 'Cameroun').trim().toLowerCase();
    return item.requiresForwarder || itemOrigin !== String(destinationCountry || 'Cameroun').trim().toLowerCase();
  });

  // Configuration de livraison physique du vendeur (si plusieurs vendeurs, priorité à celui qui a configuré ses modes)
  const physicalCartItems = cartItems.filter(item => item.productType !== 'DIGITAL');
  const vendorDeliveryConfig = physicalCartItems.find(item => item.vendor?.physicalDeliveryConfig)?.vendor?.physicalDeliveryConfig || null;
  const deliveryModeOptions = ['STANDARD', 'EXPRESS', 'PICKUP'].map((key) => {
    const fallback = {
      STANDARD: { enabled: true, price: settings?.defaultShippingFee || 2000, label: 'Standard', estimatedDays: '24h - 48h', desc: 'À domicile ou au bureau' },
      EXPRESS: { enabled: true, price: (settings?.defaultShippingFee || 2000) + 1500, label: 'Express', estimatedDays: 'Le jour même', desc: 'Livraison prioritaire garantie' },
      PICKUP: { enabled: true, price: 0, label: 'Point Relais / Retrait', estimatedDays: 'Retrait direct', desc: 'En boutique ou point relais' }
    }[key];
    const custom = vendorDeliveryConfig?.modes?.[key];
    return {
      key,
      enabled: custom ? custom.enabled !== false : fallback.enabled,
      price: custom && custom.price !== undefined && custom.price !== '' && !Number.isNaN(Number(custom.price))
        ? Number(custom.price)
        : fallback.price,
      label: custom?.label || fallback.label,
      estimatedDays: custom?.estimatedDays || fallback.estimatedDays,
      desc: fallback.desc
    };
  }).filter(m => m.enabled);

  const vendorDefaultMethod = (
    vendorDeliveryConfig?.defaultDeliveryMethod &&
    deliveryModeOptions.some(m => m.key === vendorDeliveryConfig.defaultDeliveryMethod)
  ) ? vendorDeliveryConfig.defaultDeliveryMethod : '';

  useEffect(() => {
    if (isDigitalOnly) {
      if (deliveryMethod !== '') setDeliveryMethod('');
      return;
    }
    if (vendorDefaultMethod && !deliveryMethod) {
      setDeliveryMethod(vendorDefaultMethod);
    } else if (deliveryMethod && !deliveryModeOptions.some(m => m.key === deliveryMethod)) {
      setDeliveryMethod(vendorDefaultMethod || '');
    }
  }, [isDigitalOnly, vendorDefaultMethod, cartItems.length]);

  // Charger le coupon sauvegardé depuis localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('appliedCoupon');
      if (saved) {
        setAppliedCoupon(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Erreur chargement coupon:', e);
    }
  }, []);

  const handleApplyCoupon = async (e) => {
    e?.preventDefault();
    if (!couponCodeInput.trim()) return;
    try {
      setCouponLoading(true);
      setCouponError('');
      const { data } = await axios.post(`${API_URL}/api/coupons/validate`, {
        code: couponCodeInput.trim(),
        cartTotal,
        orderAmount: cartTotal,
        items: cartItems.map(i => ({
          id: i.id || i._id,
          productId: i.id || i._id,
          price: i.price,
          quantity: i.quantity,
          vendor: i.vendor?._id || i.vendor
        }))
      });
      if (data?.valid) {
        const c = data.coupon || data;
        const cData = {
          code: c.code,
          discountAmount: c.discountAmount,
          discountType: c.discountType,
          discountValue: c.discountValue
        };
        setAppliedCoupon(cData);
        localStorage.setItem('appliedCoupon', JSON.stringify(cData));
        toast.success(`Code promo "${c.code}" appliqué ! (-${formatPrice(c.discountAmount)})`);
        setCouponCodeInput('');
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Code promo invalide';
      setCouponError(msg);
      toast.error(msg);
    } finally {
      setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    localStorage.removeItem('appliedCoupon');
    toast.info('Code promo retiré');
  };

  const handleViewInvoice = async (orderId) => {
    if (!orderId) return;
    try {
      const config = user?.token ? { headers: { Authorization: `Bearer ${user.token}` } } : {};
      const { data } = await axios.get(`${API_URL}/api/orders/${orderId}/invoice`, config);
      setInvoiceData(data);
      setInvoiceModal(true);
    } catch (e) {
      toast.error('Erreur lors du chargement de la facture');
    }
  };

  const isIntlCheckout = !isDigitalOnly && (hasInternationalItems || intlQuote?.isInternational);

  // Estimer les frais d'expédition transfrontalière, poids volumétrique & douane DDP/DAP
  useEffect(() => {
    if (cartItems.length === 0 || isDigitalOnly) {
      setIntlQuote(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const { data } = await axios.post(`${API_URL}/api/orders/estimate-shipping`, {
          items: cartItems.map(it => ({ productId: it.id, quantity: it.quantity, price: it.price, productType: it.productType })),
          destinationCountry,
          carrier: deliveryMethod === 'PARTNER_HUB' ? 'PARTNER_HUB' : carrier,
          customsMode
        });
        setIntlQuote(data);
        if (data?.isInternational && shippingMode === 'LOCAL') {
          setShippingMode('FORWARDER');
        }
      } catch (e) {
        // fallback silencieux
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [cartItems, destinationCountry, carrier, customsMode, deliveryMethod, isDigitalOnly]);

  // Calcul frais de livraison locale & transitaire international (Étape 3)
  const selectedForwarderObj = (!isExternalForwarder && !autoAssignForwarder)
    ? forwardersList.find((f) => f._id === selectedForwarderId)
    : (autoAssignForwarder ? forwardersList[0] : null);

  const computeForwarderBreakdown = (fwd, overrides = {}) => {
    if (!fwd) return null;
    const modeToUse = overrides.mode || forwarderTransportMode;
    const goodsToUse = overrides.goodsType !== undefined ? overrides.goodsType : selectedGoodsType;
    const carrierToUse = overrides.carrierCode !== undefined ? overrides.carrierCode : selectedCarrierCode;
    const customsToUse = overrides.customsMode || customsMode;

    const route = (fwd.routes || []).find(r => r.mode === modeToUse) || fwd.routes?.[0];
    const billableKg = Math.max(
      1,
      Number(intlQuote?.billableWeightKg || 0),
      cartItems.reduce((acc, it) => acc + ((Number(it.weight) || 0.5) * (Number(it.quantity) || 1)), 0)
    );

    const goodsList = fwd.goodsTypePricing || [];
    const matchedGoods = goodsToUse
      ? (goodsList.find(g => g.goodsType?.toLowerCase() === String(goodsToUse).toLowerCase() && g.mode === modeToUse) ||
         goodsList.find(g => g.goodsType?.toLowerCase() === String(goodsToUse).toLowerCase()))
      : (goodsList.find(g => g.mode === modeToUse) || null);

    let baseFreight = 0;
    if (matchedGoods && Number(matchedGoods.pricePerKgXaf) > 0) {
      const effKg = Math.max(billableKg, Number(matchedGoods.minWeightKg) || 0);
      baseFreight = Math.round(effKg * Number(matchedGoods.pricePerKgXaf));
    } else if (route) {
      baseFreight = Math.max(Number(route.minBillingAmount) || 0, Math.round(billableKg * (Number(route.pricePerKg) || 0)));
    }

    const enabledCarriers = (fwd.internationalCarriers || []).filter(c => c.enabled !== false);
    const chosenCarrier = carrierToUse
      ? enabledCarriers.find(c => c.code === carrierToUse || c.name === carrierToUse)
      : null;
    const carrierFee = chosenCarrier ? Math.max(0, Number(chosenCarrier.feeXaf) || 0) : 0;

    const cp = fwd.customsPricingConfig || {};
    const ddpFee = cp.ddpEnabled
      ? Math.round((Number(cp.ddpFixedFeeXaf) || 0) + ((cartTotal * (Number(cp.ddpPercentage) || 0)) / 100))
      : 0;
    const dapFee = cp.dapEnabled
      ? Math.round((Number(cp.dapFixedFeeXaf) || 0) + ((cartTotal * (Number(cp.dapPercentage) || 0)) / 100))
      : 0;
    const appliedCustomsFee = customsToUse === 'DDP' ? ddpFee : dapFee;

    const packagingFee = Number(fwd.extraFeesConfig?.packagingFeeXaf || 0);
    const customsHandling = Number(fwd.extraFeesConfig?.customsHandlingFeeXaf || 0);
    const forwarderNet = Math.round(baseFreight + carrierFee + appliedCustomsFee + packagingFee + customsHandling);
    const commPct = Number(fwd.commissionRate ?? settings?.forwarderCommissionPercentage ?? 5);
    const platformTransitCommission = Math.round((forwarderNet * commPct) / 100);
    return {
      route,
      matchedGoods,
      enabledCarriers,
      chosenCarrier,
      baseFreight,
      carrierFee,
      ddpEnabled: Boolean(cp.ddpEnabled),
      dapEnabled: Boolean(cp.dapEnabled),
      ddpFee,
      dapFee,
      ddpNote: cp.ddpNote || '',
      dapNote: cp.dapNote || '',
      appliedCustomsFee,
      packagingFee,
      customsHandling,
      forwarderNet,
      platformTransitCommission,
      totalWithCommission: forwarderNet + platformTransitCommission
    };
  };

  const activeForwarderBreakdown = (isIntlCheckout && !isExternalForwarder)
    ? computeForwarderBreakdown(selectedForwarderObj)
    : null;

  const getLocalDeliveryCost = () => {
    if (isDigitalOnly || isIntlCheckout || !deliveryMethod) return 0;
    const selectedMode = deliveryModeOptions.find(m => m.key === deliveryMethod);
    return selectedMode ? Number(selectedMode.price || 0) : 0;
  };
  const getCalculatedShipping = () => {
    if (isDigitalOnly) return 0;
    if (isIntlCheckout && activeForwarderBreakdown) {
      return activeForwarderBreakdown.totalWithCommission;
    }
    if (isIntlCheckout && intlQuote?.shippingFeeXaf > 0) {
      return intlQuote.shippingFeeXaf;
    }
    return getLocalDeliveryCost();
  };

  const enableShipping = !isDigitalOnly && settings?.enableShipping !== false;
  const localDeliveryFee = 0; // Séparé strictement : pas de livraison locale combinée sur l'écran international
  const shippingCost = enableShipping ? getCalculatedShipping() : 0;
  const subtotal = cartTotal;
  const discountAmount = appliedCoupon ? Math.min(appliedCoupon.discountAmount, subtotal) : 0;
  const intlCustomsCharged = (isIntlCheckout && !activeForwarderBreakdown) ? (intlQuote?.dutyChargedAtCheckoutXaf || 0) : 0;
  const intlCrossBorderFee = isIntlCheckout ? (intlQuote?.crossBorderFeeXaf || 0) : 0;
  const serviceFee = (!isDigitalOnly && isIntlCheckout) ? Number(settings?.intlServiceFeeXaf || 0) : 0;
  const insuranceRatePct = selectedForwarderObj ? Number(selectedForwarderObj.extraFeesConfig?.insurancePercentage || 0) : 2.5;
  const insuranceFee = (!isDigitalOnly && isIntlCheckout && insuranceSelected && insuranceRatePct > 0) ? Math.round((subtotal * insuranceRatePct) / 100) : 0;
  const total = Math.max(0, subtotal - discountAmount) + shippingCost + localDeliveryFee + intlCustomsCharged + intlCrossBorderFee + serviceFee + insuranceFee;

  // Sauvegarder les données du formulaire dans localStorage isolé par utilisateur
  useEffect(() => {
    try {
      localStorage.setItem(`checkoutFormData_${userScopeKey}`, JSON.stringify(formData));
    } catch (_) {}
  }, [formData, userScopeKey]);

  // Charger les moyens de paiement et transitaires disponibles
  useEffect(() => {
    fetchPaymentMethods();
    fetchForwardersList();

    // Vérifier si on revient d'une redirection payment_link iKeepay (Wave / Orange)
    try {
      const pendingRaw = localStorage.getItem(`pendingIkeepayOrder_${userScopeKey}`) || localStorage.getItem('pendingIkeepayOrder');
      if (pendingRaw) {
        const pending = JSON.parse(pendingRaw);
        if (pending?.reference && (!pending.userId || String(pending.userId) === String(userScopeKey))) {
          const config = user?.token ? { headers: { Authorization: `Bearer ${user.token}` } } : {};
          axios.get(`${API_URL}/api/payments/ikeepay/verify/${pending.reference}`, config)
            .then(({ data }) => {
              if (data.isPaid === true || data.status === 'completed') {
                localStorage.removeItem(`pendingIkeepayOrder_${userScopeKey}`);
                localStorage.removeItem('pendingIkeepayOrder');
                setCreatedOrderId(data.orderId || pending.orderId);
                setOrderSuccess({ order: { id: data.orderId || pending.orderId } });
                toast.success('Paiement Mobile Money confirmé avec succès !');
              }
            })
            .catch(() => {});
        }
      }
    } catch (e) {
      console.error('Erreur vérification retour iKeepay:', e);
    }
  }, []);

  const fetchForwardersList = async () => {
    try {
      const { data } = await axios.get(`${API_URL}/api/forwarders`, {
        params: {
          originCountry: primaryOriginCountry || undefined,
          destinationCountry: destinationCountry || undefined
        }
      });
      let list = Array.isArray(data) ? data : [];
      if (list.length === 0) {
        const allRes = await axios.get(`${API_URL}/api/forwarders`);
        list = Array.isArray(allRes.data) ? allRes.data : [];
      }
      setForwardersList(list);
      if (list.length > 0 && (!selectedForwarderId || !list.some(f => f._id === selectedForwarderId))) {
        setSelectedForwarderId(list[0]._id);
      }
    } catch (error) {
      console.error('Erreur chargement transitaires:', error);
    }
  };

  useEffect(() => {
    if (!isDigitalOnly && (hasInternationalItems || destinationCountry)) {
      fetchForwardersList();
    }
  }, [primaryOriginCountry, destinationCountry, isDigitalOnly]);

  // Charger les cartes virtuelles iKeeCard de l'utilisateur connecté
  useEffect(() => {
    if (!user?.token) {
      setMyVirtualCards([]);
      return;
    }
    axios.get(`${API_URL}/api/ikeecard/my-cards`, { headers: { Authorization: `Bearer ${user.token}` } })
      .then(({ data }) => {
        const list = (data?.cards || []).filter((c) => c.status !== 'frozen' && c.status !== 'failed');
        setMyVirtualCards(list);
        if (data?.config?.usdToXafRate) setIkeecardUsdRate(Number(data.config.usdToXafRate));
        if (list.length > 0 && !selectedVirtualCardId) {
          setSelectedVirtualCardId(list[0]._id);
        }
      })
      .catch(() => {});
  }, [user?.token]);

  const fetchPaymentMethods = async () => {
    try {
      const { data } = await axios.get(`${API_URL}/api/payments/methods`);
      const usableMethods = hasDigitalItems
        ? (data || []).filter(m => m.id !== 'cod' && m.type !== 'cash')
        : (data || []);
      setPaymentMethods(usableMethods);
      // Sélectionner le premier moyen de paiement valide (jamais 'cod' pour du digital)
      if (usableMethods.length > 0) {
        setFormData(prev => {
          const isPrevValid = prev.paymentMethod && usableMethods.some(m => m.id === prev.paymentMethod);
          return isPrevValid ? prev : { ...prev, paymentMethod: usableMethods[0].id };
        });
      }
    } catch (error) {
      console.error('Erreur chargement moyens de paiement:', error);
    }
  };

  // Si le panier passe à digital ou international pendant la session checkout, exclure immédiatement le paiement à la livraison
  useEffect(() => {
    if ((hasDigitalItems || isIntlCheckout) && formData.paymentMethod === 'cod') {
      const firstOnline = paymentMethods.find(m => m.id !== 'cod' && m.type !== 'cash');
      setFormData(prev => ({ ...prev, paymentMethod: firstOnline ? firstOnline.id : '' }));
    }
  }, [hasDigitalItems, isIntlCheckout, formData.paymentMethod, paymentMethods]);

  const handleChange = (e) => {
    const newFormData = { ...formData, [e.target.name]: e.target.value };
    setFormData(newFormData);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Validation des informations de livraison
    if (!formData.fullName.trim()) {
      setError('Veuillez entrer votre nom complet');
      return;
    }
    if (!formData.email.trim()) {
      setError('Veuillez entrer votre adresse email');
      return;
    }
    if (!formData.phone.trim()) {
      setError('Veuillez entrer votre numéro de téléphone');
      return;
    }
    if (!isDigitalOnly && !formData.address.trim()) {
      setError('Veuillez entrer votre adresse de livraison');
      return;
    }
    if (!isDigitalOnly && !formData.city) {
      setError('Veuillez sélectionner votre ville');
      return;
    }
    if (!isDigitalOnly && !isIntlCheckout && deliveryModeOptions.length > 0 && !deliveryMethod) {
      setError('Veuillez sélectionner un mode de livraison physique');
      return;
    }
    if (!formData.paymentMethod) {
      setError('Veuillez sélectionner un moyen de paiement');
      return;
    }

    setLoading(true);

    try {
      const orderItems = cartItems.map(item => ({
        productId: item.id || item._id,
        slug: item.slug,
        name: item.name,
        quantity: item.quantity,
        price: item.price,
        productType: item.productType || 'PHYSICAL',
        digitalType: item.digitalType,
        digitalFileUrl: item.digitalFileUrl,
        digitalFileName: item.digitalFileName,
        digitalAccessLink: item.digitalAccessLink,
        digitalInstructions: item.digitalInstructions,
        selectedVariant: item.selectedVariant || null
      }));

      const config = user?.token ? {
        headers: { Authorization: `Bearer ${user.token}` }
      } : {};

      const finalAddress = isDigitalOnly ? (formData.address?.trim() || 'Livraison Numérique Instantanée') : formData.address;
      const finalCity = isDigitalOnly ? (formData.city || 'Numérique') : formData.city;

      // Créer la commande (Hybride Chariow + Jumia avec distinction LOCAL vs INTERNATIONAL)
      const { data } = await axios.post(`${API_URL}/api/orders`, {
        items: orderItems,
        shippingAddress: finalAddress,
        city: finalCity,
        quarter: formData.quarter || '',
        addressDirections: formData.addressDirections || '',
        postalCode: formData.postalCode || '',
        phone: formData.phone,
        email: formData.email,
        paymentMethod: formData.paymentMethod,
        shippingCost,
        localDeliveryFee,
        serviceFee,
        insuranceSelected,
        deliveryMethod: isDigitalOnly ? 'DIGITAL' : (deliveryMethod || 'STANDARD'),
        buyerCurrency: buyerCurrency || 'XAF',
        destinationCountry,
        shippingMode: isDigitalOnly ? 'LOCAL' : (isIntlCheckout ? 'FORWARDER' : 'LOCAL'),
        carrier: isIntlCheckout ? (selectedCarrierCode || carrier) : '',
        customsMode,
        selectedForwarderId: (!isExternalForwarder && !autoAssignForwarder) ? selectedForwarderId : undefined,
        autoAssignForwarder,
        forwarderTransportMode,
        selectedGoodsType,
        selectedCarrierCode,
        isExternalForwarder,
        externalForwarderDetails: isExternalForwarder ? externalForwarderDetails : undefined,
        gdprConsent,
        couponCode: appliedCoupon?.code,
        notes: formData.notes,
        guestCheckout: !user,
        guestName: formData.fullName,
        guestEmail: formData.email,
        guestPhone: formData.phone
      }, config);

      const orderId = data.order?.id;
      setCreatedOrderId(orderId);
      if (data.order?.shipmentFolder) {
        setCreatedShipmentId(data.order.shipmentFolder);
      } else if ((hasInternationalItems || isIntlCheckout) && user) {
        try {
          const { data: shpData } = await axios.post(`${API_URL}/api/shipments`, {
            orderId,
            forwarderId: (!isExternalForwarder && !autoAssignForwarder) ? selectedForwarderId : undefined,
            isExternalForwarder,
            externalForwarderDetails: isExternalForwarder ? externalForwarderDetails : undefined,
            transportMode: forwarderTransportMode,
            insuranceSelected,
            destinationAddress: {
              fullName: formData.fullName,
              phone: formData.phone,
              city: formData.city,
              street: formData.address,
              notes: formData.notes
            }
          }, config);
          if (shpData?.shipment?._id) {
            setCreatedShipmentId(shpData.shipment._id);
          }
        } catch (shpErr) {
          console.error("Erreur création dossier d'expédition:", shpErr);
        }
      }

      // Sauvegarder les produits commandés pour les avis
      setOrderedProducts(cartItems.map(item => ({ id: item.id, name: item.name, image: item.images?.[0] || item.image, productType: item.productType, digitalFileUrl: item.digitalFileUrl, digitalAccessLink: item.digitalAccessLink })));
      
      // Traiter le paiement selon la méthode choisie
      if (formData.paymentMethod === 'ikeecard') {
        await handleIkeecardPayment(orderId, total);
      } else if (formData.paymentMethod === 'ikeepay') {
        // Paiement Mobile Money direct iKeepay (H2H)
        await handleIkeepayPayment(orderId, total);
      } else if (formData.paymentMethod === 'momo' || formData.paymentMethod === 'om') {
        // Routage Mobile Money MTN / Orange via la passerelle iKeepay H2H (débit réel)
        const forcedOperator = formData.paymentMethod === 'momo' ? 'MTN' : 'ORANGE';
        await handleIkeepayPayment(orderId, total, forcedOperator);
      } else if (formData.paymentMethod === 'cod') {
        // Paiement à la livraison uniquement (produits physiques)
        setOrderSuccess(data);
        clearCart();
        localStorage.removeItem('checkoutFormData'); // Nettoyer après commande réussie
        toast.success('Commande passée avec succès !');
        // Afficher le modal d'avis après un court délai
        setTimeout(() => setShowReviewModal(true), 1500);
      } else if (formData.paymentMethod === 'stripe') {
        // Redirection vers Stripe
        await handleStripePayment(orderId, total);
      } else if (formData.paymentMethod === 'paypal') {
        // Redirection vers PayPal
        await handlePayPalPayment(orderId, total);
      } else if (formData.paymentMethod === 'cinetpay') {
        // Redirection vers CinetPay
        await handleCinetPayPayment(orderId, total);
      } else {
        setOrderSuccess(data);
        clearCart();
        localStorage.removeItem('checkoutFormData'); // Nettoyer après commande réussie
        toast.success('Commande passée avec succès !');
        setTimeout(() => setShowReviewModal(true), 1500);
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Une erreur est survenue lors de la validation de la commande';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  // Paiement par Carte Virtuelle Visa/Mastercard (iKeeCard)
  const handleIkeecardPayment = async (orderId, amount) => {
    try {
      setPaymentLoading(true);
      if (!user?.token) {
        throw new Error('Veuillez vous connecter pour payer avec votre carte virtuelle iKeeCard.');
      }
      if (!selectedVirtualCardId) {
        throw new Error('Veuillez sélectionner une carte virtuelle active (ou en créer une depuis Mes Cartes Virtuelles).');
      }
      const { data } = await axios.post(`${API_URL}/api/ikeecard/pay-order`, {
        orderId,
        cardId: selectedVirtualCardId
      }, { headers: { Authorization: `Bearer ${user.token}` } });

      clearCart();
      localStorage.removeItem(`checkoutFormData_${userScopeKey}`);
      setOrderSuccess({ order: { id: orderId, orderNumber: data.orderNumber }, ikeecard: data });
      toast.success(data.message || 'Paiement par Carte Virtuelle iKeeCard confirmé !');
      setTimeout(() => setShowReviewModal(true), 1200);
    } catch (error) {
      const msg = error.response?.data?.message || error.message || 'Erreur lors du paiement par carte virtuelle';
      toast.error(msg);
      setError(msg);
    } finally {
      setPaymentLoading(false);
    }
  };

  // Paiement Stripe
  const handleStripePayment = async (orderId, amount) => {
    try {
      setPaymentLoading(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      
      const { data } = await axios.post(`${API_URL}/api/payments/stripe/create-intent`, {
        amount: Math.round(amount * 100), // Stripe utilise les centimes
        orderId
      }, config);

      // Charger Stripe.js dynamiquement
      const stripeMethod = paymentMethods.find(m => m.id === 'stripe');
      if (!stripeMethod?.publicKey) {
        throw new Error('Stripe non configuré');
      }

      // Rediriger vers une page de paiement Stripe ou utiliser Stripe Elements
      // Pour simplifier, on utilise Checkout Session
      toast.info('Redirection vers Stripe...');
      
      // Stocker les infos pour la page de retour
      localStorage.setItem('pendingOrder', JSON.stringify({ orderId, paymentIntentId: data.paymentIntentId }));
      
      // Pour une implémentation complète, utiliser @stripe/stripe-js
      // Ici on simule le succès pour la démo
      clearCart();
      setOrderSuccess({ order: { id: orderId }, message: 'Paiement Stripe initié' });
      toast.success('Paiement initié - Vérifiez votre email pour finaliser');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Erreur Stripe');
      setError('Erreur lors du paiement Stripe');
    } finally {
      setPaymentLoading(false);
    }
  };

  // Paiement PayPal
  const handlePayPalPayment = async (orderId, amount) => {
    try {
      setPaymentLoading(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      
      const { data } = await axios.post(`${API_URL}/api/payments/paypal/create-order`, {
        amount,
        orderId
      }, config);

      if (data.approvalUrl) {
        // Stocker l'orderId pour la page de retour
        localStorage.setItem('pendingPayPalOrder', JSON.stringify({ orderId, paypalOrderId: data.orderId }));
        clearCart();
        // Rediriger vers PayPal
        window.location.href = data.approvalUrl;
      } else {
        throw new Error('URL PayPal non reçue');
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Erreur PayPal');
      setError('Erreur lors du paiement PayPal');
      setPaymentLoading(false);
    }
  };

  // Paiement CinetPay
  const handleCinetPayPayment = async (orderId, amount) => {
    try {
      setPaymentLoading(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      
      const { data } = await axios.post(`${API_URL}/api/payments/cinetpay/initialize`, {
        amount,
        orderId
      }, config);

      if (data.paymentUrl) {
        localStorage.setItem('pendingCinetPayOrder', JSON.stringify({ orderId, transactionId: data.transactionId }));
        clearCart();
        // Rediriger vers CinetPay
        window.location.href = data.paymentUrl;
      } else {
        throw new Error('URL CinetPay non reçue');
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Erreur CinetPay');
      setError('Erreur lors du paiement CinetPay');
      setPaymentLoading(false);
    }
  };

  // Paiement iKeepay Mobile Money (H2H)
  const handleIkeepayPayment = async (orderId, amount, operatorOverride = null) => {
    try {
      setPaymentLoading(true);
      const config = user?.token ? { headers: { Authorization: `Bearer ${user.token}` } } : {};
      
      const phoneToUse = (ikeepayDetails.phone || formData.phone || '').trim();
      if (!phoneToUse) {
        throw new Error('Veuillez saisir votre numéro de téléphone Mobile Money');
      }

      const selectedCountry = ikeepayDetails.country || 'CM';
      const selectedOperator = operatorOverride || ikeepayDetails.operator || 'ORANGE';

      if (selectedCountry === 'BF' && Number(amount) % 100 !== 0) {
        throw new Error('Pour le Burkina Faso (BF), le montant de paiement doit être un multiple de 100.');
      }

      const { data } = await axios.post(`${API_URL}/api/payments/ikeepay/payin`, {
        orderId,
        amount,
        currency: settings?.currency || 'XAF',
        country: selectedCountry,
        operator: selectedOperator,
        phoneNumber: phoneToUse,
        otp: ikeepayDetails.otp?.trim() || undefined
      }, config);

      setIkeepayFormattedPhone(data.formattedPhone || phoneToUse);
      setIkeepayPaymentLink(data.payment_link || '');

      if (data.payment_link) {
        // Redirection vers le lien de paiement externe (Wave ou Orange web)
        localStorage.setItem(`pendingIkeepayOrder_${userScopeKey}`, JSON.stringify({ orderId, reference: data.external_reference, userId: userScopeKey }));
        setIkeepayReference(data.external_reference);
        setIkeepayStatus('pending');
        setIkeepayModalOpen(true);
        startIkeepayPolling(data.external_reference, orderId);
        window.open(data.payment_link, '_blank', 'noopener,noreferrer');
      } else {
        // Débit Push USSD direct sur le téléphone mobile
        setIkeepayReference(data.external_reference);
        setIkeepayStatus('pending');
        setIkeepayModalOpen(true);
        startIkeepayPolling(data.external_reference, orderId);
      }
    } catch (error) {
      console.error('Erreur iKeepay:', error);
      const msg = error.response?.data?.message || error.message || 'Erreur lors du paiement Mobile Money';
      toast.error(msg);
      setError(msg);
    } finally {
      setPaymentLoading(false);
    }
  };

  // Polling automatique pour vérifier le statut du paiement iKeepay
  const startIkeepayPolling = (reference, orderId) => {
    let attempts = 0;
    const maxAttempts = 35; // 35 * 4s = 140s (~2min20)
    const interval = setInterval(async () => {
      attempts++;
      try {
        const config = user?.token ? { headers: { Authorization: `Bearer ${user.token}` } } : {};
        const { data } = await axios.get(`${API_URL}/api/payments/ikeepay/verify/${reference}`, config);

        if (data.isPaid === true || data.status === 'completed') {
          clearInterval(interval);
          setIkeepayStatus('success');
          clearCart();
          localStorage.removeItem('checkoutFormData');
          toast.success('Paiement Mobile Money validé avec succès !');
          setTimeout(() => {
            setIkeepayModalOpen(false);
            setOrderSuccess({ order: { id: orderId } });
            setTimeout(() => setShowReviewModal(true), 1500);
          }, 1800);
        } else if (data.status === 'failed') {
          clearInterval(interval);
          setIkeepayStatus('failed');
          toast.error('La transaction Mobile Money a été rejetée ou a échoué');
        } else if (attempts >= maxAttempts) {
          clearInterval(interval);
          setIkeepayStatus('timeout');
        }
      } catch (e) {
        console.error('Erreur vérification iKeepay:', e);
      }
    }, 4000);
  };

  // Vérification manuelle par le client en cliquant sur le bouton
  const checkIkeepayStatusManually = async () => {
    if (!ikeepayReference) return;
    try {
      setIkeepayCheckLoading(true);
      const config = user?.token ? { headers: { Authorization: `Bearer ${user.token}` } } : {};
      const { data } = await axios.get(`${API_URL}/api/payments/ikeepay/verify/${ikeepayReference}`, config);

      if (data.isPaid === true || data.status === 'completed') {
        setIkeepayStatus('success');
        clearCart();
        localStorage.removeItem('checkoutFormData');
        toast.success('Paiement Mobile Money validé avec succès !');
        setTimeout(() => {
          setIkeepayModalOpen(false);
          setOrderSuccess({ order: { id: createdOrderId } });
          setTimeout(() => setShowReviewModal(true), 1500);
        }, 1800);
      } else if (data.status === 'failed') {
        setIkeepayStatus('failed');
        toast.error('Le paiement a été rejeté ou a échoué.');
      } else {
        toast.info('Paiement en attente de validation sur votre téléphone mobile...');
      }
    } catch (e) {
      toast.error('Impossible de vérifier le statut pour l\'instant.');
    } finally {
      setIkeepayCheckLoading(false);
    }
  };

  // Obtenir l'icône du moyen de paiement
  const getPaymentIcon = (method) => {
    const icons = {
      cod: '💵',
      momo: '📱',
      om: '🟠',
      stripe: '💳',
      paypal: '🅿️',
      cinetpay: '🌍',
      ikeepay: '📱'
    };
    return icons[method.id] || method.icon || '💰';
  };

  // Soumettre un avis
  const submitReview = async () => {
    if (!orderedProducts[reviewProductIndex]) return;
    
    const product = orderedProducts[reviewProductIndex];
    
    try {
      setReviewLoading(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      
      await axios.post(`${API_URL}/api/reviews`, {
        productId: product.id,
        orderId: createdOrderId,
        rating: reviewRating,
        comment: reviewComment
      }, config);
      
      toast.success(`Merci pour votre avis sur ${product.name} !`);
      setReviewedProducts([...reviewedProducts, product.id]);
      
      // Passer au produit suivant ou fermer
      if (reviewProductIndex < orderedProducts.length - 1) {
        setReviewProductIndex(reviewProductIndex + 1);
        setReviewRating(5);
        setReviewComment('');
      } else {
        setShowReviewModal(false);
      }
    } catch (error) {
      const message = error.response?.data?.message || 'Erreur lors de l\'envoi de l\'avis';
      toast.error(message);
    } finally {
      setReviewLoading(false);
    }
  };

  // Passer au produit suivant sans laisser d'avis
  const skipReview = () => {
    if (reviewProductIndex < orderedProducts.length - 1) {
      setReviewProductIndex(reviewProductIndex + 1);
      setReviewRating(5);
      setReviewComment('');
    } else {
      setShowReviewModal(false);
    }
  };

  // Page de succès
  if (orderSuccess) {
    const isSuccessDigitalOnly = isDigitalOnly || orderSuccess.order?.isDigitalOnly;
    const orderNum = orderSuccess.order?.orderNumber || orderSuccess.order?.id;
    const invNum = orderSuccess.invoiceNumber || orderSuccess.order?.invoiceNumber;
    const delCode = orderSuccess.deliveryCode || orderSuccess.order?.deliveryCode;

    return (
      <div className="min-h-screen bg-gray-100 py-12">
        <div className="container mx-auto px-4">
          <div className="max-w-lg mx-auto bg-white rounded-2xl shadow-xl p-6 sm:p-8 text-center animate-fade-in">
            <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-5 shadow-sm">
              <CheckCircle className="text-green-500" size={48} />
            </div>
            
            <h1 className="text-2xl font-bold text-gray-900 mb-1">Commande validée avec succès !</h1>
            <p className="text-gray-500 text-sm mb-5">
              Merci pour votre confiance. Votre commande est prise en charge.
            </p>

            {/* Code Secret de Confirmation de Livraison (Cahier des charges 4.7) */}
            {!isSuccessDigitalOnly && delCode && (
              <div className="bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-dashed border-amber-400 rounded-2xl p-5 mb-6 text-center shadow-sm">
                <div className="flex items-center justify-center gap-1.5 text-amber-900 font-bold text-xs uppercase tracking-wider mb-1">
                  <ShieldCheck size={18} className="text-amber-600" />
                  Code secret de confirmation de livraison
                </div>
                <div className="text-3xl sm:text-4xl font-extrabold text-amber-950 tracking-widest font-mono my-2 select-all">
                  {delCode}
                </div>
                <p className="text-[11px] text-amber-800 leading-relaxed max-w-sm mx-auto">
                  ⚠️ <strong>Sécurité anti-fraude (Séquestre) :</strong> Ne transmettez ce code à 6 chiffres au livreur <strong>qu'après avoir reçu et inspecté vos articles</strong> en main propre.
                </p>
              </div>
            )}

            {/* Numéros officiels & Facture */}
            <div className="bg-gray-50 rounded-xl p-4 mb-6 text-left space-y-2 border border-gray-200 text-xs">
              <div className="flex justify-between items-center py-1 border-b border-gray-200">
                <span className="text-gray-500">N° de commande :</span>
                <span className="font-bold font-mono text-gray-900">{orderNum}</span>
              </div>
              {invNum && (
                <div className="flex justify-between items-center py-1 border-b border-gray-200">
                  <span className="text-gray-500">N° de Facture officielle :</span>
                  <span className="font-bold font-mono text-orange-600">{invNum}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-1">
                <span className="text-gray-500">Facture & Reçu d'achat :</span>
                <button
                  type="button"
                  onClick={() => handleViewInvoice(orderSuccess.order?.id || createdOrderId)}
                  className="inline-flex items-center gap-1.5 bg-gray-900 hover:bg-black text-white px-3 py-1.5 rounded-lg font-bold text-xs transition-colors shadow-sm"
                >
                  <Printer size={13} />
                  Imprimer la Facture
                </button>
              </div>
            </div>

            {/* Blocs de téléchargement instantané (Modèle Chariow) */}
            {hasDigitalItems && (
              <div className="bg-gradient-to-r from-purple-50 to-indigo-50 border border-purple-200 rounded-xl p-4 mb-6 text-left space-y-3 shadow-sm">
                <div className="flex items-center gap-2 text-purple-900 font-bold text-sm">
                  <Zap size={18} className="text-purple-600" />
                  Vos produits digitaux sont prêts (Modèle Chariow)
                </div>
                <p className="text-xs text-purple-700">
                  Accédez immédiatement à vos téléchargements ou retrouvez-les à tout moment dans votre compte :
                </p>
                <div className="space-y-2">
                  {orderedProducts.filter(p => p.productType === 'DIGITAL').map((prod, idx) => (
                    <div key={idx} className="bg-white p-3 rounded-lg border border-purple-200 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-gray-800 truncate">{prod.name}</span>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {prod.digitalFileUrl && (
                          <a href={prod.digitalFileUrl} target="_blank" rel="noopener noreferrer" download className="bg-purple-600 hover:bg-purple-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors">
                            <Download size={12} /> Télécharger
                          </a>
                        )}
                        {prod.digitalAccessLink && (
                          <a href={prod.digitalAccessLink} target="_blank" rel="noopener noreferrer" className="bg-purple-100 hover:bg-purple-200 text-purple-800 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors">
                            <ExternalLink size={12} /> Accéder
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <Link to="/orders" className="block text-center text-xs font-bold text-purple-700 hover:underline pt-1">
                  Accéder à ma Bibliothèque Digitale complète →
                </Link>
              </div>
            )}

            {/* Suivi du Dossier d'Expédition Fret International (Section 16.4) */}
            {hasInternationalItems && (
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-4 mb-6 text-left space-y-2 shadow-sm">
                <div className="flex items-center gap-2 text-blue-900 font-bold text-sm">
                  <Plane size={18} className="text-blue-600" />
                  Dossier d'expédition international ouvert
                </div>
                <p className="text-xs text-blue-700">
                  Votre colis sera acheminé à l'entrepôt international avec un code de marquage unique. Suivez la réception, visualisez les photos d'inspection et communiquez avec le transitaire et le vendeur :
                </p>
                <div className="pt-1">
                  <Link
                    to={createdShipmentId ? `/shipments/${createdShipmentId}` : '/my-shipments'}
                    className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-xs font-bold transition shadow-sm"
                  >
                    <Plane size={14} /> Suivre le transit en direct (Pesée & Photos) →
                  </Link>
                </div>
              </div>
            )}
            
            <div className="bg-gray-50 rounded-lg p-4 mb-6 text-left">
              <h3 className="font-semibold mb-2 text-sm text-gray-800">Récapitulatif de paiement</h3>
              <div className="text-sm text-gray-600 space-y-1">
                <p>Total payé : <span className="font-bold text-orange-500">{formatPrice(total)}</span></p>
                <p>Moyen utilisé : {
                  paymentMethods.find(m => m.id === formData.paymentMethod)?.name || 
                  (formData.paymentMethod === 'cod' ? 'À la livraison' : formData.paymentMethod)
                }</p>
                <p className="text-xs text-green-700 flex items-center gap-1 mt-1 font-medium">
                  <ShieldCheck size={14} /> Séquestre sécurisé (Escrow) garanti par la plateforme
                </p>
              </div>
            </div>

            {/* Lien WhatsApp pour contacter le vendeur */}
            {orderSuccess.whatsappLink && (
              <a
                href={orderSuccess.whatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 bg-green-500 hover:bg-green-600 text-white px-6 py-3 rounded-xl font-bold mb-4 transition-colors shadow-sm"
              >
                <MessageCircle size={20} />
                Contacter le vendeur sur WhatsApp
              </a>
            )}

            <div className="flex gap-3 justify-center mt-2">
              <Link
                to="/orders"
                className="px-5 py-2.5 border rounded-xl hover:bg-gray-50 text-xs font-bold text-gray-700 transition-colors"
              >
                Mes commandes
              </Link>
              <Link
                to="/shop"
                className="px-5 py-2.5 bg-orange-500 text-white rounded-xl hover:bg-orange-600 text-xs font-bold transition-colors shadow-sm"
              >
                Continuer mes achats
              </Link>
            </div>
          </div>
        </div>

        {/* Modal de facture imprimable */}
        {invoiceModal && invoiceData && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 sm:p-8 animate-fade-in">
              <div className="flex justify-between items-start border-b pb-4 mb-4">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">FACTURE OFFICIELLE</h2>
                  <p className="text-xs text-orange-600 font-mono font-bold">{invoiceData.invoiceNumber}</p>
                  <p className="text-xs text-gray-400">Date : {new Date(invoiceData.date).toLocaleDateString('fr-FR')}</p>
                </div>
                <button onClick={() => setInvoiceModal(false)} className="text-gray-400 hover:text-gray-600 p-1">
                  <X size={20} />
                </button>
              </div>

              {/* Client & Vendeur */}
              <div className="grid grid-cols-2 gap-4 text-xs mb-6 p-3 bg-gray-50 rounded-xl">
                <div>
                  <p className="font-bold text-gray-700 mb-1">CLIENT</p>
                  <p className="font-semibold text-gray-900">{invoiceData.customer?.fullName || 'Client'}</p>
                  <p className="text-gray-600">{invoiceData.customer?.email}</p>
                  <p className="text-gray-600">{invoiceData.customer?.phone}</p>
                  <p className="text-gray-600">{invoiceData.shippingAddress}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-gray-700 mb-1">PLATEFORME</p>
                  <p className="font-semibold text-gray-900">{invoiceData.store?.name || 'Marketivo'}</p>
                  <p className="text-gray-600">{invoiceData.store?.email}</p>
                  <p className="text-gray-600">{invoiceData.store?.phone}</p>
                  <p className="text-gray-600 font-medium">Mode: {invoiceData.paymentMethod?.toUpperCase()}</p>
                </div>
              </div>

              {/* Tableau des articles */}
              <table className="w-full text-xs mb-6">
                <thead>
                  <tr className="border-b text-gray-500 text-left">
                    <th className="py-2">Description</th>
                    <th className="py-2 text-center">Qté</th>
                    <th className="py-2 text-right">Prix Unitaire</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {invoiceData.items?.map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-2 font-medium">{it.name}</td>
                      <td className="py-2 text-center">{it.quantity}</td>
                      <td className="py-2 text-right">{formatPrice(it.unitPrice)}</td>
                      <td className="py-2 text-right font-bold">{formatPrice(it.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Totaux facture */}
              <div className="border-t pt-3 space-y-1 text-xs text-right max-w-xs ml-auto mb-6">
                <div className="flex justify-between">
                  <span className="text-gray-500">Sous-total :</span>
                  <span>{formatPrice(invoiceData.subtotal)}</span>
                </div>
                {invoiceData.discountAmount > 0 && (
                  <div className="flex justify-between text-green-600">
                    <span>Remise ({invoiceData.couponCode || 'Promo'}) :</span>
                    <span>-{formatPrice(invoiceData.discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-gray-500">Frais de livraison :</span>
                  <span>{formatPrice(invoiceData.shippingCost)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm text-gray-900 border-t pt-1">
                  <span>TOTAL :</span>
                  <span className="text-orange-600">{formatPrice(invoiceData.total)}</span>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-gray-900 hover:bg-black text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors"
                >
                  <Printer size={14} /> Imprimer
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceModal(false)}
                  className="px-4 py-2 border rounded-xl text-xs font-bold hover:bg-gray-50 text-gray-700"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal d'avis */}
        {showReviewModal && orderedProducts.length > 0 && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/50" onClick={() => setShowReviewModal(false)} />
            <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md p-6 animate-fade-in">
              <button
                onClick={() => setShowReviewModal(false)}
                className="absolute top-4 right-4 text-gray-400 hover:text-gray-600"
              >
                <X size={24} />
              </button>

              <div className="text-center mb-6">
                <div className="w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Star className="text-yellow-500 fill-yellow-500" size={32} />
                </div>
                <h2 className="text-xl font-bold text-gray-800">Donnez votre avis !</h2>
                <p className="text-gray-500 text-sm mt-1">
                  Produit {reviewProductIndex + 1} sur {orderedProducts.length}
                </p>
              </div>

              {/* Produit actuel */}
              <div className="flex items-center gap-4 p-3 bg-gray-50 rounded-lg mb-6">
                <img
                  src={safeImage(orderedProducts[reviewProductIndex]?.image)}
                  alt={orderedProducts[reviewProductIndex]?.name}
                  loading="lazy"
                  onError={(e) => { e.target.onerror = null; e.target.src = FALLBACK_IMAGE_SVG; }}
                  className="w-16 h-16 object-cover rounded"
                />
                <div>
                  <p className="font-medium text-gray-800 line-clamp-2">
                    {orderedProducts[reviewProductIndex]?.name}
                  </p>
                </div>
              </div>

              {/* Étoiles */}
              <div className="mb-4">
                <p className="text-sm font-medium text-gray-700 mb-2">Votre note</p>
                <div className="flex justify-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      onClick={() => setReviewRating(star)}
                      className="transition-transform hover:scale-110"
                    >
                      <Star
                        size={32}
                        className={star <= reviewRating ? 'text-yellow-400 fill-yellow-400' : 'text-gray-300'}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Commentaire */}
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Commentaire (optionnel)
                </label>
                <textarea
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Partagez votre expérience avec ce produit..."
                  className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 resize-none"
                  rows={3}
                />
              </div>

              {/* Boutons */}
              <div className="flex gap-3">
                <button
                  onClick={skipReview}
                  className="flex-1 py-2.5 border rounded-lg hover:bg-gray-50 text-gray-600"
                >
                  Passer
                </button>
                <button
                  onClick={submitReview}
                  disabled={reviewLoading}
                  className="flex-1 py-2.5 bg-orange-500 text-white rounded-lg hover:bg-orange-600 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {reviewLoading ? (
                    <Loader className="animate-spin" size={18} />
                  ) : (
                    <>
                      <Star size={18} />
                      Envoyer
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Si le panier est vide
  if (cartItems.length === 0) {
    return (
      <div className="min-h-screen bg-gray-100 py-12">
        <div className="container mx-auto px-4 text-center">
          <ShoppingBag className="mx-auto text-gray-300 mb-4" size={64} />
          <h1 className="text-2xl font-bold text-gray-800 mb-2">Votre panier est vide</h1>
          <p className="text-gray-500 mb-6">Ajoutez des produits pour passer commande</p>
          <Link to="/shop" className="inline-block bg-orange-500 text-white px-6 py-3 rounded-lg hover:bg-orange-600">
            Voir la boutique
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 py-8">
      <div className="container mx-auto px-4">
        <Link to="/cart" className="inline-flex items-center gap-2 text-gray-600 hover:text-orange-500 mb-6">
          <ArrowLeft size={20} />
          Retour au panier
        </Link>

        <h1 className="text-2xl font-bold text-gray-800 mb-6">Finaliser la commande</h1>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg mb-6">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Formulaire */}
          <div className="lg:col-span-2 space-y-6">
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Informations personnelles */}
              <div className="bg-white rounded-xl shadow p-6">
                <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
                  <MapPin className="text-orange-500" size={20} />
                  {isDigitalOnly ? 'Informations de l\'acheteur (Livraison digitale)' : 'Informations de livraison'}
                </h2>

                {isDigitalOnly && (
                  <div className="bg-purple-50 border border-purple-200 rounded-xl p-3.5 mb-4 flex items-center gap-3">
                    <Zap size={20} className="text-purple-600 flex-shrink-0" />
                    <div>
                      <h4 className="font-bold text-xs text-purple-900">Commande 100% Digitale (Modèle Chariow)</h4>
                      <p className="text-[11px] text-purple-700">Aucun frais de port. Les fichiers et liens d'accès seront disponibles instantanément après paiement.</p>
                    </div>
                  </div>
                )}
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Nom complet *</label>
                    <input
                      type="text"
                      name="fullName"
                      value={formData.fullName}
                      onChange={handleChange}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                      required
                    />
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Email * (pour réception des accès)</label>
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                      required
                    />
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      <Phone size={14} className="inline mr-1" />
                      Téléphone Mobile Money *
                    </label>
                    <input
                      type="tel"
                      name="phone"
                      value={formData.phone}
                      onChange={handleChange}
                      placeholder="6XXXXXXXX"
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                      required
                    />
                  </div>
                  
                  {!isDigitalOnly && (
                    <>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Pays de livraison *</label>
                        <select
                          value={destinationCountry}
                          onChange={(e) => setDestinationCountry(e.target.value)}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 bg-white"
                        >
                          {INTERNATIONAL_COUNTRIES.map(c => (
                            <option key={c.name} value={c.name}>{c.name} ({c.dialCode})</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Ville / Région *</label>
                        <input
                          type="text"
                          name="city"
                          value={formData.city}
                          onChange={handleChange}
                          placeholder={destinationCountry === 'Cameroun' ? 'Douala, Yaoundé...' : 'Ville de destination...'}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500"
                          required={!isDigitalOnly}
                        />
                      </div>
                    </>
                  )}
                  
                  {!isDigitalOnly && (
                    <>
                      <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Quartier *</label>
                          <input
                            type="text"
                            name="quarter"
                            value={formData.quarter || ''}
                            onChange={handleChange}
                            placeholder="Ex: Bonapriso, Bastos, Akwa..."
                            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                            required={!isDigitalOnly}
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-sm font-medium text-gray-700 mb-1">Adresse complète de livraison physique *</label>
                          <input
                            type="text"
                            name="address"
                            value={formData.address}
                            onChange={handleChange}
                            placeholder={getCountryMeta(destinationCountry).addressHint}
                            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                            required={!isDigitalOnly}
                          />
                        </div>
                      </div>
                      <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="md:col-span-2">
                          <label className="block text-sm font-medium text-gray-700 mb-1">Indications pour retrouver votre domicile (repères)</label>
                          <input
                            type="text"
                            name="addressDirections"
                            value={formData.addressDirections || ''}
                            onChange={handleChange}
                            placeholder="Ex: Face pharmacie X, portail bleu 2e rue à gauche..."
                            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Code postal (si applicable)</label>
                          <input
                            type="text"
                            name="postalCode"
                            value={formData.postalCode || ''}
                            onChange={handleChange}
                            placeholder="Ex: 00237 / 75001"
                            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                          />
                        </div>
                      </div>
                    </>
                  )}
                  
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Notes (optionnel)</label>
                    <textarea
                      name="notes"
                      value={formData.notes}
                      onChange={handleChange}
                      rows={2}
                      placeholder="Instructions spéciales pour la livraison..."
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                    />
                  </div>
                </div>
              </div>

              {/* Mode de livraison physique (uniquement pour commande locale dans le même pays que le vendeur) */}
              {!isDigitalOnly && !isIntlCheckout && (
                <div className="bg-white rounded-xl shadow p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <h2 className="text-lg font-bold flex items-center gap-2">
                      <Truck className="text-orange-500" size={20} />
                      Mode de livraison physique {!vendorDefaultMethod && <span className="text-red-500">*</span>}
                    </h2>
                    {!deliveryMethod && (
                      <span className="text-xs font-semibold text-orange-700 bg-orange-50 border border-orange-200 px-2.5 py-1 rounded-full">
                        Sélectionnez votre mode souhaité
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {deliveryModeOptions.map((mode) => (
                      <label
                        key={mode.key}
                        className={`p-4 border-2 rounded-xl cursor-pointer transition-all flex flex-col justify-between ${
                          deliveryMethod === mode.key ? 'border-orange-500 bg-orange-50' : 'border-gray-200 hover:border-orange-200'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <input
                            type="radio"
                            name="deliveryMethod"
                            value={mode.key}
                            checked={deliveryMethod === mode.key}
                            onChange={() => setDeliveryMethod(mode.key)}
                            className="text-orange-500 focus:ring-orange-500"
                          />
                          <div className="flex items-center gap-1">
                            {vendorDefaultMethod === mode.key && (
                              <span className="text-[10px] font-bold text-orange-700 bg-orange-100 px-1.5 py-0.5 rounded">Par défaut</span>
                            )}
                            <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
                              mode.key === 'EXPRESS'
                                ? 'text-purple-700 bg-purple-100'
                                : mode.key === 'PICKUP'
                                  ? 'text-green-700 bg-green-100'
                                  : 'text-gray-700 bg-gray-100'
                            }`}>
                              {mode.key === 'EXPRESS' ? '⚡ ' : ''}{mode.label}
                            </span>
                          </div>
                        </div>
                        <p className="font-bold text-sm text-gray-900">{mode.estimatedDays}</p>
                        <p className="text-xs text-gray-500 mt-1">{mode.desc}</p>
                        <p className={`text-xs font-bold mt-2 ${
                          mode.price === 0 ? 'text-green-600' : mode.key === 'EXPRESS' ? 'text-purple-600' : 'text-orange-600'
                        }`}>
                          {mode.price === 0 ? '0 FCFA (Gratuit)' : formatPrice(mode.price)}
                        </p>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Logistique transfrontalière, Transporteur & Douane DDP/DAP (Sections 15.4 & 15.5) */}
              {isIntlCheckout && (
                <div className="bg-white rounded-xl shadow p-6 border border-indigo-200 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                      <Globe className="text-indigo-600" size={20} />
                      Transporteur International &amp; Dédouanement ({destinationCountry})
                    </h2>
                    {intlQuote?.estimatedDeliveryRange && (
                      <span className="text-xs font-bold bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full">
                        Délai estimé : {intlQuote.estimatedDeliveryRange}
                      </span>
                    )}
                  </div>

                  {intlQuote?.prohibitedIssues?.length > 0 && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-semibold">
                      ⛔ Produit(s) interdit(s) à l'importation vers {destinationCountry} : {intlQuote.prohibitedIssues.map(i => i.product).join(', ')}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    {/* Transporteur international défini par le transitaire choisi (optionnel) */}
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Transporteur international <span className="font-normal text-gray-400">(Optionnel — défini par le transitaire)</span>
                      </label>
                      {activeForwarderBreakdown?.enabledCarriers?.length > 0 ? (
                        <select
                          value={selectedCarrierCode}
                          onChange={(e) => { setSelectedCarrierCode(e.target.value); setCarrier(e.target.value); }}
                          className="w-full px-3 py-2 border rounded-lg bg-white font-semibold"
                        >
                          <option value="">Fret standard du transitaire (sans transporteur supplémentaire)</option>
                          {activeForwarderBreakdown.enabledCarriers.map((c, idx) => (
                            <option key={idx} value={c.code || c.name}>
                              {c.name}{c.estimatedDays ? ` (${c.estimatedDays})` : ''}{c.feeXaf > 0 ? ` — +${formatPrice(c.feeXaf)}` : ' — Inclus'}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="px-3 py-2 border rounded-lg bg-gray-50 text-gray-600">
                          Acheminement direct géré par le transitaire sélectionné (aucun transporteur externe obligatoire).
                        </div>
                      )}
                      {(selectedForwarderObj?.goodsTypePricing || []).length > 0 && (
                        <div className="mt-2">
                          <label className="block font-bold text-gray-700 mb-1">Type de marchandise (tarif / kg du transitaire)</label>
                          <select
                            value={selectedGoodsType}
                            onChange={(e) => setSelectedGoodsType(e.target.value)}
                            className="w-full px-3 py-2 border rounded-lg bg-white font-semibold"
                          >
                            <option value="">Tarif standard du trajet</option>
                            {selectedForwarderObj.goodsTypePricing.map((g, idx) => (
                              <option key={idx} value={g.goodsType}>
                                {g.goodsType} ({g.mode}) — {formatPrice(g.pricePerKgXaf)}/kg
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {intlQuote?.billableWeightKg > 0 && (
                        <p className="text-[11px] text-gray-500 mt-1">
                          Poids facturable : <strong>{intlQuote.billableWeightKg} kg</strong> (réel {intlQuote.actualWeightKg} kg / volumétrique {intlQuote.volumetricWeightKg} kg)
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Régime douanier DDP / DAP <span className="font-normal text-gray-400">(frais configurés par le transitaire)</span>
                      </label>
                      <select
                        value={customsMode}
                        onChange={(e) => setCustomsMode(e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg bg-white font-semibold"
                      >
                        <option value="DAP">
                          DAP — {activeForwarderBreakdown?.dapEnabled ? `Frais DAP transitaire : ${formatPrice(activeForwarderBreakdown.dapFee)}` : 'Taxes éventuelles à l\'arrivée (0 FCFA facturé ici)'}
                        </option>
                        <option value="DDP">
                          DDP — {activeForwarderBreakdown?.ddpEnabled ? `Frais DDP transitaire inclus : ${formatPrice(activeForwarderBreakdown.ddpFee)}` : 'Aucun frais DDP supplémentaire défini par ce transitaire'}
                        </option>
                      </select>
                      {activeForwarderBreakdown ? (
                        <p className="text-[11px] text-indigo-700 mt-1">
                          {customsMode === 'DDP'
                            ? (activeForwarderBreakdown.ddpEnabled
                                ? `DDP actif : ${formatPrice(activeForwarderBreakdown.ddpFee)} ${activeForwarderBreakdown.ddpNote ? `— ${activeForwarderBreakdown.ddpNote}` : ''}`
                                : 'Ce transitaire n\'applique pas de frais DDP supplémentaires.')
                            : (activeForwarderBreakdown.dapEnabled
                                ? `DAP actif : ${formatPrice(activeForwarderBreakdown.dapFee)} ${activeForwarderBreakdown.dapNote ? `— ${activeForwarderBreakdown.dapNote}` : ''}`
                                : 'Ce transitaire n\'applique pas de frais DAP supplémentaires.')}
                        </p>
                      ) : intlQuote?.totalCustomsAndTaxesXaf > 0 && (
                        <p className="text-[11px] text-indigo-700 mt-1">
                          Estimation ({intlQuote.customsLabel}) : ~{formatPrice(intlQuote.totalCustomsAndTaxesXaf)}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Acheminement International & Sélection du Transitaire (Étapes 2 & 3) */}
              {(hasInternationalItems || isIntlCheckout) && (
                <div className="bg-gradient-to-br from-blue-50/70 to-indigo-50/70 border-2 border-blue-200 rounded-xl shadow-sm p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                      <Plane className="text-blue-600" size={20} />
                      Étape 2 : Sélection du Transitaire ({primaryOriginCountry} ➔ {destinationCountry})
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                      Commande Internationale (Acheteur • Vendeur • Transitaire)
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Ce produit provient d'un autre pays. Choisissez votre mode de fret et votre transitaire (ou laissez la plateforme vous en attribuer un automatiquement).
                  </p>

                  {/* Mode de transport international */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => setForwarderTransportMode('AIR_FREIGHT')}
                      className={`p-3 rounded-xl border-2 text-left transition ${
                        forwarderTransportMode === 'AIR_FREIGHT'
                          ? 'border-blue-600 bg-white shadow-sm'
                          : 'border-gray-200 bg-white/60 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center space-x-1.5 font-bold text-xs text-gray-900">
                        <Plane className="w-4 h-4 text-blue-600" />
                        <span>Fret Aérien (7-12 j)</span>
                      </div>
                      <span className="text-[11px] text-gray-500 mt-1 block">Rapide • Idéal colis légers</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setForwarderTransportMode('SEA_FREIGHT')}
                      className={`p-3 rounded-xl border-2 text-left transition ${
                        forwarderTransportMode === 'SEA_FREIGHT'
                          ? 'border-blue-600 bg-white shadow-sm'
                          : 'border-gray-200 bg-white/60 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center space-x-1.5 font-bold text-xs text-gray-900">
                        <Ship className="w-4 h-4 text-emerald-600" />
                        <span>Fret Maritime (35-50 j)</span>
                      </div>
                      <span className="text-[11px] text-gray-500 mt-1 block">Économique • Grands volumes</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setForwarderTransportMode('EXPRESS')}
                      className={`p-3 rounded-xl border-2 text-left transition ${
                        forwarderTransportMode === 'EXPRESS'
                          ? 'border-blue-600 bg-white shadow-sm'
                          : 'border-gray-200 bg-white/60 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center space-x-1.5 font-bold text-xs text-gray-900">
                        <Zap className="w-4 h-4 text-purple-600" />
                        <span>Express / Terrestre</span>
                      </div>
                      <span className="text-[11px] text-gray-500 mt-1 block">Prioritaire (3-7 j)</span>
                    </button>
                  </div>

                  {/* Choix Transitaire Partenaire, Attribution Auto ou Externe */}
                  <div className="space-y-3 bg-white p-4 rounded-xl border border-blue-100">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-gray-800">
                      <input
                        type="radio"
                        name="transitaireChoice"
                        checked={!isExternalForwarder && !autoAssignForwarder}
                        onChange={() => { setIsExternalForwarder(false); setAutoAssignForwarder(false); }}
                        className="text-blue-600 focus:ring-blue-500"
                      />
                      <span>Choisir un Transitaire Partenaire Agréé ({forwardersList.length} disponible(s))</span>
                    </label>

                    {!isExternalForwarder && !autoAssignForwarder && (
                      <div className="pl-2 sm:pl-6 space-y-2">
                        {forwardersList.length === 0 ? (
                          <p className="text-xs text-gray-400">Aucun transitaire spécifique trouvé — utilisez l'attribution automatique.</p>
                        ) : (
                          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                            {forwardersList.map(fwd => {
                              const matchingRoute = (fwd.routes || []).find(r => r.mode === forwarderTransportMode) || fwd.routes?.[0];
                              const bd = computeForwarderBreakdown(fwd);
                              const wh = fwd.warehouses?.[0];
                              const isSelected = selectedForwarderId === fwd._id;
                              return (
                                <button
                                  type="button"
                                  key={fwd._id}
                                  onClick={() => setSelectedForwarderId(fwd._id)}
                                  className={`w-full text-left p-3 rounded-xl border-2 transition text-xs space-y-1.5 ${
                                    isSelected ? 'border-blue-600 bg-blue-50/70' : 'border-gray-200 hover:border-blue-300'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                                      {fwd.companyName}
                                      {fwd.isVerified && (
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px]">✓ Vérifié</span>
                                      )}
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <span className="font-extrabold text-blue-700">
                                        Total transit : {formatPrice(bd?.totalWithCommission || 0)}
                                      </span>
                                      <span className="font-bold text-amber-600">
                                        ★ {Number(fwd.rating || 5).toFixed(1)}
                                      </span>
                                    </div>
                                  </div>
                                  <p className="text-[11px] text-gray-600">
                                    Trajet : <strong>{matchingRoute?.originCountry || primaryOriginCountry} ➔ {matchingRoute?.destinationCountry || destinationCountry}</strong>
                                    {' • '}Tarif : <strong>{matchingRoute ? `${formatPrice(matchingRoute.pricePerKg)}/kg` : 'Sur devis'}</strong>
                                    {' • '}Délai : <strong>{matchingRoute ? `${matchingRoute.estimatedDaysMin}-${matchingRoute.estimatedDaysMax} j` : `${fwd.avgDeliveryDays || 10} j`}</strong>
                                  </p>
                                  {bd && (
                                    <div className="text-[11px] text-indigo-900 bg-indigo-50/80 px-2.5 py-1.5 rounded space-y-0.5">
                                      <p>
                                        Fret : <strong>{formatPrice(bd.baseFreight)}</strong>
                                        {bd.carrierFee > 0 ? ` + Transporteur (${bd.chosenCarrier?.name}) : ${formatPrice(bd.carrierFee)}` : ''}
                                        {bd.appliedCustomsFee > 0 ? ` + ${customsMode} : ${formatPrice(bd.appliedCustomsFee)}` : ''}
                                        {bd.packagingFee > 0 ? ` + Emballage : ${formatPrice(bd.packagingFee)}` : ''}
                                        {bd.customsHandling > 0 ? ` + Dossier douane : ${formatPrice(bd.customsHandling)}` : ''}
                                        {` + Commission plateforme : ${formatPrice(bd.platformTransitCommission)}`}
                                      </p>
                                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                                        {bd.ddpEnabled && (
                                          <span className="px-1.5 py-0.5 bg-white border border-indigo-200 rounded text-[10px]">
                                            DDP : {formatPrice(bd.ddpFee)}
                                          </span>
                                        )}
                                        {bd.dapEnabled && (
                                          <span className="px-1.5 py-0.5 bg-white border border-indigo-200 rounded text-[10px]">
                                            DAP : {formatPrice(bd.dapFee)}
                                          </span>
                                        )}
                                        {bd.enabledCarriers.length > 0 && (
                                          <span className="px-1.5 py-0.5 bg-white border border-blue-200 rounded text-[10px]">
                                            Transporteurs : {bd.enabledCarriers.map(c => `${c.name}${c.feeXaf > 0 ? ` (+${formatPrice(c.feeXaf)})` : ''}`).join(', ')}
                                          </span>
                                        )}
                                        {(fwd.goodsTypePricing || []).length > 0 && (
                                          <span className="px-1.5 py-0.5 bg-white border border-emerald-200 text-emerald-800 rounded text-[10px]">
                                            Tarifs/kg : {fwd.goodsTypePricing.slice(0, 3).map(g => `${g.goodsType} ${formatPrice(g.pricePerKgXaf)}/kg`).join(' • ')}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                  <p className="text-[11px] text-gray-500">
                                    📍 Entrepôt réel : <strong>{wh?.name || fwd.companyName}</strong> — {wh?.address || fwd.headquarters?.address || 'Hub logistique'}, {wh?.city || fwd.headquarters?.city || ''}, {wh?.country || primaryOriginCountry} {wh?.contactPhone ? `(${wh.contactPhone})` : ''}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-indigo-800 pt-2 border-t border-gray-100">
                      <input
                        type="radio"
                        name="transitaireChoice"
                        checked={!isExternalForwarder && autoAssignForwarder}
                        onChange={() => { setIsExternalForwarder(false); setAutoAssignForwarder(true); }}
                        className="text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Attribution automatique par Marketivo (sélectionne le meilleur transitaire disponible sur ce trajet)</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-gray-800 pt-2 border-t border-gray-100">
                      <input
                        type="radio"
                        name="transitaireChoice"
                        checked={isExternalForwarder}
                        onChange={() => { setIsExternalForwarder(true); setAutoAssignForwarder(false); }}
                        className="text-blue-600 focus:ring-blue-500"
                      />
                      <span>J'ai mon propre transitaire à l'étranger (Transitaire Externe)</span>
                    </label>

                    {isExternalForwarder && (
                      <div className="pl-6 pt-2 space-y-2">
                        <input
                          type="text"
                          placeholder="Nom de votre transitaire"
                          value={externalForwarderDetails.companyName}
                          onChange={(e) => setExternalForwarderDetails(prev => ({ ...prev, companyName: e.target.value }))}
                          className="w-full py-1.5 px-3 border border-gray-300 rounded-lg text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Adresse complète de son entrepôt"
                          value={externalForwarderDetails.warehouseAddress}
                          onChange={(e) => setExternalForwarderDetails(prev => ({ ...prev, warehouseAddress: e.target.value }))}
                          className="w-full py-1.5 px-3 border border-gray-300 rounded-lg text-xs"
                        />
                        <input
                          type="tel"
                          placeholder="Téléphone / WhatsApp du transitaire"
                          value={externalForwarderDetails.phone}
                          onChange={(e) => setExternalForwarderDetails(prev => ({ ...prev, phone: e.target.value }))}
                          className="w-full py-1.5 px-3 border border-gray-300 rounded-lg text-xs"
                        />
                      </div>
                    )}

                    <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-700 pt-2 border-t border-gray-100">
                      <input
                        type="checkbox"
                        checked={insuranceSelected}
                        onChange={(e) => setInsuranceSelected(e.target.checked)}
                        className="rounded text-blue-600"
                      />
                      <span>
                        Souscrire une <strong>assurance marchandise optionnelle</strong> (+2,5% = {formatPrice(Math.round((subtotal * 2.5) / 100))})
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {/* Mode de paiement */}
              <div className="bg-white rounded-xl shadow p-6">
                <h2 className="text-lg font-bold mb-2 flex items-center gap-2">
                  <CreditCard className="text-orange-500" size={20} />
                  Mode de paiement
                </h2>
                {hasDigitalItems && (
                  <div className="mb-4 p-3 rounded-lg bg-purple-50 border border-purple-200 text-xs text-purple-900">
                    ⚡ <strong>Produits digitaux dans votre panier :</strong> le paiement à la livraison est désactivé. Réglez par Mobile Money ou paiement en ligne pour recevoir vos accès instantanément.
                  </div>
                )}
                {isIntlCheckout && (
                  <div className="mb-4 p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
                    🌍 <strong>Commande internationale ({primaryOriginCountry} ➔ {destinationCountry}) :</strong> la livraison locale et le paiement à la livraison sont désactivés car le vendeur se trouve dans un autre pays. Réglez en ligne par Mobile Money ou carte bancaire internationale.
                  </div>
                )}

                {(() => {
                  const visiblePaymentMethods = (hasDigitalItems || isIntlCheckout)
                    ? paymentMethods.filter(m => m.id !== 'cod' && m.type !== 'cash')
                    : paymentMethods;
                  return visiblePaymentMethods.length === 0 ? (
                    <div className="text-center py-8 text-gray-500">
                      <Loader className="animate-spin mx-auto mb-2" size={24} />
                      <p>Chargement des moyens de paiement...</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {visiblePaymentMethods.map((method) => (
                      <label 
                        key={method.id}
                        className={`flex items-center gap-3 p-4 border-2 rounded-lg cursor-pointer transition-all ${
                          formData.paymentMethod === method.id 
                            ? 'border-orange-500 bg-orange-50' 
                            : 'border-gray-200 hover:border-orange-300 hover:bg-gray-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={method.id}
                          checked={formData.paymentMethod === method.id}
                          onChange={handleChange}
                          className="text-orange-500 focus:ring-orange-500"
                        />
                        <span className="text-2xl">{getPaymentIcon(method)}</span>
                        <div className="flex-1">
                          <p className="font-medium">{method.name}</p>
                          <p className="text-sm text-gray-500">
                            {method.type === 'card' && 'Visa, Mastercard, etc.'}
                            {method.type === 'paypal' && 'Paiement sécurisé PayPal'}
                            {method.type === 'cinetpay' && 'MTN MoMo, Orange Money, Moov...'}
                            {method.type === 'ikeepay' && (method.description || 'Orange, MTN, Wave, Moov, Airtel, Mobicash...')}
                            {method.type === 'ikeecard' && (method.description || 'Paiement instantané par Carte Virtuelle Visa / MasterCard (iKeeCard)')}
                            {method.type === 'mobile' && 'Paiement mobile local'}
                            {method.type === 'cash' && 'Payez en espèces à la réception'}
                          </p>
                        </div>
                        {(method.type === 'card' || method.type === 'paypal' || method.type === 'cinetpay' || method.type === 'ikeepay' || method.type === 'ikeecard') && (
                          <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded">Sécurisé</span>
                        )}
                      </label>
                      ))}
                    </div>
                  );
                })()}

                {/* Sélection de la Carte Virtuelle iKeeCard */}
                {formData.paymentMethod === 'ikeecard' && (
                  <div className="mt-4 p-4 bg-indigo-50/80 border border-indigo-200 rounded-xl space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 pb-2">
                      <span className="font-bold text-indigo-900 flex items-center gap-1.5">
                        <CreditCard size={16} /> Paiement par Carte Virtuelle Visa / MasterCard (iKeeCard)
                      </span>
                      <span className="font-bold text-indigo-700">
                        Montant à débiter : ${(total / (ikeecardUsdRate || 618)).toFixed(2)} USD
                      </span>
                    </div>
                    {!user ? (
                      <p className="text-amber-800">
                        Veuillez vous <Link to="/login" className="underline font-bold">connecter</Link> pour payer avec votre carte virtuelle iKeeCard.
                      </p>
                    ) : myVirtualCards.length === 0 ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-gray-700">Vous n'avez pas encore de carte virtuelle active.</p>
                        <Link to="/virtual-cards" className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg font-bold">
                          + Créer une Carte Virtuelle
                        </Link>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {myVirtualCards.map((c) => {
                          const neededUsd = total / (ikeecardUsdRate || 618);
                          const hasEnough = Number(c.balance || 0) >= neededUsd;
                          return (
                            <label
                              key={c._id}
                              className={`flex items-center justify-between gap-3 p-3 rounded-lg border cursor-pointer bg-white ${
                                selectedVirtualCardId === c._id ? 'border-indigo-600 ring-2 ring-indigo-200' : 'border-gray-200'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name="selectedVirtualCardId"
                                  checked={selectedVirtualCardId === c._id}
                                  onChange={() => setSelectedVirtualCardId(c._id)}
                                />
                                <div>
                                  <p className="font-bold text-gray-900">{c.brand} •••• {c.last4 || '****'} ({c.cardHolderName})</p>
                                  <p className="text-[11px] text-gray-500">Statut : {c.status}</p>
                                </div>
                              </div>
                              <div className="text-right">
                                <p className={`font-extrabold ${hasEnough ? 'text-emerald-700' : 'text-red-600'}`}>
                                  ${Number(c.balance || 0).toFixed(2)} USD
                                </p>
                                <p className="text-[10px] text-gray-500">≈ {formatPrice(c.balanceXaf || 0)}</p>
                              </div>
                            </label>
                          );
                        })}
                        <div className="text-right">
                          <Link to="/virtual-cards" className="text-indigo-700 font-bold underline">
                            Gérer / Recharger mes cartes virtuelles →
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Formulaire spécifique Mobile Money iKeepay */}
                {formData.paymentMethod === 'ikeepay' && (
                  <div className="mt-4 p-4 bg-orange-50/80 border border-orange-200 rounded-xl space-y-4 animate-fade-in">
                    <div className="flex items-center gap-2 text-orange-900 font-semibold text-sm border-b border-orange-200 pb-2">
                      <Smartphone size={18} className="text-orange-600" />
                      <span>Paramètres du paiement Mobile Money</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          Pays <span className="text-red-500">*</span>
                        </label>
                        <select
                          value={ikeepayDetails.country}
                          onChange={(e) => setIkeepayDetails({ ...ikeepayDetails, country: e.target.value })}
                          className="w-full text-sm px-3 py-2 border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-orange-500"
                        >
                          <option value="CM">🇨🇲 Cameroun (+237)</option>
                          <option value="CI">🇨🇮 Côte d'Ivoire (+225)</option>
                          <option value="SN">🇸🇳 Sénégal (+221)</option>
                          <option value="BF">🇧🇫 Burkina Faso (+226)</option>
                          <option value="BJ">🇧🇯 Bénin (+229)</option>
                          <option value="ML">🇲🇱 Mali (+223)</option>
                          <option value="TG">🇹🇬 Togo (+228)</option>
                          <option value="GN">🇬🇳 Guinée (+224)</option>
                          <option value="CD">🇨🇩 RDC (+243)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          Opérateur Mobile Money <span className="text-red-500">*</span>
                        </label>
                        <select
                          value={ikeepayDetails.operator}
                          onChange={(e) => setIkeepayDetails({ ...ikeepayDetails, operator: e.target.value })}
                          className="w-full text-sm px-3 py-2 border border-gray-300 rounded-lg bg-white font-medium focus:ring-2 focus:ring-orange-500"
                        >
                          <option value="ORANGE">🟠 ORANGE MONEY</option>
                          <option value="MTN">🟡 MTN MOBILE MONEY</option>
                          <option value="WAVE">🌊 WAVE</option>
                          <option value="MOOV">🔵 MOOV MONEY</option>
                          <option value="MOBICASH">🟢 MOBICASH</option>
                          <option value="AIRTEL">🔴 AIRTEL MONEY</option>
                          <option value="VODACOM">🔴 VODACOM M-PESA</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        Numéro de téléphone Mobile Money <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="tel"
                        value={ikeepayDetails.phone || formData.phone}
                        onChange={(e) => setIkeepayDetails({ ...ikeepayDetails, phone: e.target.value })}
                        placeholder="Ex: 237670000000 ou 670000000"
                        className="w-full text-sm px-3 py-2 border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-orange-500"
                        required
                      />
                      <p className="text-[11px] text-gray-500 mt-1">
                        La notification de paiement sécurisé Push USSD sera envoyée directement sur ce numéro.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        Code OTP <span className="text-gray-400 font-normal">(Optionnel, ex: Orange Burkina Faso)</span>
                      </label>
                      <input
                        type="text"
                        value={ikeepayDetails.otp}
                        onChange={(e) => setIkeepayDetails({ ...ikeepayDetails, otp: e.target.value })}
                        placeholder="Code OTP si demandé par votre opérateur"
                        className="w-full text-sm px-3 py-2 border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-orange-500"
                      />
                      {ikeepayDetails.country === 'BF' && (
                        <p className="text-[11px] text-amber-700 mt-1">
                          ⚠️ Pour le Burkina Faso (BF), le code OTP est requis pour Orange Money et le montant doit être un multiple de 100.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {paymentMethods.length === 0 && (
                  <p className="text-sm text-gray-500 mt-4 text-center">
                    Aucun moyen de paiement configuré. Contactez l'administrateur.
                  </p>
                )}
              </div>

              {/* Message d'aide */}
              <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
                <p className="text-sm text-orange-800">
                  <strong>Important :</strong> Tous les champs marqués d'un * sont obligatoires pour confirmer votre commande.
                </p>
              </div>

              {/* Bouton de validation (mobile) */}
              <div className="lg:hidden">
                <button
                  type="submit"
                  disabled={loading || paymentLoading || !formData.fullName || !formData.email || !formData.phone || (!isDigitalOnly && !formData.address) || (!isDigitalOnly && !isIntlCheckout && deliveryModeOptions.length > 0 && !deliveryMethod) || !formData.paymentMethod}
                  className="w-full bg-orange-500 hover:bg-orange-600 text-white py-4 rounded-xl font-bold text-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {loading || paymentLoading ? (
                    <>
                      <Loader className="animate-spin" size={20} />
                      {paymentLoading ? 'Paiement en cours...' : 'Traitement...'}
                    </>
                  ) : (
                    isDigitalOnly ? 'Payer & Télécharger' : 'Confirmer la commande'
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Récapitulatif */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-xl shadow p-6 sticky top-4">
              <h2 className="text-lg font-bold mb-4">Récapitulatif</h2>
              
              {/* Liste des produits */}
              <div className="space-y-3 mb-4 max-h-60 overflow-y-auto">
                {cartItems.map((item) => (
                  <div key={item.id} className="flex gap-3">
                    <img
                      src={safeImage(item.images?.[0] || item.image)}
                      alt={item.name}
                      loading="lazy"
                      onError={(e) => { e.target.onerror = null; e.target.src = FALLBACK_IMAGE_SVG; }}
                      className="w-16 h-16 object-cover rounded"
                    />
                    <div className="flex-1">
                      <p className="text-sm font-medium line-clamp-2">{item.name}</p>
                      <p className="text-sm text-gray-500">x{item.quantity}</p>
                      <p className="text-sm font-bold text-orange-500">
                        {formatPrice(item.price * item.quantity)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Code Promo Input */}
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 my-4">
                <label className="block text-xs font-semibold text-gray-700 mb-1.5 flex items-center gap-1.5">
                  <Tag size={13} className="text-orange-500" />
                  Code promotionnel / Réduction
                </label>
                {appliedCoupon ? (
                  <div className="flex items-center justify-between bg-green-50 border border-green-200 text-green-800 px-3 py-1.5 rounded-lg text-xs font-medium">
                    <div className="flex items-center gap-1.5">
                      <Check size={14} className="text-green-600" />
                      <span><strong>{appliedCoupon.code}</strong> (-{formatPrice(appliedCoupon.discountAmount)})</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="text-gray-400 hover:text-red-500 p-0.5"
                      title="Retirer"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={couponCodeInput}
                      onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase())}
                      placeholder="Code promo"
                      className="flex-1 text-xs px-2.5 py-1.5 border rounded-lg uppercase tracking-wider focus:ring-2 focus:ring-orange-500 font-semibold"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      disabled={couponLoading || !couponCodeInput.trim()}
                      className="px-3 py-1.5 bg-gray-900 hover:bg-black text-white text-xs font-bold rounded-lg disabled:opacity-50 transition-colors"
                    >
                      {couponLoading ? <Loader size={12} className="animate-spin" /> : 'OK'}
                    </button>
                  </div>
                )}
                {couponError && (
                  <p className="text-[11px] text-red-600 mt-1">{couponError}</p>
                )}
              </div>

              {/* Totaux détaillés (Étape 3 : transparence complète) */}
              <div className="border-t pt-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Prix des produits</span>
                  <span>{formatPrice(subtotal)}</span>
                </div>
                {appliedCoupon && (
                  <div className="flex justify-between text-green-600 text-sm">
                    <span>Remise ({appliedCoupon.code})</span>
                    <span className="font-bold">-{formatPrice(discountAmount)}</span>
                  </div>
                )}
                {enableShipping && (
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600 flex items-center gap-1">
                      <Truck size={14} /> {isIntlCheckout ? 'Transport international' : `Livraison locale ${deliveryMethod ? `(${deliveryModeOptions.find(m => m.key === deliveryMethod)?.label || deliveryMethod})` : ''}`}
                    </span>
                    <span>
                      {!isIntlCheckout && !deliveryMethod ? (
                        <span className="text-amber-600 text-xs font-semibold">À sélectionner</span>
                      ) : shippingCost === 0 ? (
                        <span className="text-green-600 font-bold">Gratuite</span>
                      ) : (
                        formatPrice(shippingCost)
                      )}
                    </span>
                  </div>
                )}
                {enableShipping && isIntlCheckout && (
                  <div className="flex justify-between text-xs text-gray-600">
                    <span>Livraison locale finale {deliveryMethod ? `(${deliveryMethod})` : ''}</span>
                    <span>{deliveryMethod ? (localDeliveryFee === 0 ? 'Gratuite' : formatPrice(localDeliveryFee)) : 'À sélectionner'}</span>
                  </div>
                )}
                {isIntlCheckout && (
                  <div className="flex justify-between text-xs text-indigo-700 font-semibold">
                    <span>Frais de dédouanement ({customsMode})</span>
                    <span>
                      {customsMode === 'DDP'
                        ? (intlCustomsCharged > 0 ? formatPrice(intlCustomsCharged) : 'Inclus')
                        : `~${formatPrice(intlQuote?.totalCustomsAndTaxesXaf || 0)} à l'arrivée`}
                    </span>
                  </div>
                )}
                {insuranceFee > 0 && (
                  <div className="flex justify-between text-xs text-blue-700 font-semibold">
                    <span>Assurance marchandise (2,5%)</span>
                    <span>{formatPrice(insuranceFee)}</span>
                  </div>
                )}
                {(intlCrossBorderFee > 0 || serviceFee > 0) && (
                  <div className="flex justify-between text-xs text-gray-600">
                    <span>Frais de service marketplace</span>
                    <span>{formatPrice(intlCrossBorderFee + serviceFee)}</span>
                  </div>
                )}
                {isDigitalOnly && (
                  <div className="flex justify-between text-xs text-purple-600 font-semibold">
                    <span>⚡ Livraison digitale</span>
                    <span>Instantanée (0 FCFA)</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-lg border-t pt-2">
                  <span>{formData.paymentMethod === 'cod' ? 'Total à payer à la réception (COD)' : 'Total à payer'}</span>
                  <span className="text-orange-500">{formatPrice(total)}</span>
                </div>
                {formData.paymentMethod === 'cod' && !isDigitalOnly && (
                  <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-900">
                    <strong>Paiement à la livraison (COD) :</strong> Vous réglez <strong>{formatPrice(total)}</strong> en espèces ou Mobile Money au livreur uniquement après vérification physique du colis (code OTP requis).
                  </div>
                )}
                {isIntlCheckout && customsMode === 'DAP' && (intlQuote?.totalCustomsAndTaxesXaf > 0) && (
                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                    <strong>Transparence DAP :</strong> aucun frais caché — en régime DAP, les droits et taxes d'importation estimés à <strong>~{formatPrice(intlQuote.totalCustomsAndTaxesXaf)}</strong> restent exigibles à l'arrivée en douane.
                  </div>
                )}
                <label className="flex items-start gap-2 pt-2 text-[11px] text-gray-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gdprConsent}
                    onChange={(e) => setGdprConsent(e.target.checked)}
                    className="mt-0.5 rounded text-orange-500"
                  />
                  <span>
                    J'accepte les conditions générales internationales et le traitement de mes données (conformité RGPD).
                  </span>
                </label>
              </div>

              {/* Bouton de validation (desktop) */}
              <button
                onClick={handleSubmit}
                disabled={loading || paymentLoading || !formData.fullName || !formData.email || !formData.phone || (!isDigitalOnly && !formData.address) || (!isDigitalOnly && !isIntlCheckout && deliveryModeOptions.length > 0 && !deliveryMethod) || !formData.paymentMethod}
                className="hidden lg:flex w-full mt-6 bg-orange-500 hover:bg-orange-600 text-white py-4 rounded-xl font-bold text-lg disabled:opacity-50 disabled:cursor-not-allowed items-center justify-center gap-2"
              >
                {loading || paymentLoading ? (
                  <>
                    <Loader className="animate-spin" size={20} />
                    {paymentLoading ? 'Paiement en cours...' : 'Traitement...'}
                  </>
                ) : (
                  isDigitalOnly ? 'Payer & Télécharger' : 'Confirmer la commande'
                )}
              </button>

              {(!formData.fullName || !formData.email || !formData.phone || (!isDigitalOnly && !formData.address) || (!isDigitalOnly && !isIntlCheckout && deliveryModeOptions.length > 0 && !deliveryMethod) || !formData.paymentMethod) && (
                <p className="text-xs text-red-500 text-center mt-2">
                  Veuillez remplir tous les champs obligatoires
                </p>
              )}

              <p className="text-xs text-gray-500 text-center mt-4">
                En confirmant, vous acceptez nos conditions générales de vente
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Modal de suivi de paiement Mobile Money iKeepay */}
      {ikeepayModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 text-center animate-fade-in space-y-4">
            
            {ikeepayStatus === 'pending' && (
              <>
                <div className="w-16 h-16 bg-orange-100 text-orange-600 rounded-full flex items-center justify-center mx-auto animate-pulse">
                  <Smartphone size={32} />
                </div>
                <h3 className="text-xl font-bold text-gray-900">Validation sur votre mobile</h3>
                
                <div className="p-4 bg-orange-50 border border-orange-200 rounded-xl text-sm text-orange-950 space-y-2 text-left">
                  <p>
                    Une demande de débit de <strong className="text-orange-600">{formatPrice(total)}</strong> a été envoyée au :
                  </p>
                  <p className="font-mono font-bold text-base bg-white p-2 rounded border border-orange-200 text-center text-gray-800">
                    📱 {ikeepayFormattedPhone || ikeepayDetails.phone || formData.phone} ({ikeepayDetails.operator})
                  </p>
                  <p className="text-xs text-gray-600">
                    👉 <strong>Action requise :</strong> Consultez votre téléphone et tapez votre code secret Mobile Money pour valider la transaction.
                  </p>
                  {(ikeepayDetails.country || 'CM') === 'CM' && (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                      Si aucun popup n'apparaît automatiquement : composez{' '}
                      <strong>{ikeepayDetails.operator === 'MTN' ? '*126#' : '#150*50#'}</strong> sur votre téléphone.
                    </p>
                  )}
                  {ikeepayPaymentLink && (
                    <a
                      href={ikeepayPaymentLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 w-full py-2 bg-white border border-orange-300 text-orange-700 rounded-lg text-xs font-bold hover:bg-orange-100"
                    >
                      <ExternalLink size={14} /> Ouvrir la page de paiement Mobile Money
                    </a>
                  )}
                </div>

                <div className="flex items-center justify-center gap-2 text-xs text-gray-500 pt-2">
                  <Loader className="animate-spin text-orange-500" size={16} />
                  <span>En attente de votre confirmation...</span>
                </div>

                <div className="pt-2 flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={ikeepayCheckLoading}
                    onClick={checkIkeepayStatusManually}
                    className="w-full py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-medium text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
                  >
                    {ikeepayCheckLoading ? <Loader className="animate-spin" size={16} /> : <RefreshCw size={16} />}
                    J'ai validé sur mon téléphone
                  </button>
                  <button
                    type="button"
                    onClick={() => setIkeepayModalOpen(false)}
                    className="text-xs text-gray-400 hover:text-gray-600 underline"
                  >
                    Fermer la fenêtre
                  </button>
                </div>
              </>
            )}

            {ikeepayStatus === 'success' && (
              <div className="py-4 space-y-3">
                <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle size={36} />
                </div>
                <h3 className="text-xl font-bold text-gray-900">Paiement validé avec succès !</h3>
                <p className="text-sm text-gray-600">Votre commande est confirmée et payée.</p>
              </div>
            )}

            {ikeepayStatus === 'failed' && (
              <div className="py-2 space-y-3">
                <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto">
                  <AlertCircle size={36} />
                </div>
                <h3 className="text-xl font-bold text-gray-900">Échec du paiement</h3>
                <p className="text-sm text-gray-600">La transaction a été annulée ou refusée par l'opérateur.</p>
                <div className="flex gap-2 justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setIkeepayModalOpen(false)}
                    className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-lg text-sm font-medium"
                  >
                    Réessayer
                  </button>
                </div>
              </div>
            )}

            {ikeepayStatus === 'timeout' && (
              <div className="py-2 space-y-3">
                <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto">
                  <AlertCircle size={36} />
                </div>
                <h3 className="text-lg font-bold text-gray-900">Délai d'attente dépassé</h3>
                <p className="text-xs text-gray-600">
                  Si vous avez déjà validé le débit sur votre téléphone, votre commande sera automatiquement mise à jour dès notification de l'opérateur.
                </p>
                <div className="flex gap-2 justify-center pt-2">
                  <button
                    type="button"
                    onClick={checkIkeepayStatusManually}
                    className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-sm font-medium"
                  >
                    Vérifier à nouveau
                  </button>
                  <button
                    type="button"
                    onClick={() => setIkeepayModalOpen(false)}
                    className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            )}

          </div>
        </div>
      )}
    </div>
  );
};

export default Checkout;
