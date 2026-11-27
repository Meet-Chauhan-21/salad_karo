import React from 'react';
import { Toaster as Sonner } from 'sonner';

/** App-wide toast notifications (sonner), styled to match the Salad Karo UI. */
const Toaster: React.FC = () => (
  <Sonner
    position="top-center"
    gap={8}
    toastOptions={{
      classNames: {
        toast: 'rounded-xl border border-ink-200 bg-white font-sans text-ink-900 shadow-raise',
        title: 'text-sm font-bold',
        description: 'text-[13px] text-ink-500',
        success: '[&_[data-icon]]:text-brand-600',
        error: '[&_[data-icon]]:text-red-600',
      },
    }}
  />
);

export default Toaster;
