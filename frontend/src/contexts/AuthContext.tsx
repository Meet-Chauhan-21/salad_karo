import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { API_ENDPOINTS, AUTH_EXPIRED_EVENT, ApiError, apiJson } from '@/lib/api';

export interface SavedAddress {
  _id: string;
  label: 'Home' | 'Work' | 'Other';
  houseNo?: string;
  landmark?: string;
  formattedAddress: string;
  area?: string;
  city?: string;
  state?: string;
  pincode?: string;
  lat?: number;
  lng?: number;
  isDefault?: boolean;
}

/** user = customer · kitchen = partner kitchen login · admin = store manager · super_admin = platform owner */
export type UserRole = 'user' | 'kitchen' | 'admin' | 'super_admin';

export interface AuthUser {
  _id?: string;
  email: string;
  name?: string;
  phone?: string;
  city?: string;
  address?: string;
  picture?: string;
  role?: UserRole | string;
  authProvider?: 'local' | 'google';
  hasPassword?: boolean;
  addresses?: SavedAddress[];
  membershipStatus?: string;
  membershipEndDate?: string | null;
  /** Only for kitchen partner logins */
  kitchen?: { _id: string; name: string } | null;
  createdAt?: string;
  profileComplete?: boolean;
}

export interface AuthResult {
  ok: boolean;
  user?: AuthUser;
  isNewUser?: boolean;
  message?: string;
  error?: string;
  status?: number;
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoggedIn: boolean;
  /** true once the cached session has been loaded (UI can render) */
  isHydrated: boolean;
  /** true once the session has been confirmed with the server */
  isVerified: boolean;
  /** Store manager or owner (menu, plans, customers, settings) */
  isAdmin: boolean;
  /** Platform owner */
  isSuperAdmin: boolean;
  /** Partner kitchen login (sees only its own orders) */
  isKitchen: boolean;
  /** Anyone who can open the panel: kitchen, admin or super admin */
  isStaff: boolean;
  login: (email: string, password: string) => Promise<AuthResult>;
  register: (params: { email: string; password: string; name: string; phone?: string; city?: string; address?: string }) => Promise<AuthResult>;
  googleLogin: (credential: string) => Promise<AuthResult>;
  logout: () => Promise<void>;
  logoutAllDevices: () => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
  updateProfile: (updates: { name?: string; phone?: string; city?: string; address?: string }) => Promise<AuthResult>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<AuthResult>;
  setUser: (user: AuthUser | null) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// Only non-sensitive profile info is cached, for instant UI on reload. Tokens live in httpOnly cookies.
const USER_CACHE_KEY = 'skfb_auth_user_v2';
const LEGACY_KEYS = ['skfb_auth_user_v1', 'skfb_users_v1', 'authToken', 'isLoggedIn', 'isAdmin', 'isSuperAdmin', 'adminUser', 'userEmail', 'userName'];

const normalizeRole = (r?: string): UserRole => {
  const s = String(r || 'user').toLowerCase().replace(/\s+/g, '_');
  if (s === 'superadmin' || s === 'super_admin') return 'super_admin';
  if (s === 'admin') return 'admin';
  if (s === 'kitchen') return 'kitchen';
  return 'user';
};

const readCache = (): AuthUser | null => {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && parsed.email ? parsed : null;
  } catch {
    return null;
  }
};

