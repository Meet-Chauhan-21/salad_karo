import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, ReactNode } from 'react';

export const MAX_QTY_PER_ITEM = 20;

export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  originalPrice?: number;
  image: string;
  rating: number;
  reviews: number;
  badge?: string;
  /** 'membership' items are limited to quantity 1 */
  kind?: 'salad' | 'membership';
}

export interface CartItem extends Product {
  quantity: number;
}

interface CartState {
  items: CartItem[];
  /** derived: sum of price * quantity (kept for backwards compatibility) */
  total: number;
}

interface CartContextType {
  cart: CartState;
  addToCart: (product: Product, quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  getCartItemsCount: () => number;
  getItemQuantity: (productId: string) => number;
}

export const CartContext = createContext<CartContextType | undefined>(undefined);

type CartAction =
  | { type: 'ADD'; payload: { product: Product; quantity: number } }
  | { type: 'REMOVE'; payload: string }
  | { type: 'SET_QTY'; payload: { id: string; quantity: number } }
  | { type: 'HYDRATE'; payload: CartItem[] }
  | { type: 'CLEAR' };

const clampQty = (item: Pick<Product, 'kind'>, q: number) =>
  Math.max(0, Math.min(item.kind === 'membership' ? 1 : MAX_QTY_PER_ITEM, Math.floor(q)));

const itemsReducer = (items: CartItem[], action: CartAction): CartItem[] => {
  switch (action.type) {
    case 'ADD': {
      const { product, quantity } = action.payload;
      const existing = items.find((i) => i.id === product.id);
      if (existing) {
        return items.map((i) => (i.id === product.id ? { ...i, ...product, quantity: clampQty(i, i.quantity + quantity) } : i));
      }
      // Only one membership plan per cart
      const base = product.kind === 'membership' ? items.filter((i) => i.kind !== 'membership') : items;
      return [...base, { ...product, quantity: clampQty(product, quantity) || 1 }];
    }
    case 'REMOVE':
      return items.filter((i) => i.id !== action.payload);
    case 'SET_QTY': {
      const { id, quantity } = action.payload;
      return items
        .map((i) => (i.id === id ? { ...i, quantity: clampQty(i, quantity) } : i))
        .filter((i) => i.quantity > 0);
    }
    case 'HYDRATE':
      return action.payload;
    case 'CLEAR':
      return [];
    default:
      return items;
  }
};

const CART_STORAGE_KEY = 'skfb_cart_v1';

const loadCart = (): CartItem[] => {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const items = Array.isArray(parsed?.items) ? parsed.items : [];
    return items
      .filter((i: any) => i && typeof i.id === 'string' && typeof i.price === 'number' && i.quantity > 0)
      .map((i: any) => ({ ...i, quantity: clampQty(i, i.quantity) }));
  } catch {
    return [];
  }
};

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [items, dispatch] = useReducer(itemsReducer, undefined, loadCart);

  const total = useMemo(() => items.reduce((s, i) => s + i.price * i.quantity, 0), [items]);
  const cart = useMemo<CartState>(() => ({ items, total }), [items, total]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items, total }));
    } catch { /* ignore */ }
  }, [items, total]);

  // Sync cart between tabs
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === CART_STORAGE_KEY) dispatch({ type: 'HYDRATE', payload: loadCart() });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const addToCart = useCallback((product: Product, quantity = 1) => {
    dispatch({ type: 'ADD', payload: { product, quantity } });
  }, []);
  const removeFromCart = useCallback((productId: string) => dispatch({ type: 'REMOVE', payload: productId }), []);
  const updateQuantity = useCallback((productId: string, quantity: number) => dispatch({ type: 'SET_QTY', payload: { id: productId, quantity } }), []);
  const clearCart = useCallback(() => dispatch({ type: 'CLEAR' }), []);
  const getCartItemsCount = useCallback(() => items.reduce((t, i) => t + i.quantity, 0), [items]);
  const getItemQuantity = useCallback((id: string) => items.find((i) => i.id === id)?.quantity || 0, [items]);

  const value = useMemo(() => ({
    cart, addToCart, removeFromCart, updateQuantity, clearCart, getCartItemsCount, getItemQuantity,
  }), [cart, addToCart, removeFromCart, updateQuantity, clearCart, getCartItemsCount, getItemQuantity]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = (): CartContextType => {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within a CartProvider');
  return context;
};
