import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { TILE_OPTIONS, TILE_URL } from '@/lib/mapTiles';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  kind: 'rider' | 'home' | 'kitchen';
  label?: string;
  /** Dim the marker (e.g. stale rider location) */
  muted?: boolean;
}

const ICON_HTML: Record<MapMarker['kind'], string> = {
  rider: '<span class="lm-pin lm-rider"><span class="lm-pulse"></span><span class="lm-emoji">🛵</span></span>',
  home: '<span class="lm-pin lm-home"><span class="lm-emoji">🏠</span></span>',
  kitchen: '<span class="lm-pin lm-kitchen"><span class="lm-emoji">🥗</span></span>',
};

const makeIcon = (m: MapMarker) => L.divIcon({
  className: `lm-icon${m.muted ? ' lm-muted' : ''}`,
  html: ICON_HTML[m.kind],
  iconSize: [44, 44],
  iconAnchor: [22, 22],
});

/**
 * Small Leaflet map with rider / home / kitchen markers. Markers glide to new positions
 * (live tracking) instead of jumping, and the view fits all markers once (and again when a
 * marker appears) without fighting the user's own panning.
 */
const LiveMap: React.FC<{ markers: MapMarker[]; className?: string; route?: boolean }> = ({ markers, className = '', route = true }) => {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<Map<string, L.Marker>>(new Map());
  const line = useRef<L.Polyline | null>(null);
  const fittedFor = useRef('');

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
    L.tileLayer(TILE_URL, TILE_OPTIONS).addTo(m);
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    m.setView([23.0225, 72.5714], 12);
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize({ pan: false }));
    ro.observe(el.current);
    const store = layers.current;
    return () => { ro.disconnect(); m.remove(); map.current = null; store.clear(); line.current = null; fittedFor.current = ''; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set<string>();
    markers.forEach((mk) => {
      seen.add(mk.id);
      const existing = layers.current.get(mk.id);
      if (existing) {
        const from = existing.getLatLng();
        if (from.lat !== mk.lat || from.lng !== mk.lng) glide(existing, from, L.latLng(mk.lat, mk.lng));
        existing.setIcon(makeIcon(mk));
      } else {
        const marker = L.marker([mk.lat, mk.lng], { icon: makeIcon(mk), keyboard: false });
        if (mk.label) marker.bindTooltip(mk.label, { direction: 'top', offset: [0, -20] });
        marker.addTo(m);
        layers.current.set(mk.id, marker);
      }
    });
    layers.current.forEach((marker, id) => { if (!seen.has(id)) { marker.remove(); layers.current.delete(id); } });

    // Dashed line rider → home
    const rider = markers.find((x) => x.kind === 'rider');
    const home = markers.find((x) => x.kind === 'home');
    const kitchen = markers.find((x) => x.kind === 'kitchen');
    const from = rider || kitchen;
    if (route && from && home) {
      const pts: L.LatLngExpression[] = [[from.lat, from.lng], [home.lat, home.lng]];
      if (line.current) line.current.setLatLngs(pts);
      else line.current = L.polyline(pts, { color: '#0C831F', weight: 4, opacity: 0.7, dashArray: '2 10', lineCap: 'round' }).addTo(m);
    } else if (line.current) {
      line.current.remove();
      line.current = null;
    }

    const key = markers.map((x) => x.id).sort().join('|');
    if (markers.length && key !== fittedFor.current) {
      fittedFor.current = key;
      if (markers.length === 1) m.setView([markers[0].lat, markers[0].lng], 15);
      else m.fitBounds(L.latLngBounds(markers.map((x) => [x.lat, x.lng] as [number, number])), { padding: [48, 48], maxZoom: 16 });
    }
  }, [markers, route]);

  return <div ref={el} className={`live-map relative z-0 overflow-hidden ${className}`} />;
};

/** Animates a marker between two points over ~1.2 s. */
function glide(marker: L.Marker, from: L.LatLng, to: L.LatLng) {
  const start = performance.now();
  const dur = 1200;
  const step = (t: number) => {
    const k = Math.min(1, (t - start) / dur);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    marker.setLatLng([from.lat + (to.lat - from.lat) * e, from.lng + (to.lng - from.lng) * e]);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export default LiveMap;