const writeCache = (u: AuthUser | null) => {
  try {
    if (u) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
    else localStorage.removeItem(USER_CACHE_KEY);
  } catch { /* storage unavailable */ }
};

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUserState] = useState<AuthUser | null>(() => readCache());
  const [isHydrated] = useState(true);
  const [isVerified, setIsVerified] = useState(false);
  const verifying = useRef(false);

  const setUser = useCallback((u: AuthUser | null) => {
    const next = u ? { ...u, role: normalizeRole(u.role as string) } : null;
    setUserState(next);
    writeCache(next);
  }, []);

  const clearSession = useCallback(() => {
    setUser(null);
    try { LEGACY_KEYS.forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
  }, [setUser]);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const data = await apiJson<{ user: AuthUser }>(API_ENDPOINTS.ME);
      setUser(data.user);
      return data.user;
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        clearSession();
      }
      return null;
    } finally {
      setIsVerified(true);
    }
  }, [setUser, clearSession]);

  // Verify the cached session with the server once on startup.
  useEffect(() => {
    try { LEGACY_KEYS.forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
    if (verifying.current) return;
    verifying.current = true;
    refreshUser();
  }, [refreshUser]);

  // Session expired / revoked anywhere in the app -> drop local state.
  useEffect(() => {
    const onExpired = () => clearSession();
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, [clearSession]);

  // Keep tabs in sync (login/logout in another tab).
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === USER_CACHE_KEY) setUserState(readCache());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const handleAuthResponse = useCallback((data: any): AuthResult => {
    setUser(data.user);
    setIsVerified(true);
    return { ok: true, user: { ...data.user, role: normalizeRole(data.user.role) }, isNewUser: data.isNewUser, message: data.message };
  }, [setUser]);

  const login = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    try {
      const data = await apiJson(API_ENDPOINTS.LOGIN, { method: 'POST', body: { email: email.trim(), password } });
      return handleAuthResponse(data);
    } catch (e) {
      return { ok: false, error: errMsg(e, 'Login failed. Please try again.'), status: (e as ApiError)?.status };
    }
  }, [handleAuthResponse]);

  const register = useCallback(async (params: { email: string; password: string; name: string; phone?: string; city?: string; address?: string }): Promise<AuthResult> => {
    try {
      const data = await apiJson(API_ENDPOINTS.SIGNUP, { method: 'POST', body: params });
      return handleAuthResponse(data);
    } catch (e) {
      return { ok: false, error: errMsg(e, 'Registration failed. Please try again.') };
    }
  }, [handleAuthResponse]);

  const googleLogin = useCallback(async (credential: string): Promise<AuthResult> => {
    try {
      const data = await apiJson(API_ENDPOINTS.GOOGLE_LOGIN, { method: 'POST', body: { credential } });
      return handleAuthResponse(data);
    } catch (e) {
      return { ok: false, error: errMsg(e, 'Google sign-in failed. Please try again.') };
    }
  }, [handleAuthResponse]);

  const logout = useCallback(async () => {
    try {
      await apiJson(API_ENDPOINTS.LOGOUT, { method: 'POST' });
    } catch { /* clear locally anyway */ }
    clearSession();
  }, [clearSession]);

  const logoutAllDevices = useCallback(async () => {
    try {
      await apiJson(API_ENDPOINTS.LOGOUT_ALL, { method: 'POST' });
    } catch { /* ignore */ }
    clearSession();
  }, [clearSession]);

  const updateProfile = useCallback(async (updates: { name?: string; phone?: string; city?: string; address?: string }): Promise<AuthResult> => {
    try {
      const data = await apiJson(API_ENDPOINTS.UPDATE_PROFILE, { method: 'PUT', body: updates });
      setUser(data.user);
      return { ok: true, user: data.user, message: data.message };
    } catch (e) {
      return { ok: false, error: errMsg(e, 'Could not update profile') };
    }
  }, [setUser]);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string): Promise<AuthResult> => {
    try {
      const data = await apiJson(API_ENDPOINTS.CHANGE_PASSWORD, { method: 'PUT', body: { currentPassword, newPassword } });
      setUser(data.user);
      return { ok: true, user: data.user, message: data.message };
    } catch (e) {
      return { ok: false, error: errMsg(e, 'Could not change password') };
    }
  }, [setUser]);

  const role = normalizeRole(user?.role as string);
  const value = useMemo<AuthContextValue>(() => ({
    user,
    isLoggedIn: !!user,
    isHydrated,
    isVerified,
    isAdmin: role === 'admin' || role === 'super_admin',
    isSuperAdmin: role === 'super_admin',
    isKitchen: role === 'kitchen',
    isStaff: role === 'kitchen' || role === 'admin' || role === 'super_admin',
    login,
    register,
    googleLogin,
    logout,
    logoutAllDevices,
    refreshUser,
    updateProfile,
    changePassword,
    setUser,
  }), [user, isHydrated, isVerified, role, login, register, googleLogin, logout, logoutAllDevices, refreshUser, updateProfile, changePassword, setUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
