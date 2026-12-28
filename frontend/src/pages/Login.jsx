import React, { useState, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthContext from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Mail, Lock, Eye, EyeOff, Phone, MessageCircle } from 'lucide-react';
import axios from 'axios';
import API_URL from '../config/api';

const Login = () => {
  const [authMode, setAuthMode] = useState('email'); // 'email' | 'otp'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpPhone, setOtpPhone] = useState('');
  const [otpChannel, setOtpChannel] = useState('WHATSAPP');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpHint, setOtpHint] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useContext(AuthContext);
  const toast = useToast();
  const navigate = useNavigate();

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await axios.post(`${API_URL}/api/auth/otp/send`, {
        phone: otpPhone.trim(),
        channel: otpChannel
      });
      setOtpSent(true);
      setOtpHint(data.demoOtpCode ? `Code OTP (${otpChannel}) : ${data.demoOtpCode}` : data.message);
      toast.success(data.message || 'Code OTP envoyé !');
    } catch (err) {
      setError(err.response?.data?.message || 'Erreur lors de l\'envoi du code OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await axios.post(`${API_URL}/api/auth/otp/verify`, {
        phone: otpPhone.trim(),
        code: otpCode.trim()
      });
      login(data);
      toast.success(`Bienvenue ${data.fullName} !`);
      if (data.role === 'VENDOR') navigate('/vendor/dashboard');
      else if (data.role === 'FORWARDER') navigate('/forwarder/dashboard');
      else if (data.role === 'DELIVERY_AGENT') navigate('/delivery/dashboard');
      else if (data.role === 'ADMIN' || data.role === 'SUPER_ADMIN') navigate('/admin');
      else navigate('/');
    } catch (err) {
      setError(err.response?.data?.message || 'Code OTP invalide');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      let data;
      try {
        const res = await axios.post(`${API_URL}/api/auth/login`, {
          email: email.trim(),
          password
        });
        data = res.data;
      } catch (firstErr) {
        const status = firstErr.response?.status;
        if (!firstErr.response || status === 502 || status === 503 || status === 504) {
          await new Promise(r => setTimeout(r, 3000));
          const retryRes = await axios.post(`${API_URL}/api/auth/login`, {
            email: email.trim(),
            password
          });
          data = retryRes.data;
        } else {
          throw firstErr;
        }
      }
      login(data);
      toast.success(`Bienvenue ${data.fullName} !`);
      if (data.role === 'VENDOR') navigate('/vendor/dashboard');
      else if (data.role === 'FORWARDER') navigate('/forwarder/dashboard');
      else if (data.role === 'DELIVERY_AGENT') navigate('/delivery/dashboard');
      else if (data.role === 'ADMIN' || data.role === 'SUPER_ADMIN') navigate('/admin');
      else navigate('/');
    } catch (err) {
      if (!err.response || err.response.status === 502 || err.response.status === 503 || err.response.status === 504) {
        setError('Serveur en cours de réveil. Patientez quelques secondes puis réessayez.');
      } else {
        setError(err.response?.data?.message || 'Une erreur est survenue');
      }
      toast.error('Échec de la connexion');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center py-12 px-4 bg-gray-100">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-lg shadow-lg p-8">
          {/* En-tête */}
          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold text-gray-800">Bienvenue</h1>
            <p className="text-gray-500 mt-2">Connectez-vous à votre compte MyShop</p>
          </div>

          {/* Message d'erreur */}
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg mb-6">
              {error}
            </div>
          )}

          {/* Formulaire Email (connexion directe sans OTP) */}
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Email */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Adresse email
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors"
                  placeholder="exemple@email.com"
                  required
                />
              </div>
            </div>

            {/* Mot de passe */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-sm font-medium text-gray-700">
                  Mot de passe
                </label>
                <Link to="/forgot-password" className="text-sm text-orange-500 hover:underline">
                  Mot de passe oublié ?
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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

            {/* Bouton de connexion */}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-orange-500 hover:bg-orange-600 text-white font-semibold py-3 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Connexion en cours...' : 'Se connecter'}
            </button>
          </form>

          {/* Lien d'inscription */}
          <p className="text-center mt-6 text-gray-600">
            Vous n'avez pas de compte ?{' '}
            <Link to="/register" className="text-orange-500 hover:underline font-medium">
              Créer un compte
            </Link>
          </p>

          {/* Connexion Admin */}
          <div className="mt-6 pt-6 border-t text-center">
            <Link
              to="/admin/login"
              className="text-sm text-gray-500 hover:text-orange-500 transition-colors"
            >
              Connexion Administrateur →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
