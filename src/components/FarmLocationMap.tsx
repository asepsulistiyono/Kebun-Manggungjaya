import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  APILoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, Navigation, Route as RouteIcon, Search } from 'lucide-react';
import { SiteSettings } from '../types.ts';

interface FarmLocationMapProps {
  settings: SiteSettings;
}

interface ResolvedPlace {
  lat: number;
  lng: number;
  name: string;
  address: string;
}

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

const MapInner: React.FC<{ settings: SiteSettings }> = ({ settings }) => {
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');
  const map = useMap();
  const loadingStatus = useApiLoadingStatus();

  const [farmPlace, setFarmPlace] = useState<ResolvedPlace | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(true);
  const [markerRef, marker] = useAdvancedMarkerRef();

  const [originQuery, setOriginQuery] = useState('');
  const [suggestions, setSuggestions] = useState<{ placeId: string; text: string }[]>([]);
  const [routeSummary, setRouteSummary] = useState<{ distanceKm: string; durationMin: string } | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [isCalculatingRoute, setIsCalculatingRoute] = useState(false);

  const hasSearchedFarmRef = useRef(false);
  const polylineRef = useRef<{ setMap: (m: unknown) => void } | null>(null);
  const originMarkerRef = useRef<{ map: unknown } | null>(null);
  const sessionTokenRef = useRef<unknown>(null);
  const lastAutocompleteKeyRef = useRef<string>('');

  // Resolve farm location dynamically via Places API (New) searchByText
  useEffect(() => {
    if (!placesLib || hasSearchedFarmRef.current) return;
    hasSearchedFarmRef.current = true;
    let cancelled = false;

    const queryText = settings.addressText || 'Desa Manggungjaya, Cilamaya Kulon, Karawang, Jawa Barat';
    placesLib.Place.searchByText({
      textQuery: queryText,
      fields: ['location', 'displayName', 'formattedAddress'],
      maxResultCount: 1,
    })
      .then((res: { places?: Array<{ location?: { lat: () => number; lng: () => number }; formattedAddress?: string }> }) => {
        if (cancelled) return;
        const first = res.places?.[0];
        if (first?.location) {
          setFarmPlace({
            lat: first.location.lat(),
            lng: first.location.lng(),
            name: settings.farmName,
            address: first.formattedAddress || settings.addressText,
          });
        } else {
          setLookupError('Titik lokasi Desa ManggungJaya belum ditemukan di hasil pencarian peta.');
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('Quota')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setLookupError('Peta interaktif sementara tidak dapat memuat koordinat. Gunakan tautan Google Maps di samping.');
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, settings.addressText, settings.farmName]);

  // Debounced Place Autocomplete (Places API New)
  useEffect(() => {
    const trimmed = originQuery.trim();
    if (!placesLib || trimmed.length < 3) {
      setSuggestions([]);
      return;
    }
    if (lastAutocompleteKeyRef.current === trimmed) return;

    const timer = setTimeout(async () => {
      lastAutocompleteKeyRef.current = trimmed;
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          includedRegionCodes: ['id'],
        });
        const items = ((res.suggestions || []) as Array<{ placePrediction?: { placeId?: string; text?: { toString: () => string } } }>)
          .map((s) => ({
            placeId: s.placePrediction?.placeId || '',
            text: s.placePrediction?.text?.toString() || '',
          }))
          .filter((item: { placeId: string; text: string }) => Boolean(item.placeId && item.text));
        setSuggestions(items.slice(0, 5));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSuggestions([]);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [placesLib, originQuery]);

  const clearRouteOverlays = useCallback(() => {
    if (polylineRef.current) {
      polylineRef.current.setMap(null);
      polylineRef.current = null;
    }
    if (originMarkerRef.current) {
      originMarkerRef.current.map = null;
      originMarkerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearRouteOverlays();
  }, [clearRouteOverlays]);

  const computeRouteFromOrigin = useCallback(
    async (originLatLng: { lat: number; lng: number }) => {
      if (!routesLib || !farmPlace || !map) return;
      setIsCalculatingRoute(true);
      setRouteError(null);
      try {
        const response = await routesLib.Route.computeRoutes({
          origin: originLatLng,
          destination: { lat: farmPlace.lat, lng: farmPlace.lng },
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
        });

        const route = response.routes?.[0];
        if (!route) {
          setRouteError('Rute pengiriman tidak ditemukan untuk alamat tersebut.');
          return;
        }

        clearRouteOverlays();

        const gMaps = (window as unknown as { google?: { maps?: { Polyline?: new (opts: Record<string, unknown>) => { setMap: (m: unknown) => void } } } }).google?.maps;
        if (route.path && route.path.length > 0 && gMaps?.Polyline) {
          polylineRef.current = new gMaps.Polyline({
            path: route.path,
            strokeColor: settings.primaryColor || '#1E3F20',
            strokeOpacity: 0.9,
            strokeWeight: 5,
            map,
          });
        }

        const km = ((route.distanceMeters || 0) / 1000).toFixed(1);
        const min = Math.max(1, Math.round((route.durationMillis || 0) / 60000));
        setRouteSummary({ distanceKm: `${km} km`, durationMin: `${min} menit` });

        if (route.viewport) {
          map.fitBounds(route.viewport, 48);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setRouteError('Gagal menghitung rute pengiriman.');
      } finally {
        setIsCalculatingRoute(false);
      }
    },
    [routesLib, farmPlace, map, clearRouteOverlays, settings.primaryColor]
  );

  const handleSelectSuggestion = async (placeId: string, label: string) => {
    if (!placesLib) return;
    setOriginQuery(label);
    setSuggestions([]);
    try {
      const place = new placesLib.Place({ id: placeId });
      await place.fetchFields({ fields: ['location'] });
      sessionTokenRef.current = null;
      if (place.location) {
        await computeRouteFromOrigin({
          lat: place.location.lat(),
          lng: place.location.lng(),
        });
      }
    } catch {
      setRouteError('Gagal mengambil koordinat alamat asal.');
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setRouteError('Perangkat tidak mendukung geolokasi.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOriginQuery('Lokasi Saya Saat Ini');
        void computeRouteFromOrigin({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {
        setRouteError('Izin lokasi ditolak. Ketik kecamatan/alamat Anda di kolom pencarian.');
      }
    );
  };

  if (loadingStatus === APILoadingStatus.FAILED || loadingStatus === APILoadingStatus.AUTH_FAILURE || lookupError) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[380px] bg-stone-100 rounded-xl border border-stone-200 p-8 text-center">
        <MapPin className="w-8 h-8 text-stone-500 mb-3" />
        <p className="text-sm font-medium text-stone-800 max-w-md">
          {lookupError || 'Peta Google Maps tidak dapat dimuat saat ini.'}
        </p>
        <p className="text-xs text-stone-500 mt-1">{settings.addressText}</p>
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(settings.addressText)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Buka Lokasi di Google Maps
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={originQuery}
            onChange={(e) => setOriginQuery(e.target.value)}
            placeholder="Cek jarak & rute dari alamat Anda (mis. Karawang Timur, Cikampek)..."
            className="w-full rounded-lg border border-stone-300 bg-white pl-10 pr-4 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-900/20"
          />
          {suggestions.length > 0 && (
            <ul className="absolute z-30 left-0 right-0 mt-1 rounded-lg border border-stone-200 bg-white shadow-lg divide-y divide-stone-100">
              {suggestions.map((s) => (
                <li key={s.placeId}>
                  <button
                    type="button"
                    onClick={() => handleSelectSuggestion(s.placeId, s.text)}
                    className="w-full text-left px-3.5 py-2.5 text-xs text-stone-700 hover:bg-stone-50 transition-colors"
                  >
                    {s.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          type="button"
          onClick={handleUseMyLocation}
          disabled={!farmPlace || isCalculatingRoute}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-xs font-medium text-stone-800 hover:bg-stone-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <Navigation className="w-3.5 h-3.5" />
          {isCalculatingRoute ? 'Menghitung...' : 'Dari Lokasi Saya'}
        </button>
      </div>

      {routeSummary && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs text-stone-700">
          <span className="inline-flex items-center gap-2 font-medium">
            <RouteIcon className="w-4 h-4 text-emerald-800" />
            Estimasi Pengiriman ke Lokasi Anda: <strong className="tabular-nums">{routeSummary.distanceKm}</strong> · <strong className="tabular-nums">{routeSummary.durationMin}</strong> berkendara
          </span>
          {farmPlace && (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${farmPlace.lat},${farmPlace.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-emerald-900 underline"
            >
              Navigasi Turn-by-Turn
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {routeError && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2">
          {routeError}
        </p>
      )}

      <div className="w-full h-[380px] rounded-xl overflow-hidden border border-stone-200 bg-stone-100 relative">
        {!farmPlace ? (
          <div className="flex items-center justify-center h-full text-sm text-stone-500">
            Menentukan koordinat Desa ManggungJaya, Cilamaya Kulon...
          </div>
        ) : (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={{ lat: farmPlace.lat, lng: farmPlace.lng }}
            defaultZoom={14}
            gestureHandling="cooperative"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            <AdvancedMarker
              ref={markerRef}
              position={{ lat: farmPlace.lat, lng: farmPlace.lng }}
              onClick={() => setInfoOpen(true)}
              title={farmPlace.name}
            >
              <Pin
                background={settings.primaryColor || '#1E3F20'}
                borderColor="#ffffff"
                glyphColor="#ffffff"
                scale={1.15}
              />
            </AdvancedMarker>
            {infoOpen && marker && (
              <InfoWindow anchor={marker} onCloseClick={() => setInfoOpen(false)} maxWidth={260}>
                <div className="p-1 text-stone-900">
                  <p className="font-semibold text-sm">{farmPlace.name}</p>
                  <p className="text-xs text-stone-600 mt-1 leading-relaxed">{farmPlace.address}</p>
                  <p className="text-xs text-emerald-800 font-medium mt-1.5">
                    Buka Setiap Hari · 06:00 – 17:00 WIB
                  </p>
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        )}
      </div>
    </div>
  );
};

export const FarmLocationMap: React.FC<FarmLocationMapProps> = ({ settings }) => {
  if (!MAPS_API_KEY) {
    return (
      <div className="flex flex-col items-center justify-center h-[360px] rounded-xl border border-stone-200 bg-stone-100 p-6 text-center">
        <MapPin className="w-8 h-8 text-stone-500 mb-2" />
        <p className="text-sm font-medium text-stone-800">{settings.farmName}</p>
        <p className="text-xs text-stone-600 mt-1 max-w-md">{settings.addressText}</p>
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(settings.addressText)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-white"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Lihat Lokasi di Google Maps
        </a>
      </div>
    );
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="id" region="ID">
      <MapInner settings={settings} />
    </APIProvider>
  );
};
