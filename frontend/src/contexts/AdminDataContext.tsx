import React, { createContext, useCallback, useContext, useMemo, useRef, useState, ReactNode } from 'react';
import { API_ENDPOINTS, apiJson } from '@/lib/api';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface AdminOrder {
  _id: string;
  userId?: string;
  userEmail: string;
  userName?: string;
  userPhone?: string;
  userAddress?: string;
  userCity?: string;
  deliveryLocation?: {
    label?: string; houseNo?: string; landmark?: string; formattedAddress?: string; area?: string; city?: string; pincode?: string; lat?: number; lng?: number;
  };
  deliveryInstructions?: string;
  items: Array<{ name: string; quantity: number; price: number; itemType?: string; image?: string }>;
  subtotal: number;
  discount?: number;
  couponCode?: string;
  tax: number;
  delivery: number;
  total: number;
  status: string;
  statusHistory?: { status: string; at: string; by?: string }[];
  rating?: { stars: number; comment?: string; at?: string };
  paymentMethod?: 'Razorpay' | 'COD';
  paymentStatus?: 'Pending' | 'Paid' | 'Failed' | 'Refunded';
  razorpayPaymentId?: string;
  refundId?: string;
  refundedAt?: string;
  refundError?: string;
  orderDate: string;
  deliveryDate?: string;
  kitchen?: string | null;
  kitchenName?: string;
  kitchenAssignedAt?: string;
  kitchenDistanceKm?: number;
  kitchenLog?: { kitchenName?: string; action: string; by?: string; at: string }[];
  /** Delivery partner */
  rider?: string | null;
  riderName?: string;
  riderPhone?: string;
  riderAssignedAt?: string;
  pickedUpAt?: string;
  riderEarning?: number;
  riderDistanceKm?: number;
  riderLocation?: { lat: number; lng: number; at: string };
  riderLog?: { riderName?: string; action: string; by?: string; at: string }[];
}

export interface AdminSalad {
  _id: string;
  name: string;
  description: string;
  price: number;
  originalPrice?: number;
  image: string;
  images?: string[];
  rating: number;
  reviews: number;
  badge?: string;
  category: string;
  isActive: boolean;
  ingredients?: string[] | string;
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
  fiber?: number | null;
  servingSize?: string;
  prepTimeMins?: number | null;
}

export interface AdminPlan {
  _id: string;
  id: string;
  planName: string;
  planType: 'Starter' | 'Popular' | 'Elite';
  price: number;
  originalPrice: number;
  duration: number; // months
  saladsPerWeek: string;
  features: string[];
  discount: number;
  isActive: boolean;
}

export interface AdminCustomer {
  _id: string;
  name: string;
  email: string;
  role: string;
  phone?: string;
  city?: string;
  address?: string;
  picture?: string;
  authProvider?: string;
  totalOrders: number;
  totalSpent: number;
  lastOrderAt?: string | null;
  lastLoginAt?: string | null;
  membershipStatus?: string;
  addressCount?: number;
  joinDate: string;
  isActive: boolean;
  isBlocked: boolean;
  status: 'active' | 'inactive' | 'blocked';
}

export interface Kitchen {
  _id: string;
  name: string;
  code: string;
  ownerName: string;
  phone: string;
  address: string;
  area: string;
  city: string;
  lat: number | null;
  lng: number | null;
  serviceRadiusKm: number;
  commissionPercent: number;
  isActive: boolean;
  isAccepting: boolean;
  notes: string;
  members: { _id: string; name: string; email: string; phone?: string; isBlocked: boolean; lastLoginAt?: string | null }[];
  stats: { activeOrders: number; todayOrders: number; todayRevenue: number; totalOrders: number; deliveredOrders: number; revenue: number; earnings: number; paidOut?: number; balanceDue?: number; lastPayoutAt?: string | null };
}

interface AdminDataContextType {
  orders: AdminOrder[];
  ordersLoading: boolean;
  ordersError: string | null;
  /** Increments after every successful order fetch (used for new-order alerts). */
  ordersVersion: number;
  fetchOrders: (force?: boolean) => Promise<void>;
  updateOrderStatus: (orderId: string, status: string, paymentStatus?: string) => Promise<string>;
  /** Retry the Razorpay refund of a cancelled, paid online order. */
  retryRefund: (orderId: string) => Promise<string>;
  assignOrderKitchen: (orderId: string, kitchenId: string | null) => Promise<string>;
  rejectOrder: (orderId: string, reason?: string) => Promise<string>;
  /** Bulk action on selected orders. Returns the server's summary message. */
  bulkOrders: (ids: string[], action: 'status' | 'paid' | 'assign' | 'delete', extra?: { status?: string; kitchenId?: string | null }) => Promise<string>;

