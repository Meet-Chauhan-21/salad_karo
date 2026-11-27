import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ChevronRight, Clock, CreditCard, Banknote, Home, Briefcase, MapPinned, MapPin, Loader2, Phone,
  ShieldCheck, ShoppingBag, Store, Trash2, Truck, AlertCircle, Plus, Receipt, Info, LogIn, TicketPercent, X, Crown, PartyPopper,
} from 'lucide-react';
import { toast } from 'sonner';
import Header from '@/components/layout/Header';
import { useCart } from '@/contexts/CartContext';
import { useAuth } from '@/contexts/AuthContext';
import { useDeliveryLocation } from '@/contexts/LocationContext';
import { useOrderHistory } from '@/contexts/OrderHistoryContext';
import { calculateBill, useStoreSettings } from '@/hooks/useStoreSettings';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { displayRazorpay, preloadRazorpay } from '@/lib/razorpay';
import { QtyStepper, VegMark } from '@/components/store/QtyStepper';
import { distanceKm } from '@/lib/geo';
import { imgUrl, onImgError } from '@/lib/image';
import { useCoupons, couponHeadline, type Coupon } from '@/hooks/useStorefront';
import { PREFERRED_COUPON_KEY } from '@/components/store/Banners';
import { useAskConfirm } from '@/components/common/ConfirmDialog';

interface Quote {
  key: string;
  subtotal: number;
  discount: number;
  couponCode: string;
  couponError: string;
  deliveryWaived: number;
  tax: number;
  delivery: number;
  total: number;
}

const readPreferredCoupon = () => { try { return sessionStorage.getItem(PREFERRED_COUPON_KEY) || ''; } catch { return ''; } };
const savePreferredCoupon = (code: string) => { try { if (code) sessionStorage.setItem(PREFERRED_COUPON_KEY, code); else sessionStorage.removeItem(PREFERRED_COUPON_KEY); } catch { /* ignore */ } };

type PayMethod = 'razorpay' | 'cod';

const INSTRUCTION_CHIPS = ['Leave at the door', 'Avoid calling', 'Don’t ring the bell', 'Call on arrival'];

