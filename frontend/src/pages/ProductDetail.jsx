import React, { useState, useContext, useEffect } from 'react';
import { useParams, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Star, Heart, ShoppingCart, Truck, Shield, RotateCcw, Minus, Plus,
  ChevronRight, Share2, MessageCircle, Facebook, Copy, Check, Loader,
  User, ExternalLink, ArrowLeft, Zap, Download, FileText, Play, Video,
  BookOpen, Calendar, Clock, MapPin, Tag, ChevronDown, ChevronUp, X, Plane, Globe, CreditCard
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../config/api';
import CartContext from '../context/CartContext';
import AuthContext from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useSettings } from '../context/SettingsContext';
import { FALLBACK_IMAGE_SVG, safeImage } from '../data/defaultData';
import ShopMapPicker from '../components/ShopMapPicker';
import RichChatWidget from '../components/RichChatWidget';

const ProductDetail = () => {
  const { id } = useParams();
  const { addToCart, buyNow } = useContext(CartContext);
  const { user } = useContext(AuthContext);
  const toast = useToast();
  const { formatPrice } = useSettings();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [selectedImage, setSelectedImage] = useState(0);
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [expandedModule, setExpandedModule] = useState(0);
  const [copied, setCopied] = useState(false);
  const [productCoupons, setProductCoupons] = useState([]);
  const [copiedCouponCode, setCopiedCouponCode] = useState('');

  // État pour les avis
  const [reviews, setReviews] = useState([]);
  const [countryBreakdown, setCountryBreakdown] = useState({});
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [averageRating, setAverageRating] = useState(0);
  const [totalReviews, setTotalReviews] = useState(0);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);
  const [canReview, setCanReview] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Contrefaçon suspectée');
  const [reportDesc, setReportDesc] = useState('');
  const [chatModalOpen, setChatModalOpen] = useState(false);

  const location = useLocation();
  const navigate = useNavigate();

  // Charger le produit depuis l'API
  useEffect(() => {
    const fetchProduct = async () => {
      try {
        setLoading(true);
        const { data } = await axios.get(`${API_URL}/api/products/${id}`);
        setProduct(data);
        setSelectedImage(0);
        setQuantity(1);
        if (data.variants && data.variants.length > 0 && data.variants[0].options?.length > 0) {
          setSelectedVariant({ name: data.variants[0].name, option: data.variants[0].options[0] });
        } else {
          setSelectedVariant(null);
        }
      } catch (err) {
        console.error('Erreur:', err);
        setError('Produit non trouvé');
      } finally {
        setLoading(false);
      }
    };
    fetchProduct();
  }, [id, location.key]);

  // Charger les avis du produit
  useEffect(() => {
    const fetchReviews = async () => {
      try {
        setReviewsLoading(true);
        const { data } = await axios.get(`${API_URL}/api/reviews/product/${id}`);
        setReviews(data.reviews || []);
        setCountryBreakdown(data.countryBreakdown || {});
        setAverageRating(data.averageRating || 0);
        setTotalReviews(data.totalReviews || 0);
      } catch (err) {
        console.error('Erreur chargement avis:', err);
      } finally {
        setReviewsLoading(false);
      }
    };
    if (id) fetchReviews();
  }, [id]);

  // Charger les codes promo actifs créés par le vendeur pour ce produit
  useEffect(() => {
    const fetchProductCoupons = async () => {
      try {
        const targetId = product?._id || id;
        if (!targetId) return;
        const { data } = await axios.get(`${API_URL}/api/coupons/product/${targetId}`);
        setProductCoupons(Array.isArray(data) ? data : []);
      } catch (err) {
        setProductCoupons([]);
      }
    };
    fetchProductCoupons();
  }, [id, product?._id]);

  // Mettre à jour dynamiquement les balises Open Graph côté client
  useEffect(() => {
    if (!product) return;
    document.title = `${product.name} | Marketivo`;
    const mainImg = product.images?.[0] || product.image || '';
    const ensureMeta = (attr, key, val) => {
      if (!val) return;
      let el = document.querySelector(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', val);
    };
    ensureMeta('property', 'og:title', product.name);
    ensureMeta('property', 'og:image', mainImg);
    ensureMeta('name', 'twitter:image', mainImg);
  }, [product]);

  // Vérifier si l'utilisateur a acheté ce produit (achat vérifié)
  useEffect(() => {
    const checkCanReview = async () => {
      if (!user || !id) {
        setCanReview(false);
        return;
      }
      try {
        const config = { headers: { Authorization: `Bearer ${user.token}` } };
        const { data } = await axios.get(`${API_URL}/api/orders/myorders`, config);
        const hasOrdered = data.some(order =>
          order.items?.some(item => (item.productId === id || item.product?._id === id || item.product?.id === id))
        );
        const hasReviewed = reviews.some(r => r.user?._id === user.id || r.user?.id === user.id || r.userId === user.id);
        setCanReview(hasOrdered && !hasReviewed);
      } catch (err) {
        setCanReview(false);
      }
    };
    checkCanReview();
  }, [user, id, reviews]);

  const submitReview = async (e) => {
    e.preventDefault();
    if (!user) {
      toast.error('Connectez-vous pour laisser un avis');
      navigate('/login');
      return;
    }
    try {
      setReviewLoading(true);
      const config = { headers: { Authorization: `Bearer ${user.token}` } };
      await axios.post(`${API_URL}/api/reviews`, {
        productId: id,
        rating: reviewRating,
        comment: reviewComment
      }, config);

      toast.success('Merci pour votre avis vérifié !');
      setShowReviewForm(false);
      setReviewComment('');
      // Recharger les avis
      const { data } = await axios.get(`${API_URL}/api/reviews/product/${id}`);
      setReviews(data.reviews || []);
      setAverageRating(data.averageRating || 0);
      setTotalReviews(data.totalReviews || 0);
      setCanReview(false);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Erreur lors de l\'envoi de l\'avis');
    } finally {
      setReviewLoading(false);
    }
  };

  const shareTargetId = product?.slug || product?._id || product?.id || id;
  const productUrl = shareTargetId
    ? `${window.location.origin}/share/product/${encodeURIComponent(shareTargetId)}`
    : window.location.href;

  const shareOnWhatsApp = () => {
    const text = `🛒 Découvrez ce produit sur Marketivo !\n\n*${product.name}*\n💰 Prix: ${formatPrice(product.price)}\n\n👉 ${productUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    setShowShareMenu(false);
  };

  const shareOnFacebook = () => {
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(productUrl)}`, '_blank');
    setShowShareMenu(false);
  };

  const copyLink = () => {
    navigator.clipboard.writeText(productUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAddToCart = () => {
    const itemToAdd = {
      ...product,
      selectedVariant: selectedVariant || null
    };
    addToCart(itemToAdd, quantity);
    toast.success(`${product.name} ajouté au panier !`);
  };

  const handlePayNow = () => {
    const itemToAdd = {
      ...product,
      selectedVariant: selectedVariant || null
    };
    if (buyNow) buyNow(itemToAdd, quantity);
    else addToCart(itemToAdd, quantity);
    navigate('/checkout');
  };

  const getVideoEmbedUrl = (url) => {
    if (!url) return null;
    if (url.includes('youtube.com/watch?v=')) {
      const videoId = url.split('v=')[1]?.split('&')[0];
      return `https://www.youtube.com/embed/${videoId}?autoplay=1`;
    }
    if (url.includes('youtu.be/')) {
      const videoId = url.split('youtu.be/')[1]?.split('?')[0];
      return `https://www.youtube.com/embed/${videoId}?autoplay=1`;
    }
    if (url.includes('vimeo.com/')) {
      const videoId = url.split('vimeo.com/')[1]?.split('?')[0];
      return `https://player.vimeo.com/video/${videoId}?autoplay=1`;
    }
    return url;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader className="animate-spin text-orange-500" size={40} />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="text-center bg-white p-8 rounded-2xl shadow-sm border max-w-md w-full">
          <h1 className="text-xl font-bold text-gray-800 mb-2">Produit introuvable</h1>
          <p className="text-gray-500 text-xs mb-4">Ce produit n'existe pas ou a été déplacé.</p>
          <Link to="/shop" className="inline-block bg-orange-500 text-white px-5 py-2.5 rounded-xl text-xs font-bold hover:bg-orange-600 transition-colors">
            Retourner au catalogue
          </Link>
        </div>
      </div>
    );
  }

  // Galerie jusqu'à 8 photos (Cahier des charges 4.3)
  const productImages = (product.images?.length > 0 ? product.images : [product.image]).filter(Boolean).map(img => safeImage(img));
  if (productImages.length === 0) productImages.push(FALLBACK_IMAGE_SVG);

  const isDigital = product.productType === 'DIGITAL';
  const digitalKind = product.digitalType || 'EBOOK';

  return (
    <div className="min-h-screen bg-gray-50 py-4 sm:py-6">
      <div className="container mx-auto px-3 sm:px-4">
        {/* Fil d'Ariane */}
        <div className="flex items-center gap-2 mb-4 text-xs text-gray-500 overflow-x-auto scrollbar-hide">
          <Link to="/" className="hover:text-orange-500 whitespace-nowrap">Accueil</Link>
          <ChevronRight size={13} className="flex-shrink-0" />
          <Link to="/shop" className="hover:text-orange-500 whitespace-nowrap">Boutique</Link>
          {product.category && (
            <>
              <ChevronRight size={13} className="flex-shrink-0" />
              <Link to={`/shop?category=${product.category?.slug || ''}`} className="hover:text-orange-500 whitespace-nowrap">
                {product.category?.name}
              </Link>
            </>
          )}
          <ChevronRight size={13} className="flex-shrink-0" />
          <span className="text-gray-900 font-semibold truncate max-w-[150px]">{product.name}</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-start">
          {/* 1. GALERIE D'IMAGES & VIDÉO */}
          <div className="bg-white rounded-3xl border border-gray-100 p-4 sm:p-6 shadow-sm space-y-4 sticky top-24">
            <div className="relative rounded-2xl overflow-hidden bg-gray-50 border flex items-center justify-center h-72 sm:h-96">
              <img
                src={productImages[selectedImage] || FALLBACK_IMAGE_SVG}
                alt={product.name}
                className="max-h-full max-w-full object-contain"
                loading="lazy"
                onError={(e) => { e.target.onerror = null; e.target.src = FALLBACK_IMAGE_SVG; }}
              />

              {/* Badges Type & Remise */}
              <div className="absolute top-3 left-3 flex flex-col gap-1.5">
                {isDigital ? (
                  <span className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-[10px] font-bold px-2.5 py-1 rounded-full shadow flex items-center gap-1">
                    <Zap size={11} /> ⚡ Produit Digital
                  </span>
                ) : (
                  <span className="bg-blue-600 text-white text-[10px] font-bold px-2.5 py-1 rounded-full shadow flex items-center gap-1">
                    📦 Produit Physique
                  </span>
                )}
                {product.oldPrice && product.oldPrice > product.price && (
                  <span className="bg-orange-500 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow">
                    -{Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)}%
                  </span>
                )}
              </div>

              {/* Bouton Vidéo si disponible */}
              {product.videoUrl && (
                <button
                  type="button"
                  onClick={() => setShowVideoModal(true)}
                  className="absolute bottom-3 right-3 bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-3 py-1.5 rounded-xl shadow-lg flex items-center gap-1.5 transition-transform hover:scale-105"
                >
                  <Play size={13} className="fill-white" /> Vidéo démo
                </button>
              )}
            </div>

            {/* Miniatures (toutes les photos du produit) */}
            {productImages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                {productImages.map((img, index) => (
                  <button
                    key={index}
                    onClick={() => setSelectedImage(index)}
                    className={`w-14 h-14 sm:w-16 sm:h-16 rounded-xl border-2 overflow-hidden flex-shrink-0 transition-all ${
                      selectedImage === index ? 'border-orange-500 ring-2 ring-orange-200' : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <img src={img} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2. DÉTAILS DU PRODUIT */}
          <div className="space-y-5">
            <div className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-7 shadow-sm space-y-4">
              {/* Vendeur / Boutique */}
              {product.vendor && (
                <div className="flex items-center justify-between p-3 rounded-2xl bg-gray-50 border border-gray-100">
                  <Link to={`/shop/${product.vendor.slug}`} className="flex items-center gap-2.5 hover:opacity-80">
                    <div className="w-9 h-9 rounded-xl bg-orange-100 flex items-center justify-center font-bold text-orange-600 text-xs overflow-hidden">
                      {product.vendor.logo ? <img src={product.vendor.logo} alt="" className="w-full h-full object-cover" /> : '🏪'}
                    </div>
                    <div>
                      <p className="font-bold text-xs text-gray-900">{product.vendor.shopName}</p>
                      <p className="text-[11px] text-gray-500">{product.vendor.city || 'Cameroun'} • Vendeur vérifié</p>
                    </div>
                  </Link>
                  <div className="flex items-center gap-1.5">
                    {product.vendor.whatsapp && (
                      <a
                        href={`https://wa.me/${product.vendor.whatsapp.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Bonjour, je souhaite des infos sur ${product.name} sur Marketivo`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-xl transition-colors"
                        title="Contacter sur WhatsApp"
                      >
                        <MessageCircle size={15} />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (!user?.token) {
                          toast.info('Connectez-vous pour discuter avec le vendeur');
                          navigate(`/login?redirect=/product/${encodeURIComponent(product.slug || product._id || id)}`);
                          return;
                        }
                        setChatModalOpen(true);
                      }}
                      className="text-xs bg-orange-50 text-orange-700 hover:bg-orange-100 font-bold px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1"
                    >
                      <MessageCircle size={13} /> Chat
                    </button>
                  </div>
                </div>
              )}

              {/* Titre & Évaluation */}
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900 leading-snug">{product.name}</h1>
                <div className="flex items-center gap-3 mt-2 text-xs text-gray-500">
                  <div className="flex items-center gap-1 text-amber-500">
                    <Star size={14} className="fill-amber-500" />
                    <span className="font-bold text-gray-900">{averageRating.toFixed(1)}</span>
                  </div>
                  <span>•</span>
                  <span>{totalReviews} avis client(s) vérifié(s)</span>
                  {product.sku && (
                    <>
                      <span>•</span>
                      <span className="font-mono text-gray-400">SKU: {product.sku}</span>
                    </>
                  )}
                </div>
              </div>

              {/* Prix */}
              <div className="p-4 rounded-2xl bg-orange-50/60 border border-orange-100 flex items-baseline gap-3">
                <span className="text-2xl sm:text-3xl font-extrabold text-orange-600">
                  {formatPrice(product.price)}
                </span>
                {product.oldPrice && (
                  <span className="text-sm sm:text-base text-gray-400 line-through">
                    {formatPrice(product.oldPrice)}
                  </span>
                )}
              </div>

              {/* Codes promo vendeur disponibles pour ce produit */}
              {productCoupons.length > 0 && (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-900">
                    <Tag size={15} className="text-emerald-600" />
                    <span>Code(s) promo disponible(s) pour ce produit</span>
                  </div>
                  <div className="space-y-2">
                    {productCoupons.map((c) => {
                      const remaining = c.usageLimit ? Math.max(0, c.usageLimit - (c.usageCount || 0)) : null;
                      return (
                        <div key={c._id || c.code} className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-emerald-200">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-extrabold text-sm text-emerald-800 tracking-wider bg-emerald-100 px-2 py-0.5 rounded">
                                {c.code}
                              </span>
                              <span className="text-xs font-bold text-orange-600">
                                {c.discountType === 'PERCENTAGE' ? `-${c.discountValue}%` : `-${formatPrice(c.discountValue)}`}
                              </span>
                            </div>
                            <p className="text-[11px] text-gray-500 mt-0.5">
                              {remaining !== null
                                ? `${remaining} utilisation(s) restante(s) sur ${c.usageLimit}`
                                : 'Offre promotionnelle active'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(c.code);
                              setCopiedCouponCode(c.code);
                              toast.success(`Code ${c.code} copié ! Collez-le dans votre panier/paiement.`);
                              setTimeout(() => setCopiedCouponCode(''), 2500);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition-colors"
                          >
                            {copiedCouponCode === c.code ? <Check size={13} /> : <Copy size={13} />}
                            {copiedCouponCode === c.code ? 'Copié !' : 'Copier'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* BANNIÈRE CHARIOW : TYPE DIGITAL & LIVRAISON */}
              {isDigital && (
                <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-50 via-indigo-50 to-blue-50 border border-purple-200 text-xs text-purple-950 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-purple-900">
                    <Zap size={16} className="text-purple-600" />
                    <span>LIVRAISON AUTOMATIQUE ET IMMÉDIATE (Modèle Chariow)</span>
                  </div>
                  <p className="text-[11px] text-purple-800 leading-relaxed">
                    {digitalKind === 'COURSE' && '🎓 Formation en ligne complète : Accès immédiat aux modules et leçons vidéo/texte/PDF dans votre espace.'}
                    {digitalKind === 'COACHING' && '📅 Service de Coaching / Consultation : Choisissez votre créneau et recevez le lien d\'accès visio (Google Meet/Zoom).'}
                    {digitalKind === 'EXTERNAL' && '🔑 Produit Externe : Accès débloqué par lien sécurisé ou clé de licence aussitôt le paiement validé.'}
                    {(digitalKind === 'EBOOK' || digitalKind === 'TEMPLATE' || digitalKind === 'FILE' || digitalKind === 'SOFTWARE') && '⚡ Téléchargement instantané : Fichier accessible immédiatement 24h/24 après confirmation du paiement.'}
                  </p>
                  {product.digitalFileName && (
                    <div className="inline-flex items-center gap-1.5 bg-white/90 text-purple-800 font-semibold px-2.5 py-1 rounded-lg border border-purple-200 text-[11px]">
                      <Download size={12} /> Fichier inclus : {product.digitalFileName}
                    </div>
                  )}
                </div>
              )}

              {/* BANNIÈRE PRODUIT PHYSIQUE / INTERNATIONAL (Parcours International Étape 1) */}
              {!isDigital && (
                <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 text-xs text-blue-950 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-blue-900">
                      <Plane size={16} className="text-blue-600" />
                      <span>
                        {(product.originCountry && product.originCountry !== 'Cameroun') || product.requiresForwarder
                          ? `ARTICLE INTERNATIONAL (Origine : ${product.originCountry || product.vendor?.country || 'Étranger'})`
                          : `EXPÉDITION DEPUIS : ${product.originCountry || product.vendor?.country || 'Cameroun'}`}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-200 text-blue-900">
                      {product.customsDeclarationMode === 'DDP' ? 'Douane incluse (DDP)' : 'Livraison locale & internationale'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] bg-white/80 rounded-xl p-2.5 border border-blue-100">
                    <div>
                      <span className="text-gray-500">Pays d'origine :</span>{' '}
                      <strong className="text-gray-900">{product.originCountry || product.vendor?.country || 'Cameroun'}</strong>
                    </div>
                    <div>
                      <span className="text-gray-500">Délai de préparation :</span>{' '}
                      <strong className="text-gray-900">{product.preparationDays || '1 à 3 jours ouvrés'}</strong>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-gray-500">Conditions &amp; frais de livraison :</span>{' '}
                      <strong className="text-blue-900">
                        {((product.originCountry && product.originCountry !== 'Cameroun') || product.requiresForwarder)
                          ? 'Fret Aérien (7-12 j) • Fret Maritime (35-50 j) • Transitaires vérifiés'
                          : `Livraison locale 24h-48h • Frais estimés : ${formatPrice(product.vendor?.physicalDeliveryConfig?.modes?.STANDARD?.price ?? 2000)} • Retrait boutique possible`}
                      </strong>
                    </div>
                    {!product.requiresForwarder && (!product.originCountry || product.originCountry === 'Cameroun') && (
                      <div className="sm:col-span-2 flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 text-emerald-800 font-bold">
                        <span>💵 Paiement à la livraison (COD) accepté :</span>
                        <span className="font-normal">Payez en espèces ou Mobile Money uniquement après vérification du colis.</span>
                      </div>
                    )}
                    <div className="sm:col-span-2">
                      <span className="text-gray-500">Retours &amp; Remboursement :</span>{' '}
                      <span className="text-gray-800">{product.returnPolicy || 'Protection acheteur : retour ou remboursement garanti si non reçu ou non conforme.'}</span>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-gray-500">Restrictions d'importation :</span>{' '}
                      <span className="text-amber-900">{product.importRestrictions || 'Soumis au contrôle douanier du pays de destination (articles illicites/dangereux interdits).'}</span>
                    </div>
                  </div>

                  {((product.originCountry && product.originCountry !== 'Cameroun') || product.requiresForwarder) && (
                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-[11px] text-blue-700">
                        Séquestre sécurisé + inspection photo à l'entrepôt incluse
                      </span>
                      <Link
                        to="/forwarders"
                        className="text-[11px] font-bold text-blue-700 hover:text-blue-900 underline"
                      >
                        Voir les transitaires →
                      </Link>
                    </div>
                  )}
                </div>
              )}

              {/* VARIANTES DU PRODUIT PHYSIQUE (Tailles, Couleurs - Cahier des charges 4.3) */}
              {!isDigital && product.variants && product.variants.length > 0 && (
                <div className="space-y-3 pt-2">
                  {product.variants.map((v, vIdx) => (
                    <div key={vIdx} className="space-y-1.5">
                      <label className="text-xs font-bold text-gray-700 block">
                        Choisir {v.name} :
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {v.options?.map((opt, oIdx) => {
                          const isSelected = selectedVariant?.name === v.name && selectedVariant?.option === opt;
                          return (
                            <button
                              key={oIdx}
                              type="button"
                              onClick={() => setSelectedVariant({ name: v.name, option: opt })}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                                isSelected
                                  ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* QUANTITÉ (Produits Physiques) */}
              {!isDigital && (
                <div className="flex items-center gap-4 pt-1">
                  <span className="text-xs font-bold text-gray-700">Quantité :</span>
                  <div className="flex items-center border border-gray-200 rounded-xl bg-gray-50 overflow-hidden">
                    <button
                      onClick={() => setQuantity(Math.max(1, quantity - 1))}
                      className="px-3 py-1.5 hover:bg-gray-200 text-gray-700 font-bold"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="px-4 py-1 text-xs font-bold text-gray-900 bg-white">{quantity}</span>
                    <button
                      onClick={() => setQuantity(quantity + 1)}
                      className="px-3 py-1.5 hover:bg-gray-200 text-gray-700 font-bold"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <span className="text-xs text-emerald-600 font-semibold">
                    ✓ {product.stock > 0 ? `${product.stock} en stock` : 'Disponible'}
                  </span>
                </div>
              )}

              {/* BOUTONS D'ACHAT & ACTIONS */}
              <div className="flex flex-wrap items-center gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={handleAddToCart}
                  className={`flex-1 min-w-[165px] py-3.5 px-5 rounded-2xl font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg transition-transform hover:scale-[1.01] active:scale-[0.99] text-white ${
                    isDigital
                      ? 'bg-gradient-to-r from-purple-600 to-indigo-600 shadow-purple-200 hover:from-purple-700 hover:to-indigo-700'
                      : 'bg-orange-500 hover:bg-orange-600 shadow-orange-200'
                  }`}
                >
                  {isDigital ? (
                    <>
                      <Download size={18} /> Ajouter au panier
                    </>
                  ) : (
                    <>
                      <ShoppingCart size={18} /> Ajouter au panier
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handlePayNow}
                  className="flex-1 min-w-[165px] py-3.5 px-5 rounded-2xl font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg transition-transform hover:scale-[1.01] active:scale-[0.99] text-white bg-emerald-600 hover:bg-emerald-700 shadow-emerald-200"
                >
                  <CreditCard size={18} /> Payer maintenant
                </button>

                <button
                  type="button"
                  onClick={() => setShowShareMenu(!showShareMenu)}
                  className="p-3.5 border border-gray-200 text-gray-700 hover:bg-gray-50 rounded-2xl transition-colors relative"
                  title="Partager ce produit"
                >
                  <Share2 size={18} />
                </button>
              </div>

              {/* Menu Partage */}
              {showShareMenu && (
                <div className="bg-gray-50 border rounded-2xl p-3 flex items-center justify-around gap-2 text-xs">
                  <button onClick={shareOnWhatsApp} className="flex items-center gap-1.5 text-emerald-700 font-bold hover:underline">
                    <MessageCircle size={14} /> WhatsApp
                  </button>
                  <button onClick={shareOnFacebook} className="flex items-center gap-1.5 text-blue-700 font-bold hover:underline">
                    <Facebook size={14} /> Facebook
                  </button>
                  <button onClick={copyLink} className="flex items-center gap-1.5 text-gray-700 font-bold hover:underline">
                    {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />} {copied ? 'Copié' : 'Copier lien'}
                  </button>
                </div>
              )}
            </div>

            {/* SPÉCIFIQUE FORMATION : MODULES & LEÇONS (Cahier des charges 4.3) */}
            {digitalKind === 'COURSE' && product.courseModules && product.courseModules.length > 0 && (
              <div className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <h3 className="font-extrabold text-sm text-gray-900 flex items-center gap-2">
                    <BookOpen size={18} className="text-purple-600" />
                    Programme de la formation ({product.courseModules.length} module(s))
                  </h3>
                  <span className="text-[11px] text-purple-700 font-semibold bg-purple-50 px-2 py-0.5 rounded-full">
                    Accès illimité
                  </span>
                </div>

                <div className="space-y-2.5">
                  {product.courseModules.map((module, mIdx) => (
                    <div key={mIdx} className="border border-gray-200 rounded-2xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setExpandedModule(expandedModule === mIdx ? -1 : mIdx)}
                        className="w-full flex items-center justify-between p-3.5 bg-gray-50 hover:bg-gray-100 transition-colors text-left font-bold text-xs text-gray-900"
                      >
                        <span>Module {mIdx + 1} : {module.title}</span>
                        {expandedModule === mIdx ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>

                      {expandedModule === mIdx && (
                        <div className="p-3 bg-white divide-y divide-gray-100 text-xs">
                          {module.description && <p className="text-[11px] text-gray-500 pb-2">{module.description}</p>}
                          {module.lessons?.map((lesson, lIdx) => (
                            <div key={lIdx} className="py-2 flex items-center justify-between">
                              <span className="flex items-center gap-2 font-medium text-gray-800">
                                {lesson.type === 'VIDEO' ? <Video size={13} className="text-purple-600" /> : <FileText size={13} className="text-blue-600" />}
                                {lesson.title}
                              </span>
                              {lesson.duration && <span className="text-[11px] text-gray-400">{lesson.duration}</span>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SPÉCIFIQUE SERVICE / COACHING (Cahier des charges 4.3) */}
            {digitalKind === 'COACHING' && product.coachingDetails && (
              <div className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 shadow-sm space-y-3">
                <h3 className="font-extrabold text-sm text-gray-900 flex items-center gap-2">
                  <Calendar size={18} className="text-purple-600" />
                  Modalités de la séance
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-purple-50 text-purple-900">
                    <span className="text-gray-500 block text-[10px]">Durée estimée</span>
                    <strong className="text-sm">{product.coachingDetails.durationMinutes || 60} minutes</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-indigo-50 text-indigo-900">
                    <span className="text-gray-500 block text-[10px]">Plateforme visio</span>
                    <strong className="text-sm">{product.coachingDetails.meetingPlatform || 'Google Meet'}</strong>
                  </div>
                </div>
                {product.coachingDetails.availabilitySchedule?.length > 0 && (
                  <div className="pt-2 text-xs">
                    <p className="font-bold text-gray-700 mb-1">Jours et créneaux habituels :</p>
                    <div className="flex flex-wrap gap-1.5">
                      {product.coachingDetails.availabilitySchedule.map((s, idx) => (
                        <span key={idx} className="bg-gray-100 text-gray-700 px-2 py-0.5 rounded-lg text-[11px]">
                          {s.dayOfWeek}: {s.startTime} - {s.endTime}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Spécifications physiques (Poids, dimensions, SKU, Poids volumétrique) */}
            {!isDigital && (product.weight > 0 || product.dimensions?.length > 0 || product.sku || product.originCountry) && (
              <div className="bg-white rounded-3xl border border-gray-100 p-5 shadow-sm text-xs space-y-2">
                <h4 className="font-bold text-gray-900 text-xs uppercase tracking-wider">Caractéristiques techniques & Logistique</h4>
                <div className="grid grid-cols-2 gap-2 text-gray-600">
                  {product.sku && <div><span className="text-gray-400">SKU :</span> {product.sku}</div>}
                  {product.weight > 0 && <div><span className="text-gray-400">Poids réel :</span> {product.weight} kg</div>}
                  {product.volumetricWeight > 0 && <div><span className="text-gray-400">Poids volumétrique :</span> {product.volumetricWeight} kg</div>}
                  {product.originCountry && <div><span className="text-gray-400">Origine expédition :</span> {product.originCountry}</div>}
                  {product.dimensions?.length > 0 && (
                    <div className="col-span-2">
                      <span className="text-gray-400">Dimensions :</span> {product.dimensions.length} x {product.dimensions.width} x {product.dimensions.height} cm
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Description complète */}
        <div className="mt-8 bg-white rounded-3xl border border-gray-100 p-6 sm:p-8 shadow-sm">
          <h2 className="text-base sm:text-lg font-bold text-gray-900 mb-4">Description complète</h2>
          <div className="prose max-w-none text-gray-700 text-xs sm:text-sm whitespace-pre-line leading-relaxed">
            {product.description}
          </div>
        </div>

        {/* LOCALISATION BOUTIQUE SUR CARTE (uniquement si renseignée par le vendeur) */}
        {product.shopLocation?.enabled && product.shopLocation?.lat != null && (
          <div className="mt-8">
            <ShopMapPicker value={product.shopLocation} readOnly />
          </div>
        )}

        {/* Section Avis Clients */}
        <div className="mt-8 bg-white rounded-3xl border border-gray-100 p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Avis des acheteurs vérifiés</h2>
              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-gray-500">
                <div className="flex text-amber-500">
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} size={15} className={i < Math.floor(averageRating) ? 'fill-amber-500' : 'text-gray-200'} />
                  ))}
                </div>
                <span className="font-bold text-gray-900">{averageRating.toFixed(1)} / 5</span>
                <span>({totalReviews} avis vérifiés)</span>
                {Object.entries(countryBreakdown).map(([cName, cStat]) => (
                  <span key={cName} className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full text-[11px] font-semibold">
                    {cName}: ★ {cStat.avgRating} ({cStat.count})
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canReview && !showReviewForm && (
                <button
                  type="button"
                  onClick={() => setShowReviewForm(true)}
                  className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 rounded-xl text-xs font-bold transition-colors shadow flex items-center gap-1.5"
                >
                  <Star size={14} /> Laisser un avis vérifié
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!user?.token) {
                    toast.error('Connectez-vous pour signaler un produit suspect');
                    return;
                  }
                  setReportModalOpen(true);
                }}
                className="border border-red-200 text-red-600 hover:bg-red-50 px-3 py-2 rounded-xl text-xs font-semibold transition-colors"
              >
                ⚑ Signaler contrefaçon / fraude
              </button>
            </div>
          </div>

          {reportModalOpen && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await axios.post(`${API_URL}/api/disputes/fraud-report`, {
                    productId: product._id || product.id,
                    reportType: 'COUNTERFEIT',
                    reason: reportReason,
                    description: reportDesc
                  }, { headers: { Authorization: `Bearer ${user.token}` } });
                  toast.success('Signalement envoyé à l\'équipe anti-fraude.');
                  setReportModalOpen(false);
                  setReportDesc('');
                } catch (err) {
                  toast.error(err.response?.data?.message || 'Erreur signalement');
                }
              }}
              className="p-4 bg-red-50 rounded-2xl border border-red-200 space-y-3 text-xs"
            >
              <p className="font-bold text-red-900">Signaler ce produit à la modération anti-fraude</p>
              <input
                type="text"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg bg-white"
                required
              />
              <textarea
                rows={2}
                value={reportDesc}
                onChange={(e) => setReportDesc(e.target.value)}
                placeholder="Décrivez le problème (contrefaçon, produit interdit, arnaque...)"
                className="w-full px-3 py-2 border rounded-lg bg-white"
                required
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReportModalOpen(false)} className="px-3 py-1.5 border rounded-lg bg-white">Annuler</button>
                <button type="submit" className="px-4 py-1.5 bg-red-600 text-white rounded-lg font-bold">Envoyer signalement</button>
              </div>
            </form>
          )}

          {/* Formulaire avis */}
          {showReviewForm && (
            <form onSubmit={submitReview} className="p-4 bg-orange-50/60 rounded-2xl border border-orange-100 space-y-4">
              <h3 className="font-bold text-xs text-gray-900">Partagez votre expérience d'achat</h3>
              <div>
                <label className="block text-xs text-gray-600 mb-1">Votre note sur 5 étoiles</label>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className="p-1 hover:scale-110 transition-transform"
                    >
                      <Star size={24} className={star <= reviewRating ? 'text-amber-500 fill-amber-500' : 'text-gray-300'} />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1">Votre commentaire</label>
                <textarea
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Ce que vous avez pensé de ce produit..."
                  className="w-full text-xs p-3 border rounded-xl bg-white focus:ring-2 focus:ring-orange-500"
                  rows={3}
                  required
                />
              </div>
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowReviewForm(false)}
                  className="px-4 py-2 border rounded-xl text-xs font-bold text-gray-700 bg-white"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={reviewLoading}
                  className="px-4 py-2 bg-orange-500 text-white rounded-xl text-xs font-bold hover:bg-orange-600 disabled:opacity-50"
                >
                  {reviewLoading ? 'Envoi...' : 'Publier mon avis'}
                </button>
              </div>
            </form>
          )}

          {/* Liste avis */}
          {reviews.length === 0 ? (
            <p className="text-xs text-gray-400 italic">Aucun avis client pour le moment.</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {reviews.map((rev, idx) => (
                <div key={idx} className="py-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900">{rev.user?.fullName || 'Acheteur vérifié'}</span>
                    <span className="text-[11px] text-gray-400">{new Date(rev.createdAt).toLocaleDateString('fr-FR')}</span>
                  </div>
                  <div className="flex text-amber-500">
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} size={12} className={i < rev.rating ? 'fill-amber-500' : 'text-gray-200'} />
                    ))}
                  </div>
                  <p className="text-gray-700 leading-relaxed">{rev.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* MODAL VIDÉO DE DÉMONSTRATION */}
      {showVideoModal && product.videoUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setShowVideoModal(false)} />
          <div className="relative bg-black rounded-3xl overflow-hidden w-full max-w-3xl aspect-video shadow-2xl z-10">
            <button
              onClick={() => setShowVideoModal(false)}
              className="absolute top-4 right-4 z-20 bg-black/50 text-white p-2 rounded-full hover:bg-black"
            >
              <X size={20} />
            </button>
            <iframe
              src={getVideoEmbedUrl(product.videoUrl)}
              title="Vidéo du produit"
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        </div>
      )}
      {/* MODAL CHAT RICHE DIRECT VENDEUR (Texte, Vocaux, Émojis, Appels Audio/Vidéo) */}
      <RichChatWidget
        isOpen={chatModalOpen}
        onClose={() => setChatModalOpen(false)}
        recipientId={product?.vendor?.userId || product?.vendor?.user?._id || product?.vendor?.user || product?.vendor?._id || product?.vendor?.id}
        recipientName={product?.vendor?.shopName || 'Vendeur'}
        recipientSubtitle={product?.vendor?.country || 'Vendeur vérifié'}
        productId={product?._id || product?.id}
        productName={product?.name || ''}
      />
    </div>
  );
};

export default ProductDetail;
