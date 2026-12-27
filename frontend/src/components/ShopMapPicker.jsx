import React, { useEffect, useRef, useState } from 'react';
import { MapPin, Search, Navigation, X, ExternalLink, Loader } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Fix default Leaflet marker icons when bundled with Vite
const defaultPinIcon = L.divIcon({
  className: 'custom-osm-pin',
  html: `<div style="width:28px;height:28px;background:#f97316;border:3px solid #fff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 3px 10px rgba(0,0,0,0.35);"></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 28],
  popupAnchor: [0, -28]
});

const ShopMapPicker = ({
  value = { enabled: false, lat: null, lng: null, address: '', city: '', country: '' },
  onChange,
  readOnly = false,
  title = 'Localisation de la boutique (Carte gratuite OpenStreetMap)'
}) => {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);

  const [searchQuery, setSearchQuery] = useState(value?.address || '');
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [searchResults, setSearchResults] = useState([]);

  const enabled = Boolean(value?.enabled);
  const hasCoords = value?.lat !== null && value?.lat !== undefined && value?.lng !== null && value?.lng !== undefined;
  const centerLat = hasCoords ? Number(value.lat) : 4.0511; // Douala par défaut
  const centerLng = hasCoords ? Number(value.lng) : 9.7679;

  useEffect(() => {
    if (!enabled && !readOnly) return;
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [centerLat, centerLng],
        zoom: hasCoords ? 15 : 12,
        scrollWheelZoom: !readOnly
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(map);

      if (hasCoords) {
        markerRef.current = L.marker([centerLat, centerLng], {
          icon: defaultPinIcon,
          draggable: !readOnly
        }).addTo(map);

        if (!readOnly && markerRef.current) {
          markerRef.current.on('dragend', () => {
            const pos = markerRef.current.getLatLng();
            reverseGeocode(pos.lat, pos.lng);
          });
        }
      }

      if (!readOnly) {
        map.on('click', (e) => {
          placeMarker(e.latlng.lat, e.latlng.lng, true);
        });
      }

      mapInstanceRef.current = map;
      setTimeout(() => map.invalidateSize(), 250);
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markerRef.current = null;
      }
    };
  }, [enabled, readOnly]);

  // Synchroniser quand lat/lng change de l'extérieur
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !hasCoords) return;
    const lat = Number(value.lat);
    const lng = Number(value.lng);
    map.setView([lat, lng], 15);
    if (markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
    } else {
      markerRef.current = L.marker([lat, lng], {
        icon: defaultPinIcon,
        draggable: !readOnly
      }).addTo(map);
      if (!readOnly) {
        markerRef.current.on('dragend', () => {
          const pos = markerRef.current.getLatLng();
          reverseGeocode(pos.lat, pos.lng);
        });
      }
    }
  }, [value?.lat, value?.lng]);

  const placeMarker = (lat, lng, fetchAddress = false, presetAddress = '') => {
    const map = mapInstanceRef.current;
    if (map) {
      map.setView([lat, lng], 15);
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        markerRef.current = L.marker([lat, lng], {
          icon: defaultPinIcon,
          draggable: !readOnly
        }).addTo(map);
        if (!readOnly) {
          markerRef.current.on('dragend', () => {
            const pos = markerRef.current.getLatLng();
            reverseGeocode(pos.lat, pos.lng);
          });
        }
      }
    }

    if (onChange) {
      onChange({
        ...value,
        enabled: true,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        address: presetAddress || value?.address || ''
      });
    }
    if (fetchAddress) {
      reverseGeocode(lat, lng);
    }
  };

  const reverseGeocode = async (lat, lng) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`,
        { headers: { 'Accept-Language': 'fr' } }
      );
      const data = await res.json();
      const disp = data?.display_name || '';
      const city = data?.address?.city || data?.address?.town || data?.address?.village || value?.city || '';
      const country = data?.address?.country || value?.country || '';
      if (onChange) {
        onChange({
          ...value,
          enabled: true,
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          address: disp || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          city,
          country
        });
      }
      if (disp) setSearchQuery(disp);
    } catch (_) {
      if (onChange) {
        onChange({
          ...value,
          enabled: true,
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6))
        });
      }
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(searchQuery)}`,
        { headers: { 'Accept-Language': 'fr' } }
      );
      const data = await res.json();
      setSearchResults(Array.isArray(data) ? data : []);
      if (Array.isArray(data) && data.length > 0) {
        const first = data[0];
        placeMarker(parseFloat(first.lat), parseFloat(first.lon), false, first.display_name);
      }
    } catch (_) {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        placeMarker(pos.coords.latitude, pos.coords.longitude, true);
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  if (readOnly) {
    if (!enabled || !hasCoords) return null;
    const osmUrl = `https://www.openstreetmap.org/?mlat=${centerLat}&mlon=${centerLng}#map=16/${centerLat}/${centerLng}`;
    return (
      <div className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
              <MapPin size={16} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-gray-900">Localisation de la boutique</h3>
              {value.address && <p className="text-xs text-gray-500 line-clamp-1">{value.address}</p>}
            </div>
          </div>
          <a
            href={osmUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-bold text-blue-600 hover:underline flex items-center gap-1"
          >
            Ouvrir la carte <ExternalLink size={12} />
          </a>
        </div>
        <div ref={mapContainerRef} className="w-full h-56 rounded-2xl overflow-hidden border border-gray-200 z-0" />
      </div>
    );
  }

  return (
    <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-emerald-950">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => {
              const checked = e.target.checked;
              onChange?.({
                ...(value || {}),
                enabled: checked,
                lat: checked ? (value?.lat ?? 4.0511) : null,
                lng: checked ? (value?.lng ?? 9.7679) : null
              });
            }}
            className="rounded text-emerald-600 focus:ring-emerald-500"
          />
          <MapPin size={15} className="text-emerald-600" />
          <span>{title} (Optionnel)</span>
        </label>
        {enabled && (
          <button
            type="button"
            onClick={() => onChange?.({ enabled: false, lat: null, lng: null, address: '', city: '', country: '' })}
            className="text-[11px] font-semibold text-red-600 hover:underline flex items-center gap-1"
          >
            <X size={12} /> Retirer la carte
          </button>
        )}
      </div>

      {!enabled ? (
        <p className="text-[11px] text-gray-600">
          Cochez cette option pour épingler l'emplacement réel de votre boutique sur la fiche produit (100% gratuit via OpenStreetMap).
        </p>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-2">
            <div className="flex-1 min-w-[200px] flex gap-1.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSearch(); } }}
                placeholder="Rechercher un quartier, rue, ville (ex: Akwa, Douala)"
                className="flex-1 text-xs px-3 py-2 border rounded-xl bg-white"
              />
              <button
                type="button"
                onClick={handleSearch}
                disabled={searching}
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1"
              >
                {searching ? <Loader size={13} className="animate-spin" /> : <Search size={13} />}
                <span>Chercher</span>
              </button>
            </div>
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locating}
              className="px-3 py-2 bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-900 rounded-xl text-xs font-bold flex items-center gap-1"
            >
              <Navigation size={13} />
              {locating ? 'Localisation...' : 'Ma position actuelle'}
            </button>
          </div>

          {searchResults.length > 1 && (
            <div className="bg-white rounded-xl border border-gray-200 divide-y max-h-32 overflow-y-auto text-xs">
              {searchResults.map((r, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    placeMarker(parseFloat(r.lat), parseFloat(r.lon), false, r.display_name);
                    setSearchQuery(r.display_name);
                    setSearchResults([]);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-emerald-50 truncate"
                >
                  📍 {r.display_name}
                </button>
              ))}
            </div>
          )}

          <div ref={mapContainerRef} className="w-full h-56 rounded-2xl overflow-hidden border border-emerald-300 z-0" />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-600">
            <span>Cliquez sur la carte ou déplacez le marqueur pour ajuster l'emplacement exact.</span>
            {hasCoords && (
              <span className="font-mono bg-white px-2 py-0.5 rounded border text-emerald-800">
                {Number(value.lat).toFixed(4)}, {Number(value.lng).toFixed(4)}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ShopMapPicker;
