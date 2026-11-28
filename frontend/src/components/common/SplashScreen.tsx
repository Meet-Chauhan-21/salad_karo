import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { LOGO } from './Logo';
import { useStoreSettings } from '@/hooks/useStoreSettings';

const SEEN_KEY = 'sk_splash_seen';
const LEAVES = ['🥗', '🥑', '🍅', '🥒', '🥕', '🍋', '🫑', '🥬'];
const SHOW_MS = 1700;

const alreadySeen = () => {
  try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch { return true; }
};

/**
 * Animated launch screen (like opening the Zomato / Swiggy app): the bowl pops in, veggies burst
 * out, the name and tagline slide up. Shown once per visit on storefront pages; can be switched
 * off in Admin → Home page & banners.
 */
const SplashScreen: React.FC = () => {
  const { pathname } = useLocation();
  const { settings } = useStoreSettings();
  const skip = pathname.startsWith('/admin') || pathname.startsWith('/staff') || pathname.startsWith('/orders/');
  const [show, setShow] = useState(() => !skip && !alreadySeen());
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!show) return;
    try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const t1 = setTimeout(() => setLeaving(true), reduce ? 400 : SHOW_MS);
    const t2 = setTimeout(() => setShow(false), (reduce ? 400 : SHOW_MS) + 450);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [show]);

  // Owner switched the splash off
  useEffect(() => { if (settings.splashEnabled === false && show) setShow(false); }, [settings.splashEnabled, show]);

  if (!show) return null;

  const tagline = settings.splashTagline || `Fresh salads in ${settings.estimatedDeliveryMins} minutes`;

  return (
    <div className="splash" data-leaving={leaving} role="presentation" onClick={() => setLeaving(true)}>
      <div className="flex flex-col items-center px-6 text-center">
        <div className="relative">
          {LEAVES.map((l, i) => {
            const a = (i / LEAVES.length) * Math.PI * 2;
            return (
              <span
                key={i}
                className="splash-leaf"
                style={{ ['--dx' as string]: `${Math.cos(a) * 140}px`, ['--dy' as string]: `${Math.sin(a) * 140}px`, ['--rot' as string]: `${(i % 2 ? 1 : -1) * 120}deg`, animationDelay: `${0.25 + i * 0.03}s` }}
              >
                {l}
              </span>
            );
          })}
          <span className="splash-ring" />
          <span className="splash-logo relative flex h-28 w-28 items-center justify-center rounded-[32px] bg-white shadow-[0_20px_50px_rgba(0,0,0,.25)]">
            <img src={LOGO.mark} alt="" className="h-20 w-20 object-contain" />
          </span>
        </div>
        <p className="splash-word mt-7 text-4xl font-extrabold tracking-tight">Salad<span className="text-[#FFE27A]">Karo</span></p>
        <p className="splash-tag mt-2 text-[15px] font-medium text-white/85">{tagline}</p>
        <div className="splash-dots mt-8" aria-hidden><span /><span /><span /></div>
      </div>
    </div>
  );
};

export default SplashScreen;
