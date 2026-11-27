import React from 'react';

/** Brand assets — every logo file lives in /public/logo. */
export const LOGO = {
  mark: '/logo/logo.png', // transparent, for light backgrounds
  badge: '/logo/logo-badge.png', // mark on a white disc, for dark backgrounds
} as const;

interface LogoProps {
  /** light = dark text (white backgrounds), dark = white text (dark backgrounds) */
  tone?: 'light' | 'dark';
  size?: number;
  showWordmark?: boolean;
  subtitle?: React.ReactNode;
  className?: string;
}

/** Salad Karo logo: bowl mark + "SaladKaro" wordmark. */
const Logo: React.FC<LogoProps> = ({ tone = 'light', size = 40, showWordmark = true, subtitle, className = '' }) => (
  <span className={`flex shrink-0 items-center gap-2.5 ${className}`}>
    <img
      src={tone === 'dark' ? LOGO.badge : LOGO.mark}
      alt={showWordmark ? '' : 'Salad Karo'}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="shrink-0 object-contain"
    />
    {showWordmark && (
      <span className="leading-tight">
        <span className={`block text-xl font-extrabold tracking-tight ${tone === 'dark' ? 'text-white' : 'text-ink-900'}`}>
          Salad<span className={tone === 'dark' ? 'text-brand-400' : 'text-brand-600'}>Karo</span>
        </span>
        {subtitle && <span className={`block text-[11px] font-semibold ${tone === 'dark' ? 'text-white/50' : 'text-ink-500'}`}>{subtitle}</span>}
      </span>
    )}
  </span>
);

export default Logo;
