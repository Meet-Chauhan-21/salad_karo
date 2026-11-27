import { useCallback, useLayoutEffect, useRef, useState } from 'react';

export interface IndicatorRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * Measures the active item inside a container so a single highlight (underline, pill, sidebar
 * background) can glide to it instead of jumping. The first position is applied without animation.
 *
 * @param activeSelector CSS selector for the active item inside the container, e.g. '[aria-selected="true"]'
 * @param deps           re-measure when these change (active value, labels, collapsed state…)
 */
export const useSlidingIndicator = <T extends HTMLElement>(activeSelector: string, deps: unknown[]) => {
  const containerRef = useRef<T>(null);
  const [rect, setRect] = useState<IndicatorRect | null>(null);
  const [animate, setAnimate] = useState(false);

  const measure = useCallback(() => {
    const container = containerRef.current;
    const el = container?.querySelector<HTMLElement>(activeSelector);
    if (!container || !el) { setRect(null); return; }
    const c = container.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const next = { top: r.top - c.top + container.scrollTop, left: r.left - c.left + container.scrollLeft, width: r.width, height: r.height };
    setRect((prev) => (prev && prev.top === next.top && prev.left === next.left && prev.width === next.width && prev.height === next.height ? prev : next));
  }, [activeSelector]);

  useLayoutEffect(() => {
    measure();
    // Turn on transitions only after the first paint so it doesn't slide in from 0,0
    const raf = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure, ...deps]);

  // Follow layout changes (fonts loading, sidebar collapsing, counters changing width)
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    Array.from(container.children).forEach((child) => ro.observe(child));
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [measure]);

  return { containerRef, rect, animate, measure };
};
