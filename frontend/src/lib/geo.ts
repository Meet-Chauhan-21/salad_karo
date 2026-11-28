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
 * Gets the most accurate position possible (like ride-hailing apps).
 *
 *  - The clock for "good enough accuracy" starts only at the FIRST fix. Before, a 12 s timer also
 *    ran while the browser's "Allow location?" prompt was open, so people who took a few seconds
 *    to tap Allow got "Couldn't get a GPS fix" or a rough Wi-Fi position.
 *  - Phones usually report a rough network fix first and a precise GPS fix a few seconds later:
 *    we keep watching for up to `maxWaitMs` after the first fix and resolve as soon as accuracy
 *    is within `desiredAccuracy` metres.
 *  - `onProgress` receives every clearly better fix so the map can follow immediately.
 */
export const getPreciseLocation = (opts: {
  desiredAccuracy?: number;
  maxWaitMs?: number;
  /** Give up if no fix at all arrives in this time (permission prompt time excluded by the browser) */
  firstFixTimeoutMs?: number;
  onProgress?: (p: GeoPoint) => void;
} = {}): Promise<GeoPoint> => {
  const { desiredAccuracy = 20, maxWaitMs = 10000, firstFixTimeoutMs = 30000, onProgress } = opts;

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
    let refineTimer: ReturnType<typeof setTimeout> | undefined;
    // Safety net if the device never answers (GPS off on some Android phones)
    const firstFixTimer = setTimeout(() => {
      finish(() => (best ? resolve(best) : reject(new GeoError('timeout', GEO_ERROR_TEXT.timeout.title))));
    }, firstFixTimeoutMs);

    function finish(fn: () => void) {
      if (settled) return;
      settled = true;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      clearTimeout(firstFixTimer);
      clearTimeout(refineTimer);
      fn();
    }

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const p: GeoPoint = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        const isFirst = !best;
        // Only clearly better fixes move the map (avoids jitter between similar readings)
        const better = !best || (p.accuracy ?? Infinity) < (best.accuracy ?? Infinity) * 0.85;
        if (better) {
          best = p;
          onProgress?.(p);
        }
        if (isFirst) {
          clearTimeout(firstFixTimer);
          refineTimer = setTimeout(() => finish(() => resolve(best!)), maxWaitMs);
        }
        if ((best!.accuracy ?? Infinity) <= desiredAccuracy) finish(() => resolve(best!));
      },
      (err) => {
        // A later update failing after we already have a fix is fine — keep the fix.
        if (best && err.code !== err.PERMISSION_DENIED) return;
        const code: GeoErrorCode = err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.POSITION_UNAVAILABLE ? 'unavailable' : 'timeout';
        finish(() => (best && code !== 'denied' ? resolve(best) : reject(new GeoError(code, GEO_ERROR_TEXT[code].title))));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: firstFixTimeoutMs }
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

/** Backup reverse geocoder (no key needed) for when Nominatim is slow or rate-limits us. */
const reverseBigDataCloud = async (lat: number, lng: number, signal?: AbortSignal): Promise<ResolvedAddress> => {
  const res = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`, { signal });
  if (!res.ok) throw new Error('Could not fetch address');
  const d = await res.json();
  const admin: { name?: string; order?: number }[] = d?.localityInfo?.administrative || [];
  const fine = [...admin].sort((a, b) => (b.order || 0) - (a.order || 0)).map((a) => a.name).filter(Boolean) as string[];
  const area = d.locality || fine[0] || d.city || '';
  const city = d.city || d.principalSubdivision || '';
  const parts = [area, city !== area ? city : '', d.principalSubdivision, d.postcode].filter(Boolean);
  return { formattedAddress: parts.join(', '), area: area || 'Selected location', city, state: d.principalSubdivision || '', pincode: d.postcode || '' };
};

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

export const reverseGeocode = async (lat: number, lng: number, signal?: AbortSignal): Promise<ResolvedAddress> => {
  // ~1 m grid: tiny map nudges reuse the same lookup
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = reverseCache.get(key);
  if (cached) return cached;

  let resolved: ResolvedAddress;
  try {
    const url = `${NOMINATIM}/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=en`;
    const res = await withTimeout(fetch(url, { signal, headers: { Accept: 'application/json' } }), 6000);
    if (!res.ok) throw new Error('Could not fetch address');
    resolved = toResolved(await res.json());
    if (!resolved.formattedAddress) throw new Error('empty');
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
    resolved = await reverseBigDataCloud(lat, lng, signal);
  }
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

  let results: PlaceResult[] = [];
  try {
    let url = `${NOMINATIM}/search?format=jsonv2&q=${encodeURIComponent(q)}&countrycodes=in&addressdetails=1&limit=6&accept-language=en`;
    if (near) {
      const d = 0.6; // ~60 km bias box around the current point
      url += `&viewbox=${near.lng - d},${near.lat + d},${near.lng + d},${near.lat - d}`;
    }
    const res = await withTimeout(fetch(url, { signal, headers: { Accept: 'application/json' } }), 6000);
    if (!res.ok) throw new Error('Search failed');
    const data = await res.json();
    results = (Array.isArray(data) ? data : []).map((d: any) => {
      const r = toResolved(d);
      const [title, ...rest] = String(d.display_name || '').split(',');
      return { ...r, lat: Number(d.lat), lng: Number(d.lon), title: d.name || title, subtitle: rest.join(',').trim() };
    });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
  }
  // Backup: Photon (OpenStreetMap search-as-you-type), better with partial words
  if (!results.length) {
    try {
      const bias = near ? `&lat=${near.lat}&lon=${near.lng}` : '&lat=22.5&lon=78.9';
      const res = await withTimeout(fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8&lang=en${bias}`, { signal }), 6000);
      if (res.ok) {
        const data = await res.json();
        results = (data?.features || [])
          .filter((ft: any) => (ft?.properties?.countrycode || '').toUpperCase() === 'IN')
          .slice(0, 6)
          .map((ft: any) => {
            const p = ft.properties || {};
            const [lng, lat] = ft.geometry?.coordinates || [0, 0];
            const area = p.district || p.locality || p.suburb || p.city || '';
            const subtitle = [p.street, area, p.city, p.state, p.postcode].filter(Boolean).filter((v: string, i: number, arr: string[]) => arr.indexOf(v) === i).join(', ');
            return {
              title: p.name || p.street || area || q,
              subtitle,
              formattedAddress: [p.name, subtitle].filter(Boolean).join(', '),
              area: area || p.name || '',
              city: p.city || p.county || '',
              state: p.state || '',
              pincode: p.postcode || '',
              lat: Number(lat),
              lng: Number(lng),
            } as PlaceResult;
          });
      }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') throw e;
    }
  }
  if (results.length) searchCache.set(key, results);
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
