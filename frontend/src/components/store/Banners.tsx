import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Copy, TicketPercent, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Banner, Coupon } from '@/hooks/useStorefront';
import { couponHeadline } from '@/hooks/useStorefront';
import { imgUrl, onImgError } from '@/lib/image';
import AnimatedBanner, { type BannerVariant } from './AnimatedBanner';

/** Code saved here is applied automatically at checkout. */
export const PREFERRED_COUPON_KEY = 'sk_coupon';

const saveCoupon = (code?: string) => {
  if (!code) return;
  try { sessionStorage.setItem(PREFERRED_COUPON_KEY, code); } catch { /* ignore */ }
  toast.success(`${code} saved — it will be applied at checkout`);
};

/** Internal paths use the router, https links open in a new tab, empty links render a plain block. */
export const SmartLink: React.FC<{ to?: string; className?: string; children: React.ReactNode; ariaLabel?: string; onClick?: () => void }> = ({ to, className, children, ariaLabel, onClick }) => {
  if (!to) return onClick
    ? <button type="button" onClick={onClick} className={`block w-full text-left ${className || ''}`} aria-label={ariaLabel}>{children}</button>
    : <div className={className}>{children}</div>;
  if (/^https?:\/\//i.test(to)) return <a href={to} target="_blank" rel="noopener noreferrer" className={className} aria-label={ariaLabel} onClick={onClick}>{children}</a>;
  return <Link to={to} className={className} aria-label={ariaLabel} onClick={onClick}>{children}</Link>;
};

/** Desktop image + optional phone image (GIFs keep animating). */
const BannerPicture: React.FC<{ banner: Banner; width: number; className?: string; eager?: boolean }> = ({ banner, width, className = '', eager }) => (
  <picture>
    {banner.mobileImage && <source media="(max-width: 767px)" srcSet={imgUrl(banner.mobileImage, 900)} />}
    <img
      src={imgUrl(banner.image, width)}
      alt={banner.title || 'Offer'}
      loading={eager ? 'eager' : 'lazy'}
      onError={onImgError}
      className={className}
    />
  </picture>
);

const TextOverlay: React.FC<{ banner: Banner; large?: boolean }> = ({ banner, large }) =>
  banner.showText && (banner.title || banner.subtitle || banner.ctaLabel) ? (
    <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-black/20 to-transparent p-4 text-white md:p-8">
      {banner.title && <p className={`ab-rise font-extrabold leading-tight tracking-tight ${large ? 'text-2xl md:text-4xl' : 'text-lg'}`}>{banner.title}</p>}
      {banner.subtitle && <p className={`ab-rise mt-1 text-white/85 ${large ? 'text-sm md:text-lg' : 'text-[13px]'}`} style={{ animationDelay: '.12s' }}>{banner.subtitle}</p>}
      {banner.ctaLabel && <span className="ab-pop mt-3 inline-flex w-fit items-center gap-1 rounded-lg bg-white px-3.5 py-2 text-sm font-bold text-ink-900" style={{ animationDelay: '.25s' }}>{banner.ctaLabel} <ChevronRight className="h-4 w-4" /></span>}
    </div>
  ) : null;

/** One banner (picture or animated) filling its box. */
const BannerBody: React.FC<{ banner: Banner; variant: BannerVariant; active?: boolean; eager?: boolean; imgClass: string; width: number }> = ({ banner, variant, active = true, eager, imgClass, width }) =>
  banner.kind === 'animated' ? (
    <AnimatedBanner banner={banner} variant={variant} active={active} className="h-full w-full" />
  ) : (
    <>
      <div className="h-full w-full overflow-hidden">
        <BannerPicture key={active ? 'on' : 'off'} banner={banner} width={width} eager={eager} className={`${imgClass} ${active && variant === 'hero' ? 'ab-kenburns' : ''}`} />
      </div>
      <TextOverlay key={active ? 't-on' : 't-off'} banner={banner} large={variant !== 'offer'} />
    </>
  );

const SLIDE_MS = { image: 5000, animated: 6500 };

/**
 * Top-of-home slider (Zomato / Swiggy style): swipe on phones, arrows on desktop, story-style
 * progress pills, auto-advance (pauses on hover / touch / hidden tab), animated slides replay
 * their entrance each time they come into view.
 */
export const HeroCarousel: React.FC<{ banners: Banner[] }> = ({ banners }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const resumeTimer = useRef<number>();
  const count = banners.length;
  const current = banners[index];
  const duration = current?.kind === 'animated' ? SLIDE_MS.animated : SLIDE_MS.image;
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const go = useCallback((i: number) => {
    const el = ref.current;
    if (!el || !count) return;
    const next = (i + count) % count;
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
  }, [count]);

  useEffect(() => {
    if (count < 2 || paused || reduce) return;
    const t = window.setTimeout(() => { if (document.visibilityState === 'visible') go(index + 1); }, duration);
    return () => clearTimeout(t);
  }, [count, paused, index, go, duration, reduce]);

  useEffect(() => () => clearTimeout(resumeTimer.current), []);

  if (!count) return null;

  const onTouchEnd = () => {
    clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => setPaused(false), 2500);
  };

  return (
    <div className="group relative" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onTouchStart={() => setPaused(true)} onTouchEnd={onTouchEnd}>
      <div
        ref={ref}
        onScroll={(e) => { const el = e.currentTarget; const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if (i !== index) setIndex(i); }}
        className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto rounded-2xl bg-ink-100 md:rounded-3xl"
        aria-roledescription="carousel"
      >
        {banners.map((b, i) => (
          <SmartLink key={b._id} to={b.link} ariaLabel={b.title || `Banner ${i + 1}`} onClick={b.couponCode ? () => saveCoupon(b.couponCode) : undefined}
            className="relative block aspect-[16/9] w-full shrink-0 snap-center overflow-hidden sm:aspect-[2/1] md:aspect-[16/5]">
            <BannerBody banner={b} variant="hero" active={i === index} eager={i === 0} width={1600} imgClass="h-full w-full object-cover" />
          </SmartLink>
        ))}
      </div>

      {count > 1 && (
        <>
          <button onClick={() => go(index - 1)} className="absolute left-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-ink-800 shadow-card opacity-0 transition group-hover:opacity-100 md:flex" aria-label="Previous banner">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button onClick={() => go(index + 1)} className="absolute right-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-ink-800 shadow-card opacity-0 transition group-hover:opacity-100 md:flex" aria-label="Next banner">
            <ChevronRight className="h-5 w-5" />
          </button>
          <div className="mt-3 flex justify-center gap-1.5">
            {banners.map((b, i) => (
              <button key={b._id} onClick={() => go(i)} aria-label={`Show banner ${i + 1}`} aria-current={i === index}
                className={`relative h-1.5 overflow-hidden rounded-full bg-ink-200 transition-all duration-300 ${i === index ? 'w-8' : 'w-1.5'}`}>
                {i === index && (
                  <span
                    key={`${index}-${paused}`}
                    className={`absolute inset-0 rounded-full bg-ink-800 ${paused || reduce ? '' : 'hero-progress'}`}
                    style={{ animationDuration: `${duration}ms` }}
                  />
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

/** Full-width banner between home sections (pictures keep their own shape). */
export const StripBanner: React.FC<{ banner: Banner }> = ({ banner }) => (
  <SmartLink to={banner.link} ariaLabel={banner.title || 'Offer'} onClick={banner.couponCode ? () => saveCoupon(banner.couponCode) : undefined}
    className={`relative block overflow-hidden rounded-2xl bg-ink-100 md:rounded-3xl ${banner.kind === 'animated' ? 'aspect-[16/7] md:aspect-[16/4]' : ''}`}>
    <BannerBody banner={banner} variant="strip" width={1600} imgClass="max-h-[420px] w-full object-cover" />
  </SmartLink>
);

/** Offer card for the "Offers for you" row. */
export const OfferBannerCard: React.FC<{ banner: Banner }> = ({ banner }) => (
  <SmartLink to={banner.link} ariaLabel={banner.title || 'Offer'} onClick={banner.couponCode ? () => saveCoupon(banner.couponCode) : undefined}
    className="relative block aspect-[16/9] w-[280px] shrink-0 snap-start overflow-hidden rounded-2xl bg-ink-100 transition-transform duration-200 hover:-translate-y-0.5 sm:w-[340px]">
    <BannerBody banner={banner} variant="offer" width={700} imgClass="h-full w-full object-cover" />
  </SmartLink>
);

/** Zomato-style coupon ticket. Tap = copy the code and pre-apply it at checkout. */
export const CouponTicket: React.FC<{ coupon: Coupon; compact?: boolean }> = ({ coupon, compact }) => {
  const use = () => {
    saveCoupon(coupon.code);
    navigator.clipboard?.writeText(coupon.code).catch(() => {});
  };
  return (
    <button
      type="button"
      onClick={use}
      className={`flex shrink-0 snap-start items-stretch overflow-hidden rounded-2xl border border-ink-200 bg-white text-left transition-all hover:-translate-y-0.5 hover:border-brand-600 hover:shadow-card ${compact ? 'w-full' : 'w-[280px] sm:w-[300px]'}`}
    >
      <span className="flex w-12 shrink-0 items-center justify-center bg-brand-600 text-white">
        <TicketPercent className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1 border-l border-dashed border-ink-200 px-3.5 py-3">
        <span className="block truncate text-[15px] font-extrabold text-ink-900">{couponHeadline(coupon)}</span>
        <span className="mt-0.5 block truncate text-xs text-ink-500">{coupon.description}</span>
        <span className="mt-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-brand-700">
          <span className="rounded border border-dashed border-brand-600 px-1.5 py-0.5">{coupon.code}</span>
          <Copy className="h-3.5 w-3.5" /> Tap to use
        </span>
      </span>
    </button>
  );
};

const POPUP_SEEN_KEY = 'sk_popup_seen';

/**
 * Full-screen promo when the app opens (once per visit per banner), like the festive popups
 * in the Zomato app. Waits for the splash screen to finish and only shows on the home page.
 */
export const PromoPopup: React.FC<{ banners: Banner[]; delayMs?: number }> = ({ banners, delayMs = 900 }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const banner = banners[0];
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const seenKey = banner ? `${banner._id}:${banner.updatedAt || ''}` : '';

  useEffect(() => {
    if (!banner || pathname !== '/') return;
    let seen = '';
    try { seen = sessionStorage.getItem(POPUP_SEEN_KEY) || ''; } catch { /* ignore */ }
    if (seen === seenKey) return;
    const t = setTimeout(() => {
      // wait for the splash screen to finish
      if (document.querySelector('.splash')) { setTimeout(() => setOpen(true), 1600); return; }
      setOpen(true);
    }, delayMs);
    return () => clearTimeout(t);
  }, [banner, seenKey, pathname, delayMs]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  if (!banner || !open) return null;

  function close() {
    try { sessionStorage.setItem(POPUP_SEEN_KEY, seenKey); } catch { /* ignore */ }
    setClosing(true);
    setTimeout(() => { setOpen(false); setClosing(false); }, 220);
  }

  const act = () => {
    if (banner.couponCode) saveCoupon(banner.couponCode);
    close();
    if (banner.link) {
      if (/^https?:\/\//i.test(banner.link)) window.open(banner.link, '_blank', 'noopener');
      else navigate(banner.link);
    }
  };

  return createPortal(
    <div className={`fixed inset-0 z-[1500] flex items-center justify-center bg-black/60 p-5 backdrop-blur-[2px] transition-opacity duration-200 ${closing ? 'opacity-0' : 'animate-fade-in'}`} role="dialog" aria-modal="true" aria-label={banner.title || 'Offer'} onClick={close}>
      <div className={`relative w-full max-w-[360px] ${closing ? 'scale-95' : 'success-pop'} transition-transform`} onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={act} className="block w-full overflow-hidden rounded-[28px] text-left shadow-[0_24px_60px_rgba(0,0,0,.35)]">
          {banner.kind === 'animated' ? (
            <AnimatedBanner banner={banner} variant="popup" className="aspect-[3/4] w-full" />
          ) : (
            <div className="relative aspect-[3/4] w-full bg-ink-100">
              <img src={imgUrl(banner.mobileImage || banner.image, 800)} alt={banner.title || 'Offer'} onError={onImgError} className="h-full w-full object-cover" />
              <TextOverlay banner={banner} large />
            </div>
          )}
        </button>
        <button onClick={close} className="absolute -top-3 right-1 flex h-10 w-10 -translate-y-full items-center justify-center rounded-full bg-white/95 text-ink-900 shadow-raise" aria-label="Close offer">
          <X className="h-5 w-5" />
        </button>
      </div>
    </div>,
    document.body
  );
};
