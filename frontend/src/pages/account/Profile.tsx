import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Package, MapPin, Heart, ShieldCheck, LifeBuoy, LogOut, ChevronRight, ArrowLeft, Plus, Home, Briefcase, MapPinned,
  Loader2, Crown, Eye, EyeOff, CheckCircle2, XCircle, Clock, MessageCircle, Phone, Mail, Star,
} from 'lucide-react';
import { toast } from 'sonner';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import SaladCard from '@/components/store/SaladCard';
import { useAuth, SavedAddress } from '@/contexts/AuthContext';
import { useOrderHistory, Order } from '@/contexts/OrderHistoryContext';
import { useDeliveryLocation, addressToLocation } from '@/contexts/LocationContext';
import { useCart } from '@/contexts/CartContext';
import { useLikes } from '@/contexts/LikesContext';
import { useSalads } from '@/hooks/useSalads';
import { useStoreSettings } from '@/hooks/useStoreSettings';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { ACTIVE_STATUSES, shortOrderId } from '@/lib/orderStatus';
import { passwordChecks } from '@/pages/auth/Register';
import { imgUrl, onImgError } from '@/lib/image';
import { useAskConfirm } from '@/components/common/ConfirmDialog';

type Tab = 'orders' | 'favourites' | 'addresses' | 'account' | 'help';

const TABS: { key: Tab; label: string; sub: string; icon: React.ElementType }[] = [
  { key: 'orders', label: 'Orders', sub: 'Track, reorder and view past orders', icon: Package },
  { key: 'favourites', label: 'Favourites', sub: 'Salads you saved', icon: Heart },
  { key: 'addresses', label: 'Addresses', sub: 'Saved delivery locations', icon: MapPin },
  { key: 'account', label: 'Account & security', sub: 'Name, phone, password', icon: ShieldCheck },
  { key: 'help', label: 'Help & support', sub: 'Chat or call us', icon: LifeBuoy },
];

