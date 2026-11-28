import React from 'react';
import { ChevronRight, TicketPercent } from 'lucide-react';
import type { Banner } from '@/hooks/useStorefront';

export type BannerVariant = 'hero' | 'offer' | 'strip' | 'popup';

const CONFETTI_COLORS = ['#FFD95A', '#ffffff', '#7CC98C', '#FF8FA3', '#8EC5FF'];

/** Where the stickers sit for each variant (right side, away from the text). */
const SPOTS: Record<BannerVariant, { right?: string; left?: string; top: string; s: number }[]> = {
  hero: [
    { right: '7%', top: '16%', s: 12 },
    { right: '25%', top: '50%', s: 9 },
    { right: '6%', top: '58%', s: 8 },
    { right: '27%', top: '8%', s: 6.5 },
  ],
  offer: [
    { right: '6%', top: '14%', s: 15 },
    { right: '25%', top: '52%', s: 10 },
    { right: '6%', top: '60%', s: 9 },
    { right: '28%', top: '10%', s: 7 },
  ],
  strip: [
    { right: '6%', top: '18%', s: 9 },
    { right: '18%', top: '50%', s: 7 },
    { right: '4%', top: '58%', s: 6 },
    { right: '20%', top: '6%', s: 5 },
  ],
  popup: [
    { left: '10%', top: '8%', s: 13 },
    { right: '10%', top: '12%', s: 15 },
    { left: '58%', top: '30%', s: 9 },
    { left: '24%', top: '34%', s: 10 },
  ],
};

const TITLE: Record<BannerVariant, string> = {
  hero: 'text-[clamp(22px,6.2vw,30px)] md:text-[clamp(32px,3.6vw,52px)]',
  offer: 'text-[19px] sm:text-xl',
  strip: 'text-xl md:text-[34px]',
  popup: 'text-[28px] sm:text-[32px]',
};

/**
 * Code-drawn animated banner: gradient theme, moving blobs, animated food stickers,
 * text that slides in each time the slide becomes active and a shimmering button.
 * `active=false` pauses every animation (slides that are off-screen).
 */
