import React from 'react';
import { Star } from 'lucide-react';

/** Green rating pill (Zomato style). Shows "New" until the item actually has ratings. */
export const RatingPill: React.FC<{ rating?: number; reviews?: number; showCount?: boolean; className?: string }> = ({ rating = 0, reviews = 0, showCount = false, className = '' }) => {
  if (!reviews) {
    return <span className={`inline-flex items-center rounded-md bg-ink-100 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-ink-600 ${className}`}>New</span>;
  }
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <span className="inline-flex items-center gap-0.5 rounded-md bg-rating px-1.5 py-0.5 text-xs font-bold text-white">
        {rating.toFixed(1)}
        <Star className="h-2.5 w-2.5 fill-white" strokeWidth={0} />
      </span>
      {showCount && <span className="text-xs text-ink-500">({reviews.toLocaleString('en-IN')})</span>}
    </span>
  );
};

export const BestsellerTag: React.FC<{ label?: string; className?: string }> = ({ label = 'Bestseller', className = '' }) => (
  <span className={`inline-flex items-center gap-1 text-xs font-bold text-[#E8800B] ${className}`}>
    <Star className="h-3 w-3 fill-[#E8800B]" strokeWidth={0} />
    {label}
  </span>
);

export const discountPercent = (price: number, original?: number) =>
  original && original > price ? Math.round(((original - price) / original) * 100) : 0;

export const Price: React.FC<{ price: number; original?: number; size?: 'sm' | 'md' | 'lg'; showOff?: boolean }> = ({ price, original, size = 'md', showOff = true }) => {
  const off = discountPercent(price, original);
  const main = size === 'lg' ? 'text-2xl font-extrabold' : size === 'sm' ? 'text-sm font-semibold' : 'text-[15px] font-semibold';
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <span className={`text-ink-800 ${main}`}>₹{price}</span>
      {off > 0 && (
        <>
          <span className="text-sm text-ink-400 line-through">₹{original}</span>
          {showOff && <span className="text-xs font-bold text-brand-600">{off}% OFF</span>}
        </>
      )}
    </span>
  );
};

/** Horizontal scroller with snap points — used for rails on mobile & desktop. */
export const Rail: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 md:-mx-6 md:px-6 ${className}`}>{children}</div>
);

export const SectionHeading: React.FC<{ title: string; subtitle?: string; action?: React.ReactNode }> = ({ title, subtitle, action }) => (
  <div className="mb-4 flex items-end justify-between gap-4">
    <div>
      <h2 className="section-title">{title}</h2>
      {subtitle && <p className="section-sub">{subtitle}</p>}
    </div>
    {action}
  </div>
);
