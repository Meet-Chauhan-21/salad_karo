import React, { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, ShoppingBag, Salad, Crown, Users, ShieldCheck, Settings, UserCircle, LogOut, Menu, X, ExternalLink,
  ChevronDown, ChevronRight, KeyRound, ChefHat, Bell, BellOff, Loader2, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Home,
  LayoutTemplate, TicketPercent, Bike, MessageSquareText,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth, AuthUser, UserRole } from '@/contexts/AuthContext';
import { AdminDataProvider } from '@/contexts/AdminDataContext';
import { RouteErrorBoundary } from '@/components/common/ErrorBoundary';
import { LOGO } from '@/components/common/Logo';
import { useMyKitchen } from '@/hooks/useMyKitchen';
import { useNewOrderAlerts } from '@/hooks/useNewOrderAlerts';
import { useSlidingIndicator } from '@/hooks/useSlidingIndicator';
import { Avatar, Toggle } from './AdminUI';
import { ConfirmProvider } from './Confirm';
import { KitchenStatusCard, StoreStatusCard } from './StoreStatusCard';

type StaffRole = Exclude<UserRole, 'user'>;

interface NavItem {
  to: string;
  label: string;
  icon: React.ElementType;
  roles: StaffRole[];
  badge?: 'newOrders';
  superOnly?: boolean;
  /** false = phone tab only (e.g. My profile lives in the sidebar footer) */
  sidebar?: boolean;
}

const ALL: StaffRole[] = ['super_admin', 'admin', 'kitchen'];
const STORE: StaffRole[] = ['super_admin', 'admin'];
/** Every panel login, riders included */
const PANEL: StaffRole[] = ['super_admin', 'admin', 'kitchen', 'delivery'];

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Main',
    items: [
      { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ALL },
      { to: '/admin/deliveries', label: 'My deliveries', icon: Bike, roles: ['delivery'] },
      { to: '/admin/orders', label: 'Orders', icon: ShoppingBag, roles: ALL, badge: 'newOrders' },
      { to: '/admin/kitchens', label: 'Kitchens', icon: ChefHat, roles: STORE },
      { to: '/admin/delivery-partners', label: 'Delivery partners', icon: Bike, roles: STORE },
      { to: '/admin/my-kitchen', label: 'My kitchen', icon: ChefHat, roles: ['kitchen'] },
    ],
  },
  {
    section: 'Catalogue',
    items: [
      { to: '/admin/salads', label: 'Menu & Salads', icon: Salad, roles: STORE },
      { to: '/admin/memberships', label: 'Memberships', icon: Crown, roles: STORE },
      { to: '/admin/reviews', label: 'Reviews', icon: MessageSquareText, roles: STORE },
    ],
  },
  {
    section: 'Grow',
    items: [
      { to: '/admin/storefront', label: 'Home page & banners', icon: LayoutTemplate, roles: STORE },
      { to: '/admin/coupons', label: 'Offers & coupons', icon: TicketPercent, roles: STORE },
      { to: '/admin/users', label: 'Customers', icon: Users, roles: STORE },
    ],
  },
  {
    section: 'Settings',
    items: [
      { to: '/admin/team', label: 'Team & access', icon: ShieldCheck, roles: ['super_admin'], superOnly: true },
      { to: '/admin/settings', label: 'Store Settings', icon: Settings, roles: STORE },
      { to: '/admin/profile', label: 'My Profile', icon: UserCircle, roles: PANEL, sidebar: false },
    ],
  },
];

/** Phone bottom tabs (the rest lives in the "More" drawer). */
const MOBILE_TABS: Record<StaffRole, string[]> = {
  kitchen: ['/admin/dashboard', '/admin/orders', '/admin/my-kitchen', '/admin/profile'],
  delivery: ['/admin/deliveries', '/admin/profile'],
  admin: ['/admin/dashboard', '/admin/orders', '/admin/salads'],
  super_admin: ['/admin/dashboard', '/admin/orders', '/admin/kitchens'],
};

