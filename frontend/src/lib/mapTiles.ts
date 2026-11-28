/**
 * Map tiles used by every map in the app.
 * Default: CARTO "Voyager" — clean, light, Zomato/Swiggy-like style built on OpenStreetMap data,
 * served from a fast CDN. The old tile.openstreetmap.org servers rate-limit apps and often
 * left grey squares on the map. Override with VITE_MAP_TILE_URL / VITE_MAP_TILE_ATTRIBUTION.
 */
export const TILE_URL =
  (import.meta.env.VITE_MAP_TILE_URL as string) || 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

export const TILE_ATTRIBUTION =
  (import.meta.env.VITE_MAP_TILE_ATTRIBUTION as string) ||
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>';

export const TILE_OPTIONS = {
  maxZoom: 20,
  maxNativeZoom: 19,
  subdomains: 'abcd',
  attribution: TILE_ATTRIBUTION,
  detectRetina: false,
  crossOrigin: true as const,
  // keep a ring of tiles around the view so panning doesn't flash grey
  keepBuffer: 4,
};
