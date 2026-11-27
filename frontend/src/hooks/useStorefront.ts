import { useQuery } from '@tanstack/react-query';
import { API_ENDPOINTS, apiJson } from '@/lib/api';

export type BannerPlacement = 'hero' | 'offer' | 'strip';

export interface Banner {
  _id: string;
  title: string;
  subtitle: string;
  image: string;
  mobileImage: string;
  link: string;
  ctaLabel: string;
  showText: boolean;
  placement: BannerPlacement;
}

export interface Coupon {
  code: string;
  title: string;
  description: string;
  type: 'percent' | 'flat' | 'free_delivery';
  value: number;
  maxDiscount: number;
  minOrder: number;
  firstOrderOnly: boolean;
  endsAt: string | null;
}

/** Live home page banners (hero slider, offer cards, full-width strips / GIFs). */
export const useBanners = () => {
  const { data = [], isLoading } = useQuery({
    queryKey: ['banners-public'],
    queryFn: async () => (await apiJson<{ banners: Banner[] }>(API_ENDPOINTS.BANNERS)).banners,
    staleTime: 2 * 60 * 1000,
  });
  return {
    loading: isLoading,
    hero: data.filter((b) => b.placement === 'hero'),
    offers: data.filter((b) => b.placement === 'offer'),
    strips: data.filter((b) => b.placement === 'strip'),
  };
};

/** Live public coupons (home "Offers for you" + checkout). */
export const useCoupons = () => {
  const { data = [], isLoading } = useQuery({
    queryKey: ['coupons-public'],
    queryFn: async () => (await apiJson<{ coupons: Coupon[] }>(API_ENDPOINTS.COUPONS)).coupons,
    staleTime: 2 * 60 * 1000,
  });
  return { coupons: data, loading: isLoading };
};

/** "Use code SALAD50" style one-liner. */
export const couponHeadline = (c: Coupon) => c.title || (c.type === 'free_delivery' ? 'Free delivery' : c.type === 'flat' ? `₹${c.value} OFF` : `${c.value}% OFF`);