  salads: AdminSalad[];
  saladsLoading: boolean;
  fetchSalads: (force?: boolean) => Promise<void>;
  addSalad: (salad: Partial<AdminSalad>) => Promise<void>;
  updateSalad: (id: string, salad: Partial<AdminSalad>) => Promise<void>;
  deleteSalad: (id: string) => Promise<void>;
  toggleSaladStatus: (id: string) => Promise<void>;

  memberships: AdminPlan[];
  membershipsLoading: boolean;
  fetchMemberships: (force?: boolean) => Promise<void>;
  addMembership: (plan: Partial<AdminPlan>) => Promise<void>;
  updateMembership: (id: string, plan: Partial<AdminPlan>) => Promise<void>;
  deleteMembership: (id: string) => Promise<void>;
  toggleMembershipStatus: (id: string) => Promise<void>;

  users: AdminCustomer[];
  usersLoading: boolean;
  fetchUsers: (force?: boolean) => Promise<void>;
  updateUserStatus: (id: string, action: 'block' | 'unblock' | 'activate' | 'deactivate') => Promise<void>;

  kitchens: Kitchen[];
  kitchensLoading: boolean;
  fetchKitchens: (force?: boolean) => Promise<void>;
  saveKitchen: (data: Partial<Kitchen>, id?: string) => Promise<Kitchen>;
  deleteKitchen: (id: string) => Promise<void>;
}

const AdminDataContext = createContext<AdminDataContextType | undefined>(undefined);

const toPlan = (p: any): AdminPlan => ({ ...p, id: p._id || p.id });
const byDateDesc = (a: AdminOrder, b: AdminOrder) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime();

/**
 * Admin panel data cache. Mounted only inside the admin layout, so customers never load it.
 * Each list is fetched once and refreshed on demand (`force`).
 */
