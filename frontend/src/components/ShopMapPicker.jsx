import React, { useEffect, useRef, useState } from 'react';
import { MapPin, Search, Navigation, X, ExternalLink, Loader, Satellite, Map as MapIcon } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Marqueur haute visibilité pour vue satellite et plan
const defaultPinIcon = L.divIcon({
  className: 'custom-osm-pin',
  html: `<div style="position:relative;width:30px;height:30px;">
    <div style="width:30px;height:30px;background:#ef4444;border:3px solid #ffffff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 4px 14px rgba(0,0,0,0.5);"></div>
    <div style="position:absolute;top:8px;left:9px;width:10px;height:10px;background:#ffffff;border-radius:50%;"></div>
  </div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 30],
  popupAnchor: [0, -32]
});

const extractPlaceName = (data, lat, lng) => {
  if (!data) return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
  const a = data.address || {};
  const specific =
    data.name ||
    a.amenity ||
    a.shop ||
    a.building ||
    a.tourism ||
    a.office ||
    a.road ||
    a.neighbourhood ||
    a.suburb ||
    a.quarter ||
    a.village ||
    a.town ||
    a.city;
  const locality = a.neighbourhood || a.suburb || a.quarter || a.city || a.town || a.village || '';
  if (specific && locality && specific.toLowerCase() !== locality.toLowerCase()) {
    return `${specific}, ${locality}`;
  }
  if (specific) return specific;
  if (data.display_name) return data.display_name.split(',').slice(0, 2).join(',').trim();
  return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
};

const ShopMapPicker = ({
  value = { enabled: false, lat: null, lng: null, placeName: '', address: '', city: '', country: '', mapView: 'satellite' },
  onChange,
  readOnly = false,
  title = 'Localisation réelle de la boutique (Vue Satellite & Plan)'
}) => {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const accuracyCircleRef = useRef(null);
  const layersRef = useRef({ satellite: null, labels: null, street: null });

  const [mapMode, setMapMode] = useState(value?.mapView === 'street' ? 'street' : 'satellite');
  const [searchQuery, setSearchQuery] = useState(value?.address || value?.placeName || '');
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [searchResults, setSearchResults] = useState([]);

  const enabled = Boolean(value?.enabled);
  const hasCoords = value?.lat !== null && value?.lat !== undefined && value?.lng !== null && value?.lng !== undefined;
  const centerLat = hasCoords ? Number(value.lat) : 4.0511;
  const centerLng = hasCoords ? Number(value.lng) : 9.7679;

  const displayPlaceLabel = value?.placeName || (value?.address ? value.address.split(',').slice(0, 2).join(', ') : '') || (hasCoords ? `${centerLat.toFixed(5)}, ${centerLng.toFixed(5)}` : '');

  const bindMarkerLabel = (marker, label) => {
    if (!marker) return;
    const safeLabel = String(label || '').trim();
    if (!safeLabel) return;
    const escaped = safeLabel.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    marker.unbindTooltip();
    marker.bindTooltip(
      `<div style="font-weight:700;font-size:11px;color:#0f172a;max-width:240px;white-space:normal;">📍 ${escaped}</div>`,
      { permanent: true, direction: 'top', offset: [0, -28], opacity: 0.96 }
    );
  };

  const applyTileMode = (map, mode) => {
    if (!map) return;
    const { satellite, labels, street } = layersRef.current;
    if (satellite && map.hasLayer(satellite)) map.removeLayer(satellite);
    if (labels && map.hasLayer(labels)) map.removeLayer(labels);
    if (street && map.hasLayer(street)) map.removeLayer(street);

    if (mode === 'satellite') {
      if (satellite) satellite.addTo(map);
      if (labels) labels.addTo(map);
    } else if (street) {
      street.addTo(map);
    }
  };

  useEffect(() => {
    if (!enabled && !readOnly) return;
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [centerLat, centerLng],
        zoom: hasCoords ? 18 : 13,
        maxZoom: 19,
        scrollWheelZoom: !readOnly
      });

      // Couche Vue Satellite Haute Définition (Esri World Imagery + Labels de lieux/rues gratuits)
      const satelliteLayer = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri &mdash; Imagery',
          maxZoom: 19
        }
      );
      const labelsLayer = L.tileLayer(
        'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '&copy; Esri',
          maxZoom: 19,
          opacity: 0.92
        }
      );
      const streetLayer = L.tileLayer(
        'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19
        }
      );

      layersRef.current = { satellite: satelliteLayer, labels: labelsLayer, street: streetLayer };
      applyTileMode(map, mapMode);

      if (hasCoords) {
        markerRef.current = L.marker([centerLat, centerLng], {
          icon: defaultPinIcon,
          draggable: !readOnly
        }).addTo(map);
        bindMarkerLabel(markerRef.current, displayPlaceLabel);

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
        accuracyCircleRef.current = null;
      }
    };
  }, [enabled, readOnly]);

  // Basculer entre Vue Satellite et Vue Plan
  useEffect(() => {
    if (mapInstanceRef.current) {
      applyTileMode(mapInstanceRef.current, mapMode);
    }
  }, [mapMode]);

  // Synchroniser quand lat/lng ou placeName change de l'extérieur
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !hasCoords) return;
    const lat = Number(value.lat);
    const lng = Number(value.lng);
    map.setView([lat, lng], Math.max(map.getZoom() || 17, 17));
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
    bindMarkerLabel(markerRef.current, displayPlaceLabel);
  }, [value?.lat, value?.lng, value?.placeName, value?.address]);

  const placeMarker = (lat, lng, fetchAddress = false, presetAddress = '', presetPlaceName = '', accuracyMeters = 0) => {
    const map = mapInstanceRef.current;
    if (map) {
      map.setView([lat, lng], 18);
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
      if (accuracyCircleRef.current) {
        map.removeLayer(accuracyCircleRef.current);
        accuracyCircleRef.current = null;
      }
      if (accuracyMeters > 0 && accuracyMeters < 2000) {
        accuracyCircleRef.current = L.circle([lat, lng], {
          radius: Math.min(accuracyMeters, 150),
          color: '#3b82f6',
          fillColor: '#60a5fa',
          fillOpacity: 0.2,
          weight: 2
        }).addTo(map);
      }
      bindMarkerLabel(markerRef.current, presetPlaceName || presetAddress || value?.placeName || `${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    }

    if (onChange) {
      onChange({
        ...value,
        enabled: true,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        placeName: presetPlaceName || value?.placeName || '',
        address: presetAddress || value?.address || '',
        mapView: mapMode
      });
    }
    if (fetchAddress) {
      reverseGeocode(lat, lng);
    }
  };

  const reverseGeocode = async (lat, lng) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&addressdetails=1&lat=${lat}&lon=${lng}`,
        { headers: { 'Accept-Language': 'fr' } }
      );
      const data = await res.json();
      const disp = data?.display_name || '';
      const placeName = extractPlaceName(data, lat, lng);
      const city = data?.address?.city || data?.address?.town || data?.address?.village || data?.address?.state || value?.city || '';
      const country = data?.address?.country || value?.country || '';

      if (markerRef.current) {
        bindMarkerLabel(markerRef.current, placeName);
      }
      if (onChange) {
        onChange({
          ...value,
          enabled: true,
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          placeName,
          address: disp || placeName,
          city,
          country,
          mapView: mapMode
        });
      }
      if (disp) setSearchQuery(disp);
    } catch (_) {
      const fallback = `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
      if (markerRef.current) bindMarkerLabel(markerRef.current, fallback);
      if (onChange) {
        onChange({
          ...value,
          enabled: true,
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          placeName: value?.placeName || fallback,
          mapView: mapMode
        });
      }
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    setGeoError('');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&q=${encodeURIComponent(searchQuery)}`,
        { headers: { 'Accept-Language': 'fr' } }
      );
      const data = await res.json();
      setSearchResults(Array.isArray(data) ? data : []);
      if (Array.isArray(data) && data.length > 0) {
        const first = data[0];
        const lat = parseFloat(first.lat);
        const lon = parseFloat(first.lon);
        const pName = extractPlaceName(first, lat, lon);
        placeMarker(lat, lon, false, first.display_name, pName);
      }
    } catch (_) {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setGeoError('La géolocalisation n\'est pas supportée par votre navigateur.');
      return;
    }
    setLocating(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        placeMarker(pos.coords.latitude, pos.coords.longitude, true, '', '', pos.coords.accuracy || 0);
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.code === 1
            ? 'Accès à la localisation refusé. Autorisez le GPS dans votre navigateur puis réessayez.'
            : 'Impossible de détecter votre position GPS précise. Vérifiez que la localisation est activée.'
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const toggleMapMode = (nextMode) => {
    setMapMode(nextMode);
    if (onChange && !readOnly) {
      onChange({ ...value, mapView: nextMode });
    }
  };

  if (readOnly) {
    if (!enabled || !hasCoords) return null;
    const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${centerLat},${centerLng}`;
    return (
      <div className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
              <MapPin size={18} />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-gray-900">
                📍 {value.placeName || 'Localisation exacte de la boutique'}
              </h3>
              {value.address && <p className="text-xs text-gray-600">{value.address}</p>}
              <p className="text-[11px] text-gray-400 font-mono mt-0.5">
                {[value.city, value.country].filter(Boolean).join(', ')} • GPS : {centerLat.toFixed(5)}, {centerLng.toFixed(5)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-gray-100 p-0.5 rounded-xl text-[11px] font-bold">
              <button
                type="button"
                onClick={() => toggleMapMode('satellite')}
                className={`px-2.5 py-1 rounded-lg flex items-center gap-1 ${mapMode === 'satellite' ? 'bg-slate-900 text-white shadow' : 'text-gray-600'}`}
              >
                <Satellite size={12} /> Satellite
              </button>
              <button
                type="button"
                onClick={() => toggleMapMode('street')}
                className={`px-2.5 py-1 rounded-lg flex items-center gap-1 ${mapMode === 'street' ? 'bg-slate-900 text-white shadow' : 'text-gray-600'}`}
              >
                <MapIcon size={12} /> Plan
              </button>
            </div>
            <a
              href={gmapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-bold text-blue-600 hover:underline flex items-center gap-1"
            >
              Itinéraire <ExternalLink size={12} />
            </a>
          </div>
        </div>
        <div ref={mapContainerRef} className="w-full h-72 rounded-2xl overflow-hidden border border-gray-200 z-0" />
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
                lng: checked ? (value?.lng ?? 9.7679) : null,
                mapView: mapMode
              });
              if (checked && !hasCoords && navigator.geolocation) {
                setTimeout(() => handleUseMyLocation(), 350);
              }
            }}
            className="rounded text-emerald-600 focus:ring-emerald-500"
          />
          <MapPin size={15} className="text-emerald-600" />
          <span>{title} (Optionnel)</span>
        </label>
        {enabled && (
          <div className="flex items-center gap-2">
            <div className="flex bg-white border border-emerald-200 p-0.5 rounded-lg text-[11px] font-bold">
              <button
                type="button"
                onClick={() => toggleMapMode('satellite')}
                className={`px-2.5 py-1 rounded-md flex items-center gap-1 ${mapMode === 'satellite' ? 'bg-emerald-600 text-white' : 'text-gray-600'}`}
              >
                <Satellite size={12} /> Vue Satellite
              </button>
              <button
                type="button"
                onClick={() => toggleMapMode('street')}
                className={`px-2.5 py-1 rounded-md flex items-center gap-1 ${mapMode === 'street' ? 'bg-emerald-600 text-white' : 'text-gray-600'}`}
              >
                <MapIcon size={12} /> Plan
              </button>
            </div>
            <button
              type="button"
              onClick={() => onChange?.({ enabled: false, lat: null, lng: null, placeName: '', address: '', city: '', country: '', mapView: 'satellite' })}
              className="text-[11px] font-semibold text-red-600 hover:underline flex items-center gap-1"
            >
              <X size={12} /> Retirer
            </button>
          </div>
        )}
      </div>

      {!enabled ? (
        <p className="text-[11px] text-gray-600">
          Cochez cette option pour pointer votre position réelle en <strong>vue satellite</strong> avec le nom exact de l&apos;endroit sur la fiche produit.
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
                placeholder="Rechercher un quartier, rue, repère (ex: Akwa, Douala)"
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
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              {locating ? <Loader size={13} className="animate-spin" /> : <Navigation size={13} />}
              {locating ? 'Localisation GPS...' : 'Ma position réelle (Satellite)'}
            </button>
          </div>

          {geoError && (
            <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5 font-semibold">
              {geoError}
            </p>
          )}

          {searchResults.length > 1 && (
            <div className="bg-white rounded-xl border border-gray-200 divide-y max-h-32 overflow-y-auto text-xs">
              {searchResults.map((r, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    const lat = parseFloat(r.lat);
                    const lon = parseFloat(r.lon);
                    placeMarker(lat, lon, false, r.display_name, extractPlaceName(r, lat, lon));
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

          <div ref={mapContainerRef} className="w-full h-72 rounded-2xl overflow-hidden border border-emerald-300 z-0" />

          {/* Nom exact de l'endroit détecté & affiché sur la fiche produit */}
          <div className="bg-white rounded-xl border border-emerald-200 p-3 space-y-2 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-0.5">
                  📍 Nom exact de l&apos;endroit (affiché sur la carte et la fiche produit)
                </label>
                <input
                  type="text"
                  value={value?.placeName || ''}
                  onChange={(e) => onChange?.({ ...value, placeName: e.target.value })}
                  placeholder="Détecté automatiquement via GPS..."
                  className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-0.5">
                  Adresse complète détectée
                </label>
                <input
                  type="text"
                  value={value?.address || ''}
                  onChange={(e) => onChange?.({ ...value, address: e.target.value })}
                  placeholder="Quartier, rue, ville, pays"
                  className="w-full px-2.5 py-1.5 border rounded-lg text-xs"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-600">
              <span>Cliquez sur la carte satellite ou déplacez le marqueur rouge pour ajuster le point exact.</span>
              {hasCoords && (
                <span className="font-mono bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 text-emerald-900 font-bold">
                  GPS : {Number(value.lat).toFixed(5)}, {Number(value.lng).toFixed(5)}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ShopMapPicker;