const ROLE_LABEL: Record<StaffRole, string> = { super_admin: 'Super Admin', admin: 'Admin', kitchen: 'Kitchen partner', delivery: 'Delivery partner' };

/** Breadcrumb names for each admin URL segment. */
const SEGMENT_LABEL: Record<string, string> = {
  dashboard: 'Dashboard', orders: 'Orders', kitchens: 'Kitchens', 'my-kitchen': 'My kitchen', salads: 'Menu & Salads',
  memberships: 'Memberships', users: 'Customers', team: 'Team & access', settings: 'Store Settings', profile: 'My Profile',
  storefront: 'Home page & banners', coupons: 'Offers & coupons', reviews: 'Reviews', deliveries: 'My deliveries', 'delivery-partners': 'Delivery partners',
};

const COLLAPSE_KEY = 'skfb_admin_sidebar';
const readCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === 'collapsed'; } catch { return false; } };

const PageFallback = () => (
  <div className="flex min-h-[50vh] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-brand-600" /></div>
);

/* ------------------------------------------------------------------ */
/*  Breadcrumb                                                         */
/* ------------------------------------------------------------------ */

interface Crumb { label: string; to: string }

const buildCrumbs = (pathname: string, search: string, isKitchen: boolean, isRider = false): Crumb[] => {
  const parts = pathname.replace(/^\/admin\/?/, '').split('/').filter(Boolean);
  const crumbs: Crumb[] = [isRider
    ? { label: 'Rider', to: '/admin/deliveries' }
    : { label: isKitchen ? 'Kitchen' : 'Admin', to: isKitchen ? '/admin/orders' : '/admin/dashboard' }];
  let path = '/admin';
  parts.forEach((part, i) => {
    path += `/${part}`;
    if (i === 0) crumbs.push({ label: part === 'dashboard' && isKitchen ? 'Today' : SEGMENT_LABEL[part] || part, to: path });
    else if (parts[0] === 'users') crumbs.push({ label: 'Customer details', to: path });
  });
  const params = new URLSearchParams(search);
  if (parts[0] === 'profile' && params.get('tab') === 'security') crumbs.push({ label: 'Login & security', to: `${pathname}?tab=security` });
  if (parts[0] === 'orders' && params.get('kitchen') === 'unassigned') crumbs.push({ label: 'Unassigned', to: `${pathname}?kitchen=unassigned` });
  return crumbs;
};

