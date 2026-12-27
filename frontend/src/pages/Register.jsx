import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Mail, Lock, Eye, EyeOff, CheckCircle, Globe, Phone, ShieldCheck } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import axios from 'axios';
import API_URL from '../config/api';
import { INTERNATIONAL_COUNTRIES } from '../utils/intlFormat';

const Register = () => {
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    originCountry: 'Cameroun',
    password: '',
    confirmPassword: ''
  });
  const [detectedCountryInfo, setDetectedCountryInfo] = useState({ detected: false, country: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    axios.get(`${API_URL}/api/auth/detect-country`)
      .then(({ data }) => {
        if (data?.country) {
          setDetectedCountryInfo({ detected: Boolean(data.detected), country: data.country });
          setFormData((prev) => ({ ...prev, originCountry: data.country }));
        }
      })
      .catch(() => {});
  }, []);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!formData.originCountry) {
      setError('Veuillez sélectionner votre pays d\'origine');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setError('Les mots de passe ne correspondent pas');
      return;
    }

    if (formData.password.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères');
      return;
    }

    setLoading(true);

    try {
      await axios.post(`${API_URL}/api/auth/register`, {
        fullName: formData.fullName,
        email: formData.email,
        phone: formData.phone || undefined,
        country: formData.originCountry,
        originCountry: formData.originCountry,
        password: formData.password
      });
      
      // Afficher le message de succès et rediriger vers la connexion
      setSuccess(true);
      toast.success('Compte créé avec succès !');
      setTimeout(() => {
        navigate('/login');
      }, 2000);
    } catch (err) {
      setError(err.response?.data?.message || 'Une erreur est survenue');
      toast.error('Échec de l\'inscription');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center py-12 px-4">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-lg shadow-lg p-8">
          {/* Message de succès */}
          {success ? (
            <div className="text-center py-8">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <CheckCircle className="text-green-500" size={40} />
              </div>
              <h2 className="text-2xl font-bold text-gray-800 mb-2">Inscription réussie !</h2>
              <p className="text-gray-500 mb-4">
                Votre compte a été créé avec succès.
              </p>
              <p className="text-sm text-gray-400">
                Redirection vers la page de connexion...
              </p>
            </div>
          ) : (
            <>
              {/* En-tête */}
              <div className="text-center mb-8">
                <h1 className="text-2xl font-bold text-gray-800">Créer un compte</h1>
                <p className="text-gray-500 mt-2">Rejoignez MyShop dès maintenant</p>
              </div>

              {/* Message d'erreur */}
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg mb-6">
                  {error}
                </div>
              )}

              {/* Formulaire */}
              <form onSubmit={handleSubmit} className="space-y-5">
            {/* Nom complet */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Nom complet
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                <input
                  type="text"
                  name="fullName"
                  value={formData.fullName}
                  onChange={handleChange}
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors"
                  placeholder="Jean Dupont"
                  required
                />
              </div>
            </div>

            {/* Email */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Adresse email
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors"
                  placeholder="exemple@email.com"
                  required
                />
              </div>
            </div>

            {/* Pays d'origine */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Pays d'origine / résidence *
              </label>
              <div className="relative">
                <Globe className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                <select
                  name="originCountry"
                  value={formData.originCountry}
                  onChange={handleChange}
                  disabled={detectedCountryInfo.detected}
                  required
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg bg-white disabled:bg-gray-100 disabled:cursor-not-allowed focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors"
                >
                  {INTERNATIONAL_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.name}>
                      {c.name} ({c.dialCode})
                    </option>
                  ))}
                  <option value="Autre">Autre pays</option>
                </select>
              </div>
              {detectedCountryInfo.detected && (
                <p className="mt-1.5 text-xs text-emerald-700 flex items-center gap-1 font-medium">
                  <ShieldCheck size={14} /> Pays détecté automatiquement par votre localisation : {detectedCountryInfo.country}
                </p>
              )}
            </div>

            {/* Téléphone (optionnel) */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Téléphone (optionnel)
              </label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                <input
                  type="tel"
                  name="phone"
                  value={formData.phone}
                  onChange={handleChange}
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors"
                  placeholder="+237 6XX XXX XXX"
                />
              </div>
            </div>

            {/* Mot de passe */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Mot de passe
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  className="w-full pl-10 pr-12 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors"
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>

            {/* Confirmer mot de passe */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Confirmer le mot de passe
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors"
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

              {/* Bouton d'inscription */}
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-orange-500 hover:bg-orange-600 text-white font-semibold py-3 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Inscription en cours...' : 'Créer mon compte'}
              </button>
              </form>

              {/* Lien de connexion & livreur */}
              <p className="text-center mt-6 text-gray-600">
                Vous avez déjà un compte ?{' '}
                <Link to="/login" className="text-orange-500 hover:underline font-medium">
                  Se connecter
                </Link>
              </p>
              <p className="text-center mt-2 text-xs text-gray-500">
                Vous souhaitez livrer des colis ?{' '}
                <Link to="/delivery/register" className="text-emerald-600 hover:underline font-bold">
                  Devenir Livreur Partenaire
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default Register;