const fmtDate = (d?: string) => (d ? new Date(d).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

const Profile: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab') as Tab | null;
  const { user, isLoggedIn, isVerified, isStaff, logout } = useAuth();
  const { fetchOrders } = useOrderHistory();

  useEffect(() => { if (isLoggedIn) fetchOrders(); }, [isLoggedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isVerified && !isLoggedIn) return <Navigate to="/login" replace state={{ from: '/profile' }} />;
  if (isStaff) return <Navigate to="/admin/profile" replace />;
  if (!user) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-brand-600" /></div>;

  const desktopTab: Tab = tabParam || 'orders';
  const setTab = (t: Tab | null) => setParams(t ? { tab: t } : {}, { replace: !!tabParam });

  const handleLogout = async () => {
    await logout();
    toast.success('Logged out');
    navigate('/');
  };

  const content = (t: Tab) => (
    t === 'orders' ? <OrdersSection /> :
      t === 'favourites' ? <FavouritesSection /> :
        t === 'addresses' ? <AddressesSection /> :
          t === 'account' ? <AccountSection /> : <HelpSection />
  );

  return (
    <div className="min-h-screen bg-ink-100 md:bg-ink-50">
      <Header />

      {/* Account band */}
      <section className="bg-brand-900 text-white">
        <div className="container-page flex flex-col gap-4 py-6 md:flex-row md:items-end md:justify-between md:py-10">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-extrabold md:text-[32px]">{user.name}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/80">
              {user.phone && <span>+91 {user.phone}</span>}
              {user.phone && <span className="text-white/40">•</span>}
              <span className="truncate">{user.email}</span>
            </p>
            {user.membershipStatus === 'Active' && (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-xs font-semibold">
                <Crown className="h-3.5 w-3.5 text-[#F5C451]" /> Plan member{user.membershipEndDate ? ` · till ${new Date(user.membershipEndDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}
              </p>
            )}
          </div>
          <button onClick={() => setTab('account')} className="btn btn-sm self-start border border-white/60 bg-transparent text-white hover:bg-white/10 md:self-auto">Edit profile</button>
        </div>
      </section>

      {/* Mobile: menu list OR selected section */}
      <div className="md:hidden">
        {tabParam ? (
          <div className="pb-6">
            <div className="flex items-center gap-3 border-b border-ink-200 bg-white px-4 py-3">
              <button onClick={() => setTab(null)} className="-ml-1 rounded-full p-1.5 text-ink-800" aria-label="Back"><ArrowLeft className="h-5 w-5" /></button>
              <h2 className="text-lg font-extrabold text-ink-900">{TABS.find((t) => t.key === tabParam)?.label}</h2>
            </div>
            <div className="mx-3 mt-3 rounded-2xl bg-white p-4 shadow-sm">{content(tabParam)}</div>
          </div>
        ) : (
          <ul className="mx-3 my-3 divide-y divide-ink-100 overflow-hidden rounded-2xl bg-white shadow-sm">
            {TABS.map((t) => (
              <li key={t.key}>
                <button onClick={() => setTab(t.key)} className="flex w-full items-center gap-4 px-4 py-4 text-left active:bg-ink-50">
                  <t.icon className="h-5 w-5 shrink-0 text-ink-700" strokeWidth={1.8} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold text-ink-900">{t.label}</span>
                    <span className="block text-xs text-ink-500">{t.sub}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 text-ink-400" />
                </button>
              </li>
            ))}
            <li>
              <button onClick={handleLogout} className="flex w-full items-center gap-4 px-4 py-4 text-left text-[15px] font-bold text-red-600">
                <LogOut className="h-5 w-5" strokeWidth={1.8} /> Logout
              </button>
            </li>
          </ul>
        )}
      </div>

      {/* Desktop: two-pane */}
      <div className="container-page hidden pb-16 md:block">
        <div className="-mt-0 grid min-h-[520px] grid-cols-[260px_1fr] overflow-hidden rounded-b-2xl border border-t-0 border-ink-200 bg-white">
          <nav className="bg-[#EDF1F7] py-6" aria-label="Account sections">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`flex w-full items-center gap-3 px-8 py-4 text-left text-[15px] font-bold transition-colors ${desktopTab === t.key ? 'bg-white text-ink-900' : 'text-ink-600 hover:text-ink-900'}`}
              >
                <t.icon className="h-5 w-5" strokeWidth={1.8} /> {t.label}
              </button>
            ))}
            <button onClick={handleLogout} className="mt-4 flex w-full items-center gap-3 px-8 py-4 text-left text-[15px] font-bold text-red-600 hover:bg-white/60">
              <LogOut className="h-5 w-5" strokeWidth={1.8} /> Logout
            </button>
          </nav>
          <div className="p-8 lg:p-10">
            <h2 className="mb-6 text-xl font-extrabold text-ink-900">{TABS.find((t) => t.key === desktopTab)?.label}</h2>
            {content(desktopTab)}
          </div>
        </div>
      </div>

      <div className="hidden md:block"><Footer /></div>
    </div>
  );
};

/* ============================== Orders ============================== */

const StatusLine: React.FC<{ o: Order }> = ({ o }) => {
  if (o.status === 'Delivered') {
    return <span className="flex items-center gap-1.5 text-sm text-ink-600">Delivered{o.deliveryDate ? ` on ${fmtDate(o.deliveryDate)}` : ''} <CheckCircle2 className="h-4 w-4 fill-brand-600 text-white" /></span>;
  }
  if (o.status === 'Cancelled') {
    return <span className="flex items-center gap-1.5 text-sm text-ink-600">Cancelled <XCircle className="h-4 w-4 fill-red-500 text-white" /></span>;
  }
  return <span className="flex items-center gap-1.5 text-sm font-semibold text-[#E8800B]"><Clock className="h-4 w-4" /> {o.status === 'Out for Delivery' ? 'On the way' : o.status}</span>;
};

const OrdersSection: React.FC = () => {
  const navigate = useNavigate();
  const { orders, loading } = useOrderHistory();
  const { addToCart } = useCart();

  const reorder = (o: Order) => {
    o.items.filter((i) => i.itemType !== 'membership' && i.productId).forEach((i) => {
      addToCart({ id: String(i.productId), name: i.name, price: i.price, image: i.image || '', description: '', rating: 0, reviews: 0, kind: 'salad' }, i.quantity);
    });
    navigate('/cart');
  };

  if (loading && orders.length === 0) return <div className="space-y-4">{[0, 1].map((i) => <div key={i} className="h-40 animate-pulse rounded-xl bg-ink-100" />)}</div>;

  if (orders.length === 0) {
    return (
      <div className="py-12 text-center">
        <Package className="mx-auto h-12 w-12 text-ink-300" strokeWidth={1.5} />
        <p className="mt-3 text-lg font-bold text-ink-900">No orders yet</p>
        <p className="mt-1 text-sm text-ink-500">When you place an order it will show up here.</p>
        <Link to="/menu" className="btn btn-md btn-primary mt-5">Browse menu</Link>
      </div>
    );
  }

  return (
    <ul className="space-y-4">
      {orders.map((o) => {
        const active = ACTIVE_STATUSES.includes(o.status);
        return (
          <li key={o._id} className={`rounded-xl border p-4 md:p-5 ${active ? 'border-brand-200 bg-brand-50/40' : 'border-ink-200'}`}>
            <div className="flex gap-4">
              <img src={imgUrl(o.items[0]?.image, 200)} alt="" onError={onImgError} className="h-16 w-16 shrink-0 rounded-lg object-cover md:h-20 md:w-24" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-col gap-1 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0">
                    <p className="text-[15px] font-bold text-ink-900">Salad Karo</p>
                    <p className="text-xs text-ink-500">ORDER {shortOrderId(o._id)} · {fmtDate(o.orderDate)}</p>
                  </div>
                  <StatusLine o={o} />
                </div>
                <p className="mt-3 line-clamp-2 text-sm text-ink-700">{o.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-ink-300 pt-4">
              <p className="text-sm text-ink-600">{o.paymentStatus === 'Paid' ? 'Total paid' : 'Total'}: <b className="text-ink-900">₹{o.total.toFixed(2)}</b></p>
              <div className="flex flex-wrap items-center gap-2">
                {o.status === 'Delivered' && (o.rating?.stars
                  ? <span className="flex items-center gap-1 text-xs font-bold text-ink-600"><Star className="h-3.5 w-3.5 fill-[#F5A623] text-[#F5A623]" /> You rated {o.rating.stars}</span>
                  : <Link to={`/orders/${o._id}`} className="flex items-center gap-1 text-sm font-bold text-[#E8800B] hover:underline"><Star className="h-4 w-4" /> Rate order</Link>)}
                {!active && o.items.some((i) => i.itemType !== 'membership') && <button onClick={() => reorder(o)} className="btn btn-sm btn-primary">Reorder</button>}
                <Link to={`/orders/${o._id}`} className={`btn btn-sm ${active ? 'btn-primary' : 'btn-outline-brand'}`}>{active ? 'Track order' : 'Details'}</Link>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
};

/* ============================ Favourites ============================ */

const FavouritesSection: React.FC = () => {
  const { likedProductIds } = useLikes();
  const { products, loading } = useSalads();
  const { settings } = useStoreSettings();
  const liked = products.filter((p) => likedProductIds.has(p.id));

  if (loading) return <Loader2 className="h-6 w-6 animate-spin text-brand-600" />;
  if (!liked.length) {
    return (
      <div className="py-12 text-center">
        <Heart className="mx-auto h-12 w-12 text-ink-300" strokeWidth={1.5} />
        <p className="mt-3 text-lg font-bold text-ink-900">No favourites yet</p>
        <p className="mt-1 text-sm text-ink-500">Tap the heart on a salad to save it here.</p>
        <Link to="/menu" className="btn btn-md btn-primary mt-5">Browse menu</Link>
      </div>
    );
  }
  return <div className="-mt-4">{liked.map((p) => <SaladCard key={p.id} product={p} variant="list" storeOpen={settings.isStoreOpen} />)}</div>;
};

/* ============================ Addresses ============================= */

const AddressesSection: React.FC = () => {
  const { user, setUser } = useAuth();
  const { openPicker, location, setLocation } = useDeliveryLocation();
  const [busy, setBusy] = useState<string | null>(null);
  const { ask, dialog } = useAskConfirm();
  const addresses = user?.addresses || [];

  const act = async (id: string, fn: () => Promise<any>, msg: string) => {
    setBusy(id);
    try {
      const data = await fn();
      setUser(data.user);
      toast.success(msg);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {addresses.map((a: SavedAddress) => {
        const Icon = a.label === 'Work' ? Briefcase : a.label === 'Other' ? MapPinned : Home;
        const selected = location?.addressId === a._id;
        return (
          <div key={a._id} className={`flex gap-4 rounded-xl border p-5 ${selected ? 'border-ink-800' : 'border-ink-200'}`}>
            <Icon className="mt-0.5 h-5 w-5 shrink-0 text-ink-700" strokeWidth={1.8} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[15px] font-bold text-ink-900">
                {a.label}
                {a.isDefault && <span className="rounded bg-ink-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink-600">Default</span>}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-ink-500">{[a.houseNo, a.formattedAddress].filter(Boolean).join(', ')}</p>
              {a.landmark && <p className="text-sm text-ink-500">Landmark: {a.landmark}</p>}
              <div className="mt-4 flex flex-wrap gap-5">
                {!selected && <button onClick={() => { setLocation(addressToLocation(a)); toast.success(`Delivering to ${a.label}`); }} className="btn-link">Deliver here</button>}
                {!a.isDefault && <button disabled={busy === a._id} onClick={() => act(a._id, () => apiJson(API_ENDPOINTS.ADDRESS(a._id), { method: 'PUT', body: { isDefault: true } }), 'Default address updated')} className="btn-link">Set default</button>}
                <button disabled={busy === a._id} onClick={async () => (await ask({ title: 'Delete this address?', confirmLabel: 'Delete', tone: 'danger' })) && act(a._id, () => apiJson(API_ENDPOINTS.ADDRESS(a._id), { method: 'DELETE' }), 'Address deleted')} className="btn-link !text-red-600">Delete</button>
              </div>
            </div>
          </div>
        );
      })}
      <button onClick={() => openPicker({ requireDetails: true, autoDetect: true })} className="flex min-h-[150px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-ink-300 p-5 text-ink-700 hover:border-ink-500">
        <Plus className="h-6 w-6" />
        <span className="text-[15px] font-bold">Add new address</span>
        <span className="text-xs text-ink-500">Pin your exact location on the map</span>
      </button>
      {dialog}
    </div>
  );
};

/* ============================= Account ============================== */

const AccountSection: React.FC = () => {
  const { ask, dialog } = useAskConfirm();
  const { user, updateProfile, changePassword, logoutAllDevices } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [show, setShow] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const needsCurrent = user?.hasPassword !== false && user?.authProvider !== 'google';
  const dirty = name !== (user?.name || '') || phone !== (user?.phone || '');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return toast.error('Enter your full name');
    if (phone && !/^[6-9]\d{9}$/.test(phone)) return toast.error('Enter a valid 10-digit mobile number');
    setSaving(true);
    const res = await updateProfile({ name: name.trim(), phone });
    setSaving(false);
    if (res.ok) toast.success('Profile updated'); else toast.error(res.error);
  };

  const savePw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordChecks(next).every((c) => c.ok)) return toast.error('Use 8+ characters with letters and numbers');
    setPwSaving(true);
    const res = await changePassword(cur, next);
    setPwSaving(false);
    if (res.ok) { toast.success(res.message || 'Password updated'); setCur(''); setNext(''); } else toast.error(res.error);
  };

  return (
    <div className="max-w-xl space-y-10">
      <form onSubmit={save} className="space-y-4">
        <h3 className="text-base font-extrabold text-ink-900">Personal details</h3>
        <div><label className="field-label" htmlFor="pf-name">Full name</label><input id="pf-name" className="field" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div>
          <label className="field-label" htmlFor="pf-phone">Mobile number</label>
          <div className="flex h-12 items-center rounded-lg border border-ink-300 bg-white focus-within:border-brand-600 focus-within:ring-1 focus-within:ring-brand-600">
            <span className="border-r border-ink-200 px-3 text-[15px] text-ink-500">+91</span>
            <input id="pf-phone" className="h-full w-full bg-transparent px-3 text-[15px] outline-none" inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} />
          </div>
        </div>
        <div><label className="field-label" htmlFor="pf-email">Email</label><input id="pf-email" className="field" value={user?.email || ''} disabled /></div>
        <button type="submit" disabled={!dirty || saving} className="btn btn-md btn-primary">{saving && <Loader2 className="h-4 w-4 animate-spin" />} Save changes</button>
      </form>

      <form onSubmit={savePw} className="space-y-4 border-t border-ink-200 pt-8">
        <div>
          <h3 className="text-base font-extrabold text-ink-900">{needsCurrent ? 'Change password' : 'Set a password'}</h3>
          <p className="mt-1 text-sm text-ink-500">{needsCurrent ? 'Other devices will be signed out.' : 'You signed in with Google. Add a password to also sign in with email.'}</p>
        </div>
        {needsCurrent && <input className="field" type={show ? 'text' : 'password'} placeholder="Current password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />}
        <div className="relative">
          <input className="field pr-12" type={show ? 'text' : 'password'} placeholder="New password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-ink-500" aria-label="Toggle password visibility">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
        </div>
        {next && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {passwordChecks(next).map((c) => <li key={c.label} className={`text-xs ${c.ok ? 'text-brand-700' : 'text-ink-400'}`}>{c.ok ? '✓' : '•'} {c.label}</li>)}
          </ul>
        )}
        <button type="submit" disabled={pwSaving || !next} className="btn btn-md btn-dark">{pwSaving && <Loader2 className="h-4 w-4 animate-spin" />} Update password</button>
      </form>

      <div className="border-t border-ink-200 pt-8">
        <h3 className="text-base font-extrabold text-ink-900">Devices</h3>
        <p className="mt-1 text-sm text-ink-500">Signed in on a shared or lost device? Sign out everywhere.</p>
        <button onClick={async () => { if (!(await ask({ title: 'Sign out from all devices?', description: 'You will need to log in again on every phone and computer.', confirmLabel: 'Sign out everywhere', tone: 'danger' }))) return; await logoutAllDevices(); toast.success('Signed out everywhere'); navigate('/login'); }} className="btn btn-md btn-secondary mt-4 !text-red-600">
          Logout from all devices
        </button>
      </div>
      {dialog}
    </div>
  );
};

/* =============================== Help =============================== */

const HelpSection: React.FC = () => {
  const { settings } = useStoreSettings();
  const wa = settings.whatsappNumber || '919265379915';
  const rows = [
    { icon: MessageCircle, title: 'Chat on WhatsApp', sub: 'Fastest way to reach us', href: `https://wa.me/${wa}`, external: true },
    ...(settings.supportPhone ? [{ icon: Phone, title: 'Call us', sub: settings.supportPhone, href: `tel:${settings.supportPhone.replace(/[^\d+]/g, '')}`, external: false }] : []),
    ...(settings.supportEmail ? [{ icon: Mail, title: 'Email', sub: settings.supportEmail, href: `mailto:${settings.supportEmail}`, external: false }] : []),
  ];
  return (
    <div className="max-w-xl divide-y divide-ink-200 rounded-xl border border-ink-200">
      {rows.map((r) => (
        <a key={r.title} href={r.href} target={r.external ? '_blank' : undefined} rel={r.external ? 'noopener noreferrer' : undefined} className="flex items-center gap-4 px-5 py-4 hover:bg-ink-50">
          <r.icon className="h-5 w-5 text-ink-700" strokeWidth={1.8} />
          <span className="flex-1">
            <span className="block text-[15px] font-bold text-ink-900">{r.title}</span>
            <span className="block text-sm text-ink-500">{r.sub}</span>
          </span>
          <ChevronRight className="h-5 w-5 text-ink-400" />
        </a>
      ))}
      <Link to="/refund-policy" className="flex items-center gap-4 px-5 py-4 hover:bg-ink-50">
        <LifeBuoy className="h-5 w-5 text-ink-700" strokeWidth={1.8} />
        <span className="flex-1"><span className="block text-[15px] font-bold text-ink-900">Refunds & cancellations</span><span className="block text-sm text-ink-500">Read our policy</span></span>
        <ChevronRight className="h-5 w-5 text-ink-400" />
      </Link>
    </div>
  );
};

export default Profile;
