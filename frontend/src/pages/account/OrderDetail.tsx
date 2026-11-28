import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, Check, CheckCircle2, ChefHat, Clock, CreditCard, ExternalLink, Loader2, MapPin, MessageCircle, Package,
  Phone, Receipt, RefreshCw, Bike, XCircle, Home as HomeIcon, Star, ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import Header from '@/components/layout/Header';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useOrderHistory, Order } from '@/contexts/OrderHistoryContext';
import { useStoreSettings } from '@/hooks/useStoreSettings';
import { ACTIVE_STATUSES, STATUS_STYLES, TRACKING_STEPS, formatDateTime, shortOrderId, stepIndex } from '@/lib/orderStatus';
import { googleMapsLink } from '@/lib/geo';
import { VegMark } from '@/components/store/QtyStepper';
import { useAskConfirm } from '@/components/common/ConfirmDialog';
import OrderSuccess from '@/components/store/OrderSuccess';
import RateSalads from '@/components/store/RateSalads';
import type { MapMarker } from '@/components/location/LiveMap';

const LiveMap = lazy(() => import('@/components/location/LiveMap'));

const STAR_LABELS = ['', 'Terrible', 'Bad', 'Okay', 'Good', 'Loved it!'];

/** Zomato-style "How was your food?" card for delivered orders. */
const RateOrder: React.FC<{ order: Order; onRated: (o: Order) => void }> = ({ order, onRated }) => {
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  if (order.rating?.stars) {
    return (
      <section className="mt-4 rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-500">Your rating</h2>
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`h-6 w-6 ${n <= order.rating!.stars ? 'fill-[#F5A623] text-[#F5A623]' : 'text-ink-200'}`} />)}
          <span className="ml-2 text-sm font-bold text-ink-800">{STAR_LABELS[order.rating.stars]}</span>
        </div>
        {order.rating.comment && <p className="mt-2 text-sm text-ink-600">“{order.rating.comment}”</p>}
      </section>
    );
  }

  const submit = async () => {
    if (!stars) return;
    setSaving(true);
    try {
      const data = await apiJson<{ order: Order; message: string }>(API_ENDPOINTS.RATE_ORDER(order._id), { method: 'POST', body: { stars, comment: comment.trim() } });
      onRated(data.order);
      toast.success(data.message || 'Thanks for your rating!');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not save your rating');
    } finally {
      setSaving(false);
    }
  };

  const shown = hover || stars;
  return (
    <section className="mt-4 rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-base font-extrabold text-ink-900">How was your food?</h2>
      <p className="text-sm text-ink-500">Your rating helps other customers and our kitchens.</p>
      <div className="mt-3 flex items-center gap-1" onMouseLeave={() => setHover(0)} role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={stars === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => setStars(n)}
            className="rounded-md p-0.5 transition-transform hover:scale-110"
          >
            <Star className={`h-9 w-9 ${n <= shown ? 'fill-[#F5A623] text-[#F5A623]' : 'text-ink-300'}`} strokeWidth={1.5} />
          </button>
        ))}
        {shown > 0 && <span className="ml-2 text-sm font-bold text-ink-800">{STAR_LABELS[shown]}</span>}
      </div>
      {stars > 0 && (
        <div className="mt-3 animate-fade-in">
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value.slice(0, 300))}
            rows={2}
            placeholder="Tell us more (optional)"
            className="w-full resize-none rounded-xl border border-ink-200 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          />
          <button onClick={submit} disabled={saving} className="btn btn-md btn-primary mt-2 w-full sm:w-auto">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Submit rating
          </button>
        </div>
      )}
    </section>
  );
};

const STEP_ICONS = [Receipt, CheckCircle2, ChefHat, Package, Bike, HomeIcon];

