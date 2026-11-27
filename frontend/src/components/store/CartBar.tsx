import React from 'react';
import { ChevronRight, ShoppingBag, Truck } from 'lucide-react';
import { useStoreSettings } from '@/hooks/useStoreSettings';
import { imgUrl, onImgError } from '@/lib/image';

interface CartBarProps {
  itemCount: number;
  total: number;
  onViewCart: () => void;
  thumbnails?: string[];
}

/** Zomato / Swiggy style "View cart" bar. */
const CartBar: React.FC<CartBarProps> = ({ itemCount, total, onViewCart, thumbnails = [] }) => {
  const { settings } = useStoreSettings();
  const remaining = Math.max(0, settings.freeDeliveryThreshold - total);
  const progress = settings.freeDeliveryThreshold > 0 ? Math.min(100, (total / settings.freeDeliveryThreshold) * 100) : 100;

  return (
    <div className="mx-auto max-w-3xl overflow-hidden rounded-xl bg-white shadow-raise ring-1 ring-ink-200">
      <div className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-ink-700">
        <Truck className="h-4 w-4 shrink-0 text-brand-600" />
        {remaining > 0 ? (
          <span>Add <b className="text-ink-900">₹{Math.ceil(remaining)}</b> more for free delivery</span>
        ) : (
          <span className="font-semibold text-brand-700">Free delivery unlocked</span>
        )}
        <div className="ml-auto h-1 w-20 overflow-hidden rounded-full bg-ink-200">
          <div className="h-full rounded-full bg-brand-600 transition-all duration-500" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <button
        onClick={onViewCart}
        className="flex w-full items-center justify-between gap-3 bg-brand-600 px-4 py-3 text-white transition-colors hover:bg-brand-700 focus:outline-none focus-visible:bg-brand-700"
        aria-label={`View cart with ${itemCount} items totaling ₹${total}`}
      >
        <div className="flex min-w-0 items-center gap-3">
          {thumbnails.length > 0 ? (
            <div className="flex -space-x-2.5">
              {thumbnails.slice(0, 3).map((src, i) => (
                <img
                  key={i}
                  src={imgUrl(src, 96)}
                  alt=""
                  className="h-8 w-8 rounded-full border-2 border-brand-600 bg-white object-cover"
                  onError={onImgError}
                />
              ))}
            </div>
          ) : (
            <ShoppingBag className="h-5 w-5" />
          )}
          <div className="min-w-0 text-left leading-tight">
            <p className="text-[15px] font-bold">
              <span key={itemCount} className="animate-cart-bump">{itemCount} item{itemCount !== 1 ? 's' : ''} added</span>
            </p>
            <p className="text-xs text-white/80">₹{total.toLocaleString('en-IN', { maximumFractionDigits: 2 })} plus taxes</p>
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-0.5 text-[15px] font-bold">
          View cart <ChevronRight className="h-5 w-5" strokeWidth={2.5} />
        </span>
      </button>
    </div>
  );
};

export default CartBar;
