/**
 * Location helpers: precise GPS fix, permission state and geocoding (OpenStreetMap Nominatim).
 */

export interface GeoPoint {
  lat: number;
  lng: number;
  accuracy?: number; // metres
}

export interface ResolvedAddress {
  formattedAddress: string;
  area: string;     // short title shown in bold, e.g. "Navrangpura"
  city: string;
  state: string;
  pincode: string;
}

export type GeoErrorCode = 'denied' | 'unavailable' | 'timeout' | 'insecure' | 'unsupported';

export class GeoError extends Error {
  code: GeoErrorCode;
  constructor(code: GeoErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export const GEO_ERROR_TEXT: Record<GeoErrorCode, { title: string; body: string }> = {
  denied: {
    title: 'Location permission is blocked',
    body: 'Allow location access for this site: tap the 🔒 / ⓘ icon next to the address bar → Site settings → Location → Allow. Then tap “Try again”.',
  },
  unavailable: {
    title: 'Your device location is turned off',
    body: 'Turn on Location / GPS from your phone’s quick settings (swipe down from the top), then tap “Try again”.',
  },
  timeout: {
    title: 'Couldn’t get a GPS fix',
    body: 'Move near a window or open area and make sure Location is on, then try again. You can also move the pin on the map.',
  },
  insecure: {
    title: 'Location needs a secure connection',
    body: 'Open the site using https:// to use your current location. You can still search or move the pin on the map.',
  },
  unsupported: {
    title: 'Location not supported',
    body: 'Your browser does not support location. Please search for your area or move the pin on the map.',
  },
};

export type PermissionStateExt = PermissionState | 'unsupported';

/** Current geolocation permission ('granted' | 'prompt' | 'denied'). */
export const getLocationPermission = async (): Promise<PermissionStateExt> => {
  try {
    if (!navigator.permissions?.query) return 'unsupported';
    const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
    return status.state;
  } catch {
    return 'unsupported';
  }
};

export const watchLocationPermission = (cb: (s: PermissionStateExt) => void): (() => void) => {
  let status: PermissionStatus | null = null;
  const handler = () => status && cb(status.state);
  navigator.permissions?.query({ name: 'geolocation' as PermissionName })
    .then((s) => { status = s; cb(s.state); s.addEventListener('change', handler); })
    .catch(() => cb('unsupported'));
  return () => status?.removeEventListener('change', handler);
};

/**
 * Gets the most accurate position possible (like ride-hailing apps):
 * watches GPS for up to `maxWaitMs`, resolving early once accuracy <= `desiredAccuracy` metres.
 * `onProgress` receives every improving fix so the map can move immediately.
 */
export const getPreciseLocation = (opts: {
  desiredAccuracy?: number;
  maxWaitMs?: number;
  onProgress?: (p: GeoPoint) => void;
} = {}): Promise<GeoPoint> => {
  const { desiredAccuracy = 25, maxWaitMs = 12000, onProgress } = opts;

  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new GeoError('unsupported', GEO_ERROR_TEXT.unsupported.title));
      return;
    }
    if (!window.isSecureContext) {
      reject(new GeoError('insecure', GEO_ERROR_TEXT.insecure.title));
      return;
    }

    let best: GeoPoint | null = null;
    let settled = false;
    let watchId: number | null = null;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      clearTimeout(timer);
      fn();
    };

    const timer = setTimeout(() => {
      finish(() => (best ? resolve(best) : reject(new GeoError('timeout', GEO_ERROR_TEXT.timeout.title))));
    }, maxWaitMs);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const p: GeoPoint = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        if (!best || (p.accuracy ?? Infinity) < (best.accuracy ?? Infinity)) {
          best = p;
          onProgress?.(p);
        }
        if ((p.accuracy ?? Infinity) <= desiredAccuracy) finish(() => resolve(best!));
      },
      (err) => {
        // Keep waiting if we already have a fix and only a later update failed.
        if (best && err.code === err.TIMEOUT) return;
        const code: GeoErrorCode = err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.POSITION_UNAVAILABLE ? 'unavailable' : 'timeout';
        finish(() => (best ? resolve(best) : reject(new GeoError(code, GEO_ERROR_TEXT[code].title))));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs }
    );
  });
};

/* ------------------------------------------------------------------ */
/*  Geocoding (Nominatim). Results are cached to respect usage limits.  */
/* ------------------------------------------------------------------ */

const NOMINATIM = 'https://nominatim.openstreetmap.org';
const reverseCache = new Map<string, ResolvedAddress>();
const searchCache = new Map<string, PlaceResult[]>();

const pick = (a: Record<string, string>, keys: string[]) => keys.map((k) => a[k]).find(Boolean) || '';

const toResolved = (data: any): ResolvedAddress => {
  const a: Record<string, string> = data?.address || {};
  const road = pick(a, ['road', 'pedestrian', 'street', 'residential', 'footway']);
  const area = pick(a, ['neighbourhood', 'suburb', 'quarter', 'city_district', 'village', 'hamlet']);
  const city = pick(a, ['city', 'town', 'municipality', 'county', 'state_district', 'village']);
  const parts = [pick(a, ['amenity', 'building', 'shop', 'office']), a.house_number, road, area, city, a.state, a.postcode]
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i);
  return {
    formattedAddress: parts.join(', ') || data?.display_name || '',
    area: area || road || city || (data?.display_name || '').split(',')[0] || 'Selected location',
    city,
    state: a.state || '',
    pincode: a.postcode || '',
  };
};

export const reverseGeocode = async (lat: number, lng: number, signal?: AbortSignal): Promise<ResolvedAddress> => {
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = reverseCache.get(key);
  if (cached) return cached;

  const url = `${NOMINATIM}/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=en`;
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('Could not fetch address');
  const resolved = toResolved(await res.json());
  reverseCache.set(key, resolved);
  return resolved;
};

export interface PlaceResult extends ResolvedAddress {
  lat: number;
  lng: number;
  title: string;
  subtitle: string;
}

export const searchPlaces = async (query: string, near?: GeoPoint | null, signal?: AbortSignal): Promise<PlaceResult[]> => {
  const q = query.trim();
  if (q.length < 3) return [];
  const key = `${q.toLowerCase()}|${near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : ''}`;
  const cached = searchCache.get(key);
  if (cached) return cached;

  let url = `${NOMINATIM}/search?format=jsonv2&q=${encodeURIComponent(q)}&countrycodes=in&addressdetails=1&limit=6&accept-language=en`;
  if (near) {
    const d = 0.6; // ~60 km bias box around the current point
    url += `&viewbox=${near.lng - d},${near.lat + d},${near.lng + d},${near.lat - d}`;
  }
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('Search failed');
  const data = await res.json();
  const results: PlaceResult[] = (Array.isArray(data) ? data : []).map((d: any) => {
    const r = toResolved(d);
    const [title, ...rest] = String(d.display_name || '').split(',');
    return { ...r, lat: Number(d.lat), lng: Number(d.lon), title: d.name || title, subtitle: rest.join(',').trim() };
  });
  searchCache.set(key, results);
  return results;
};

export const distanceKm = (a: GeoPoint, b: GeoPoint) => {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

export const googleMapsLink = (lat?: number, lng?: number) =>
  lat != null && lng != null ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : '';
