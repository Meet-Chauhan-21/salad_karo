import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { API_ENDPOINTS, apiJson } from '@/lib/api';

export interface OrderItem {
  productId?: string;
  itemType?: 'salad' | 'membership';
  name: string;
  quantity: number;
  price: number;
  image?: string;
}

export type OrderStatus = 'Pending Payment' | 'Placed' | 'Confirmed' | 'Preparing' | 'Ready' | 'Out for Delivery' | 'Delivered' | 'Cancelled' | 'Processing';

export interface Order {
  _id: string;
  userEmail: string;
  userName: string;
  userPhone: string;
  userAddress?: string;
  userCity?: string;
  deliveryLocation?: {
    label?: string; houseNo?: string; landmark?: string; formattedAddress?: string; area?: string; city?: string; pincode?: string; lat?: number; lng?: number;
  };
  deliveryInstructions?: string;
  orderDate: string;
  deliveryDate?: string;
  items: OrderItem[];
  subtotal: number;
  /** Coupon discount on the item total */
  discount?: number;
  couponCode?: string;
  tax: number;
  delivery: number;
  total: number;
  status: OrderStatus;
  /** Customer's rating after delivery */
  rating?: { stars: number; comment?: string; at?: string };
  statusHistory?: { status: OrderStatus; at: string; by?: string }[];
  paymentMethod?: 'Razorpay' | 'COD';
  paymentStatus?: 'Pending' | 'Paid' | 'Failed' | 'Refunded';
  razorpayPaymentId?: string;
  /** Partner kitchen preparing the order */
  kitchenName?: string;
  /** Delivery partner */
  rider?: string | null;
  riderName?: string;
  riderPhone?: string;
  pickedUpAt?: string;
  /** 4-digit code the customer tells the rider at the door (customer's own view only) */
  deliveryOtp?: string;
  riderLocation?: { lat: number; lng: number; at: string };
}

interface OrderHistoryContextType {
  orders: Order[];
  loading: boolean;
  fetchOrders: () => Promise<void>;
  getOrdersByUser: () => Order[];
  getTotalOrders: () => number;
  getTotalSpent: () => number;
  getFavoriteItem: () => string;
}

const OrderHistoryContext = createContext<OrderHistoryContextType | undefined>(undefined);

export const OrderHistoryProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchOrders = useCallback(async () => {
    if (!user?._id) return;
    setLoading(true);
    try {
      const data = await apiJson<{ orders: Order[] }>(API_ENDPOINTS.MY_ORDERS);
      setOrders(data.orders || []);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [user?._id]);

  useEffect(() => {
    if (user?._id) fetchOrders();
    else setOrders([]);
  }, [user?._id, fetchOrders]);

  const validOrders = useMemo(() => orders.filter((o) => o.status !== 'Cancelled'), [orders]);

  const value = useMemo<OrderHistoryContextType>(() => ({
    orders,
    loading,
    fetchOrders,
    getOrdersByUser: () => orders,
    getTotalOrders: () => validOrders.length,
    getTotalSpent: () => validOrders.reduce((t, o) => t + (o.total || 0), 0),
    getFavoriteItem: () => {
      const counts: Record<string, number> = {};
      validOrders.forEach((o) => o.items.forEach((i) => { counts[i.name] = (counts[i.name] || 0) + i.quantity; }));
      return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    },
  }), [orders, loading, fetchOrders, validOrders]);

  return <OrderHistoryContext.Provider value={value}>{children}</OrderHistoryContext.Provider>;
};

export const useOrderHistory = (): OrderHistoryContextType => {
  const context = useContext(OrderHistoryContext);
  if (!context) throw new Error('useOrderHistory must be used within OrderHistoryProvider');
  return context;
};
