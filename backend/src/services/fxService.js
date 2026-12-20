const axios = require('axios');
const Settings = require('../models/Settings');

// Taux de référence par défaut (unités XAF pour 1 unité de la devise)
const DEFAULT_EXCHANGE_RATES = {
  XAF: 1,
  XOF: 1,
  EUR: 655.957,
  USD: 618.0,
  CNY: 85.5,
  NGN: 0.42,
  GBP: 785.0,
  GHS: 41.0,
  KES: 4.8,
  ZAR: 34.0,
  MAD: 62.0,
  TND: 198.0,
  CAD: 445.0,
  TRY: 18.0,
  AED: 168.0
};

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

/**
 * Récupère les taux de change en direct depuis open.er-api.com (base USD),
 * calcule la contrevaleur exacte en XAF, préserve la parité fixe CFA (EUR = 655.957, XOF = 1),
 * et met à jour Settings.exchangeRates dans MongoDB.
 */
const syncLiveExchangeRates = async (force = false) => {
  let settings = await Settings.findById('main');
  if (!settings) {
    settings = await Settings.create({ _id: 'main' });
  }

  const lastSync = settings.lastFxSyncAt ? new Date(settings.lastFxSyncAt).getTime() : 0;
  if (!force && lastSync && (Date.now() - lastSync < SIX_HOURS_MS)) {
    return {
      rates: { ...DEFAULT_EXCHANGE_RATES, ...(settings.exchangeRates || {}) },
      syncedAt: settings.lastFxSyncAt,
      source: 'cache'
    };
  }

  const currentRates = { ...DEFAULT_EXCHANGE_RATES, ...(settings.exchangeRates || {}) };

  try {
    const resp = await axios.get('https://open.er-api.com/v6/latest/USD', { timeout: 8000 });
    const usdRates = resp.data?.rates;
    if (usdRates && usdRates.XAF && Number(usdRates.XAF) > 0) {
      const xafPerUsd = Number(usdRates.XAF);
      const updated = { ...currentRates };

      Object.keys(DEFAULT_EXCHANGE_RATES).forEach((code) => {
        if (code === 'XAF' || code === 'XOF') {
          updated[code] = 1;
        } else if (code === 'EUR') {
          updated.EUR = 655.957; // Parité officielle fixe FCFA / EUR
        } else if (usdRates[code] && Number(usdRates[code]) > 0) {
          updated[code] = Number((xafPerUsd / Number(usdRates[code])).toFixed(4));
        }
      });

      settings.exchangeRates = updated;
      settings.lastFxSyncAt = new Date();
      settings.markModified('exchangeRates');
      await settings.save();

      return {
        rates: updated,
        syncedAt: settings.lastFxSyncAt,
        source: 'live'
      };
    }
  } catch (err) {
    console.warn('Synchronisation FX en direct indisponible, utilisation des taux en cache:', err.message);
  }

  return {
    rates: currentRates,
    syncedAt: settings.lastFxSyncAt || null,
    source: 'fallback'
  };
};

/**
 * Convertit un montant d'une devise vers une autre via la passerelle XAF.
 */
const convertAmount = (amount, fromCurrency = 'XAF', toCurrency = 'XAF', exchangeRates = {}, spreadPercentage = 0) => {
  const num = Number(amount) || 0;
  if (num === 0) return 0;

  const from = String(fromCurrency || 'XAF').toUpperCase();
  const to = String(toCurrency || 'XAF').toUpperCase();
  if (from === to) return Number(num.toFixed(2));

  const rates = { ...DEFAULT_EXCHANGE_RATES, ...(exchangeRates || {}) };
  const fromRateToXaf = Number(rates[from]) || 1;
  const toRateToXaf = Number(rates[to]) || 1;

  const amountInXaf = num * fromRateToXaf;
  const spreadFactor = spreadPercentage > 0 ? (1 + Number(spreadPercentage) / 100) : 1;
  const rawTarget = (amountInXaf / toRateToXaf) * spreadFactor;

  if (to === 'XAF' || to === 'XOF' || to === 'NGN') {
    return Math.round(rawTarget);
  }
  return Number(rawTarget.toFixed(2));
};

module.exports = {
  DEFAULT_EXCHANGE_RATES,
  syncLiveExchangeRates,
  convertAmount
};
