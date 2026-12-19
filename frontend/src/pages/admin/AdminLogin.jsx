import React, { useState, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, Shield } from 'lucide-react';
import AuthContext from '../../context/AuthContext';
import axios from 'axios';
import API_URL from '../../config/api';
import BackButton from '../../components/BackButton';

const AdminLogin = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    try {
      let data;
      try {
        const res = await axios.post(`${API_URL}/api/auth/admin/login`, {
          email: cleanEmail,
          password: cleanPassword
        });
        data = res.data;
      } catch (firstErr) {
        // Si démarrage à froid Render (502/503/504 ou réseau), retenter automatiquement une fois après 3s
        const status = firstErr.response?.status;
        if (!firstErr.response || status === 502 || status === 503 || status === 504) {
          await new Promise(r => setTimeout(r, 3000));
          const retryRes = await axios.post(`${API_URL}/api/auth/admin/login`, {
            email: cleanEmail,
            password: cleanPassword
          });
          data = retryRes.data;
        } else {
          throw firstErr;
        }
      }

      if (data.role !== 'ADMIN' && data.role !== 'SUPER_ADMIN') {
        setError('Accès non autorisé. Vous devez être administrateur.');
        return;
      }

      login(data);
      navigate('/admin');
    } catch (err) {
      if (!err.response || err.response.status === 502 || err.response.status === 503 || err.response.status === 504) {
        setError('Impossible de joindre le serveur backend (démarrage à froid Render en cours). Patientez 20 secondes puis cliquez à nouveau sur Se connecter.');
      } else if (err.response.status === 429) {
        setError('Trop de requêtes récentes. Veuillez patienter 1 minute.');
      } else {
        setError(err.response?.data?.message || 'Identifiants incorrects');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center py-12 px-4">
      <div className="w-full max-w-md">
        <div className="mb-4">
          <BackButton fallback="/" />
        </div>
        <div className="bg-white rounded-2xl shadow-2xl p-8">
          {/* Logo */}
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-orange-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Shield size={32} className="text-white" />
            </div>
            <h1 className="text-2xl font-bold text-gray-800">Administration</h1>
            <p className="text-gray-500 mt-2">Connectez-vous à votre espace admin</p>
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg mb-6 text-sm">
              {error}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Identifiant ou Email
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                <input
                  type="text"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 transition-colors"
                  placeholder="admin@marketivo.com ou admin"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Mot de passe
              </label>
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

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-orange-500 hover:bg-orange-600 text-white font-semibold py-3 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Connexion en cours...' : 'Se connecter'}
            </button>
          </form>

          {/* Back to site */}
          <div className="mt-8 pt-6 border-t text-center">
            <Link
              to="/"
              className="text-gray-500 hover:text-orange-500 transition-colors"
            >
              ← Retour au site
            </Link>
          </div>
        </div>

      </div>
    </div>
  );
};

export default AdminLogin;