/** Rider card + door code + live map while the order is on its way (Zomato / Swiggy style). */
const DeliveryCard: React.FC<{ order: Order }> = ({ order }) => {
  const loc = order.deliveryLocation;
  const rider = order.riderLocation;
  const markers = useMemo<MapMarker[]>(() => {
    const list: MapMarker[] = [];
    if (loc?.lat != null && loc?.lng != null) list.push({ id: 'home', kind: 'home', lat: loc.lat, lng: loc.lng, label: 'You' });
    if (rider?.lat != null && order.riderName) list.push({ id: 'rider', kind: 'rider', lat: rider.lat, lng: rider.lng, label: order.riderName });
    return list;
  }, [loc?.lat, loc?.lng, rider?.lat, rider?.lng, order.riderName]);
  const onTheWay = order.status === 'Out for Delivery';
  const showMap = Boolean(order.riderName && rider && markers.length > 1);

  return (
    <section className="mt-4 overflow-hidden rounded-2xl bg-white shadow-sm">
      {showMap && (
        <Suspense fallback={<div className="h-56 animate-pulse bg-ink-100" />}>
          <LiveMap markers={markers} className="h-56 sm:h-64" />
        </Suspense>
      )}
      <div className="p-5">
        {order.riderName ? (
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-50 text-2xl">🛵</span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-extrabold text-ink-900">{order.riderName}</p>
              <p className="text-sm text-ink-500">{onTheWay ? 'is on the way with your order' : 'is heading to the kitchen to pick up your order'}</p>
            </div>
            {order.riderPhone && (
              <a href={`tel:+91${order.riderPhone}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-brand-200 text-brand-700 hover:bg-brand-50" aria-label="Call delivery partner">
                <Phone className="h-5 w-5" />
              </a>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink-50"><Bike className="h-6 w-6 text-ink-500" /></span>
            <p className="text-sm text-ink-600">We'll assign a delivery partner as soon as your food is ready.</p>
          </div>
        )}
        {order.deliveryOtp && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-dashed border-brand-300 bg-brand-50/60 px-4 py-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-bold text-ink-900"><ShieldCheck className="h-4 w-4 text-brand-600" /> Delivery code</p>
              <p className="text-xs text-ink-500">Share it with the rider only when you receive your order</p>
            </div>
            <span className="font-mono text-2xl font-extrabold tracking-[0.3em] text-brand-700">{order.deliveryOtp}</span>
          </div>
        )}
      </div>
    </section>
  );
};

const OrderDetail: React.FC = () => {
  const { orderId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  // Remember "just placed" for this visit, then drop ?placed=1 so a refresh doesn't celebrate again
  const [justPlaced] = useState(() => params.get('placed') === '1');
  const [celebrate, setCelebrate] = useState(justPlaced);
  useEffect(() => {
    if (params.get('placed')) { const n = new URLSearchParams(params); n.delete('placed'); setParams(n, { replace: true }); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const navigate = useNavigate();
  const { isLoggedIn, isVerified } = useAuth();
  const { fetchOrders } = useOrderHistory();
  const { settings } = useStoreSettings();

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const { ask, dialog } = useAskConfirm();

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await apiJson<{ order: Order }>(API_ENDPOINTS.ORDER(orderId));
      setOrder(data.order);
      setError('');
    } catch (e) {
      if (!silent) setError(e instanceof ApiError ? e.message : 'Could not load order');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    if (isVerified && !isLoggedIn) navigate('/login', { replace: true, state: { from: `/orders/${orderId}` } });
  }, [isVerified, isLoggedIn, navigate, orderId]);

  useEffect(() => { if (isLoggedIn) load(); }, [isLoggedIn, load]);

  // Live tracking: poll while the order is active (faster while the rider is on the way)
  const status = order?.status;
  useEffect(() => {
    if (!status || !ACTIVE_STATUSES.includes(status)) return;
    const every = status === 'Out for Delivery' || status === 'Ready' ? 10000 : 20000;
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, every);
    return () => clearInterval(t);
  }, [status, load]);

  const cancelOrder = async () => {
    if (!order || !(await ask({ title: 'Cancel this order?', description: order.paymentMethod === 'Razorpay' ? 'The amount will be refunded to your original payment method in 5–7 days.' : undefined, confirmLabel: 'Cancel order', cancelLabel: 'Keep order', tone: 'danger' }))) return;
    setCancelling(true);
    try {
      const data = await apiJson(API_ENDPOINTS.CANCEL_ORDER(order._id), { method: 'POST' });
      setOrder(data.order);
      fetchOrders();
      toast.success(data.message || 'Order cancelled');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not cancel order');
    } finally {
      setCancelling(false);
    }
  };

  const whatsappLink = () => {
    if (!order) return '';
    const lines = [
      `🥗 *Order ${shortOrderId(order._id)}* — ${settings.storeName || 'Salad Karo'}`,
      '',
      ...order.items.map((i, n) => `${n + 1}. ${i.name} × ${i.quantity} = ₹${i.price * i.quantity}`),
      '',
      `*Total:* ₹${order.total.toFixed(2)} (${order.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Paid online'})`,
      `*Name:* ${order.userName}`,
      `*Phone:* ${order.userPhone}`,
      `*Address:* ${order.userAddress}`,
    ];
    if (order.deliveryLocation?.lat != null) lines.push(`*Location:* ${googleMapsLink(order.deliveryLocation.lat, order.deliveryLocation.lng)}`);
    return `https://wa.me/${settings.whatsappNumber || '919265379915'}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-ink-50"><Header />
        <div className="flex flex-col items-center justify-center py-32"><Loader2 className="h-8 w-8 animate-spin text-brand-600" /></div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-ink-50"><Header />
        <div className="mx-auto max-w-md px-6 py-24 text-center">
          <Package className="mx-auto mb-4 h-12 w-12 text-ink-300" />
          <h1 className="text-xl font-bold text-ink-900">{error || 'Order not found'}</h1>
          <Link to="/profile" className="mt-6 inline-block rounded-xl bg-brand-600 px-5 py-2.5 font-bold text-white">My orders</Link>
        </div>
      </div>
    );
  }

  const current = stepIndex(order.status);
  const isCancelled = order.status === 'Cancelled';
  const isActive = ACTIVE_STATUSES.includes(order.status);
  const canCancel = order.status === 'Placed' || order.status === 'Processing';
  const loc = order.deliveryLocation;
  const historyAt = (key: string) => order.statusHistory?.slice().reverse().find((h) => h.status === key)?.at;

  return (
    <div className="min-h-screen bg-ink-100 pb-12">
      <Header />
      <main className="mx-auto max-w-3xl px-3 py-4 sm:px-4 sm:py-8">
        <button onClick={() => navigate('/profile')} className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-ink-600 hover:text-brand-700">
          <ArrowLeft className="h-4 w-4" /> My orders
        </button>

        {/* Hero */}
        <section className={`overflow-hidden rounded-2xl p-6 text-white shadow-lg ${isCancelled ? 'bg-ink-700' : 'bg-brand-800'}`}>
          {justPlaced && !isCancelled && (
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-12 w-12  items-center justify-center rounded-full bg-white text-brand-600"><Check className="h-7 w-7" strokeWidth={3} /></span>
              <div>
                <p className="text-xl font-extrabold">Order placed successfully!</p>
                <p className="text-sm text-white/80">We’ll keep you updated at every step</p>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-white/80">Order {shortOrderId(order._id)} · {formatDateTime(order.orderDate)}</p>
              <p className="mt-1 text-2xl font-extrabold">
                {isCancelled ? 'Order cancelled' : order.status === 'Delivered' ? 'Delivered' : TRACKING_STEPS[Math.max(0, current)]?.title}
              </p>
              {isActive && order.deliveryDate && (
                <p className="mt-1 flex items-center gap-1.5 text-sm text-white/90"><Clock className="h-4 w-4" /> Arriving by {new Date(order.deliveryDate).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</p>
              )}
              {order.kitchenName && !isCancelled && (
                <p className="mt-1 text-sm text-white/80">Freshly prepared by <b className="text-white">{order.kitchenName}</b></p>
              )}
            </div>
            {isActive && (
              <button onClick={() => load(true)} className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold hover:bg-white/25">
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </button>
            )}
          </div>
        </section>

        {isActive && order.items.some((i) => i.itemType !== 'membership') && <DeliveryCard order={order} />}

        {/* Timeline */}
        {!isCancelled && (
          <section className="mt-4 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-ink-500">Order status</h2>
            <ol className="relative space-y-5">
              {TRACKING_STEPS.map((s, i) => {
                const done = i <= current;
                const Icon = STEP_ICONS[i];
                const at = historyAt(s.key);
                return (
                  <li key={s.key} className="relative flex gap-4">
                    {i < TRACKING_STEPS.length - 1 && (
                      <span className={`absolute left-[19px] top-10 h-[calc(100%-12px)] w-0.5 ${i < current ? 'bg-brand-500' : 'bg-ink-200'}`} />
                    )}
                    <span className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 ${done ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-200 bg-white text-ink-300'} ${i === current && isActive ? 'ring-4 ring-brand-100' : ''}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="pt-1.5">
                      <p className={`text-sm font-bold ${done ? 'text-ink-900' : 'text-ink-400'}`}>{s.title}</p>
                      <p className={`text-xs ${done ? 'text-ink-500' : 'text-ink-300'}`}>{done && at ? formatDateTime(at) : s.subtitle}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {/* Address */}
        <section className="mt-4 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-ink-500">Delivery details</h2>
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold text-ink-900">{loc?.label ? `${loc.label} · ` : ''}{order.userName}</p>
              <p className="text-ink-600">{order.userAddress}</p>
              {loc?.landmark && <p className="text-xs text-ink-500">Landmark: {loc.landmark}</p>}
              {loc?.lat != null && (
                <a href={googleMapsLink(loc.lat, loc.lng)} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                  View on map <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
          <div className="mt-3 flex items-center gap-3 text-sm text-ink-600"><Phone className="h-4 w-4 text-ink-400" /> +91 {order.userPhone}</div>
          {order.deliveryInstructions && <p className="mt-2 rounded-lg bg-ink-50 px-3 py-2 text-xs text-ink-600">Note: {order.deliveryInstructions}</p>}
        </section>

        {/* Items & bill */}
        <section className="mt-4 rounded-2xl bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-ink-500">Order summary</h2>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${STATUS_STYLES[order.status] || ''}`}>{order.status}</span>
          </div>
          <ul className="divide-y divide-ink-100">
            {order.items.map((i, idx) => (
              <li key={idx} className="flex items-center justify-between py-2.5 text-sm">
                <span className="flex items-center gap-2">{i.itemType !== 'membership' && <VegMark />}<span className="text-ink-800">{i.name} <span className="text-ink-400">× {i.quantity}</span></span></span>
                <span className="font-semibold text-ink-900">₹{(i.price * i.quantity).toFixed(2)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1.5 border-t border-dashed border-ink-200 pt-3 text-sm">
            <div className="flex justify-between text-ink-600"><dt>Item total</dt><dd>₹{order.subtotal.toFixed(2)}</dd></div>
            {!!order.discount && order.discount > 0 && (
              <div className="flex justify-between font-semibold text-brand-700"><dt>Coupon discount{order.couponCode ? ` (${order.couponCode})` : ''}</dt><dd>−₹{order.discount.toFixed(2)}</dd></div>
            )}
            <div className="flex justify-between text-ink-600"><dt>Delivery fee</dt><dd>{order.delivery === 0 ? 'FREE' : `₹${order.delivery.toFixed(2)}`}</dd></div>
            <div className="flex justify-between text-ink-600"><dt>GST & charges</dt><dd>₹{order.tax.toFixed(2)}</dd></div>
            <div className="flex justify-between pt-2 text-base font-extrabold text-ink-900"><dt>{order.paymentStatus === 'Paid' ? 'Paid' : 'To pay'}</dt><dd>₹{order.total.toFixed(2)}</dd></div>
          </dl>
          <p className="mt-3 flex items-center gap-2 text-xs text-ink-500">
            <CreditCard className="h-4 w-4" />
            {order.paymentMethod === 'COD' ? 'Cash on delivery' : 'Paid online via Razorpay'} · Payment {order.paymentStatus?.toLowerCase()}
          </p>
        </section>

        {order.status === 'Delivered' && <RateOrder order={order} onRated={(o) => { setOrder(o); fetchOrders(); }} />}
        {/* Rating the order also rates each salad, so refetch the salad rows once it's rated */}
        {order.status === 'Delivered' && <RateSalads orderId={order._id} refreshKey={order.rating?.at || ''} />}

        {/* Actions */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <a href={whatsappLink()} target="_blank" rel="noopener noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] font-bold text-white shadow-sm hover:brightness-95">
            <MessageCircle className="h-5 w-5" /> Share on WhatsApp
          </a>
          {canCancel ? (
            <button onClick={cancelOrder} disabled={cancelling} className="flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-red-200 bg-white font-bold text-red-600 hover:bg-red-50 disabled:opacity-60">
              {cancelling ? <Loader2 className="h-5 w-5 animate-spin" /> : <XCircle className="h-5 w-5" />} Cancel order
            </button>
          ) : (
            <Link to="/menu" className="flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-brand-200 bg-white font-bold text-brand-700 hover:bg-brand-50">
              Order again
            </Link>
          )}
        </div>
      </main>
      {celebrate && order.status !== 'Cancelled' && <OrderSuccess order={order} onDone={() => setCelebrate(false)} />}
      {dialog}
    </div>
  );
};

export default OrderDetail;
