import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ArrowLeft, X, Search, LocateFixed, Crosshair, MapPin, Home, Briefcase, MapPinned, Loader2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth, SavedAddress } from '@/contexts/AuthContext';
import { DeliveryLocation, addressToLocation } from '@/contexts/LocationContext';
import {
  GEO_ERROR_TEXT, GeoError, GeoErrorCode, GeoPoint, PermissionStateExt, PlaceResult, ResolvedAddress,
  getPreciseLocation, reverseGeocode, searchPlaces, watchLocationPermission,
} from '@/lib/geo';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { useStoreSettings } from '@/hooks/useStoreSettings';
import { TILE_OPTIONS, TILE_URL } from '@/lib/mapTiles';

interface Props {
  initial: DeliveryLocation | null;
  requireDetails: boolean;
  autoDetect: boolean;
  onClose: () => void;
  onConfirm: (loc: DeliveryLocation) => void;
}

type Step = 'search' | 'map' | 'details';

const FALLBACK_CENTER: GeoPoint = { lat: 23.0225, lng: 72.5714 };
/** Same point for our purposes (~0.1 m) — avoids re-running address lookups for identical centres. */
const samePoint = (a: GeoPoint, b: GeoPoint) => Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lng - b.lng) < 1e-6;

const LABELS: { key: 'Home' | 'Work' | 'Other'; icon: React.ElementType }[] = [
  { key: 'Home', icon: Home },
  { key: 'Work', icon: Briefcase },
  { key: 'Other', icon: MapPinned },
];

const labelIcon = (label?: string) => (label === 'Work' ? Briefcase : label === 'Other' ? MapPinned : Home);

