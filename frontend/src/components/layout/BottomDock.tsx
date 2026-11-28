import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Home, UtensilsCrossed, Crown, User } from 'lucide-react';
import { useCart } from '@/contexts/CartContext';
import { useOverlay } from '@/contexts/OverlayContext';
import { useDeliveryLocation } from '@/contexts/LocationContext';
import { useAuth } from '@/contexts/AuthContext';
import CartBar from '@/components/store/CartBar';

// Pages with their own bottom action bar, or where the dock would be in the way.
const NO_DOCK = ['/cart', '/checkout', '/login', '/register', '/staff', '/admin', '/orders/', '/salad/'];
const NO_CART_BAR = ['/profile'];

const TABS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/menu', label: 'Menu', icon: UtensilsCrossed },
  { to: '/membership', label: 'Plans', icon: Crown },
  { to: '/profile', label: 'Account', icon: User },
];

/**
 * Fixed bottom dock: "View cart" bar (all screens) + app-style tab bar (phones).
 * Measures its own height and pads the page so content is never hidden behind it.
 */
export default function BottomDock() {
  const { cart } = useCart();
  const { isSaladDetailOpen, isCartBarHidden } = useOverlay();
  const { isPickerOpen } = useDeliveryLocation();
  const { isStaff } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);

  const path = location.pathname;
  // The cart bar shows for everyone with items in the cart (staff included — they can order too).
  // Only the app-style tab bar is customer-only.
  const dockAllowed = !NO_DOCK.some((p) => path.startsWith(p)) && !isPickerOpen;
  const showTabs = !isStaff;
  const itemCount = cart.items.reduce((t, i) => t + i.quantity, 0);
  const showCart = dockAllowed && itemCount > 0 && !NO_CART_BAR.some((p) => path.startsWith(p)) && !isSaladDetailOpen && !isCartBarHidden;
  const thumbnails = useMemo(() => cart.items.map((i) => i.image).filter(Boolean), [cart.items]);

  // Slide the cart bar in/out instead of popping. `mounted` keeps it in the DOM while it slides out;
  // `snapshot` keeps the last numbers so it doesn't flash "0 items" during the exit animation.
  const [mounted, setMounted] = useState(showCart);
  const [open, setOpen] = useState(false);
  const snapshot = useRef({ itemCount, total: cart.total, thumbnails });
  if (showCart) snapshot.current = { itemCount, total: cart.total, thumbnails };

  useEffect(() => {
    if (showCart) {
      setMounted(true);
      let inner = 0;
      // two frames: let the closed state paint first so the transition actually runs
      const outer = requestAnimationFrame(() => { inner = requestAnimationFrame(() => setOpen(true)); });
      return () => { cancelAnimationFrame(outer); cancelAnimationFrame(inner); };
    }
    setOpen(false);
    const t = setTimeout(() => setMounted(false), 340);
    return () => clearTimeout(t);
  }, [showCart]);

  // Keep page content clear of the dock (follows the height while the bar animates)
  useEffect(() => {
    const el = ref.current;
    const root = document.documentElement;
    if (!el) {
      document.body.style.paddingBottom = '';
      root.style.setProperty('--dock-h', '0px');
      return;
    }
    const apply = () => {
      document.body.style.paddingBottom = `${el.offsetHeight}px`;
      root.style.setProperty('--dock-h', `${el.offsetHeight}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => { ro.disconnect(); document.body.style.paddingBottom = ''; root.style.setProperty('--dock-h', '0px'); };
  }, [dockAllowed]);

  if (!dockAllowed) return null;

  const bar = showCart ? { itemCount, total: cart.total, thumbnails } : snapshot.current;

  return (
    <div ref={ref} className="pointer-events-none fixed inset-x-0 bottom-0 z-40">
      {mounted && (
        <div className="cart-dock" data-open={open}>
          <div className="cart-dock-inner">
            <div className="cart-dock-bar px-3 pb-3 pt-4 md:px-4 md:pb-4">
              <div className="pointer-events-auto">
                <CartBar itemCount={bar.itemCount} total={bar.total} thumbnails={bar.thumbnails} onViewCart={() => navigate('/cart')} />
              </div>
            </div>
          </div>
        </div>
      )}

      {showTabs && <nav className="pointer-events-auto relative z-10 border-t border-ink-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Primary">
        <ul className="grid grid-cols-4">
          {TABS.map((t) => (
            <li key={t.to}>
              <NavLink
                to={t.to}
                end={t.end}
                className={({ isActive }) => `flex h-[58px] flex-col items-center justify-center gap-1 text-[11px] font-semibold ${isActive ? 'text-brand-600' : 'text-ink-500'}`}
              >
                {({ isActive }) => (
                  <>
                    <t.icon className="h-[22px] w-[22px]" strokeWidth={isActive ? 2.4 : 1.8} />
                    {t.label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>}
    </div>
  );
}