const AnimatedBanner: React.FC<{ banner: Banner; variant: BannerVariant; active?: boolean; className?: string }> = ({ banner, variant, active = true, className = '' }) => {
  const stickers = (banner.stickers?.length ? banner.stickers : ['🥗', '🥑', '🍅']).slice(0, 4);
  const anim = banner.animation || 'float';
  const spots = SPOTS[variant];
  const popup = variant === 'popup';
  const compact = variant === 'offer';

  const stickerEls = anim === 'orbit' ? (
    <div
      className="ab-orbit"
      style={popup
        ? { left: '50%', top: '30%', width: '52%', aspectRatio: '1', marginLeft: '-26%', marginTop: '-26%' }
        : { right: compact ? '4%' : '6%', top: '50%', width: compact ? '42%' : '30%', aspectRatio: '1', marginTop: compact ? '-21%' : '-15%' }}
    >
      {stickers.map((s, i) => {
        const a = (i / stickers.length) * Math.PI * 2;
        return (
          <span key={i} className="ab-sticker ab-sticker-size" style={{ left: `${50 + 42 * Math.cos(a)}%`, top: `${50 + 42 * Math.sin(a)}%`, translate: '-50% -50%', ['--s' as string]: popup ? 11 : compact ? 11 : 7.5 }}>{s}</span>
        );
      })}
      <span className="ab-sticker ab-sticker-size" style={{ left: '50%', top: '50%', translate: '-50% -50%', animation: 'none', ['--s' as string]: popup ? 16 : compact ? 15 : 11 }}>{stickers[0]}</span>
    </div>
  ) : anim === 'rain' ? (
    Array.from({ length: popup ? 10 : 9 }, (_, i) => (
      <span
        key={i}
        className="ab-sticker ab-sticker-size"
        style={{
          left: `${popup ? 6 + i * 10 : 42 + (i % 6) * 10}%`,
          top: 0,
          animationDuration: `${5 + (i % 4) * 1.3}s`,
          animationDelay: `${-i * 0.9}s`,
          ['--s' as string]: (popup ? 8 : 5) + (i % 3) * 1.5,
        }}
      >
        {stickers[i % stickers.length]}
      </span>
    ))
  ) : (
    spots.slice(0, stickers.length).map((p, i) => (
      <span
        key={i}
        className="ab-sticker ab-sticker-size"
        style={{ right: p.right, left: p.left, top: p.top, animationDelay: `${i * -1.1}s`, ['--s' as string]: p.s }}
      >
        {stickers[i]}
      </span>
    ))
  );

  return (
    <div
      className={`ab ab-theme-${banner.theme || 'fresh'} ab-anim-${anim} ${active ? '' : 'ab-paused'} ${className}`}
      style={{ containerType: 'inline-size' }}
    >
      {/* background blobs */}
      <span className="ab-blob" style={{ width: '46%', aspectRatio: '1', right: '-10%', top: '-30%' }} />
      <span className="ab-blob" style={{ width: '30%', aspectRatio: '1', left: '-8%', bottom: '-25%', animationDelay: '-5s' }} />
      {anim === 'confetti' && Array.from({ length: 16 }, (_, i) => (
        <span key={i} className="ab-confetti" style={{ left: `${(i * 6.3) % 100}%`, background: CONFETTI_COLORS[i % CONFETTI_COLORS.length], animationDuration: `${3.5 + (i % 5) * 0.7}s`, animationDelay: `${-i * 0.45}s`, rotate: `${i * 23}deg` }} />
      ))}

      {stickerEls}

      {/* text */}
      <div
        key={active ? 'on' : 'off'}
        className={`relative z-10 flex h-full flex-col ${popup ? 'items-center justify-end px-6 pb-8 pt-[46%] text-center' : `justify-center ${compact ? 'max-w-[64%] p-4' : 'max-w-[62%] p-5 md:max-w-[56%] md:p-10 lg:p-12'}`}`}
      >
        {(banner.badge || banner.eyebrow) && (
          <div className={`ab-rise mb-2 flex flex-wrap items-center gap-2 ${popup ? 'justify-center' : ''}`} style={{ animationDelay: '.05s' }}>
            {banner.badge && <span className="ab-badge rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider md:text-[11px]" style={{ background: 'var(--ab-accent)', color: 'var(--ab-cta-fg)' }}>{banner.badge}</span>}
            {banner.eyebrow && <span className="text-[11px] font-bold uppercase tracking-wider opacity-85 md:text-[13px]">{banner.eyebrow}</span>}
          </div>
        )}
        <p className={`ab-rise font-extrabold leading-[1.08] tracking-tight ${TITLE[variant]}`} style={{ animationDelay: '.15s' }}>{banner.title}</p>
        {banner.subtitle && (
          <p className={`ab-rise mt-1.5 opacity-90 ${compact ? 'line-clamp-2 text-[12px]' : popup ? 'text-[15px]' : 'line-clamp-2 text-[13px] md:text-lg'}`} style={{ animationDelay: '.28s' }}>{banner.subtitle}</p>
        )}
        {banner.couponCode && (
          <span className={`ab-pop mt-3 inline-flex w-fit items-center gap-1.5 rounded-lg border-2 border-dashed px-2.5 py-1 text-xs font-extrabold tracking-wider ${popup ? 'mx-auto' : ''}`} style={{ borderColor: 'var(--ab-accent)', animationDelay: '.4s' }}>
            <TicketPercent className="h-3.5 w-3.5" /> {banner.couponCode}
          </span>
        )}
        {banner.ctaLabel && (
          <span
            className={`ab-cta ab-pop inline-flex w-fit items-center gap-1 rounded-full font-extrabold shadow-[0_6px_16px_rgba(0,0,0,.18)] ${compact ? 'mt-2.5 px-3 py-1.5 text-xs' : popup ? 'mx-auto mt-5 px-6 py-3 text-base' : 'mt-3 px-4 py-2 text-sm md:mt-5 md:px-6 md:py-3 md:text-base'}`}
            style={{ animationDelay: '.45s' }}
          >
            {banner.ctaLabel} <ChevronRight className="h-4 w-4" strokeWidth={3} />
          </span>
        )}
      </div>
    </div>
  );
};

export default AnimatedBanner;
