import React from 'react';
import { ChevronDown, Navigation } from 'lucide-react';
import { useDeliveryLocation } from '@/contexts/LocationContext';

/**
 * Delivery location selector shown in the header (Swiggy / Zomato style):
 * bold label + caret, address below in grey.
 */
const LocationChip: React.FC<{ variant?: 'desktop' | 'mobile' }> = ({ variant = 'desktop' }) => {
  const { location, openPicker } = useDeliveryLocation();
  const label = location
    ? (location.addressId && location.label) ? location.label : (location.area || 'Current location')
    : 'Set location';
  const address = location
    ? [location.houseNo, location.area, location.city].filter(Boolean).join(', ') || location.formattedAddress
    : 'Choose where you want your order delivered';

  if (variant === 'mobile') {
    return (
      <button onClick={() => openPicker({ autoDetect: !location })} className="flex min-w-0 items-start gap-2 text-left" aria-label="Change delivery location">
        <Navigation className="mt-1 h-[18px] w-[18px] shrink-0 fill-brand-600 text-brand-600" />
        <span className="min-w-0">
          <span className="flex items-center gap-0.5 text-[17px] font-extrabold leading-tight text-ink-900">
            <span className="truncate">{label}</span>
            <ChevronDown className="h-4 w-4 shrink-0" strokeWidth={3} />
          </span>
          <span className="block max-w-[64vw] truncate text-xs text-ink-500">{address}</span>
        </span>
      </button>
    );
  }

  return (
    <button onClick={() => openPicker({ autoDetect: !location })} className="group flex min-w-0 max-w-[340px] items-center gap-2 text-left" aria-label="Change delivery location">
      <span className="shrink-0 border-b-2 border-ink-900 text-sm font-extrabold text-ink-900 group-hover:border-brand-600 group-hover:text-brand-600">{label}</span>
      <span className="truncate text-sm text-ink-500">{address}</span>
      <ChevronDown className="h-4 w-4 shrink-0 text-brand-600" strokeWidth={3} />
    </button>
  );
};

export default LocationChip;
