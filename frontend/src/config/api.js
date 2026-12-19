import axios from 'axios';

// URL directe du backend Render (pour webhooks iKeepay, Socket.io, etc.)
export const BACKEND_DIRECT_URL = (
  import.meta.env.VITE_API_URL && import.meta.env.VITE_API_URL.trim() !== ''
    ? import.meta.env.VITE_API_URL
    : 'https://marketivo.onrender.com'
).replace(/\/$/, '');

// Détermination intelligente et résiliente de l'URL de l'API
const getApiUrl = () => {
  if (typeof window !== 'undefined') {
    // Si l'utilisateur a spécifié une URL manuelle en cache
    const storedUrl = localStorage.getItem('marketivo_api_url');
    if (storedUrl && storedUrl.trim() !== '') {
      return storedUrl.replace(/\/$/, '');
    }

    const host = window.location.hostname;

    // En développement local
    if (host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.')) {
      return 'http://localhost:5000';
    }

    // Sur Vercel : utiliser le proxy same-origin (/api/* -> vercel.json -> Render)
    // Évite les blocages FAI sur *.onrender.com et supprime les erreurs CORS
    if (host.endsWith('.vercel.app')) {
      return '';
    }
  }

  return BACKEND_DIRECT_URL;
};

const API_URL = getApiUrl();

// Timeout 60s pour supporter les démarrages à froid (cold starts) Render sans échec prématuré
axios.defaults.timeout = 60000;

export const API_BASE_URL = API_URL;
export const API_ENDPOINT = `${API_URL}/api`;

export default API_URL;
