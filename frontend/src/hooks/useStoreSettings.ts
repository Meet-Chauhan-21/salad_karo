import { useQuery } from '@tanstack/react-query';
import { API_ENDPOINTS, apiJson } from '@/lib/api';

export type HomeSectionKey = 'offers' | 'categories' | 'bestsellers' | 'plans' | 'allSalads' | 'whyUs';

export interface StoreSettings {
  storeName: string;
  storeDescription: string;
  supportEmail: string;
  supportPhone: string;
  whatsappNumber: string;
  storeAddress?: string;
  /** Storefront: already includes the opening-hours check (server computed). */
  isStoreOpen: boolean;
  closedMessage: string;
  /** Why the store is closed: '' (open), 'manual' or 'hours' */
  closedReason?: '' | 'manual' | 'hours';
  openingTime: string;
  closingTime: string;
  enforceHours: boolean;
  taxRate: number;
  deliveryFee: number;
  freeDeliveryThreshold: number;
  minimumOrderValue: number;
  codEnabled: boolean;
  onlinePaymentEnabled: boolean;
  storeLat: number | null;
  storeLng: number | null;
  deliveryRadiusKm: number;
  estimatedDeliveryMins: number;
  /** Rider must enter the customer's 4-digit code at the door */
  deliveryOtpEnabled?: boolean;
  /** Animated splash when the app opens */
  splashEnabled: boolean;
  splashTagline: string;

  // Home page (Admin → Home page)
  announcement: { enabled: boolean; text: string; link: string };
  heroTitle: string;
  heroSubtitle: string;
  heroImage: string;
  homeSections: Record<HomeSectionKey, boolean>;
  categoryImages: { name: string; image: string }[];
  socialLinks: { instagram: string; facebook: string; youtube: string; twitter: string; linkedin: string };
}

export const DEFAULT_HOME_SECTIONS: Record<HomeSectionKey, boolean> = {
  offers: true, categories: true, bestsellers: true, plans: true, allSalads: true, whyUs: true,
};

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: 'Salad Karo',
  storeDescription: '',
  supportEmail: '',
  supportPhone: '',
  whatsappNumber: '919265379915',
  isStoreOpen: true,
  closedMessage: '',
  closedReason: '',
  openingTime: '07:00',
  closingTime: '22:00',
  enforceHours: false,
  taxRate: 5,
  deliveryFee: 50,
  freeDeliveryThreshold: 500,
  minimumOrderValue: 0,
  codEnabled: true,
  onlinePaymentEnabled: true,
  storeLat: null,
  storeLng: null,
  deliveryRadiusKm: 0,
  estimatedDeliveryMins: 35,
  deliveryOtpEnabled: true,
  splashEnabled: true,
  splashTagline: '',
  announcement: { enabled: false, text: '', link: '' },
  heroTitle: '',
  heroSubtitle: '',
  heroImage: '',
  homeSections: DEFAULT_HOME_SECTIONS,
  categoryImages: [],
  socialLinks: { instagram: '', facebook: '', youtube: '', twitter: '', linkedin: '' },
};

export const useStoreSettings = () => {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['store-settings'],
    queryFn: async () => {
      const res = await apiJson<{ settings: StoreSettings }>(API_ENDPOINTS.SETTINGS);
      return {
        ...DEFAULT_STORE_SETTINGS,
        ...res.settings,
        homeSections: { ...DEFAULT_HOME_SECTIONS, ...(res.settings.homeSections || {}) },
      };
    },
    staleTime: 60 * 1000,
    // Opening hours can flip the store open/closed while the page is open
    refetchInterval: 5 * 60 * 1000,
  });
  return { settings: data || DEFAULT_STORE_SETTINGS, isLoading, refetch };
};

/** Same formula the server uses — display only; the server always recalculates. */
export const calculateBill = (subtotal: number, s: StoreSettings, discount = 0) => {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const sub = round2(subtotal);
  const taxable = round2(Math.max(0, sub - discount));
  const tax = round2(taxable * (s.taxRate / 100));
  const delivery = sub === 0 ? 0 : sub >= s.freeDeliveryThreshold ? 0 : s.deliveryFee;
  return {
    subtotal: sub,
    discount: round2(discount),
    tax,
    delivery,
    total: round2(taxable + tax + delivery),
    amountForFreeDelivery: Math.max(0, round2(s.freeDeliveryThreshold - sub)),
  };
};

const to12h = (t: string) => {
  const [h, m] = (t || '00:00').split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

/** Real support contact details (Admin → Home page & banners → Footer & contact) for policy pages. */
export const useSupportContact = () => {
  const { settings } = useStoreSettings();
  const phoneDigits = (settings.supportPhone || '').replace(/[^\d+]/g, '');
  const wa = (settings.whatsappNumber || '').replace(/\D/g, '');
  return {
    email: settings.supportEmail || '',
    phone: settings.supportPhone || (wa ? `+${wa} (WhatsApp)` : ''),
    phoneHref: phoneDigits ? `tel:${phoneDigits}` : wa ? `https://wa.me/${wa}` : '',
    address: settings.storeAddress || 'Delivery only — no walk-in store',
    hours: `${to12h(settings.openingTime)} – ${to12h(settings.closingTime)}`,
  };
};
