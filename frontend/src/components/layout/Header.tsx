import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Search, Crown, Heart, User, ShoppingBag, LayoutDashboard } from 'lucide-react';
import { useCart } from '@/contexts/CartContext';
import { useAuth } from '@/contexts/AuthContext';
import LocationChip from '@/components/location/LocationChip';
import Logo from '@/components/common/Logo';
import AnnouncementBar from '@/components/store/AnnouncementBar';

const navItem = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 text-[15px] font-semibold transition-colors ${isActive ? 'text-brand-600' : 'text-ink-700 hover:text-brand-600'}`;

/**
 * Site header.
 *  Desktop: logo · delivery location · Menu · Plans · Favourites · Account · Cart
 *  Mobile:  delivery location (left) · cart + account (right). Navigation lives in the bottom tab bar.
 */
const Header: React.FC = () => {
  const { getCartItemsCount } = useCart();
  const { isLoggedIn, user, isStaff, isKitchen, isRider } = useAuth();
  const navigate = useNavigate();
  const count = getCartItemsCount();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const firstName = user?.name?.split(' ')[0] || 'Account';
  const initial = (user?.name || user?.email || '?').charAt(0).toUpperCase();
  const panelPath = isRider ? '/admin/deliveries' : isKitchen ? '/admin/orders' : '/admin/dashboard';
  const panelLabel = isRider ? 'My deliveries' : isKitchen ? 'Kitchen panel' : 'Admin panel';

  return (
    <>
    <AnnouncementBar />
    <header className={`sticky top-0 z-30 bg-white transition-shadow ${scrolled ? 'shadow-[0_2px_12px_rgba(2,6,12,0.08)]' : 'border-b border-ink-200'}`}>
      {/* Desktop */}
      <div className="container-page hidden h-[72px] items-center gap-8 md:flex">
        <Link to="/" aria-label="Salad Karo home"><Logo /></Link>
        {!isStaff && <LocationChip />}

        <nav className="ml-auto flex items-center gap-7 lg:gap-9" aria-label="Main">
          <NavLink to="/menu" className={navItem}><Search className="h-[18px] w-[18px]" /> Menu</NavLink>
          <NavLink to="/membership" className={navItem}><Crown className="h-[18px] w-[18px]" /> Plans</NavLink>
          {isLoggedIn && !isStaff && <NavLink to="/likes" className={(a) => `${navItem(a)} hidden lg:flex`}><Heart className="h-[18px] w-[18px]" /> Favourites</NavLink>}
          {isStaff ? (
            <NavLink to={panelPath} className={navItem}><LayoutDashboard className="h-[18px] w-[18px]" /> {panelLabel}</NavLink>
          ) : isLoggedIn ? (
            <NavLink to="/profile" className={navItem}><User className="h-[18px] w-[18px]" /> {firstName}</NavLink>
          ) : (
            <NavLink to="/login" className={navItem}><User className="h-[18px] w-[18px]" /> Sign in</NavLink>
          )}
          <NavLink to="/cart" className={navItem} aria-label={`Cart, ${count} items`}>
            <span className="relative flex h-6 min-w-[24px] items-center justify-center">
              <ShoppingBag className="h-[22px] w-[22px]" />
              {count > 0 && <span className="absolute -right-2 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand-600 px-1 text-[11px] font-bold text-white">{count}</span>}
            </span>
            Cart
          </NavLink>
        </nav>
      </div>

      {/* Mobile */}
      <div className="flex h-[60px] items-center gap-3 px-4 md:hidden">
        {isStaff ? <Link to="/" aria-label="Salad Karo home"><Logo size={34} /></Link> : <div className="min-w-0 flex-1"><LocationChip variant="mobile" /></div>}
        <div className={`flex shrink-0 items-center gap-1 ${isStaff ? 'ml-auto' : ''}`}>
          {isStaff && <Link to={panelPath} className="btn btn-sm btn-secondary">{isRider ? 'Deliveries' : isKitchen ? 'Kitchen' : 'Admin'}</Link>}
          <Link to="/cart" className="relative flex h-10 w-10 items-center justify-center rounded-full text-ink-800" aria-label={`Cart, ${count} items`}>
            <ShoppingBag className="h-[22px] w-[22px]" />
            {count > 0 && <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand-600 px-1 text-[11px] font-bold text-white">{count}</span>}
          </Link>
          <button
            onClick={() => navigate(isLoggedIn ? (isStaff ? '/admin/profile' : '/profile') : '/login')}
            className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-ink-100 text-sm font-bold text-ink-700"
            aria-label={isLoggedIn ? 'My account' : 'Sign in'}
          >
            {user?.picture ? <img src={user.picture} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : isLoggedIn ? initial : <User className="h-5 w-5" />}
          </button>
        </div>
      </div>
    </header>
    </>
  );
};

export default Header;
