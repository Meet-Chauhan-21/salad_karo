import type { AuthUser } from '@/contexts/AuthContext';

const STAFF_ROLES = ['kitchen', 'delivery', 'admin', 'super_admin'];

/** Where to go after signing in: back to where the user came from, or their home screen. */
export const postLoginPath = (user: AuthUser, from?: string) => {
  const isStaff = STAFF_ROLES.includes(String(user.role));
  // Only same-site paths ("/menu"), never "//evil.com" or "/\evil.com" (open redirect)
  const safeFrom = typeof from === 'string' && /^\/(?![/\\])[^\s\\]*$/.test(from) ? from : undefined;
  if (safeFrom && !safeFrom.startsWith('/login') && !safeFrom.startsWith('/register') && !safeFrom.startsWith('/staff')) {
    if (safeFrom.startsWith('/admin') && !isStaff) return '/';
    return safeFrom;
  }
  // Kitchen partners land on their live order board, riders on their delivery screen
  if (user.role === 'kitchen') return '/admin/orders';
  if (user.role === 'delivery') return '/admin/deliveries';
  return isStaff ? '/admin/dashboard' : '/';
};

/** Indian mobile number: 10 digits starting with 6–9. */
export const isIndianMobile = (v: string) => /^[6-9]\d{9}$/.test(v);
