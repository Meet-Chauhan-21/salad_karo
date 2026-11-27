import React, { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth, SavedAddress } from '@/contexts/AuthContext';
import { lazyWithRetry as lazy } from '@/lib/lazyWithRetry';

const LocationPicker = lazy(() => import('@/components/location/LocationPicker'));

export interface DeliveryLocation {
  lat?: number;
  lng?: number;
  accuracy?: number;
  formattedAddress: string;
  area?: string;
  city?: string;
  state?: string;
  pincode?: string;
  houseNo?: string;
  landmark?: string;
  label?: 'Home' | 'Work' | 'Other' | string;
  addressId?: string;
}

interface PickerOptions {
  /** Ask for flat/house number etc. after the pin is confirmed (needed at checkout). */
  requireDetails?: boolean;
  /** Start by detecting the current GPS location immediately. */
  autoDetect?: boolean;
  onSelected?: (loc: DeliveryLocation) => void;
}

interface LocationContextValue {
  location: DeliveryLocation | null;
  setLocation: (loc: DeliveryLocation | null) => void;
  openPicker: (opts?: PickerOptions) => void;
  closePicker: () => void;
  isPickerOpen: boolean;
}

const STORAGE_KEY = 'skfb_delivery_location_v1';
const LocationContext = createContext<LocationContextValue | undefined>(undefined);

const read = (): DeliveryLocation | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && v.formattedAddress ? v : null;
  } catch {
    return null;
  }
};

export const addressToLocation = (a: SavedAddress): DeliveryLocation => ({
  lat: a.lat,
  lng: a.lng,
  formattedAddress: a.formattedAddress,
  area: a.area,
  city: a.city,
  state: a.state,
  pincode: a.pincode,
  houseNo: a.houseNo,
  landmark: a.landmark,
  label: a.label,
  addressId: a._id,
});

export const LocationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [location, setLocationState] = useState<DeliveryLocation | null>(() => read());
  const [pickerOpts, setPickerOpts] = useState<PickerOptions | null>(null);

  const setLocation = useCallback((loc: DeliveryLocation | null) => {
    setLocationState(loc);
    try {
      if (loc) localStorage.setItem(STORAGE_KEY, JSON.stringify(loc));
      else localStorage.removeItem(STORAGE_KEY);
    } catch { /* ignore */ }
  }, []);

  // After login, default to the user's default saved address if nothing is selected yet.
  useEffect(() => {
    if (!user?.addresses?.length) return;
    const stillExists = location?.addressId && user.addresses.some((a) => a._id === location.addressId);
    if (location && (!location.addressId || stillExists)) return;
    const def = user.addresses.find((a) => a.isDefault) || user.addresses[0];
    setLocation(addressToLocation(def));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.addresses]);

  const openPicker = useCallback((opts: PickerOptions = {}) => setPickerOpts(opts), []);
  const closePicker = useCallback(() => setPickerOpts(null), []);

  const value = useMemo(() => ({
    location,
    setLocation,
    openPicker,
    closePicker,
    isPickerOpen: !!pickerOpts,
  }), [location, setLocation, openPicker, closePicker, pickerOpts]);

  return (
    <LocationContext.Provider value={value}>
      {children}
      {pickerOpts && (
        <Suspense fallback={null}>
          <LocationPicker
            initial={location}
            requireDetails={!!pickerOpts.requireDetails}
            autoDetect={!!pickerOpts.autoDetect}
            onClose={closePicker}
            onConfirm={(loc) => {
              setLocation(loc);
              pickerOpts.onSelected?.(loc);
              closePicker();
            }}
          />
        </Suspense>
      )}
    </LocationContext.Provider>
  );
};

export const useDeliveryLocation = (): LocationContextValue => {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useDeliveryLocation must be used within LocationProvider');
  return ctx;
};
