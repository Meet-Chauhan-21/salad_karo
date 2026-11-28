/**
 * API client.
 *
 * Auth model: the backend keeps the JWT access + refresh tokens in httpOnly cookies
 * (JavaScript can never read them, so XSS can't steal them). All calls go through the
 * same-origin `/api` path (Vite proxy in dev, Vercel rewrite in prod), which keeps the
 * cookies first-party. On a 401 the client refreshes the session once and retries.
 */

export const API_BASE_URL = '/api';

export const buildApiUrl = (endpoint: string): string => {
  if (endpoint.startsWith('http')) return endpoint;
  if (endpoint.startsWith('/api/') || endpoint === '/api') return endpoint;
  const clean = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${API_BASE_URL}${clean}`;
};

export const API_ENDPOINTS = {
  // Auth
  LOGIN: '/auth/login',
  SIGNUP: '/auth/signup',
  GOOGLE_LOGIN: '/auth/google',
  OTP_SEND: '/auth/otp/send',
  OTP_VERIFY: '/auth/otp/verify',
  PHONE_SEND: '/auth/phone/send',
  PHONE_VERIFY: '/auth/phone/verify',
  LOGOUT: '/auth/logout',
  LOGOUT_ALL: '/auth/logout-all',
  REFRESH: '/auth/refresh',
  ME: '/auth/me',
  UPDATE_PROFILE: '/auth/update-profile',
  CHANGE_PASSWORD: '/auth/change-password',
  ADDRESSES: '/auth/addresses',
  ADDRESS: (id: string) => `/auth/addresses/${id}`,

  // Store settings (public)
  SETTINGS: '/settings',

  // Orders
  ORDER_QUOTE: '/orders/quote',
  CREATE_ORDER: '/orders/create',
  RAZORPAY_CREATE_ORDER: '/orders/razorpay/create-order',
  RAZORPAY_VERIFY_PAYMENT: '/orders/razorpay/verify-payment',
  RAZORPAY_CANCEL: '/orders/razorpay/cancel',
  MY_ORDERS: '/orders/my',
  ORDER: (id: string) => `/orders/${id}`,
  CANCEL_ORDER: (id: string) => `/orders/${id}/cancel`,
  RATE_ORDER: (id: string) => `/orders/${id}/rate`,
  GET_ALL_ORDERS: '/orders/all',
  UPDATE_ORDER_STATUS: (orderId: string) => `/orders/update-status/${orderId}`,
  ASSIGN_ORDER_KITCHEN: (orderId: string) => `/orders/${orderId}/assign`,
  REJECT_ORDER: (orderId: string) => `/orders/${orderId}/reject`,
  BULK_ORDERS: '/orders/bulk',
  RETRY_REFUND: (orderId: string) => `/orders/${orderId}/refund`,

  // Salads
  GET_ALL_SALADS: '/salads/all',
  GET_SALAD: (id: string) => `/salads/${id}`,
  ADMIN_ALL_SALADS: '/salads/admin/all',
  CREATE_SALAD: '/salads/create',
  ADD_SALAD: '/salads/create',
  UPDATE_SALAD: (id: string) => `/salads/update/${id}`,
  DELETE_SALAD: (id: string) => `/salads/delete/${id}`,
  TOGGLE_SALAD_STATUS: (id: string) => `/salads/toggle-status/${id}`,
  UPLOAD_SALAD_IMAGE: '/salads/upload-image',

  // Memberships
  GET_ALL_PLANS: '/memberships/all',
  GET_ALL_MEMBERSHIPS: '/memberships/admin/all',
  ADD_MEMBERSHIP: '/memberships/create',
  CREATE_PLAN: '/memberships/create',
  UPDATE_MEMBERSHIP: (id: string) => `/memberships/update/${id}`,
  DELETE_MEMBERSHIP: (id: string) => `/memberships/delete/${id}`,
  UPDATE_PLAN: '/memberships/update',
  DELETE_PLAN: '/memberships/delete',
  TOGGLE_PLAN_STATUS: '/memberships/toggle-status',
  GET_ALL_SUBSCRIPTIONS: '/memberships/subscriptions',
  UPDATE_SUBSCRIPTION_STATUS: '/memberships/update-status',

  // Admin
  ADMIN_DASHBOARD: '/admin/dashboard',
  ADMIN_PROFILE: '/admin/profile',
  ADMIN_CREDENTIALS: '/admin/profile/credentials',
  ADMIN_SETTINGS: '/admin/settings',
  GET_ALL_USERS: '/admin/users',
  ADMIN_USER: (id: string) => `/admin/users/${id}`,
  UPDATE_USER_STATUS: (id: string) => `/admin/users/${id}/status`,
  ADMINS: '/admin/all',
  CREATE_ADMIN: '/admin/create',
  UPDATE_ADMIN: (id: string) => `/admin/update/${id}`,
  BLOCK_ADMIN: (id: string) => `/admin/block/${id}`,
  FORCE_LOGOUT_ADMIN: (id: string) => `/admin/force-logout/${id}`,
  DELETE_ADMIN: (id: string) => `/admin/delete/${id}`,

  ADMIN_STOREFRONT: '/admin/storefront',

  // Cloud kitchens
  KITCHENS: '/kitchens',
  KITCHEN: (id: string) => `/kitchens/${id}`,
  MY_KITCHEN: '/kitchens/mine',
  MY_PAYOUTS: '/kitchens/mine/payouts',
  KITCHEN_PAYOUTS: (id: string) => `/kitchens/${id}/payouts`,
  KITCHEN_PAYOUT: (id: string, payoutId: string) => `/kitchens/${id}/payouts/${payoutId}`,

  // Home page banners (public + admin)
  BANNERS: '/banners',
  ADMIN_BANNERS: '/banners/admin/all',
  BANNER: (id: string) => `/banners/${id}`,
  BANNERS_REORDER: '/banners/reorder',
  BANNERS_STARTER: '/banners/starter',

  // Delivery partners (riders)
  RIDER_BOARD: '/delivery/board',
  RIDER_ME: '/delivery/me',
  RIDER_LOCATION: '/delivery/location',
  RIDER_MY_PAYOUTS: '/delivery/me/payouts',
  RIDER_ACCEPT: (orderId: string) => `/delivery/orders/${orderId}/accept`,
  RIDER_PICKUP: (orderId: string) => `/delivery/orders/${orderId}/pickup`,
  RIDER_DELIVER: (orderId: string) => `/delivery/orders/${orderId}/deliver`,
  RIDER_RELEASE: (orderId: string) => `/delivery/orders/${orderId}/release`,
  RIDERS: '/delivery/riders',
  RIDER_ONLINE: (riderId: string) => `/delivery/riders/${riderId}/online`,
  RIDER_PAYOUTS: (riderId: string) => `/delivery/riders/${riderId}/payouts`,
  RIDER_PAYOUT: (riderId: string, payoutId: string) => `/delivery/riders/${riderId}/payouts/${payoutId}`,
  ASSIGN_ORDER_RIDER: (orderId: string) => `/delivery/orders/${orderId}/assign`,

  // Coupons / offers
  COUPONS: '/coupons',
  ADMIN_COUPONS: '/coupons/admin/all',
  COUPON: (id: string) => `/coupons/${id}`,

  // Salad reviews
  SALAD_REVIEWS: (saladId: string) => `/reviews/salad/${saladId}`,
  ORDER_REVIEWS: (orderId: string) => `/reviews/order/${orderId}`,
  REVIEWS: '/reviews',
  MY_REVIEW: (id: string) => `/reviews/${id}`,
  ADMIN_REVIEWS: '/reviews/admin/all',
  ADMIN_REVIEW: (id: string) => `/reviews/admin/${id}`,

  // Image uploads (Cloudinary)
  UPLOAD_SIGN: '/uploads/sign',
  UPLOAD_IMAGE: '/uploads/image',
};

/* ------------------------------------------------------------------ */
/*  Session refresh (single-flight: concurrent 401s share one refresh) */
/* ------------------------------------------------------------------ */

let refreshPromise: Promise<boolean> | null = null;

// Endpoints whose 401 means "bad credentials", not "expired session".
const NO_REFRESH = ['/auth/login', '/auth/signup', '/auth/google', '/auth/otp/', '/auth/refresh', '/auth/logout'];

export const refreshSession = (): Promise<boolean> => {
  if (!refreshPromise) {
    refreshPromise = fetch(buildApiUrl(API_ENDPOINTS.REFRESH), {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        // allow the next refresh a moment later
        setTimeout(() => { refreshPromise = null; }, 0);
      });
  }
  return refreshPromise;
};

export const AUTH_EXPIRED_EVENT = 'auth-session-expired';

export const apiFetch = async (url: string, options: RequestInit = {}): Promise<Response> => {
  const finalUrl = buildApiUrl(url);
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const reqOptions: RequestInit = { ...options, headers, credentials: 'include' };
  const response = await fetch(finalUrl, reqOptions);

  if (response.status !== 401 || NO_REFRESH.some((p) => finalUrl.includes(p))) {
    return response;
  }

  const refreshed = await refreshSession();
  if (!refreshed) {
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    return response;
  }
  return fetch(finalUrl, reqOptions);
};

/** Convenience wrapper: JSON in, JSON out, throws ApiError with the server message. */
export class ApiError extends Error {
  status: number;
  data: any;
  constructor(message: string, status: number, data: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export const apiJson = async <T = any>(url: string, options: Omit<RequestInit, 'body'> & { body?: any } = {}): Promise<T> => {
  const { body, ...rest } = options;
  const init: RequestInit = { ...rest };
  if (body !== undefined) {
    init.body = body instanceof FormData ? body : JSON.stringify(body);
  }
  let res: Response;
  try {
    res = await apiFetch(url, init);
  } catch {
    throw new ApiError('Network error. Please check your internet connection.', 0, null);
  }
  let data: any = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok || (data && data.success === false)) {
    const msg = (data && data.message) || (res.status === 429 ? 'Too many requests. Please wait a moment.' : 'Something went wrong. Please try again.');
    throw new ApiError(msg, res.status, data);
  }
  return data as T;
};