const LocationPicker: React.FC<Props> = ({ initial, requireDetails, autoDetect, onClose, onConfirm }) => {
  const { user, setUser } = useAuth();
  const { settings } = useStoreSettings();

  const startCenter: GeoPoint =
    initial?.lat != null && initial?.lng != null ? { lat: initial.lat, lng: initial.lng }
      : settings.storeLat != null && settings.storeLng != null ? { lat: settings.storeLat, lng: settings.storeLng }
        : FALLBACK_CENTER;

  const [step, setStep] = useState<Step>(autoDetect ? 'map' : 'search');
  const [center, setCenter] = useState<GeoPoint>(startCenter);
  const [isDragging, setIsDragging] = useState(false);
  const [resolved, setResolved] = useState<ResolvedAddress | null>(null);
  const [resolving, setResolving] = useState(false);

  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<GeoErrorCode | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [permission, setPermission] = useState<PermissionStateExt>('prompt');

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [searching, setSearching] = useState(false);

  const [houseNo, setHouseNo] = useState(initial?.houseNo || '');
  const [landmark, setLandmark] = useState(initial?.landmark || '');
  const [label, setLabel] = useState<'Home' | 'Work' | 'Other'>(((initial?.label as any) || 'Home'));
  const [saveAddress, setSaveAddress] = useState(true);
  const [saving, setSaving] = useState(false);
  const [detailsError, setDetailsError] = useState('');

  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const accuracyCircle = useRef<L.Circle | null>(null);
  const userDot = useRef<L.Marker | null>(null);
  const pendingView = useRef<{ p: GeoPoint; zoom: number } | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);

  /** Updates the centre only when it really moved (a new object every time re-ran the address lookup). */
  const updateCenter = useCallback((p: GeoPoint) => {
    setCenter((prev) => (samePoint(prev, p) ? prev : p));
  }, []);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  useEffect(() => watchLocationPermission(setPermission), []);

  /* ------------------------------- Map ------------------------------- */
  useEffect(() => {
    if (step !== 'map' || !mapEl.current || mapRef.current) return;
    const el = mapEl.current;
    const start = pendingView.current || { p: center, zoom: initial?.lat != null ? 17 : 15 };
    const map = L.map(el, { center: [start.p.lat, start.p.lng], zoom: start.zoom, zoomControl: false, attributionControl: true, zoomSnap: 0.5 });
    const tiles = L.tileLayer(TILE_URL, TILE_OPTIONS).addTo(map);
    let tileErrors = 0;
    tiles.on('tileerror', () => { tileErrors += 1; if (tileErrors > 6) setTilesFailed(true); });
    tiles.on('load', () => setTilesFailed(false));
    // Only real finger / mouse movement lifts the pin. Programmatic moves (GPS, search, resize)
    // used to toggle this too, which flickered the address and re-ran lookups in a loop.
    map.on('dragstart', () => setIsDragging(true));
    map.on('zoomstart', () => setIsDragging(true));
    map.on('moveend', () => {
      setIsDragging(false);
      const c = map.getCenter();
      updateCenter({ lat: c.lat, lng: c.lng });
    });
    mapRef.current = map;
    pendingView.current = null;

    // Keep Leaflet in sync with the container size (the sheet animates in, keyboards open…),
    // but only when the size really changed, and keep the same centre under the fixed pin.
    let last = { w: el.clientWidth, h: el.clientHeight };
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h || (w === last.w && h === last.h)) return;
      last = { w, h };
      const target = map.getCenter();
      map.invalidateSize({ pan: false });
      map.setView(target, map.getZoom(), { animate: false });
    });
    ro.observe(el);
    // First paint inside an animating dialog can measure 0 px: fix it on the next frames
    const raf = requestAnimationFrame(() => map.invalidateSize({ pan: false }));
    const t = setTimeout(() => map.invalidateSize({ pan: false }), 350);

    const c = map.getCenter();
    updateCenter({ lat: c.lat, lng: c.lng });
    return () => {
      cancelAnimationFrame(raf); clearTimeout(t); ro.disconnect(); map.remove();
      mapRef.current = null; accuracyCircle.current = null; userDot.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const flyTo = (p: GeoPoint, zoom = 18) => {
    const map = mapRef.current;
    if (map) {
      const far = map.distance(map.getCenter(), [p.lat, p.lng]) > 3000;
      // long jumps: no animation (animating across a city loads hundreds of tiles)
      map.setView([p.lat, p.lng], zoom, { animate: !far });
    } else {
      pendingView.current = { p, zoom };
      updateCenter(p);
    }
  };

  // Reverse-geocode when the pin settles (debounced; identical centres never re-run)
  useEffect(() => {
    if (step !== 'map' || isDragging) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setResolving(true);
      try {
        setResolved(await reverseGeocode(center.lat, center.lng, ctrl.signal));
      } catch (e: any) {
        if (e?.name !== 'AbortError') setResolved({ formattedAddress: `${center.lat.toFixed(5)}, ${center.lng.toFixed(5)}`, area: 'Pinned location', city: '', state: '', pincode: '' });
      } finally {
        if (!ctrl.signal.aborted) setResolving(false);
      }
    }, 500);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [center, isDragging, step]);

  /** Blue dot = where the phone really is; the black pin = where we deliver. */
  const showAccuracy = useCallback((p: GeoPoint) => {
    const map = mapRef.current;
    if (!map) return;
    accuracyCircle.current?.remove();
    accuracyCircle.current = null;
    if (p.accuracy && p.accuracy < 3000) {
      accuracyCircle.current = L.circle([p.lat, p.lng], { radius: p.accuracy, color: '#1A73E8', weight: 1, fillColor: '#1A73E8', fillOpacity: 0.1, interactive: false }).addTo(map);
    }
    if (userDot.current) userDot.current.setLatLng([p.lat, p.lng]);
    else userDot.current = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: '<span class="lp-user-dot"></span>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, keyboard: false }).addTo(map);
  }, []);

  /* ------------------------------- GPS ------------------------------- */
  const locate = useCallback(async () => {
    setGpsError(null);
    setLocating(true);
    setStep('map');
    try {
      let moved = false;
      const p = await getPreciseLocation({
        desiredAccuracy: 20,
        maxWaitMs: 10000,
        onProgress: (fix) => {
          setAccuracy(fix.accuracy ?? null);
          // zoom closer as the fix gets more precise
          flyTo(fix, (fix.accuracy ?? 999) <= 60 ? 18 : (fix.accuracy ?? 999) <= 300 ? 17 : 15);
          moved = true;
          // wait for the map to exist when the map step was just opened
          setTimeout(() => showAccuracy(fix), mapRef.current ? 0 : 250);
        },
      });
      setAccuracy(p.accuracy ?? null);
      if (!moved) flyTo(p);
      setTimeout(() => showAccuracy(p), mapRef.current ? 0 : 250);
    } catch (e) {
      setGpsError(e instanceof GeoError ? e.code : 'unavailable');
    } finally {
      setLocating(false);
    }
  }, [showAccuracy]);

  const autoTried = useRef(false);
  useEffect(() => {
    if (autoDetect && !autoTried.current) { autoTried.current = true; locate(); }
  }, [autoDetect, locate]);

  // The customer allowed location in the browser settings while the error was showing → try again
  const prevPermission = useRef(permission);
  useEffect(() => {
    if (prevPermission.current !== 'granted' && permission === 'granted' && gpsError === 'denied') locate();
    prevPermission.current = permission;
  }, [permission, gpsError, locate]);

  /* ------------------------------ Search ------------------------------ */
  useEffect(() => {
    if (query.trim().length < 3) { setResults([]); return; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setSearching(true);
      try { setResults(await searchPlaces(query, center, ctrl.signal)); }
      catch (e: any) { if (e?.name !== 'AbortError') setResults([]); }
      finally { if (!ctrl.signal.aborted) setSearching(false); }
    }, 500);
    return () => { clearTimeout(t); ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const pickResult = (p: PlaceResult) => {
    setAccuracy(null);
    setGpsError(null);
    setStep('map');
    flyTo(p, 17);
  };

  /* ------------------------------ Confirm ------------------------------ */
  const buildLocation = (): DeliveryLocation => ({
    lat: Number(center.lat.toFixed(6)),
    lng: Number(center.lng.toFixed(6)),
    accuracy: accuracy ?? undefined,
    formattedAddress: resolved?.formattedAddress || `${center.lat.toFixed(5)}, ${center.lng.toFixed(5)}`,
    area: resolved?.area,
    city: resolved?.city,
    state: resolved?.state,
    pincode: resolved?.pincode,
    houseNo: houseNo.trim(),
    landmark: landmark.trim(),
    label,
  });

  const confirmPin = () => {
    if (resolving || isDragging || !resolved) return;
    if (requireDetails) setStep('details');
    else onConfirm(buildLocation());
  };

  const saveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!houseNo.trim()) { setDetailsError('Enter your house / flat / floor number'); return; }
    const loc = buildLocation();
    if (user && saveAddress) {
      setSaving(true);
      try {
        const data = await apiJson(API_ENDPOINTS.ADDRESSES, { method: 'POST', body: { ...loc, isDefault: !user.addresses?.length } });
        setUser(data.user);
        loc.addressId = data.address?._id;
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'Could not save address');
      } finally {
        setSaving(false);
      }
    }
    onConfirm(loc);
  };

  const errorInfo = gpsError ? GEO_ERROR_TEXT[gpsError] : null;
  const saved = user?.addresses || [];
  const title = step === 'search' ? 'Select a location' : step === 'map' ? 'Confirm delivery location' : 'Add address details';

  return (
    <div className="fixed inset-0 z-[1200] flex items-end justify-center bg-black/50 sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="lp-sheet relative flex w-full flex-col overflow-hidden bg-white sm:max-w-lg sm:rounded-2xl">
        {/* Header */}
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-ink-200 px-2">
          <button
            onClick={step === 'search' ? onClose : step === 'map' ? () => setStep('search') : () => setStep('map')}
            className="flex h-10 w-10 items-center justify-center rounded-full text-ink-900 hover:bg-ink-100"
            aria-label={step === 'search' ? 'Close' : 'Back'}
          >
            {step === 'search' ? <X className="h-5 w-5" /> : <ArrowLeft className="h-5 w-5" />}
          </button>
          <h2 className="text-[17px] font-extrabold text-ink-900">{title}</h2>
        </header>

        {/* ---------------- Search step ---------------- */}
        {step === 'search' && (
          <div className="flex-1 overflow-y-auto">
            <div className="p-4">
              <label className="flex h-12 items-center gap-3 rounded-lg border border-ink-300 px-3.5 focus-within:border-brand-600 focus-within:ring-1 focus-within:ring-brand-600">
                <Search className="h-5 w-5 shrink-0 text-ink-500" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search for area, street name…"
                  className="h-full w-full bg-transparent text-[15px] text-ink-900 outline-none placeholder:text-ink-400"
                />
                {searching ? <Loader2 className="h-4 w-4 animate-spin text-ink-400" /> : query && <button onClick={() => setQuery('')} aria-label="Clear"><X className="h-4 w-4 text-ink-500" /></button>}
              </label>
            </div>

            {query.trim().length >= 3 ? (
              <ul className="border-t border-ink-200">
                {results.map((r, i) => (
                  <li key={`${r.lat}-${r.lng}-${i}`}>
                    <button onClick={() => pickResult(r)} className="flex w-full items-start gap-4 border-b border-ink-200 px-5 py-4 text-left hover:bg-ink-50">
                      <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-ink-500" strokeWidth={1.8} />
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-semibold text-ink-900">{r.title}</span>
                        <span className="block truncate text-sm text-ink-500">{r.subtitle}</span>
                      </span>
                    </button>
                  </li>
                ))}
                {!searching && results.length === 0 && <li className="px-5 py-6 text-sm text-ink-500">No results. Try a nearby landmark, or use your current location.</li>}
              </ul>
            ) : (
              <>
                <button onClick={locate} className="flex w-full items-center gap-4 border-y border-ink-200 px-5 py-4 text-left hover:bg-ink-50">
                  <Crosshair className="h-5 w-5 shrink-0 text-brand-600" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold text-brand-600">Use my current location</span>
                    <span className="block text-sm text-ink-500">{permission === 'denied' ? 'Location permission is blocked' : 'Using GPS'}</span>
                  </span>
                </button>

                {saved.length > 0 && (
                  <div className="pt-5">
                    <p className="px-5 pb-2 text-xs font-bold uppercase tracking-wider text-ink-500">Saved addresses</p>
                    <ul>
                      {saved.map((a: SavedAddress) => {
                        const Icon = labelIcon(a.label);
                        return (
                          <li key={a._id}>
                            <button onClick={() => onConfirm(addressToLocation(a))} className="flex w-full items-start gap-4 border-b border-ink-200 px-5 py-4 text-left hover:bg-ink-50">
                              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-ink-600" strokeWidth={1.8} />
                              <span className="min-w-0">
                                <span className="block text-[15px] font-bold text-ink-900">{a.label}</span>
                                <span className="line-clamp-2 block text-sm text-ink-500">{[a.houseNo, a.formattedAddress].filter(Boolean).join(', ')}</span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ---------------- Map step ---------------- */}
        {step === 'map' && (
          <>
            <div className="relative flex-1">
              <div ref={mapEl} className="absolute inset-0 z-0 bg-[#F2EFE9]" />
              {tilesFailed && (
                <div className="absolute inset-x-3 top-3 z-[600] rounded-lg bg-white/95 px-3 py-2 text-xs font-semibold text-ink-700 shadow-raise">
                  Map pictures are slow on this network — you can still move the pin or search your address.
                </div>
              )}

              {/* Centre pin */}
              <div className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2 -translate-y-full">
                <div className={`flex flex-col items-center transition-transform duration-150 ${isDragging ? '-translate-y-2' : ''}`}>
                  {!isDragging && (
                    <div className="mb-2 whitespace-nowrap rounded-lg bg-ink-900 px-3 py-2 text-center text-white shadow-raise">
                      <p className="text-[13px] font-bold leading-tight">Your order will be delivered here</p>
                      <p className="text-[11px] text-white/70">Move the pin to your exact location</p>
                    </div>
                  )}
                  <svg width="34" height="44" viewBox="0 0 34 44" aria-hidden>
                    <path d="M17 0C7.6 0 0 7.5 0 16.8 0 29.4 17 44 17 44s17-14.6 17-27.2C34 7.5 26.4 0 17 0z" fill="#02060C" />
                    <circle cx="17" cy="16.5" r="6" fill="#fff" />
                  </svg>
                </div>
              </div>
              <span className="pointer-events-none absolute left-1/2 top-1/2 z-[499] h-1.5 w-3 -translate-x-1/2 rounded-full bg-black/30" />

              <button
                onClick={locate}
                disabled={locating}
                className="absolute bottom-4 right-4 z-[600] flex h-11 items-center gap-2 rounded-full border border-ink-200 bg-white px-4 text-sm font-bold text-brand-600 shadow-raise"
                aria-label="Locate me"
              >
                {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                {locating ? 'Locating…' : 'Locate me'}
              </button>
            </div>

            <div className="shrink-0 border-t border-ink-200 bg-white px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-4 shadow-sheet">
              {errorInfo && (
                <div className="mb-4 flex gap-3 rounded-lg border border-ink-200 bg-ink-50 p-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-ink-700" />
                  <div className="min-w-0 text-sm">
                    <p className="font-bold text-ink-900">{errorInfo.title}</p>
                    <p className="mt-0.5 text-ink-600">{errorInfo.body}</p>
                    <button onClick={locate} className="btn-link mt-2">Try again</button>
                  </div>
                </div>
              )}

              <div className="flex min-h-[76px] items-start gap-3">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-ink-900" />
                <div className="min-w-0 flex-1">
                  {resolving || isDragging || !resolved ? (
                    <div className="space-y-2 py-0.5">
                      <div className="h-4 w-2/5 animate-pulse rounded bg-ink-200" />
                      <div className="h-3 w-4/5 animate-pulse rounded bg-ink-100" />
                    </div>
                  ) : (
                    <>
                      <p className="truncate text-[17px] font-extrabold text-ink-900">{resolved.area}</p>
                      <p className="line-clamp-2 text-sm text-ink-500">{resolved.formattedAddress}</p>
                    </>
                  )}
                  <p className={`mt-1 h-4 text-xs ${accuracy != null && accuracy > 80 ? 'font-semibold text-amber-700' : 'text-ink-500'}`}>
                    {locating ? 'Finding your exact location…' : accuracy != null ? `GPS accuracy ±${Math.round(accuracy)} m${accuracy > 80 ? ' · drag the map to put the pin on your door' : ''}` : ''}
                  </p>
                </div>
                <button onClick={() => setStep('search')} className="btn-link shrink-0 pt-1">Change</button>
              </div>

              <button onClick={confirmPin} disabled={resolving || isDragging || !resolved} className="btn btn-lg btn-primary mt-4 w-full">
                {requireDetails ? 'Confirm & add details' : 'Confirm location'}
              </button>
            </div>
          </>
        )}

        {/* ---------------- Details step ---------------- */}
        {step === 'details' && (
          <form onSubmit={saveDetails} className="flex flex-1 flex-col overflow-y-auto">
            <div className="flex-1 space-y-5 p-5">
              <div className="flex items-start gap-3 rounded-lg bg-ink-50 p-3.5">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-ink-900" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-ink-900">{resolved?.area}</p>
                  <p className="line-clamp-2 text-sm text-ink-500">{resolved?.formattedAddress}</p>
                </div>
                <button type="button" onClick={() => setStep('map')} className="btn-link shrink-0 pt-0.5">Change</button>
              </div>

              <div>
                <label className="field-label" htmlFor="lp-house">House / flat / floor no.</label>
                <input id="lp-house" autoFocus className={`field ${detailsError ? 'field-error' : ''}`} value={houseNo} maxLength={120} onChange={(e) => { setHouseNo(e.target.value); setDetailsError(''); }} placeholder="e.g. B-402, Shivalik Heights" />
                {detailsError && <p className="mt-1 text-sm text-red-600">{detailsError}</p>}
              </div>
              <div>
                <label className="field-label" htmlFor="lp-landmark">Landmark <span className="font-normal text-ink-400">(optional)</span></label>
                <input id="lp-landmark" className="field" value={landmark} maxLength={160} onChange={(e) => setLandmark(e.target.value)} placeholder="e.g. Near City Gold cinema" />
              </div>
              <div>
                <p className="field-label">Save as</p>
                <div className="flex gap-2">
                  {LABELS.map(({ key, icon: Icon }) => (
                    <button key={key} type="button" onClick={() => setLabel(key)} className={`chip ${label === key ? 'chip-active' : ''}`} aria-pressed={label === key}>
                      <Icon className="h-4 w-4" /> {key}
                    </button>
                  ))}
                </div>
              </div>
              {user && (
                <label className="flex cursor-pointer items-center gap-2.5 text-sm text-ink-700">
                  <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} className="h-4 w-4 accent-brand-600" />
                  Save this address for future orders
                </label>
              )}
            </div>
            <div className="border-t border-ink-200 p-5 pb-[max(20px,env(safe-area-inset-bottom))]">
              <button type="submit" disabled={saving} className="btn btn-lg btn-primary w-full">{saving && <Loader2 className="h-4 w-4 animate-spin" />} Save address</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default LocationPicker;
