import React, { useState, useEffect, useRef, useContext } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  CreditCard, Smartphone, CheckCircle, ShieldCheck, Loader, ArrowRight,
  ExternalLink, RefreshCw, AlertCircle, Check, Store, Crown
} from 'lucide-react';
import axios from 'axios';
import API_URL from '../config/api';
import { DEFAULT_PLANS } from '../data/defaultData';
import { useToast } from '../context/ToastContext';
import AuthContext from '../context/AuthContext';

const COUNTRIES = [
  { code: 'CM', name: 'Cameroun', dial: '237' },
  { code: 'CI', name: "Côte d'Ivoire", dial: '225' },
  { code: 'SN', name: 'Sénégal', dial: '221' },
  { code: 'BF', name: 'Burkina Faso', dial: '226' },
  { code: 'BJ', name: 'Bénin', dial: '229' },
  { code: 'TG', name: 'Togo', dial: '228' },
  { code: 'GA', name: 'Gabon', dial: '241' },
  { code: 'CG', name: 'Congo', dial: '242' },
  { code: 'CD', name: 'RD Congo', dial: '243' }
];

const OPERATORS = [
  { code: 'ORANGE', label: 'Orange Money' },
  { code: 'MTN', label: 'MTN Mobile Money' },
  { code: 'WAVE', label: 'Wave' },
  { code: 'MOOV', label: 'Moov Money' },
  { code: 'MOBICASH', label: 'Mobicash' },
  { code: 'AIRTEL', label: 'Airtel Money' },
  { code: 'VODACOM', label: 'M-Pesa / Vodacom' }
];