export const AdminDataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const fetched = useRef({ orders: false, salads: false, plans: false, users: false, kitchens: false });

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [ordersVersion, setOrdersVersion] = useState(0);
  const [salads, setSalads] = useState<AdminSalad[]>([]);
  const [saladsLoading, setSaladsLoading] = useState(false);
  const [memberships, setMemberships] = useState<AdminPlan[]>([]);
  const [membershipsLoading, setMembershipsLoading] = useState(false);
  const [users, setUsers] = useState<AdminCustomer[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [kitchens, setKitchens] = useState<Kitchen[]>([]);
  const [kitchensLoading, setKitchensLoading] = useState(false);

  /* ---------------- Orders ---------------- */
  const fetchOrders = useCallback(async (force = false) => {
    if (!force && fetched.current.orders) return;
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const data = await apiJson<{ orders: AdminOrder[] }>(API_ENDPOINTS.GET_ALL_ORDERS);
      setOrders((Array.isArray(data.orders) ? data.orders : []).sort(byDateDesc));
      setOrdersVersion((v) => v + 1);
      fetched.current.orders = true;
    } catch (e) {
      setOrdersError((e as Error).message);
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  const patchOrder = (order: Partial<AdminOrder> & { _id: string }) =>
    setOrders((prev) => prev.map((o) => (o._id === order._id ? { ...o, ...order } : o)));

  const updateOrderStatus = useCallback(async (orderId: string, status: string, paymentStatus?: string) => {
    const data = await apiJson<{ order: AdminOrder; message: string }>(API_ENDPOINTS.UPDATE_ORDER_STATUS(orderId), {
      method: 'PUT',
      body: { status, ...(paymentStatus ? { paymentStatus } : {}) },
    });
    if (data.order) patchOrder(data.order);
    return data.message;
  }, []);

  const retryRefund = useCallback(async (orderId: string) => {
    try {
      const data = await apiJson<{ order: AdminOrder; message: string }>(API_ENDPOINTS.RETRY_REFUND(orderId), { method: 'POST' });
      if (data.order) patchOrder(data.order);
      return data.message;
    } catch (e) {
      // keep the latest refund error on screen
      apiJson<{ order: AdminOrder }>(API_ENDPOINTS.ORDER(orderId)).then((d) => d.order && patchOrder(d.order)).catch(() => {});
      throw e;
    }
  }, []);

  const assignOrderKitchen = useCallback(async (orderId: string, kitchenId: string | null) => {
    const data = await apiJson<{ order: AdminOrder; message: string }>(API_ENDPOINTS.ASSIGN_ORDER_KITCHEN(orderId), { method: 'POST', body: { kitchenId } });
    if (data.order) patchOrder(data.order);
    return data.message;
  }, []);

  const bulkOrders = useCallback(async (ids: string[], action: 'status' | 'paid' | 'assign' | 'delete', extra: { status?: string; kitchenId?: string | null } = {}) => {
    const data = await apiJson<{ message: string; orders?: AdminOrder[]; deleted?: string[] }>(API_ENDPOINTS.BULK_ORDERS, { method: 'POST', body: { ids, action, ...extra } });
    if (data.deleted?.length) {
      const gone = new Set(data.deleted);
      setOrders((prev) => prev.filter((o) => !gone.has(o._id)));
    }
    if (data.orders?.length) {
      const byId = new Map(data.orders.map((o) => [o._id, o]));
      setOrders((prev) => prev.map((o) => (byId.has(o._id) ? { ...o, ...byId.get(o._id)! } : o)));
    }
    return data.message;
  }, []);

  const rejectOrder = useCallback(async (orderId: string, reason?: string) => {
    const data = await apiJson<{ message: string }>(API_ENDPOINTS.REJECT_ORDER(orderId), { method: 'POST', body: { reason } });
    setOrders((prev) => prev.filter((o) => o._id !== orderId));
    return data.message;
  }, []);

  /* ---------------- Salads ---------------- */
  const fetchSalads = useCallback(async (force = false) => {
    if (!force && fetched.current.salads) return;
    setSaladsLoading(true);
    try {
      const data = await apiJson<{ salads: AdminSalad[] }>(API_ENDPOINTS.ADMIN_ALL_SALADS);
      setSalads(Array.isArray(data.salads) ? data.salads : []);
      fetched.current.salads = true;
    } finally {
      setSaladsLoading(false);
    }
  }, []);

  const addSalad = useCallback(async (salad: Partial<AdminSalad>) => {
    const data = await apiJson<{ salad: AdminSalad }>(API_ENDPOINTS.CREATE_SALAD, { method: 'POST', body: salad });
    setSalads((prev) => [data.salad, ...prev]);
  }, []);

  const updateSalad = useCallback(async (id: string, salad: Partial<AdminSalad>) => {
    const data = await apiJson<{ salad?: AdminSalad }>(API_ENDPOINTS.UPDATE_SALAD(id), { method: 'PUT', body: salad });
    setSalads((prev) => prev.map((s) => (s._id === id ? { ...s, ...(data.salad || salad) } : s)));
  }, []);

  const deleteSalad = useCallback(async (id: string) => {
    await apiJson(API_ENDPOINTS.DELETE_SALAD(id), { method: 'DELETE' });
    setSalads((prev) => prev.filter((s) => s._id !== id));
  }, []);

  const toggleSaladStatus = useCallback(async (id: string) => {
    const current = salads.find((s) => s._id === id);
    if (!current) return;
    await apiJson(API_ENDPOINTS.TOGGLE_SALAD_STATUS(id), { method: 'PUT', body: { isActive: !current.isActive } });
    setSalads((prev) => prev.map((s) => (s._id === id ? { ...s, isActive: !s.isActive } : s)));
  }, [salads]);

  /* ---------------- Plans ---------------- */
  const fetchMemberships = useCallback(async (force = false) => {
    if (!force && fetched.current.plans) return;
    setMembershipsLoading(true);
    try {
      const data = await apiJson<any>(API_ENDPOINTS.GET_ALL_MEMBERSHIPS);
      const list = Array.isArray(data) ? data : Array.isArray(data?.plans) ? data.plans : [];
      setMemberships(list.map(toPlan));
      fetched.current.plans = true;
    } finally {
      setMembershipsLoading(false);
    }
  }, []);

  const addMembership = useCallback(async (plan: Partial<AdminPlan>) => {
    const data = await apiJson<{ plan: AdminPlan }>(API_ENDPOINTS.CREATE_PLAN, { method: 'POST', body: plan });
    setMemberships((prev) => [...prev, toPlan(data.plan)]);
  }, []);

  const updateMembership = useCallback(async (id: string, plan: Partial<AdminPlan>) => {
    const data = await apiJson<{ plan: AdminPlan }>(API_ENDPOINTS.UPDATE_MEMBERSHIP(id), { method: 'PUT', body: plan });
    setMemberships((prev) => prev.map((m) => (m.id === id ? { ...m, ...toPlan(data.plan) } : m)));
  }, []);

  const deleteMembership = useCallback(async (id: string) => {
    await apiJson(API_ENDPOINTS.DELETE_MEMBERSHIP(id), { method: 'DELETE' });
    setMemberships((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const toggleMembershipStatus = useCallback(async (id: string) => {
    await apiJson(`${API_ENDPOINTS.TOGGLE_PLAN_STATUS}/${id}`, { method: 'PUT' });
    setMemberships((prev) => prev.map((m) => (m.id === id ? { ...m, isActive: !m.isActive } : m)));
  }, []);

  /* ---------------- Customers ---------------- */
  const fetchUsers = useCallback(async (force = false) => {
    if (!force && fetched.current.users) return;
    setUsersLoading(true);
    try {
      const data = await apiJson<{ users: AdminCustomer[] }>(API_ENDPOINTS.GET_ALL_USERS);
      setUsers(Array.isArray(data.users) ? data.users : []);
      fetched.current.users = true;
    } finally {
      setUsersLoading(false);
    }
  }, []);

  const updateUserStatus = useCallback(async (id: string, action: 'block' | 'unblock' | 'activate' | 'deactivate') => {
    const data = await apiJson<{ user: Partial<AdminCustomer> }>(API_ENDPOINTS.UPDATE_USER_STATUS(id), { method: 'PATCH', body: { action } });
    setUsers((prev) => prev.map((u) => (u._id === id ? { ...u, ...data.user } : u)));
  }, []);

  /* ---------------- Kitchens ---------------- */
  const fetchKitchens = useCallback(async (force = false) => {
    if (!force && fetched.current.kitchens) return;
    setKitchensLoading(true);
    try {
      const data = await apiJson<{ kitchens: Kitchen[] }>(API_ENDPOINTS.KITCHENS);
      setKitchens(Array.isArray(data.kitchens) ? data.kitchens : []);
      fetched.current.kitchens = true;
    } finally {
      setKitchensLoading(false);
    }
  }, []);

  const saveKitchen = useCallback(async (body: Partial<Kitchen>, id?: string) => {
    const data = await apiJson<{ kitchen: Kitchen }>(id ? API_ENDPOINTS.KITCHEN(id) : API_ENDPOINTS.KITCHENS, { method: id ? 'PUT' : 'POST', body });
    setKitchens((prev) => (id ? prev.map((k) => (k._id === id ? { ...k, ...data.kitchen } : k)) : [...prev, data.kitchen]));
    return data.kitchen;
  }, []);

  const deleteKitchen = useCallback(async (id: string) => {
    await apiJson(API_ENDPOINTS.KITCHEN(id), { method: 'DELETE' });
    setKitchens((prev) => prev.filter((k) => k._id !== id));
  }, []);

  const value = useMemo<AdminDataContextType>(() => ({
    orders, ordersLoading, ordersError, ordersVersion, fetchOrders, updateOrderStatus, retryRefund, assignOrderKitchen, rejectOrder, bulkOrders,
    salads, saladsLoading, fetchSalads, addSalad, updateSalad, deleteSalad, toggleSaladStatus,
    memberships, membershipsLoading, fetchMemberships, addMembership, updateMembership, deleteMembership, toggleMembershipStatus,
    users, usersLoading, fetchUsers, updateUserStatus,
    kitchens, kitchensLoading, fetchKitchens, saveKitchen, deleteKitchen,
  }), [
    orders, ordersLoading, ordersError, ordersVersion, fetchOrders, updateOrderStatus, retryRefund, assignOrderKitchen, rejectOrder, bulkOrders,
    salads, saladsLoading, fetchSalads, addSalad, updateSalad, deleteSalad, toggleSaladStatus,
    memberships, membershipsLoading, fetchMemberships, addMembership, updateMembership, deleteMembership, toggleMembershipStatus,
    users, usersLoading, fetchUsers, updateUserStatus,
    kitchens, kitchensLoading, fetchKitchens, saveKitchen, deleteKitchen,
  ]);

  return <AdminDataContext.Provider value={value}>{children}</AdminDataContext.Provider>;
};

export const useAdminData = () => {
  const context = useContext(AdminDataContext);
  if (!context) throw new Error('useAdminData must be used within an AdminDataProvider');
  return context;
};
