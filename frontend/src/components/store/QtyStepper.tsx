import React from 'react';
import { Minus, Plus } from 'lucide-react';

interface QtyStepperProps {
  quantity: number;
  onIncrement: () => void;
  onDecrement: () => void;
  max?: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/** "− 2 +" stepper (Swiggy style: white box, green text, hairline border). */
export const QtyStepper: React.FC<QtyStepperProps> = ({ quantity, onIncrement, onDecrement, max = 20, size = 'md', className = '' }) => {
  const h = size === 'sm' ? 'h-8 w-[88px] text-sm' : size === 'lg' ? 'h-12 w-[124px] text-base' : 'h-10 w-[104px] text-[15px]';
  return (
    <div
      className={`inline-flex items-center justify-between overflow-hidden rounded-lg border border-ink-300 bg-white font-extrabold text-brand-600 ${h} ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      <button type="button" onClick={onDecrement} className="flex h-full flex-1 items-center justify-center hover:bg-brand-50 active:bg-brand-100" aria-label="Decrease quantity">
        <Minus className="h-4 w-4" strokeWidth={3} />
      </button>
      <span className="min-w-[1.5rem] text-center tabular-nums" aria-live="polite">{quantity}</span>
      <button
        type="button"
        onClick={onIncrement}
        disabled={quantity >= max}
        className="flex h-full flex-1 items-center justify-center hover:bg-brand-50 active:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-40"
        aria-label="Increase quantity"
      >
        <Plus className="h-4 w-4" strokeWidth={3} />
      </button>
    </div>
  );
};

/** Indian "pure veg" mark. */
export const VegMark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] border-brand-600 bg-white ${className}`} title="Pure veg" aria-label="Veg">
    <span className="h-2 w-2 rounded-full bg-brand-600" />
  </span>
);

export default QtyStepper;
