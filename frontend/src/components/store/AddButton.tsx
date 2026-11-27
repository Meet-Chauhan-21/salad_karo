import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { useCart, MAX_QTY_PER_ITEM } from '@/contexts/CartContext';
import type { Product } from '@/hooks/useSalads';

interface Props {
  product: Product;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
}

/**
 * Swiggy-style ADD button that turns into a "− n +" stepper once the item is in the cart.
 * Same footprint in both states so the layout never jumps.
 */
const AddButton: React.FC<Props> = ({ product, size = 'md', disabled, className = '' }) => {
  const { addToCart, updateQuantity, getItemQuantity } = useCart();
  const qty = getItemQuantity(product.id);
  const box = size === 'sm' ? 'h-8 w-[84px] text-sm' : 'h-9 w-[104px] text-[15px] sm:h-10 sm:w-[112px]';

  const add = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    addToCart({
      id: product.id,
      name: product.name,
      price: product.price,
      originalPrice: product.originalPrice,
      image: product.image,
      description: product.description,
      rating: product.rating,
      reviews: product.reviews,
      badge: product.badge,
      kind: 'salad',
    });
  };

  const change = (delta: number) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    updateQuantity(product.id, qty + delta);
  };

  const base = `relative inline-flex items-center justify-center overflow-hidden rounded-lg border border-ink-200 bg-white font-extrabold text-brand-600 shadow-add ${box} ${className}`;

  if (qty === 0) {
    return (
      <button type="button" onClick={add} disabled={disabled} className={`${base} uppercase tracking-wide hover:bg-ink-50 active:bg-ink-100 disabled:cursor-not-allowed disabled:text-ink-400`} aria-label={`Add ${product.name} to cart`}>
        Add
        <Plus className="absolute right-1.5 top-1 h-3 w-3" strokeWidth={3} aria-hidden />
      </button>
    );
  }

  return (
    <div className={`${base} justify-between`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
      <button type="button" onClick={change(-1)} className="flex h-full flex-1 items-center justify-center hover:bg-ink-50" aria-label={`Remove one ${product.name}`}>
        <Minus className="h-4 w-4" strokeWidth={3} />
      </button>
      <span className="tabular-nums" aria-live="polite">{qty}</span>
      <button type="button" onClick={change(1)} disabled={qty >= MAX_QTY_PER_ITEM} className="flex h-full flex-1 items-center justify-center hover:bg-ink-50 disabled:opacity-40" aria-label={`Add one more ${product.name}`}>
        <Plus className="h-4 w-4" strokeWidth={3} />
      </button>
    </div>
  );
};

export default AddButton;
