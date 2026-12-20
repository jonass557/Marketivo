import React, { createContext, useContext, useState, useEffect } from 'react';
import axios from 'axios';
import API_URL from '../config/api';

const SettingsContext = createContext();

export const useSettings = () => {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
};

export const BUYER_CURRENCIES = [
  { code: 'XAF', symbol: 'FCFA', name: 'FCFA (CEMAC)', decimals: 0 },
  { code: 'XOF', symbol: 'FCFA', name: 'FCFA (UEMOA)', decimals: 0 },
  { code: 'EUR', symbol: '€', name: 'Euro (EUR)', decimals: 2 },
  { code: 'USD', symbol: '$', name: 'Dollar US (USD)', decimals: 2 },
  { code: 'CNY', symbol: '¥', name: 'Yuan (CNY)', decimals: 2 },
  { code: 'NGN', symbol: '₦', name: 'Naira (NGN)', decimals: 0 },
  { code: 'GBP', symbol: '£', name: 'Livre (GBP)', decimals: 2 },
  { code: 'GHS', symbol: 'GH₵', name: 'Cedi (GHS)', decimals: 2 },
  { code: 'MAD', symbol: 'DH', name: 'Dirham (MAD)', decimals: 2 },
  { code: 'CAD', symbol: 'CA$', name: 'Dollar CA (CAD)', decimals: 2 },
  { code: 'TRY', symbol: '₺', name: 'Livre TR (TRY)', decimals: 2 },
  { code: 'AED', symbol: 'AED', name: 'Dirham EAU (AED)', decimals: 2 }
];

const DEFAULT_RATES = {
  XAF: 1, XOF: 1, EUR: 655.957, USD: 618, CNY: 85.5, NGN: 0.42,
  GBP: 785, GHS: 41, KES: 4.8, ZAR: 34, MAD: 62, TND: 198, CAD: 445, TRY: 18, AED: 168
};

export const SettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState({
    storeName: 'MyShop',
    storeLogo: '',
    currency: 'XAF',
    currencySymbol: 'FCFA',
    currencyPosition: 'after',
    primaryColor: '#f97316',
    secondaryColor: '#1f2937',
    accentColor: '#f97316',
    exchangeRates: DEFAULT_RATES
  });
  const [buyerCurrency, setBuyerCurrencyState] = useState(() => {
    try {
      return localStorage.getItem('buyer_currency') || 'XAF';
    } catch (e) {
      return 'XAF';
    }
  });
  const [loading, setLoading] = useState(true);

  const setBuyerCurrency = (code) => {
    const clean = String(code || 'XAF').toUpperCase();
    setBuyerCurrencyState(clean);
    try { localStorage.setItem('buyer_currency', clean); } catch (e) {}
  };

  // Charger les paramètres au démarrage
  useEffect(() => {
    fetchSettings();
  }, []);

  const darkenColor = (hex, percent) => {
    const num = parseInt(hex.replace('#', ''), 16);
    const amt = Math.round(2.55 * percent);
    const R = Math.max(0, (num >> 16) - amt);
    const G = Math.max(0, ((num >> 8) & 0x00FF) - amt);
    const B = Math.max(0, (num & 0x0000FF) - amt);
    return `#${(0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1)}`;
  };

  const applyTheme = (primaryColor, secondaryColor, accentColor) => {
    if (primaryColor) {
      document.documentElement.style.setProperty('--theme-primary', primaryColor);
      document.documentElement.style.setProperty('--theme-primary-hover', darkenColor(primaryColor, 15));
    }
    if (secondaryColor) {
      document.documentElement.style.setProperty('--theme-secondary', secondaryColor);
    }
    if (accentColor) {
      document.documentElement.style.setProperty('--theme-accent', accentColor);
    }
  };

  const fetchSettings = async () => {
    try {
      const { data } = await axios.get(`${API_URL}/api/settings`);
      setSettings(prev => ({
        ...prev,
        ...data,
        exchangeRates: { ...DEFAULT_RATES, ...(data?.exchangeRates || {}) }
      }));
      applyTheme(data.primaryColor, data.secondaryColor, data.accentColor);
    } catch (error) {
      console.error('Erreur lors du chargement des paramètres:', error);
    } finally {
      setLoading(false);
    }
  };

  const convertPrice = (amountInXaf, targetCurrency = buyerCurrency) => {
    const num = Number(amountInXaf);
    if (isNaN(num)) return 0;
    const code = String(targetCurrency || 'XAF').toUpperCase();
    if (code === 'XAF' || code === 'XOF') return num;
    const rates = { ...DEFAULT_RATES, ...(settings.exchangeRates || {}) };
    const rateToXaf = Number(rates[code]) || 1;
    return num / rateToXaf;
  };

  // Formater un montant stocké en XAF vers la devise active de l'acheteur
  const formatPrice = (priceInXaf, overrideCurrency = null) => {
    if (priceInXaf === null || priceInXaf === undefined) return '';
    const numPrice = Number(priceInXaf);
    if (isNaN(numPrice)) return priceInXaf;

    const activeCode = String(overrideCurrency || buyerCurrency || settings.currency || 'XAF').toUpperCase();
    const meta = BUYER_CURRENCIES.find(c => c.code === activeCode) || BUYER_CURRENCIES[0];
    const converted = convertPrice(numPrice, activeCode);
    const decimals = meta.decimals ?? 0;

    const formattedNumber = converted.toLocaleString('fr-FR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });

    if (activeCode === 'XAF' || activeCode === 'XOF') {
      const sym = settings.currencySymbol || 'FCFA';
      return settings.currencyPosition === 'before' ? `${sym} ${formattedNumber}` : `${formattedNumber} ${sym}`;
    }
    return `${meta.symbol}${formattedNumber}`;
  };

  const formatRawCurrency = (amount, currencyCode = 'XAF') => {
    if (amount === null || amount === undefined) return '';
    const meta = BUYER_CURRENCIES.find(c => c.code === String(currencyCode).toUpperCase());
    const decimals = meta ? meta.decimals : 2;
    const num = Number(amount) || 0;
    const formatted = num.toLocaleString('fr-FR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
    return meta ? `${formatted} ${meta.symbol}` : `${formatted} ${currencyCode}`;
  };

  const refreshSettings = () => {
    fetchSettings();
  };

  const value = {
    settings,
    loading,
    buyerCurrency,
    setBuyerCurrency,
    supportedCurrencies: BUYER_CURRENCIES,
    convertPrice,
    formatPrice,
    formatRawCurrency,
    refreshSettings
  };

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
};

export default SettingsContext;