const Checkout: React.FC = () => {
  const navigate = useNavigate();
  const { cart, updateQuantity, removeFromCart, clearCart } = useCart();
  const { user, isLoggedIn } = useAuth();
  const { location, openPicker } = useDeliveryLocation();
  const { settings } = useStoreSettings();
  const { fetchOrders } = useOrderHistory();

  const hasMembership = cart.items.some((i) => i.kind === 'membership' || /membership/i.test(i.name));
  const hasSalad = cart.items.some((i) => !(i.kind === 'membership' || /membership/i.test(i.name)));

  const [payMethod, setPayMethod] = useState<PayMethod>('razorpay');
  const [phone, setPhone] = useState(user?.phone || '');
  const [phoneError, setPhoneError] = useState('');
  const [instructions, setInstructions] = useState('');
  const [placing, setPlacing] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState('');
  // Coupon chosen by the customer (validated by the server in every bill preview)
  const [couponCode, setCouponCode] = useState(readPreferredCoupon);
  const [couponSheet, setCouponSheet] = useState(false);
  const { ask, dialog } = useAskConfirm();

  useEffect(() => { preloadRazorpay(); }, []);
  useEffect(() => { if (user?.phone && !phone) setPhone(user.phone); }, [user?.phone]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pick an allowed payment method
  useEffect(() => {
    if (payMethod === 'razorpay' && !settings.onlinePaymentEnabled && settings.codEnabled && !hasMembership) setPayMethod('cod');
    if (payMethod === 'cod' && (!settings.codEnabled || hasMembership) && settings.onlinePaymentEnabled) setPayMethod('razorpay');
  }, [settings.onlinePaymentEnabled, settings.codEnabled, hasMembership, payMethod]);

  const localBill = calculateBill(cart.total, settings);
  const cartKey = useMemo(() => `${cart.items.map((i) => `${i.id}:${i.quantity}`).join('|')}#${couponCode}`, [cart.items, couponCode]);

  // Ask the server for the exact bill (validates prices / availability).
  useEffect(() => {
    if (!isLoggedIn || cart.items.length === 0) { setQuote(null); setQuoteError(''); return; }
    const t = setTimeout(async () => {
      try {
        const data = await apiJson(API_ENDPOINTS.ORDER_QUOTE, {
          method: 'POST',
          body: { items: cart.items.map((i) => ({ productId: i.id, quantity: i.quantity })), couponCode: couponCode || undefined },
        });
        setQuote({ key: cartKey, ...data.quote });
        setQuoteError('');
      } catch (e) {
        setQuote(null);
        setQuoteError(e instanceof ApiError ? e.message : '');
      }
    }, 350);
    return () => clearTimeout(t);
  }, [cartKey, isLoggedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  const freshQuote = quote && quote.key === cartKey ? quote : null;
  const bill = freshQuote ? { ...localBill, ...freshQuote } : { ...localBill, discount: 0, deliveryWaived: 0 };
  // Only send a coupon the server has accepted for this exact cart
  const appliedCoupon = freshQuote && freshQuote.couponCode && !freshQuote.couponError ? freshQuote.couponCode : '';
  const couponProblem = freshQuote?.couponError || '';
  const savings = (bill.discount || 0) + (bill.deliveryWaived || 0) + (bill.delivery === 0 && !bill.deliveryWaived && bill.subtotal > 0 ? settings.deliveryFee : 0);

  const applyCoupon = (code: string) => {
    const clean = code.trim().toUpperCase();
    setCouponCode(clean);
    savePreferredCoupon(clean);
    setCouponSheet(false);
  };
  const removeCoupon = () => { setCouponCode(''); savePreferredCoupon(''); };

  const outOfRange = useMemo(() => {
    if (!settings.deliveryRadiusKm || settings.storeLat == null || settings.storeLng == null || location?.lat == null || location?.lng == null) return null;
    const km = distanceKm({ lat: settings.storeLat, lng: settings.storeLng }, { lat: location.lat, lng: location.lng! });
    return km > settings.deliveryRadiusKm ? km : null;
  }, [settings, location]);

  const AddressIcon = location?.label === 'Work' ? Briefcase : location?.label === 'Other' ? MapPinned : Home;

  /* --------------------------- Place order --------------------------- */
  const validate = (): boolean => {
    if (!isLoggedIn) {
      navigate('/login', { state: { from: '/cart' } });
      return false;
    }
    if (!settings.isStoreOpen) {
      toast.error(settings.closedMessage || 'Store is closed right now');
      return false;
    }
    if (quoteError) {
      toast.error(quoteError);
      return false;
    }
    if (hasSalad) {
      if (!location?.formattedAddress) {
        toast.error('Please select your delivery location');
        openPicker({ requireDetails: true, autoDetect: true });
        return false;
      }
      if (!location.houseNo) {
        toast.error('Please add your house / flat number');
        openPicker({ requireDetails: true });
        return false;
      }
      if (outOfRange) {
        toast.error(`Sorry, we don't deliver here yet (${outOfRange.toFixed(1)} km away)`);
        return false;
      }
      const digits = phone.replace(/\D/g, '').slice(-10);
      if (!/^[6-9]\d{9}$/.test(digits)) {
        setPhoneError('Enter a valid 10-digit mobile number');
        document.getElementById('checkout-phone')?.focus();
        return false;
      }
    }
    return true;
  };

  const orderPayload = () => ({
    items: cart.items.map((i) => ({ productId: i.id, quantity: i.quantity })),
    deliveryLocation: location ? {
      label: location.label,
      houseNo: location.houseNo,
      landmark: location.landmark,
      formattedAddress: location.formattedAddress,
      area: location.area,
      city: location.city,
      pincode: location.pincode,
      lat: location.lat,
      lng: location.lng,
    } : undefined,
    phone: phone.replace(/\D/g, '').slice(-10),
    deliveryInstructions: instructions.trim(),
    couponCode: appliedCoupon || undefined,
  });

  const onOrderPlaced = (orderId: string) => {
    savePreferredCoupon('');
    clearCart();
    fetchOrders();
    navigate(`/orders/${orderId}?placed=1`, { replace: true });
  };

  const placeOrder = async () => {
    if (placing || !validate()) return;
    setPlacing(true);

    if (payMethod === 'cod') {
      try {
        const data = await apiJson(API_ENDPOINTS.CREATE_ORDER, { method: 'POST', body: orderPayload() });
        onOrderPlaced(data.order._id);
      } catch (e) {
        toast.error(e instanceof ApiError ? e.message : 'Could not place order. Please try again.');
        setPlacing(false);
      }
      return;
    }

    // ---- Online payment ----
    let rzp: any;
    try {
      rzp = await apiJson(API_ENDPOINTS.RAZORPAY_CREATE_ORDER, { method: 'POST', body: orderPayload() });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not start payment. Please try again.');
      setPlacing(false);
      return;
    }

    const verify = async (payload: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature?: string }) => {
      const tId = toast.loading('Confirming your payment…');
      try {
        const data = await apiJson(API_ENDPOINTS.RAZORPAY_VERIFY_PAYMENT, { method: 'POST', body: payload });
        toast.dismiss(tId); // the order page shows the celebration screen
        onOrderPlaced(data.order._id);
      } catch (e) {
        toast.error(e instanceof ApiError ? e.message : 'Payment verification failed. Contact support if money was deducted.', { id: tId });
        setPlacing(false);
      }
    };

    if (rzp.isMock) {
      toast.info('Test mode: Razorpay keys not configured — simulating payment');
      await verify({ razorpay_order_id: rzp.orderId, razorpay_payment_id: `pay_mock_${Date.now()}` });
      return;
    }

    try {
      await displayRazorpay({
        key: rzp.keyId,
        amount: rzp.amount,
        currency: rzp.currency || 'INR',
        name: settings.storeName || 'Salad Karo',
        description: `${cart.items.length} item(s)`,
        order_id: rzp.orderId,
        prefill: { name: user?.name || '', email: user?.email || '', contact: phone.replace(/\D/g, '').slice(-10) },
        handler: (resp) => verify(resp),
        onFailed: (err) => toast.error(err?.description || 'Payment failed. Please try again.'),
        modal: {
          ondismiss: () => {
            setPlacing(false);
            toast.info('Payment cancelled');
            apiJson(API_ENDPOINTS.RAZORPAY_CANCEL, { method: 'POST', body: { razorpay_order_id: rzp.orderId } }).catch(() => {});
          },
        },
      });
    } catch (e: any) {
      toast.error(e?.message || 'Could not open payment window');
      setPlacing(false);
    }
  };

  /* --------------------------- Empty cart --------------------------- */
  if (cart.items.length === 0) {
    return (
      <div className="min-h-screen bg-ink-50">
        <Header />
        <main className="mx-auto flex max-w-md flex-col items-center px-6 py-20 text-center">
          <div className="mb-6 flex h-28 w-28 items-center justify-center rounded-full bg-ink-100"><ShoppingBag className="h-12 w-12 text-ink-400" strokeWidth={1.5} /></div>
          <h1 className="text-2xl font-extrabold text-ink-900">Your cart is empty</h1>
          <p className="mt-2 text-ink-500">Good food is always cooking! Go ahead, order some fresh salads.</p>
          <Link to="/menu" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-brand-600 px-6 py-3 font-bold text-white hover:bg-brand-700">
            <ShoppingBag className="h-5 w-5" /> Browse menu
          </Link>
        </main>
      </div>
    );
  }

  const placeLabel = !isLoggedIn ? 'Login to place order' : payMethod === 'cod' ? 'Place order' : `Pay ₹${bill.total.toFixed(2)}`;

  /* --------------------------- Page --------------------------- */
  return (
    <div className="min-h-screen bg-ink-100 pb-32 lg:pb-10">
      <div className="hidden lg:block"><Header /></div>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex items-center gap-3 border-b border-ink-200 bg-white px-4 py-3 lg:hidden">
        <button onClick={() => navigate(-1)} className="rounded-full p-1.5 hover:bg-ink-100" aria-label="Back"><ArrowLeft className="h-5 w-5" /></button>
        <div className="min-w-0">
          <p className="font-bold leading-tight text-ink-900">{settings.storeName || 'Salad Karo'}</p>
          <p className="flex items-center gap-1 text-xs text-ink-500"><Clock className="h-3 w-3" /> Delivery in ~{settings.estimatedDeliveryMins} mins</p>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-3 py-4 sm:px-4 lg:py-8">
        <div className="mb-6 hidden items-center gap-3 lg:flex">
          <button onClick={() => navigate(-1)} className="rounded-full p-2 hover:bg-white" aria-label="Back"><ArrowLeft className="h-5 w-5" /></button>
          <h1 className="text-3xl font-extrabold text-ink-900">Checkout</h1>
          <span className="ml-2 flex items-center gap-1.5 rounded-full bg-brand-100 px-3 py-1 text-sm font-semibold text-brand-800">
            <Clock className="h-4 w-4" /> Delivery in ~{settings.estimatedDeliveryMins} mins
          </span>
        </div>

        {!settings.isStoreOpen && (
          <div className="mb-4 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-800">
            <Store className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-bold">Store is closed right now</p>
              <p className="text-sm">{settings.closedMessage}</p>
            </div>
          </div>
        )}

        {quoteError && (
          <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <p className="text-sm font-medium">{quoteError}</p>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[1fr_400px] lg:gap-6">
          {/* LEFT: address, contact, payment */}
          <div className="order-2 space-y-4 lg:order-1">
            {/* Delivery address */}
            {hasSalad && (
              <section className="rounded-2xl bg-white p-4 shadow-sm sm:p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-base font-bold text-ink-900"><MapPin className="h-5 w-5 text-brand-600" /> Delivery address</h2>
                  {location && (
                    <button onClick={() => openPicker({ requireDetails: true })} className="text-sm font-bold text-brand-700 hover:underline">Change</button>
                  )}
                </div>

                {location ? (
                  <button onClick={() => openPicker({ requireDetails: true })} className="flex w-full items-start gap-3 rounded-xl border border-ink-200 p-3 text-left hover:border-brand-400">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink-100"><AddressIcon className="h-5 w-5 text-ink-600" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold text-ink-900">Deliver to {location.label || 'this location'}</span>
                      <span className="block text-sm text-ink-600">{[location.houseNo, location.formattedAddress].filter(Boolean).join(', ')}</span>
                      {location.landmark && <span className="block text-xs text-ink-500">Landmark: {location.landmark}</span>}
                      {!location.houseNo && <span className="mt-1 inline-block text-xs font-bold text-red-600">Add house / flat number</span>}
                    </span>
                    <ChevronRight className="mt-2 h-5 w-5 shrink-0 text-ink-400" />
                  </button>
                ) : (
                  <div className="rounded-xl border-2 border-dashed border-brand-200 bg-brand-50/40 p-4 text-center">
                    <p className="mb-3 text-sm text-ink-600">Where should we deliver your order?</p>
                    <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                      <button onClick={() => openPicker({ requireDetails: true, autoDetect: true })} className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-700">
                        <MapPin className="h-4 w-4" /> Use current location
                      </button>
                      <button onClick={() => openPicker({ requireDetails: true })} className="inline-flex items-center justify-center gap-2 rounded-xl border border-ink-300 bg-white px-4 py-2.5 text-sm font-bold text-ink-700 hover:bg-ink-50">
                        <Plus className="h-4 w-4" /> Add address
                      </button>
                    </div>
                  </div>
                )}

                {outOfRange && (
                  <p className="mt-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                    <AlertCircle className="h-4 w-4" /> This location is {outOfRange.toFixed(1)} km away. We deliver within {settings.deliveryRadiusKm} km.
                  </p>
                )}

                {/* Contact */}
                <div className="mt-4">
                  <label htmlFor="checkout-phone" className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-500"><Phone className="h-3.5 w-3.5" /> Mobile number for delivery</label>
                  <div className={`flex h-11 items-center rounded-xl border bg-white px-3 focus-within:ring-2 ${phoneError ? 'border-red-400 focus-within:ring-red-100' : 'border-ink-200 focus-within:border-brand-500 focus-within:ring-brand-100'}`}>
                    <span className="mr-2 text-sm font-semibold text-ink-500">+91</span>
                    <input
                      id="checkout-phone"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={phone}
                      onChange={(e) => { setPhone(e.target.value.replace(/\D/g, '').slice(0, 10)); setPhoneError(''); }}
                      placeholder="10-digit mobile number"
                      className="h-full w-full bg-transparent text-sm outline-none"
                    />
                  </div>
                  {phoneError && <p className="mt-1 text-xs text-red-600">{phoneError}</p>}
                </div>

                {/* Instructions */}
                <div className="mt-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-500">Delivery instructions</p>
                  <div className="mb-2 flex flex-wrap gap-2">
                    {INSTRUCTION_CHIPS.map((c) => {
                      const active = instructions.includes(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setInstructions((prev) => active ? prev.replace(c, '').replace(/(^[,\s]+|[,\s]+$)/g, '').replace(/,\s*,/g, ',') : [prev, c].filter(Boolean).join(', '))}
                          className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${active ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-ink-200 text-ink-600 hover:border-ink-300'}`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value.slice(0, 300))}
                    rows={2}
                    placeholder="Any other note for the delivery partner?"
                    className="w-full resize-none rounded-xl border border-ink-200 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                  />
                </div>
              </section>
            )}

            {/* Payment */}
            <section className="rounded-2xl bg-white p-4 shadow-sm sm:p-5">
              <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-ink-900"><CreditCard className="h-5 w-5 text-brand-600" /> Payment method</h2>
              <div className="space-y-2">
                {[
                  { key: 'razorpay' as PayMethod, title: 'Pay online', sub: 'UPI, GPay, PhonePe, Cards, Netbanking', icon: CreditCard, enabled: settings.onlinePaymentEnabled, note: !settings.onlinePaymentEnabled ? 'Currently unavailable' : 'Recommended' },
                  { key: 'cod' as PayMethod, title: 'Cash on delivery', sub: 'Pay with cash or UPI at your door', icon: Banknote, enabled: settings.codEnabled && !hasMembership, note: hasMembership ? 'Not available for memberships' : !settings.codEnabled ? 'Currently unavailable' : '' },
                ].map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    disabled={!m.enabled}
                    onClick={() => setPayMethod(m.key)}
                    className={`flex w-full items-center gap-3 rounded-xl border-2 p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${payMethod === m.key && m.enabled ? 'border-brand-600 bg-brand-50/60' : 'border-ink-200 hover:border-ink-300'}`}
                  >
                    <span className={`flex h-10 w-10 items-center justify-center rounded-lg ${m.key === 'razorpay' ? 'bg-blue-600' : 'bg-brand-600'} text-white`}><m.icon className="h-5 w-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-sm font-bold text-ink-900">
                        {m.title}
                        {m.note && <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${m.enabled ? 'bg-brand-100 text-brand-700' : 'bg-ink-100 text-ink-500'}`}>{m.note}</span>}
                      </span>
                      <span className="block text-xs text-ink-500">{m.sub}</span>
                    </span>
                    <span className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${payMethod === m.key && m.enabled ? 'border-brand-600' : 'border-ink-300'}`}>
                      {payMethod === m.key && m.enabled && <span className="h-2.5 w-2.5 rounded-full bg-brand-600" />}
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-500"><ShieldCheck className="h-4 w-4 text-brand-600" /> Payments are 100% secure & encrypted by Razorpay</p>
            </section>

            {/* Desktop place order */}
            <button
              onClick={placeOrder}
              disabled={placing || !!quoteError || (!settings.isStoreOpen && isLoggedIn)}
              className="hidden h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 text-lg font-bold text-white hover:bg-brand-700 disabled:opacity-60 lg:flex"
            >
              {placing ? <Loader2 className="h-5 w-5 animate-spin" /> : !isLoggedIn ? <LogIn className="h-5 w-5" /> : null}
              {placing ? 'Processing…' : placeLabel}
            </button>
          </div>

          {/* RIGHT: items + bill */}
          <div className="order-1 space-y-4 lg:order-2">
            <section className="rounded-2xl bg-white p-4 shadow-sm sm:p-5 lg:sticky lg:top-24">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-ink-900"><ShoppingBag className="h-5 w-5 text-brand-600" /> Your order</h2>
                <button onClick={async () => { if (await ask({ title: 'Clear your cart?', description: 'All items will be removed.', confirmLabel: 'Clear cart', tone: 'danger' })) clearCart(); }} className="flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline">
                  <Trash2 className="h-3.5 w-3.5" /> Clear
                </button>
              </div>

              <ul className="divide-y divide-ink-100">
                {cart.items.map((item) => {
                  const isPlan = item.kind === 'membership' || /membership/i.test(item.name);
                  return (
                    <li key={item.id} className="flex items-center gap-3 py-3">
                      {isPlan ? (
                        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#FFF3DA] text-[#8A5A00]"><Crown className="h-6 w-6" /></span>
                      ) : (
                        <img
                          src={imgUrl(item.image, 160)}
                          alt={item.name}
                          onClick={() => navigate(`/salad/${item.id}`)}
                          className="h-14 w-14 shrink-0 cursor-pointer rounded-xl bg-ink-100 object-cover"
                          onError={onImgError}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {!isPlan && <VegMark />}
                          <p className="truncate text-sm font-semibold text-ink-900">{item.name}</p>
                        </div>
                        <p className="text-xs text-ink-500">₹{item.price} each</p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {isPlan ? (
                          <button onClick={() => removeFromCart(item.id)} className="text-xs font-semibold text-red-600">Remove</button>
                        ) : (
                          <QtyStepper
                            size="sm"
                            quantity={item.quantity}
                            onIncrement={() => updateQuantity(item.id, item.quantity + 1)}
                            onDecrement={() => updateQuantity(item.id, item.quantity - 1)}
                          />
                        )}
                        <span className="text-sm font-bold text-ink-900">₹{(item.price * item.quantity).toFixed(0)}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <Link to="/menu" className="mt-1 flex items-center gap-2 rounded-xl border border-dashed border-ink-300 px-3 py-2.5 text-sm font-semibold text-ink-700 hover:border-brand-400 hover:text-brand-700">
                <Plus className="h-4 w-4" /> Add more items
              </Link>

              {/* Coupons (Zomato style) */}
              <div className="mt-5 border-t border-dashed border-ink-200 pt-4">
                {!isLoggedIn ? (
                  <div className="flex items-center gap-3 rounded-xl border border-ink-200 px-3 py-3 text-sm text-ink-600">
                    <TicketPercent className="h-5 w-5 shrink-0 text-brand-600" /> Login to apply coupons and offers
                  </div>
                ) : appliedCoupon ? (
                  <div className="flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 px-3 py-3">
                    <TicketPercent className="h-5 w-5 shrink-0 text-brand-700" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-ink-900">&lsquo;{appliedCoupon}&rsquo; applied</p>
                      <p className="text-xs font-semibold text-brand-700">
                        {bill.discount > 0 ? `You save ₹${bill.discount.toFixed(0)} on this order` : bill.deliveryWaived > 0 ? `Free delivery — you save ₹${bill.deliveryWaived}` : 'Offer applied'}
                      </p>
                    </div>
                    <button onClick={removeCoupon} className="text-xs font-bold uppercase text-red-600 hover:underline">Remove</button>
                  </div>
                ) : (
                  <>
                    <button onClick={() => setCouponSheet(true)} className="flex w-full items-center gap-3 rounded-xl border border-ink-200 px-3 py-3 text-left hover:border-brand-400">
                      <TicketPercent className="h-5 w-5 shrink-0 text-brand-600" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-ink-900">Apply coupon</span>
                        <span className="block text-xs text-ink-500">View all offers for this order</span>
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-ink-400" />
                    </button>
                    {couponCode && couponProblem && (
                      <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-red-600">
                        <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />
                        <span className="flex-1">{couponProblem}</span>
                        <button onClick={removeCoupon} className="font-bold text-ink-500 hover:text-ink-800">Dismiss</button>
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* Bill */}
              <div className="mt-5 border-t border-dashed border-ink-200 pt-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink-900"><Receipt className="h-4 w-4" /> Bill details</h3>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between text-ink-600"><dt>Item total</dt><dd>₹{bill.subtotal.toFixed(2)}</dd></div>
                  {bill.discount > 0 && (
                    <div className="flex justify-between font-semibold text-brand-700"><dt>Coupon discount ({appliedCoupon})</dt><dd>−₹{bill.discount.toFixed(2)}</dd></div>
                  )}
                  <div className="flex justify-between text-ink-600">
                    <dt className="flex items-center gap-1"><Truck className="h-4 w-4" /> Delivery fee</dt>
                    <dd>{bill.delivery === 0 ? <span><s className="mr-1 text-ink-400">₹{settings.deliveryFee}</s><b className="text-brand-600">FREE</b></span> : `₹${bill.delivery.toFixed(2)}`}</dd>
                  </div>
                  {bill.delivery > 0 && localBill.amountForFreeDelivery > 0 && (
                    <p className="rounded-lg bg-brand-50 px-3 py-2 text-xs font-medium text-brand-800">
                      Add items worth ₹{Math.ceil(localBill.amountForFreeDelivery)} more for free delivery
                    </p>
                  )}
                  <div className="flex justify-between text-ink-600">
                    <dt className="flex items-center gap-1">GST & charges <span title={`${settings.taxRate}% GST`}><Info className="h-3.5 w-3.5 text-ink-400" /></span></dt>
                    <dd>₹{bill.tax.toFixed(2)}</dd>
                  </div>
                  <div className="flex justify-between border-t border-ink-200 pt-3 text-base font-extrabold text-ink-900">
                    <dt>To pay</dt><dd>₹{bill.total.toFixed(2)}</dd>
                  </div>
                </dl>
                {savings > 0 && hasSalad && (
                  <p className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-xs font-bold text-brand-800">
                    <PartyPopper className="h-4 w-4" /> You&rsquo;re saving ₹{savings.toFixed(0)} on this order
                  </p>
                )}
              </div>
            </section>

            {!isLoggedIn && (
              <div className="flex items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-4">
                <LogIn className="h-5 w-5 shrink-0 text-brand-700" />
                <p className="flex-1 text-sm text-brand-900">Login to place your order. Your cart is saved.</p>
                <Link to="/login" state={{ from: '/cart' }} className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-bold text-white">Login</Link>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Mobile sticky place-order bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] lg:hidden">
        {hasSalad && location && (
          <button onClick={() => openPicker({ requireDetails: true })} className="mb-2 flex w-full items-center gap-2 text-left text-xs text-ink-600">
            <AddressIcon className="h-4 w-4 shrink-0 text-brand-600" />
            <span className="truncate">Delivering to <b className="text-ink-800">{location.label}</b> · {[location.houseNo, location.area || location.formattedAddress].filter(Boolean).join(', ')}</span>
            <span className="ml-auto shrink-0 font-bold text-brand-700">Change</span>
          </button>
        )}
        <div className="flex items-center gap-3">
          <div className="shrink-0">
            <p className="text-lg font-extrabold leading-tight text-ink-900">₹{bill.total.toFixed(2)}</p>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-700">{payMethod === 'cod' ? 'Cash on delivery' : 'Pay online'}</p>
          </div>
          <button
            onClick={placeOrder}
            disabled={placing || !!quoteError || (!settings.isStoreOpen && isLoggedIn)}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 font-bold text-white active:scale-[0.99] disabled:opacity-60"
          >
            {placing ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
            {placing ? 'Processing…' : hasSalad && !location && isLoggedIn ? 'Select address' : placeLabel}
            {!placing && <ChevronRight className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {couponSheet && <CouponSheet subtotal={bill.subtotal} onApply={applyCoupon} onClose={() => setCouponSheet(false)} />}
      {dialog}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Coupon picker (bottom sheet on phones, dialog on desktop)          */
/* ------------------------------------------------------------------ */

const CouponSheet: React.FC<{ subtotal: number; onApply: (code: string) => void; onClose: () => void }> = ({ subtotal, onApply, onClose }) => {
  const { coupons, loading } = useCoupons();
  const [code, setCode] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  const shortBy = (c: Coupon) => Math.max(0, Math.ceil(c.minOrder - subtotal));

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Apply coupon">
      <div className="absolute inset-0 bg-ink-900/50 animate-fade-in" onClick={onClose} />
      <div className="relative flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl bg-ink-100 animate-pop-in sm:max-w-lg sm:rounded-2xl">
        <header className="flex items-center justify-between bg-white px-5 py-4">
          <h2 className="text-lg font-extrabold text-ink-900">Apply coupon</h2>
          <button onClick={onClose} className="rounded-full p-1.5 text-ink-500 hover:bg-ink-100" aria-label="Close"><X className="h-5 w-5" /></button>
        </header>
        <form
          onSubmit={(e) => { e.preventDefault(); if (code.trim()) onApply(code); }}
          className="flex items-center gap-2 border-t border-ink-200 bg-white px-5 pb-4 pt-3"
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20))}
            placeholder="Enter coupon code"
            className="field field-sm flex-1 uppercase tracking-wide"
            aria-label="Coupon code"
          />
          <button type="submit" disabled={!code.trim()} className="btn btn-sm btn-primary">Apply</button>
        </form>
        <div className="flex-1 space-y-3 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <p className="px-1 text-xs font-bold uppercase tracking-wider text-ink-500">Available offers</p>
          {loading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-brand-600" /></div>
          ) : coupons.length === 0 ? (
            <p className="rounded-2xl bg-white p-6 text-center text-sm text-ink-500">No offers right now. Have a code? Enter it above.</p>
          ) : coupons.map((c) => {
            const short = shortBy(c);
            return (
              <div key={c.code} className="overflow-hidden rounded-2xl bg-white">
                <div className="flex items-start gap-3 p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><TicketPercent className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-extrabold text-ink-900">{couponHeadline(c)}</p>
                    <p className="text-sm text-ink-600">{c.description}</p>
                    <span className="mt-2 inline-block rounded border border-dashed border-ink-400 px-2 py-0.5 text-xs font-bold tracking-wide text-ink-700">{c.code}</span>
                  </div>
                  <button
                    type="button"
                    disabled={short > 0}
                    onClick={() => onApply(c.code)}
                    className="shrink-0 text-sm font-extrabold uppercase text-brand-600 hover:text-brand-700 disabled:text-ink-400"
                  >
                    Apply
                  </button>
                </div>
                {short > 0 && <p className="border-t border-dashed border-ink-200 bg-ink-50 px-4 py-2 text-xs font-semibold text-ink-600">Add items worth ₹{short} more to unlock</p>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default Checkout;
