import React from 'react';
import { Link } from 'react-router-dom';
import { Heart, Clock } from 'lucide-react';
import type { Product } from '@/hooks/useSalads';
import { useLikes } from '@/contexts/LikesContext';
import { useAuth } from '@/contexts/AuthContext';
import { VegMark } from '@/components/store/QtyStepper';
import AddButton from '@/components/store/AddButton';
import { BestsellerTag, Price, RatingPill, discountPercent } from '@/components/store/bits';
import { toast } from 'sonner';
import { imgUrl, onImgError } from '@/lib/image';

interface Props {
  product: Product;
  variant?: 'list' | 'grid' | 'rail';
  storeOpen?: boolean;
}

const isBestseller = (p: Product) => /best/i.test(p.badge || '');

const LikeButton: React.FC<{ product: Product; className?: string }> = ({ product, className = '' }) => {
  const { isLiked, toggleLike } = useLikes();
  const { isLoggedIn } = useAuth();
  const liked = isLiked(product.id);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isLoggedIn) { toast('Login to save favourites'); return; }
        toggleLike(product.id);
      }}
      className={`flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-ink-700 shadow-card transition hover:scale-105 ${className}`}
      aria-label={liked ? 'Remove from favourites' : 'Save to favourites'}
      aria-pressed={liked}
    >
      <Heart className={`h-4 w-4 ${liked ? 'fill-red-500 text-red-500' : ''}`} />
    </button>
  );
};

/**
 * Product card in three layouts:
 *  - list: Swiggy menu row (details left, image + ADD right). Best on phones.
 *  - grid: image-on-top card for desktop grids.
 *  - rail: compact grid card for horizontal scrollers.
 */
const SaladCard: React.FC<Props> = ({ product: p, variant = 'list', storeOpen = true }) => {
  const href = `/salad/${p.id}`;
  const off = discountPercent(p.price, p.originalPrice);

  if (variant === 'list') {
    return (
      <article className="flex gap-4 border-b border-ink-200 py-6 last:border-b-0">
        <Link to={href} state={{ product: p }} className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <VegMark />
            {isBestseller(p) ? <BestsellerTag /> : p.badge ? <span className="text-xs font-bold text-[#E8800B]">{p.badge}</span> : null}
          </div>
          <h3 className="mt-1.5 text-[17px] font-bold leading-snug text-ink-800">{p.name}</h3>
          <div className="mt-1"><Price price={p.price} original={p.originalPrice} /></div>
          <div className="mt-1.5 flex items-center gap-2 text-xs text-ink-500">
            <RatingPill rating={p.rating} reviews={p.reviews} showCount />
            {p.prepTimeMins ? <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{p.prepTimeMins} min</span> : null}
            {p.calories ? <span>· {p.calories} kcal</span> : null}
          </div>
          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-ink-500">{p.description}</p>
        </Link>

        <div className="relative w-[124px] shrink-0 pb-4 sm:w-[156px]">
          <Link to={href} state={{ product: p }} className="block overflow-hidden rounded-xl bg-ink-100">
            <img src={imgUrl(p.image, 320)} alt={p.name} loading="lazy" onError={onImgError} className="aspect-square w-full object-cover" />
          </Link>
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2">
            <AddButton product={p} disabled={!storeOpen} />
          </div>
        </div>
      </article>
    );
  }

  const rail = variant === 'rail';
  return (
    <article className={`group relative ${rail ? 'w-[220px] shrink-0 snap-start sm:w-[250px]' : ''}`}>
      <Link to={href} state={{ product: p }} className="block">
        <div className="relative overflow-hidden rounded-2xl bg-ink-100">
          <img
            src={imgUrl(p.image, 600)}
            alt={p.name}
            loading="lazy"
            onError={onImgError}
            className={`w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${rail ? 'aspect-[4/3]' : 'aspect-[4/3]'}`}
          />
          {off > 0 && (
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 pb-2 pt-8">
              <p className="text-lg font-extrabold uppercase leading-none tracking-tight text-white">{off}% off</p>
            </div>
          )}
        </div>
      </Link>
      <LikeButton product={p} className="absolute right-2.5 top-2.5" />

      <div className="px-1 pt-3">
        <div className="flex items-start justify-between gap-2">
          <Link to={href} state={{ product: p }} className="min-w-0">
            <h3 className="truncate text-[17px] font-bold text-ink-800">{p.name}</h3>
          </Link>
          <RatingPill rating={p.rating} reviews={p.reviews} className="mt-0.5 shrink-0" />
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-500">
          <VegMark className="h-3.5 w-3.5" />
          <span className="truncate">{p.category || 'Salad'}{p.calories ? ` · ${p.calories} kcal` : ''}</span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <Price price={p.price} original={rail ? undefined : p.originalPrice} showOff={false} />
          <AddButton product={p} size="sm" disabled={!storeOpen} />
        </div>
      </div>
    </article>
  );
};

export const SaladCardSkeleton: React.FC<{ variant?: 'list' | 'grid' }> = ({ variant = 'list' }) =>
  variant === 'list' ? (
    <div className="flex gap-4 border-b border-ink-200 py-6">
      <div className="flex-1 space-y-2.5">
        <div className="h-4 w-4 rounded bg-ink-100" />
        <div className="h-5 w-2/3 rounded bg-ink-100" />
        <div className="h-4 w-1/4 rounded bg-ink-100" />
        <div className="h-3 w-full rounded bg-ink-100" />
        <div className="h-3 w-4/5 rounded bg-ink-100" />
      </div>
      <div className="aspect-square w-[124px] shrink-0 rounded-xl bg-ink-100 sm:w-[156px]" />
    </div>
  ) : (
    <div>
      <div className="aspect-[4/3] w-full animate-pulse rounded-2xl bg-ink-100" />
      <div className="mt-3 h-5 w-2/3 rounded bg-ink-100" />
      <div className="mt-2 h-4 w-1/3 rounded bg-ink-100" />
    </div>
  );

export default SaladCard;
