import { useQuery } from '@tanstack/react-query';
import {  buildApiUrl, API_ENDPOINTS , apiFetch } from '@/lib/api';
import { getImageUrl } from '@/lib/image';

export interface Product {
  id: string; // Changed to string to accommodate MongoDB _id
  name: string;
  description: string;
  price: number;
  originalPrice?: number;
  image: string;
  images?: string[];
  rating: number;
  reviews: number;
  badge?: string;
  category?: string;
  isActive?: boolean;
  ingredients?: string[];
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
  fiber?: number | null;
  servingSize?: string;
  prepTimeMins?: number | null;
  createdAt?: string;
}

/** Maps an API salad document to the storefront Product shape. */
export const toProduct = (salad: any): Product => {
  const primaryImage = getImageUrl(salad.image);
  const images = Array.isArray(salad.images) && salad.images.length > 0
    ? salad.images.map((img: string) => getImageUrl(img))
    : [primaryImage];
  return {
    id: salad._id,
    name: salad.name,
    description: salad.description,
    price: salad.price,
    originalPrice: salad.originalPrice,
    image: primaryImage,
    images,
    rating: salad.rating || 0,
    reviews: salad.reviews || 0,
    badge: salad.badge,
    category: salad.category || 'Classic',
    isActive: salad.isActive,
    ingredients: Array.isArray(salad.ingredients) ? salad.ingredients : [],
    calories: salad.calories ?? null,
    protein: salad.protein ?? null,
    carbs: salad.carbs ?? null,
    fat: salad.fat ?? null,
    fiber: salad.fiber ?? null,
    servingSize: salad.servingSize || '',
    prepTimeMins: salad.prepTimeMins ?? null,
    createdAt: salad.createdAt,
  };
}

/** Ranking used for "Bestsellers" / "Relevance": bestseller badge first, then rating × number of reviews. */
export const popularity = (p: Product) => (/best/i.test(p.badge || '') ? 1000 : 0) + (p.reviews || 0) * (p.rating || 0);

export const useSalads = () => {
  const { data: products = [], isLoading: loading, error, refetch } = useQuery<Product[]>({
    queryKey: ['salads'],
    queryFn: async () => {
      const response = await apiFetch(buildApiUrl(API_ENDPOINTS.GET_ALL_SALADS));
      if (!response.ok) throw new Error('Could not load the menu');
      const data = await response.json();
      if (!data.success) throw new Error('Could not load the menu');
      return (data.salads as any[]).filter((s) => s.isActive !== false).map(toProduct);
    },
    staleTime: 1000 * 60 * 5,
  });

  return { products, loading, error, refetch };
};
