import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Copy, TicketPercent } from 'lucide-react';
import { toast } from 'sonner';
import type { Banner, Coupon } from '@/hooks/useStorefront';
import { couponHeadline } from '@/hooks/useStorefront';
import { imgUrl, onImgError } from '@/lib/image';

/** Internal paths use the router, https links open in a new tab, empty links render a plain block. */
export const SmartLink: React.FC<{ to?: string; className?: string; children: React.ReactNode; ariaLabel?: string }> = ({ to, className, children, ariaLabel }) => {
  if (!to) return <div className={className}>{children}</div>;
  if (/^https?:\/\//i.test(to)) return <a href={to} target="_blank" rel="noopener noreferrer" className={className} aria-label={ariaLabel}>{children}</a>;
  return <Link to={to} className={className} aria-label={ariaLabel}>{children}</Link>;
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
      {banner.title && <p className={`font-extrabold leading-tight tracking-tight ${large ? 'text-2xl md:text-4xl' : 'text-lg'}`}>{banner.title}</p>}
      {banner.subtitle && <p className={`mt-1 text-white/85 ${large ? 'text-sm md:text-lg' : 'text-[13px]'}`}>{banner.subtitle}</p>}
      {banner.ctaLabel && <span className="mt-3 inline-flex w-fit items-center gap-1 rounded-lg bg-white px-3.5 py-2 text-sm font-bold text-ink-900">{banner.ctaLabel} <ChevronRight className="h-4 w-4" /></span>}
    </div>
  ) : null;

/**
 * Top-of-home slider (Swiggy / Zepto style): swipe on phones, arrows on desktop,
 * auto-advances every 5 s and pauses while hovered or when the tab is hidden.
 */
export const HeroCarousel: React.FC<{ banners: Banner[] }> = ({ banners }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = banners.length;

  const go = useCallback((i: number) => {
    const el = ref.current;
    if (!el || !count) return;
    const next = (i + count) % count;
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
  }, [count]);

  useEffect(() => {
    if (count < 2 || paused) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') go(index + 1); }, 5000);
    return () => clearInterval(t);
  }, [count, paused, index, go]);

  if (!count) return null;

  return (
    <div className="group relative" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onTouchStart={() => setPaused(true)}>
      <div
        ref={ref}
        onScroll={(e) => { const el = e.currentTarget; setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); }}
        className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto rounded-2xl bg-ink-100"
        aria-roledescription="carousel"
      >
        {banners.map((b, i) => (
          <SmartLink key={b._id} to={b.link} ariaLabel={b.title || `Banner ${i + 1}`} className="relative block w-full shrink-0 snap-center">
            <BannerPicture banner={b} width={1600} eager={i === 0} className="aspect-[16/9] w-full object-cover md:aspect-[16/5]" />
            <TextOverlay banner={b} large />
          </SmartLink>
        ))}
      </div>

      {count > 1 && (
        <>
          <button onClick={() => go(index - 1)} className="absolute left-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-ink-800 shadow-card opacity-0 transition group-hover:opacity-100 md:flex" aria-label="Previous banner">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button onClick={() => go(index + 1)} className="absolute right-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-ink-800 shadow-card opacity-0 transition group-hover:opacity-100 md:flex" aria-label="Next banner">
            <ChevronRight className="h-5 w-5" />
          </button>
          <div className="mt-3 flex justify-center gap-1.5">
            {banners.map((b, i) => (
              <button key={b._id} onClick={() => go(i)} aria-label={`Show banner ${i + 1}`} aria-current={i === index}
                className={`h-1.5 rounded-full transition-all ${i === index ? 'w-6 bg-ink-800' : 'w-1.5 bg-ink-300'}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
};

/** Full-width banner or GIF between home sections (keeps the image's own shape). */
export const StripBanner: React.FC<{ banner: Banner }> = ({ banner }) => (
  <SmartLink to={banner.link} ariaLabel={banner.title || 'Offer'} className="relative block overflow-hidden rounded-2xl bg-ink-100">
    <BannerPicture banner={banner} width={1600} className="max-h-[420px] w-full object-cover" />
    <TextOverlay banner={banner} large />
  </SmartLink>
);

/** Image offer card for the "Offers for you" row. */
export const OfferBannerCard: React.FC<{ banner: Banner }> = ({ banner }) => (
  <SmartLink to={banner.link} ariaLabel={banner.title || 'Offer'} className="relative block w-[280px] shrink-0 snap-start overflow-hidden rounded-2xl bg-ink-100 sm:w-[340px]">
    <BannerPicture banner={banner} width={700} className="aspect-[16/9] w-full object-cover" />
    <TextOverlay banner={banner} />
  </SmartLink>
);

/** Code saved here is applied automatically at checkout. */
export const PREFERRED_COUPON_KEY = 'sk_coupon';

/** Zomato-style coupon ticket. Tap = copy the code and pre-apply it at checkout. */
export const CouponTicket: React.FC<{ coupon: Coupon; compact?: boolean }> = ({ coupon, compact }) => {
  const use = () => {
    try { sessionStorage.setItem(PREFERRED_COUPON_KEY, coupon.code); } catch { /* ignore */ }
    navigator.clipboard?.writeText(coupon.code).catch(() => {});
    toast.success(`${coupon.code} saved — it will be applied at checkout`);
  };
  return (
    <button
      type="button"
      onClick={use}
      className={`flex shrink-0 snap-start items-stretch overflow-hidden rounded-2xl border border-ink-200 bg-white text-left transition-colors hover:border-brand-600 ${compact ? 'w-full' : 'w-[280px] sm:w-[300px]'}`}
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
