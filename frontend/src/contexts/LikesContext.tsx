import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';

interface LikesContextValue {
  likedProductIds: Set<string>;
  isLiked: (productId: string) => boolean;
  toggleLike: (productId: string) => void;
  getLikesCount: () => number;
  clearAllLikes: () => void;
}

export const LikesContext = createContext<LikesContextValue | undefined>(undefined);

const storageKeyForUser = (key: string) => `skfb_likes_${key.toLowerCase()}`;

/** Favourites are stored per user on this device. */
export const LikesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  // Older versions keyed favourites by email; phone accounts have no email, so fall back to the id
  const email = user?.email || user?._id;
  const [likedProductIds, setLikedProductIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!email) {
      setLikedProductIds(new Set());
      return;
    }
    try {
      const raw = localStorage.getItem(storageKeyForUser(email));
      const arr = raw ? (JSON.parse(raw) as string[]) : [];
      setLikedProductIds(new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : []));
    } catch {
      setLikedProductIds(new Set());
    }
  }, [email]);

  const persist = useCallback((next: Set<string>) => {
    if (!email) return;
    try { localStorage.setItem(storageKeyForUser(email), JSON.stringify(Array.from(next))); } catch { /* ignore */ }
  }, [email]);

  const isLiked = useCallback((id: string) => likedProductIds.has(id), [likedProductIds]);

  const toggleLike = useCallback((id: string) => {
    setLikedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      persist(next);
      return next;
    });
  }, [persist]);

  const getLikesCount = useCallback(() => likedProductIds.size, [likedProductIds]);

  const clearAllLikes = useCallback(() => {
    const empty = new Set<string>();
    setLikedProductIds(empty);
    persist(empty);
  }, [persist]);

  const value = useMemo<LikesContextValue>(
    () => ({ likedProductIds, isLiked, toggleLike, getLikesCount, clearAllLikes }),
    [likedProductIds, isLiked, toggleLike, getLikesCount, clearAllLikes]
  );

  return <LikesContext.Provider value={value}>{children}</LikesContext.Provider>;
};

export const useLikes = (): LikesContextValue => {
  const ctx = useContext(LikesContext);
  if (!ctx) throw new Error('useLikes must be used within LikesProvider');
  return ctx;
};