const Breadcrumb: React.FC<{ crumbs: Crumb[] }> = ({ crumbs }) => (
  <nav aria-label="Breadcrumb" className="min-w-0">
    <ol className="flex min-w-0 items-center gap-1.5 text-sm">
      {crumbs.map((c, i) => {
        const last = i === crumbs.length - 1;
        // Phones: only the root icon and the current page
        const hideOnPhone = !last && i !== 0;
        return (
          <li key={c.to + i} className={`min-w-0 items-center gap-1.5 ${hideOnPhone ? 'hidden sm:flex' : 'flex'}`}>
            {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-300" aria-hidden />}
            {last ? (
              <span aria-current="page" className="truncate font-bold text-ink-900">{c.label}</span>
            ) : (
              <Link to={c.to} className="flex shrink-0 items-center gap-1.5 rounded-md px-1 py-0.5 font-medium text-ink-500 transition-colors hover:bg-white hover:text-ink-900">
                {i === 0 && <Home className="h-4 w-4" />}
                <span className={i === 0 ? 'hidden sm:inline' : ''}>{c.label}</span>
              </Link>
            )}
          </li>
        );
      })}
    </ol>
  </nav>
);

/* ------------------------------------------------------------------ */
/*  Sidebar                                                            */
/* ------------------------------------------------------------------ */

type TipFn = (label: string) => React.HTMLAttributes<HTMLElement>;

/** Light sidebar: white panel, green-tint active pill, store/kitchen switch and profile at the bottom. */
const Sidebar: React.FC<{
  mini: boolean;
  groups: { section: string; items: NavItem[] }[];
  pathname: string;
  user: AuthUser | null;
  subtitle: string;
  roleLabel: string;
  navLabel: (i: NavItem) => string;
  badgeFor: (i: NavItem) => number;
  tip: TipFn;
  statusCard?: React.ReactNode;
  onClose?: () => void;
  onLogout: () => void;
}> = ({ mini, groups, pathname, user, subtitle, roleLabel, navLabel, badgeFor, tip, statusCard, onClose, onLogout }) => {
  // One highlight that glides to the active item
  const { containerRef, rect, animate } = useSlidingIndicator<HTMLDivElement>('[data-active="true"]', [pathname, mini]);

  // Fade at the bottom when more items are hidden below (the scrollbar itself is hidden)
  const navRef = useRef<HTMLElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  const checkOverflow = useCallback(() => {
    const n = navRef.current;
    if (n) setMoreBelow(n.scrollHeight - n.scrollTop - n.clientHeight > 4);
  }, []);
  useLayoutEffect(() => {
    checkOverflow();
    const n = navRef.current;
    if (!n || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(checkOverflow);
    ro.observe(n);
    return () => ro.disconnect();
  }, [checkOverflow, mini]);

  const homeTo = user?.role === 'delivery' ? '/admin/deliveries' : '/admin/dashboard';
  const contact = user?.email || (user?.phone ? `+91 ${user.phone}` : '');

  return (
    <div className="flex h-full flex-col border-r border-ink-200 bg-white text-ink-700">
      <div className={`flex h-[72px] shrink-0 items-center gap-3 ${mini ? 'justify-center px-2' : 'px-5'}`}>
        <Link to={homeTo} className="flex min-w-0 items-center gap-2.5" aria-label="Salad Karo admin home">
          <img src={LOGO.mark} alt="" className="h-10 w-10 shrink-0 object-contain" />
          {!mini && (
            <span className="min-w-0 leading-tight">
              <span className="block text-[17px] font-extrabold tracking-tight text-ink-900">Salad Karo</span>
              <span className="block truncate text-xs text-ink-500">{subtitle}</span>
            </span>
          )}
        </Link>
        {onClose && (
          <button onClick={onClose} className="ml-auto rounded-lg p-1.5 text-ink-500 hover:bg-ink-100 hover:text-ink-900" aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="relative min-h-0 flex-1">
        <nav ref={navRef} onScroll={checkOverflow} className={`no-scrollbar h-full overflow-y-auto pb-4 pt-1 ${mini ? 'px-2' : 'px-3'}`}>
          <div ref={containerRef} className={`relative ${mini ? '' : 'space-y-5'}`}>
            {rect && (
              <span
                aria-hidden
                className={`pointer-events-none absolute rounded-xl bg-brand-50 ${animate ? 'transition-[top,left,width,height] duration-300 ease-out' : ''}`}
                style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
              />
            )}
            {groups.map((group, gi) => (
              <div key={group.section}>
                {mini
                  ? gi > 0 && <div className="mx-auto my-3 h-px w-8 bg-ink-200" />
                  : <p className="mb-1.5 px-3 text-xs font-bold text-ink-500">{group.section}</p>}
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = pathname.startsWith(item.to);
                    const badge = badgeFor(item);
                    const label = navLabel(item);
                    return (
                      <li key={item.to}>
                        <NavLink
                          to={item.to}
                          data-active={active}
                          aria-label={mini ? label : undefined}
                          {...(mini ? tip(label) : {})}
                          className={`group relative flex items-center rounded-xl text-sm transition-colors duration-200 ${mini ? 'mx-auto h-11 w-11 justify-center' : 'gap-3 px-3 py-2.5'} ${active
                            ? 'font-bold text-brand-700'
                            : 'font-semibold text-ink-700 hover:bg-ink-100 hover:text-ink-900'}`}
                        >
                          <item.icon
                            className={`h-5 w-5 shrink-0 transition-colors duration-200 ${active ? 'text-brand-600' : 'text-ink-500 group-hover:text-ink-700'}`}
                            strokeWidth={active ? 2.3 : 2}
                          />
                          {!mini && <span className="truncate">{label}</span>}
                          {!mini && badge > 0 && <span className="ml-auto min-w-[20px] rounded-full bg-brand-600 px-1.5 text-center text-[11px] font-bold leading-5 text-white">{badge}</span>}
                          {mini && badge > 0 && <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-brand-600 px-1 text-center text-[10px] font-bold leading-[18px] text-white ring-2 ring-white">{badge}</span>}
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </nav>
        {moreBelow && (
          <button
            type="button"
            onClick={() => navRef.current?.scrollBy({ top: 160, behavior: 'smooth' })}
            className="absolute inset-x-0 bottom-0 flex h-10 items-end justify-center bg-gradient-to-t from-white via-white/80 to-transparent pb-1 text-ink-400 hover:text-ink-700"
            aria-label="Show more menu items"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className={`shrink-0 ${mini ? 'border-t border-ink-200 p-2' : 'space-y-3 px-4 pb-4 pt-3'}`}>
        {mini ? (
          <div className="flex flex-col items-center gap-1.5">
            <Link to="/admin/profile" className="rounded-full p-1 hover:bg-ink-100" {...tip(user?.name || 'My profile')} aria-label="My profile">
              <Avatar name={user?.name} src={user?.picture} size={34} />
            </Link>
            <Link to="/" target="_blank" rel="noopener" className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-500 hover:bg-ink-100 hover:text-ink-900" {...tip('View store')} aria-label="View store">
              <ExternalLink className="h-4 w-4" />
            </Link>
            <button onClick={onLogout} className="flex h-9 w-9 items-center justify-center rounded-lg text-red-600 hover:bg-red-50" {...tip('Logout')} aria-label="Logout">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <>
            {statusCard}
            <div className="flex items-center gap-1">
              <Link to="/admin/profile" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1.5 hover:bg-ink-100" title={contact || undefined}>
                <Avatar name={user?.name} src={user?.picture} size={36} />
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-sm font-bold text-ink-900">{user?.name}</span>
                  <span className="block truncate text-xs text-ink-500">{roleLabel}</span>
                </span>
              </Link>
              <Link to="/" target="_blank" rel="noopener" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-500 hover:bg-ink-100 hover:text-ink-900" title="View store" aria-label="View store">
                <ExternalLink className="h-4 w-4" />
              </Link>
              <button onClick={onLogout} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-50" title="Logout" aria-label="Logout">
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Shell                                                              */
/* ------------------------------------------------------------------ */

const AdminShell: React.FC = () => {
  const { user, isKitchen, isRider, logout } = useAuth();
  const role = (user?.role as StaffRole) || 'admin';
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [tipState, setTipState] = useState<{ label: string; top: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const { kitchen, update: updateKitchen, updating } = useMyKitchen(isKitchen);
  // Riders get their own requests on the delivery screen; the store order feed isn't theirs
  const { newCount, soundOn, toggleSound } = useNewOrderAlerts(!isRider);

  useEffect(() => { setDrawerOpen(false); setMenuOpen(false); setTipState(null); }, [location.pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  useEffect(() => {
    document.body.style.overflow = drawerOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [drawerOpen]);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try { localStorage.setItem(COLLAPSE_KEY, c ? 'expanded' : 'collapsed'); } catch { /* ignore */ }
      return !c;
    });
    setTipState(null);
  };

  const handleLogout = async () => {
    await logout();
    toast.success('Logged out');
    navigate(isKitchen || isRider ? '/login' : '/staff/login', { replace: true });
  };

  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) })).filter((g) => g.items.length);
  const sidebarGroups = groups.map((g) => ({ ...g, items: g.items.filter((i) => i.sidebar !== false) })).filter((g) => g.items.length);
  const flat = groups.flatMap((g) => g.items);
  const isActive = (to: string) => location.pathname.startsWith(to);
  const navLabel = (i: NavItem) => (i.to === '/admin/dashboard' && isKitchen ? 'Today' : i.label);
  const mobileTabs = MOBILE_TABS[role].map((to) => flat.find((i) => i.to === to)).filter(Boolean) as NavItem[];
  const badgeFor = (i: NavItem) => (i.badge === 'newOrders' && newCount > 0 ? newCount : 0);
  const subtitle = isKitchen ? (kitchen?.name || user?.kitchen?.name || 'Kitchen') : isRider ? 'Delivery partner' : 'Admin console';
  const crumbs = buildCrumbs(location.pathname, location.search, isKitchen, isRider);

  /** Tooltip for icon-only (collapsed) sidebar items. */
  const tip: TipFn = (label) => ({
    onMouseEnter: (e) => { const r = e.currentTarget.getBoundingClientRect(); setTipState({ label, top: r.top + r.height / 2 }); },
    onMouseLeave: () => setTipState(null),
    onFocus: (e) => { const r = e.currentTarget.getBoundingClientRect(); setTipState({ label, top: r.top + r.height / 2 }); },
    onBlur: () => setTipState(null),
  });

  const accepting = kitchen?.isAccepting !== false;
  // Desktop with the sidebar open shows this switch in the sidebar card instead
  const AcceptingSwitch = isKitchen && kitchen ? (
    <label className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-bold ${collapsed ? '' : 'lg:hidden'} ${accepting ? 'border-brand-200 bg-brand-50 text-brand-700' : 'border-red-200 bg-red-50 text-red-700'}`}>
      <span className="hidden sm:inline">{accepting ? 'Accepting orders' : 'Paused'}</span>
      <span className="sm:hidden">{accepting ? 'Open' : 'Paused'}</span>
      <Toggle size="sm" checked={accepting} disabled={updating || !kitchen.isActive} onChange={(v) => updateKitchen({ isAccepting: v })} label="Accepting orders" />
    </label>
  ) : null;

  const statusCard = isKitchen
    ? kitchen && <KitchenStatusCard accepting={accepting} active={kitchen.isActive} updating={updating} onChange={(v) => updateKitchen({ isAccepting: v })} />
    : (role === 'super_admin' || role === 'admin') && <StoreStatusCard canEdit={role === 'super_admin'} />;

  const sidebarProps = {
    groups: sidebarGroups, pathname: location.pathname, user, subtitle, roleLabel: ROLE_LABEL[role], navLabel, badgeFor, tip, statusCard, onLogout: handleLogout,
  };

  return (
    <div className="min-h-screen bg-ink-100">
      {/* Desktop sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-40 hidden transition-[width] duration-200 ease-out lg:block ${collapsed ? 'w-[76px]' : 'w-64'}`}>
        <Sidebar mini={collapsed} {...sidebarProps} />
      </aside>

      {/* Collapsed-sidebar tooltip */}
      {collapsed && tipState && createPortal(
        <div className="pointer-events-none fixed z-[90] hidden -translate-y-1/2 rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white shadow-raise lg:block" style={{ left: 86, top: tipState.top }}>
          {tipState.label}
        </div>,
        document.body
      )}

      {/* Mobile drawer (always expanded) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-900/40 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-raise animate-fade-in">
            <Sidebar mini={false} {...sidebarProps} onClose={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <div className={`transition-[padding] duration-200 ease-out ${collapsed ? 'lg:pl-[76px]' : 'lg:pl-64'}`}>
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 bg-ink-100/90 px-4 backdrop-blur sm:gap-3 sm:px-6 lg:px-8">
          <button onClick={() => setDrawerOpen(true)} className="-ml-1 shrink-0 rounded-lg p-2 text-ink-700 hover:bg-white lg:hidden" aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <button
            onClick={toggleCollapsed}
            className="-ml-2 hidden shrink-0 rounded-lg p-2 text-ink-500 hover:bg-white hover:text-ink-900 lg:block"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-pressed={collapsed}
          >
            {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>
          <span className="hidden h-5 w-px shrink-0 bg-ink-300 lg:block" aria-hidden />
          <Breadcrumb crumbs={crumbs} />

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {AcceptingSwitch}
            {!isRider && <button
              onClick={toggleSound}
              className="hidden h-10 w-10 items-center justify-center rounded-xl bg-white text-ink-700 hover:text-ink-900 sm:flex"
              aria-label={soundOn ? 'Turn off new order sound' : 'Turn on new order sound'}
              title={soundOn ? 'New-order sound on' : 'New-order sound off'}
            >
              {soundOn ? <Bell className="h-[18px] w-[18px]" /> : <BellOff className="h-[18px] w-[18px]" />}
            </button>}
            <div className="relative" ref={menuRef}>
              <button onClick={() => setMenuOpen((o) => !o)} className="flex items-center gap-1.5 rounded-full bg-white p-1 pr-1.5 sm:pr-2" aria-haspopup="menu" aria-expanded={menuOpen}>
                <Avatar name={user?.name} src={user?.picture} size={32} />
                <ChevronDown className={`hidden h-4 w-4 text-ink-500 transition-transform sm:block ${menuOpen ? 'rotate-180' : ''}`} />
              </button>
              {menuOpen && (
                <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-ink-200 bg-white py-1 shadow-raise animate-fade-in" role="menu">
                  <div className="border-b border-ink-100 px-4 py-3">
                    <p className="truncate text-sm font-bold text-ink-900">{user?.name}</p>
                    <p className="truncate text-xs text-ink-500">{user?.email || (user?.phone ? `+91 ${user.phone}` : '')}</p>
                    <p className="mt-1 text-xs font-semibold text-brand-700">{ROLE_LABEL[role]}</p>
                  </div>
                  <Link to="/admin/profile" className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50"><UserCircle className="h-4 w-4" /> My profile</Link>
                  <Link to="/admin/profile?tab=security" className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50"><KeyRound className="h-4 w-4" /> Change email / password</Link>
                  <button onClick={toggleSound} className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50 sm:hidden">
                    {soundOn ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />} {soundOn ? 'Mute new-order sound' : 'Turn on new-order sound'}
                  </button>
                  <Link to="/" className="flex items-center gap-2 px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50"><ExternalLink className="h-4 w-4" /> View store</Link>
                  <button onClick={handleLogout} className="flex w-full items-center gap-2 border-t border-ink-100 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50"><LogOut className="h-4 w-4" /> Logout</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1400px] px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-10 lg:pt-8">
          <RouteErrorBoundary>
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </RouteErrorBoundary>
        </main>
      </div>

      {/* Phone bottom tabs */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Admin">
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${mobileTabs.length + (role === 'kitchen' || role === 'delivery' ? 0 : 1)}, minmax(0, 1fr))` }}>
          {mobileTabs.map((t) => {
            const active = isActive(t.to);
            const badge = badgeFor(t);
            return (
              <li key={t.to}>
                <NavLink to={t.to} className={`relative flex h-[58px] flex-col items-center justify-center gap-1 text-[11px] font-semibold ${active ? 'text-brand-600' : 'text-ink-500'}`}>
                  <span className="relative">
                    <t.icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.4 : 1.8} />
                    {badge > 0 && <span className="absolute -right-2.5 -top-1.5 rounded-full bg-brand-600 px-1 text-[10px] font-bold leading-4 text-white">{badge}</span>}
                  </span>
                  {navLabel(t).replace(' & Salads', '')}
                </NavLink>
              </li>
            );
          })}
          {role !== 'kitchen' && role !== 'delivery' && (
            <li>
              <button onClick={() => setDrawerOpen(true)} className="flex h-[58px] w-full flex-col items-center justify-center gap-1 text-[11px] font-semibold text-ink-500">
                <MoreHorizontal className="h-[22px] w-[22px]" strokeWidth={1.8} />
                More
              </button>
            </li>
          )}
        </ul>
      </nav>
    </div>
  );
};

/** Admin area layout route: data cache + themed confirm dialogs + shell + page outlet. */
const AdminLayout: React.FC = () => (
  <AdminDataProvider>
    <ConfirmProvider>
      <AdminShell />
    </ConfirmProvider>
  </AdminDataProvider>
);

export default AdminLayout;