const PlanCheckout = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useContext(AuthContext);

  const [payChannel, setPayChannel] = useState('ikeepay'); // 'ikeepay' | 'ikeecard'
  const [myCards, setMyCards] = useState([]);
  const [selectedCardId, setSelectedCardId] = useState('');
  const [ikeecardUsdRate, setIkeecardUsdRate] = useState(618);

  useEffect(() => {
    if (!user?.token) return;
    axios.get(`${API_URL}/api/ikeecard/my-cards`, { headers: { Authorization: `Bearer ${user.token}` } })
      .then(({ data }) => {
        const list = (data?.cards || []).filter((c) => c.status !== 'frozen' && c.status !== 'failed');
        setMyCards(list);
        if (data?.config?.usdToXafRate) setIkeecardUsdRate(Number(data.config.usdToXafRate));
        if (list.length > 0) setSelectedCardId(list[0]._id);
      })
      .catch(() => {});
  }, [user?.token]);

  const planId = searchParams.get('planId');
  const duration = searchParams.get('duration') === 'quarterly' ? 'quarterly' : 'monthly';
  const roleParam = (searchParams.get('role') || 'VENDOR').toUpperCase();
  const refFromUrl = searchParams.get('ref');

  const getPostPayRoute = (resolvedPlan, paymentReference = '') => {
    const pId = resolvedPlan?._id || resolvedPlan?.id || planId;
    const pName = resolvedPlan?.name || 'Plan';
    const effRole = (resolvedPlan?.targetRole || roleParam || 'VENDOR').toUpperCase();
    const qs = `planId=${pId}&planName=${encodeURIComponent(pName)}&duration=${duration}${paymentReference ? `&paymentRef=${encodeURIComponent(paymentReference)}` : ''}`;
    if (effRole === 'FORWARDER') return `/forwarder/register?${qs}`;
    if (effRole === 'DELIVERY_AGENT') return `/delivery/register?${qs}`;
    return `/vendor/register?${qs}`;
  };

  const [plan, setPlan] = useState(null);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [gatewayEnabled, setGatewayEnabled] = useState(true);

  const [form, setForm] = useState({
    operator: 'ORANGE',
    country: 'CM',
    phoneNumber: '',
    customerEmail: '',
    otp: ''
  });

  const [initiating, setInitiating] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [paymentState, setPaymentState] = useState(null); // { external_reference, payment_link, status, isPaid }
  const [error, setError] = useState('');
  const pollRef = useRef(null);

  useEffect(() => {
    const loadPlanAndMethods = async () => {
      try {
        const [plansRes, methodsRes] = await Promise.allSettled([
          axios.get(`${API_URL}/api/subscriptions/plans`),
          axios.get(`${API_URL}/api/payments/methods`)
        ]);

        let list = DEFAULT_PLANS;
        if (plansRes.status === 'fulfilled' && Array.isArray(plansRes.value?.data) && plansRes.value.data.length > 0) {
          list = plansRes.value.data;
        }
        const found = list.find(p => (p._id || p.id) === planId);
        setPlan(found || null);

        if (methodsRes.status === 'fulfilled' && methodsRes.value?.data) {
          const methodsData = methodsRes.value.data;
          if (Array.isArray(methodsData)) {
            setGatewayEnabled(methodsData.some(m => m.id === 'ikeepay'));
          } else {
            setGatewayEnabled(methodsData.ikeepay !== false);
          }
        }

        // Si plan gratuit, passer directement à l'inscription
        if (found && (found.isFree || Number(found.price) <= 0)) {
          navigate(getPostPayRoute(found), { replace: true });
          return;
        }
      } finally {
        setLoadingPlan(false);
      }
    };
    loadPlanAndMethods();

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [planId, duration, navigate]);

  // Reprise d'une référence en attente si retour sur la page
  useEffect(() => {
    const refToCheck = refFromUrl || (() => {
      try {
        const saved = JSON.parse(localStorage.getItem('pending_plan_payment') || 'null');
        if (saved && saved.planId === planId && saved.duration === duration) return saved.reference;
      } catch (e) {}
      return null;
    })();

    if (refToCheck && plan) {
      checkPaymentStatus(refToCheck, true);
    }
  }, [refFromUrl, plan]);

  const finalAmount = plan
    ? (duration === 'quarterly' && !plan.isFree ? Math.round(plan.price * 3 * 0.9) : Number(plan.price || 0))
    : 0;

  const formatPrice = (p) => new Intl.NumberFormat('fr-CM').format(p || 0);

  const checkPaymentStatus = async (reference, silent = false) => {
    if (!reference) return;
    try {
      if (!silent) setVerifying(true);
      const { data } = await axios.get(`${API_URL}/api/subscriptions/plan-payment/verify/${encodeURIComponent(reference)}`);
      setPaymentState(prev => ({
        ...(prev || {}),
        external_reference: data.externalReference || reference,
        status: data.status,
        isPaid: data.isPaid
      }));

      if (data.isPaid) {
        if (pollRef.current) clearInterval(pollRef.current);
        try { localStorage.removeItem('pending_plan_payment'); } catch (e) {}
        toast.success('Paiement confirmé ! Vous pouvez maintenant finaliser votre inscription et fournir vos documents KYC.');
        const destRoute = getPostPayRoute(plan || data.plan, data.externalReference || reference);
        setTimeout(() => {
          navigate(destRoute);
        }, 1200);
      } else if (data.status === 'FAILED') {
        if (pollRef.current) clearInterval(pollRef.current);
        setError('Le paiement a échoué ou a été annulé. Veuillez réessayer.');
      } else if (!silent) {
        toast.info('Paiement encore en attente de confirmation sur votre téléphone.');
      }
    } catch (err) {
      if (!silent) {
        toast.error(err.response?.data?.message || 'Erreur lors de la vérification du paiement');
      }
    } finally {
      if (!silent) setVerifying(false);
    }
  };

  const handlePayPlanWithIkeecard = async () => {
    if (!plan) return;
    setError('');
    if (!user?.token) {
      setError('Veuillez vous connecter pour payer avec votre carte virtuelle iKeeCard.');
      return;
    }
    if (!selectedCardId) {
      setError('Veuillez sélectionner une carte virtuelle active.');
      return;
    }
    try {
      setInitiating(true);
      const { data } = await axios.post(`${API_URL}/api/ikeecard/pay-plan`, {
        planId: plan._id || plan.id,
        duration,
        cardId: selectedCardId,
        customerEmail: form.customerEmail.trim() || user.email
      }, { headers: { Authorization: `Bearer ${user.token}` } });
      setPaymentState({
        external_reference: data.external_reference,
        status: 'PAID',
        isPaid: true
      });
      toast.success(data.message || 'Abonnement payé par Carte Virtuelle iKeeCard !');
      setTimeout(() => {
        navigate(getPostPayRoute(plan, data.external_reference));
      }, 1000);
    } catch (err) {
      setError(err.response?.data?.message || 'Erreur paiement carte virtuelle');
    } finally {
      setInitiating(false);
    }
  };

  const handlePaySubmit = async (e) => {
    e.preventDefault();
    if (!plan) return;
    setError('');

    if (!form.phoneNumber.trim()) {
      setError('Veuillez saisir votre numéro Mobile Money');
      return;
    }

    if (form.country === 'BF' && finalAmount % 100 !== 0) {
      setError('Pour le Burkina Faso (BF), le montant doit être un multiple de 100.');
      return;
    }

    try {
      setInitiating(true);
      const { data } = await axios.post(`${API_URL}/api/subscriptions/plan-payment/initiate`, {
        planId: plan._id || plan.id,
        duration,
        paymentMethod: 'ikeepay',
        operator: form.operator,
        country: form.country,
        phoneNumber: form.phoneNumber.trim(),
        customerEmail: form.customerEmail.trim() || 'vendeur@marketivo.com',
        otp: form.otp.trim() || undefined
      });

      if (data.free || data.isPaid === true) {
        toast.success('Paiement validé ! Poursuivez avec votre inscription.');
        navigate(getPostPayRoute(plan, data.external_reference || ''));
        return;
      }

      setPaymentState({
        external_reference: data.external_reference,
        provider_reference: data.provider_reference,
        payment_link: data.payment_link,
        formattedPhone: data.formattedPhone || form.phoneNumber.trim(),
        status: data.status || 'PENDING',
        isPaid: false
      });

      try {
        localStorage.setItem('pending_plan_payment', JSON.stringify({
          planId: plan._id || plan.id,
          duration,
          reference: data.external_reference
        }));
      } catch (e) {}

      toast.success('Demande envoyée ! Confirmez le paiement sur votre téléphone.');

      if (data.payment_link) {
        window.open(data.payment_link, '_blank', 'noopener,noreferrer');
      }

      if (pollRef.current) clearInterval(pollRef.current);
      let attempts = 0;
      pollRef.current = setInterval(() => {
        attempts += 1;
        checkPaymentStatus(data.external_reference, true);
        if (attempts >= 30) clearInterval(pollRef.current);
      }, 4000);
    } catch (err) {
      setError(err.response?.data?.message || 'Impossible d\'initier le paiement. Vérifiez vos informations.');
    } finally {
      setInitiating(false);
    }
  };

  if (loadingPlan) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader className="w-8 h-8 animate-spin text-orange-500" />
      </div>
    );
  }

  if (!plan) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12 text-center">
        <AlertCircle className="w-12 h-12 text-amber-500 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-gray-800 mb-2">Plan introuvable</h2>
        <p className="text-sm text-gray-500 mb-5">Veuillez d'abord sélectionner un plan vendeur depuis nos tarifs.</p>
        <Link to="/pricing" className="inline-flex items-center gap-2 px-5 py-2.5 bg-orange-500 text-white rounded-xl font-bold text-sm">
          Voir les plans vendeur
        </Link>
      </div>
    );
  }

  return (
    <div className="py-8 px-4">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Parcours en 4 étapes */}
        <div className="bg-white rounded-2xl border p-4 shadow-sm">
          <div className="grid grid-cols-4 gap-2 text-center text-xs">
            {[
              { step: 1, label: '1. Paiement plan', active: true, done: paymentState?.isPaid },
              { step: 2, label: '2. Inscription', active: false, done: false },
              { step: 3, label: '3. Créer boutique', active: false, done: false },
              { step: 4, label: '4. Connexion', active: false, done: false }
            ].map((s) => (
              <div key={s.step} className={`p-2 rounded-xl font-semibold ${
                s.done ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                s.active ? 'bg-orange-50 text-orange-700 border border-orange-300' :
                'bg-gray-50 text-gray-400'
              }`}>
                {s.label}
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Récapitulatif du plan */}
          <div className="lg:col-span-2 bg-white rounded-2xl border p-6 shadow-sm space-y-4 h-fit">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl flex items-center justify-center"
                style={{ backgroundColor: (plan.color || '#f97316') + '20', color: plan.color || '#f97316' }}>
                <Crown size={24} />
              </div>
              <div>
                <span className="text-xs uppercase font-bold text-gray-400">Plan sélectionné</span>
                <h2 className="text-lg font-extrabold text-gray-900">{plan.name}</h2>
              </div>
            </div>

            <div className="border-y py-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500">Durée</span>
                <span className="font-semibold">{duration === 'quarterly' ? 'Trimestriel (90 jours, -10%)' : `Mensuel (${plan.duration || 30} jours)`}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Commission sur ventes</span>
                <span className="font-semibold">{plan.commission}%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Produits autorisés</span>
                <span className="font-semibold">{plan.maxProducts === 0 ? 'Illimité' : plan.maxProducts}</span>
              </div>
              <div className="flex justify-between text-base font-extrabold pt-2 border-t">
                <span>Total à payer</span>
                <span className="text-orange-600">{formatPrice(finalAmount)} {plan.currency || 'XAF'}</span>
              </div>
            </div>

            <ul className="space-y-1.5 text-xs text-gray-600">
              {(plan.advantages || []).map((adv, idx) => (
                <li key={idx} className="flex items-center gap-2">
                  <Check size={14} className="text-emerald-500 flex-shrink-0" />
                  <span>{adv}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Paiement Mobile Money iKeepay */}
          <div className="lg:col-span-3 bg-white rounded-2xl border p-6 shadow-sm space-y-5">
            <div>
              <h1 className="text-xl font-extrabold text-gray-900 flex items-center gap-2">
                <Smartphone className="text-orange-500" /> Étape 1 : Payer votre abonnement
              </h1>
              <p className="text-xs text-gray-500 mt-1">
                Réglez votre plan d'abord via Mobile Money (iKeepay), puis créez immédiatement votre compte vendeur et votre boutique.
              </p>
            </div>

            {!gatewayEnabled && (
              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-xs">
                La passerelle iKeepay est désactivée par l'administrateur pour le moment. Contactez l'administration ou choisissez le plan gratuit.
              </div>
            )}

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium">
                {error}
              </div>
            )}

            {paymentState?.isPaid ? (
              <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-3">
                <CheckCircle size={42} className="text-emerald-600 mx-auto" />
                <h3 className="font-extrabold text-emerald-900 text-lg">Paiement confirmé !</h3>
                <p className="text-xs text-emerald-700">
                  Référence : <span className="font-mono font-bold">{paymentState.external_reference}</span>
                </p>
                <Link
                  to={`/vendor/register?planId=${plan._id || plan.id}&planName=${encodeURIComponent(plan.name)}&duration=${duration}&paymentRef=${encodeURIComponent(paymentState.external_reference)}`}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-sm shadow"
                >
                  <Store size={16} /> Continuer vers l'inscription & création de boutique <ArrowRight size={16} />
                </Link>
              </div>
            ) : paymentState ? (
              <div className={`p-5 border rounded-2xl space-y-4 ${paymentState.status === 'FAILED' ? 'bg-red-50 border-red-200' : 'bg-orange-50 border-orange-200'}`}>
                <div className="flex items-center gap-3">
                  {paymentState.status === 'FAILED' ? (
                    <AlertCircle className="w-6 h-6 text-red-600 flex-shrink-0" />
                  ) : (
                    <Loader className="w-6 h-6 animate-spin text-orange-600 flex-shrink-0" />
                  )}
                  <div>
                    <h3 className="font-bold text-gray-900 text-sm">
                      {paymentState.status === 'FAILED'
                        ? 'Paiement Mobile Money refusé ou expiré'
                        : 'Validation requise sur votre téléphone Mobile Money'}
                    </h3>
                    <p className="text-xs text-gray-600">
                      {paymentState.status === 'FAILED'
                        ? 'La transaction n\'a pas abouti. Vérifiez votre numéro, votre solde ou réessayez.'
                        : <>Une demande de débit a été envoyée au <strong className="font-mono text-gray-900">{paymentState.formattedPhone || form.phoneNumber}</strong> ({form.operator}) • Réf : <span className="font-mono">{paymentState.external_reference}</span></>}
                    </p>
                  </div>
                </div>

                {paymentState.status !== 'FAILED' && form.country === 'CM' && (
                  <div className="p-3 bg-white border border-orange-200 rounded-xl text-xs text-gray-700 space-y-1">
                    <p className="font-semibold text-orange-900">Vous ne voyez pas le popup automatique sur votre écran ?</p>
                    <p>
                      {form.operator === 'ORANGE'
                        ? <>Composez <strong>#150*50#</strong> sur votre téléphone Orange pour valider manuellement la demande de débit en attente.</>
                        : form.operator === 'MTN'
                          ? <>Composez <strong>*126#</strong> sur votre téléphone MTN pour confirmer la transaction Mobile Money en attente.</>
                          : <>Consultez le menu de validation de votre opérateur Mobile Money.</>}
                    </p>
                  </div>
                )}

                {paymentState.payment_link && (
                  <a
                    href={paymentState.payment_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-orange-300 text-orange-700 rounded-xl text-xs font-bold hover:bg-orange-100"
                  >
                    <ExternalLink size={14} /> Ouvrir la page de paiement Mobile Money
                  </a>
                )}

                <div className="flex flex-wrap gap-2">
                  {paymentState.status !== 'FAILED' && (
                    <button
                      type="button"
                      disabled={verifying}
                      onClick={() => checkPaymentStatus(paymentState.external_reference, false)}
                      className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw size={14} className={verifying ? 'animate-spin' : ''} />
                      {verifying ? 'Vérification...' : 'J\'ai validé, vérifier maintenant'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { if (pollRef.current) clearInterval(pollRef.current); setError(''); setPaymentState(null); }}
                    className="px-4 py-2 bg-white border rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-50"
                  >
                    {paymentState.status === 'FAILED' ? 'Réessayer le paiement' : 'Modifier le numéro'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-xl text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => { setPayChannel('ikeepay'); setError(''); }}
                    className={`py-2 rounded-lg transition ${payChannel === 'ikeepay' ? 'bg-white text-orange-600 shadow' : 'text-gray-600'}`}
                  >
                    📱 Mobile Money (iKeepay)
                  </button>
                  <button
                    type="button"
                    onClick={() => { setPayChannel('ikeecard'); setError(''); }}
                    className={`py-2 rounded-lg transition ${payChannel === 'ikeecard' ? 'bg-white text-indigo-700 shadow' : 'text-gray-600'}`}
                  >
                    💳 Carte Virtuelle (iKeeCard)
                  </button>
                </div>

                {payChannel === 'ikeecard' ? (
                  <div className="space-y-4 text-xs">
                    <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center justify-between">
                      <span className="font-bold text-indigo-900">Montant à débiter de votre carte :</span>
                      <span className="font-extrabold text-indigo-700 text-sm">
                        ${(finalAmount / (ikeecardUsdRate || 618)).toFixed(2)} USD ({formatPrice(finalAmount)} FCFA)
                      </span>
                    </div>

                    {!user?.token ? (
                      <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-2 text-amber-900">
                        <p className="font-bold">Connexion requise pour utiliser votre carte virtuelle iKeeCard.</p>
                        <Link to="/login" className="inline-block px-4 py-2 bg-indigo-600 text-white rounded-lg font-bold">
                          Se connecter
                        </Link>
                      </div>
                    ) : myCards.length === 0 ? (
                      <div className="p-4 bg-gray-50 border rounded-xl flex items-center justify-between gap-2">
                        <p className="text-gray-600">Aucune carte virtuelle active sur votre compte.</p>
                        <Link to="/virtual-cards" className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg font-bold">
                          + Créer une carte virtuelle
                        </Link>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {myCards.map((c) => (
                          <label key={c._id} className={`flex items-center justify-between p-3 border rounded-xl cursor-pointer ${selectedCardId === c._id ? 'border-indigo-600 bg-indigo-50/50' : 'border-gray-200'}`}>
                            <div className="flex items-center gap-2">
                              <input type="radio" name="planCard" checked={selectedCardId === c._id} onChange={() => setSelectedCardId(c._id)} />
                              <span className="font-bold">{c.brand} •••• {c.last4 || '****'} ({c.cardHolderName})</span>
                            </div>
                            <span className="font-extrabold text-emerald-700">${Number(c.balance || 0).toFixed(2)} USD</span>
                          </label>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={initiating || !user?.token || !selectedCardId}
                      onClick={handlePayPlanWithIkeecard}
                      className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm shadow flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <CreditCard size={18} />
                      {initiating ? 'Paiement en cours...' : `Payer ${formatPrice(finalAmount)} FCFA par Carte Virtuelle`}
                    </button>
                  </div>
                ) : (
                <form onSubmit={handlePaySubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Pays *</label>
                    <select
                      value={form.country}
                      onChange={(e) => setForm({ ...form, country: e.target.value })}
                      className="w-full px-3 py-2.5 border rounded-xl text-sm bg-white"
                    >
                      {COUNTRIES.map(c => (
                        <option key={c.code} value={c.code}>{c.name} (+{c.dial})</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Opérateur Mobile Money *</label>
                    <select
                      value={form.operator}
                      onChange={(e) => setForm({ ...form, operator: e.target.value })}
                      className="w-full px-3 py-2.5 border rounded-xl text-sm bg-white"
                    >
                      {OPERATORS.map(op => (
                        <option key={op.code} value={op.code}>{op.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Numéro Mobile Money (avec indicatif) *</label>
                    <input
                      type="tel"
                      required
                      value={form.phoneNumber}
                      onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                      placeholder="Ex: 237670000000"
                      className="w-full px-3 py-2.5 border rounded-xl text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Email de reçu *</label>
                    <input
                      type="email"
                      required
                      value={form.customerEmail}
                      onChange={(e) => setForm({ ...form, customerEmail: e.target.value })}
                      placeholder="votre@email.com"
                      className="w-full px-3 py-2.5 border rounded-xl text-sm"
                    />
                  </div>
                </div>

                {form.country === 'BF' && form.operator === 'ORANGE' && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Code OTP Orange Burkina Faso</label>
                    <input
                      type="text"
                      value={form.otp}
                      onChange={(e) => setForm({ ...form, otp: e.target.value })}
                      placeholder="Code OTP généré sur votre téléphone"
                      className="w-full px-3 py-2.5 border rounded-xl text-sm"
                    />
                  </div>
                )}

                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs text-emerald-800">
                  <ShieldCheck size={16} className="text-emerald-600 flex-shrink-0" />
                  Paiement sécurisé iKeepay. Une fois confirmé, vous serez redirigé vers la création de votre compte et de votre boutique.
                </div>

                <button
                  type="submit"
                  disabled={initiating || !gatewayEnabled}
                  className="w-full py-3 bg-orange-600 hover:bg-orange-700 text-white rounded-xl font-bold text-sm shadow flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <CreditCard size={18} />
                  {initiating ? 'Initialisation du paiement...' : `Payer ${formatPrice(finalAmount)} ${plan.currency || 'XAF'} maintenant`}
                </button>
              </form>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PlanCheckout;
