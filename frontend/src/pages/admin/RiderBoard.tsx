import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bike, MapPin, Navigation, Phone, Store, Package, IndianRupee, Clock, CheckCircle2, Loader2, Power, Wallet,
  ChevronRight, LocateFixed, AlertTriangle, Undo2, KeyRound,
} from 'lucide-react';
import { toast } from 'sonner';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { googleMapsLink } from '@/lib/geo';
import OtpInput from '@/components/auth/OtpInput';
import { Button, EmptyState, LoadingBlock, Modal, Notice, Segmented, formatINR, formatTime, shortId, timeAgo } from '@/components/admin/AdminUI';
import { PayoutList, PayoutSummary, type PayoutData } from '@/components/admin/KitchenPayouts';
import { useConfirm } from '@/components/admin/Confirm';

interface RiderOrder {
  _id: string;
  status: string;
  orderDate: string;
  items: { name: string; quantity: number }[];
  itemCount: number;
  total: number;
  paymentMethod: 'COD' | 'Razorpay';
  paymentStatus: string;
  cashToCollect: number;
  kitchen: { _id?: string; name: string; phone?: string; address?: string; lat?: number | null; lng?: number | null };
  customer: { name: string; phone: string; address: string; landmark: string; lat: number | null; lng: number | null; instructions: string };
  tripKm: number | null;
  pickupKm: number | null;
  riderAssignedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  riderEarning: number;
}

interface Board {
  rider: { _id: string; name: string; phone: string; vehicleType: string; vehicleNumber: string; isOnline: boolean; onlineSince: string | null; locationAt: string | null };
  settings: { deliveryOtpEnabled: boolean; riderBasePay: number; riderPerKmPay: number; maxActive: number };
  stats: { totalDeliveries: number; totalEarnings: number; todayDeliveries: number; todayEarnings: number; paidOut: number; balanceDue: number };
  active: RiderOrder[];
  available: RiderOrder[];
  recent: RiderOrder[];
}

const directions = (lat?: number | null, lng?: number | null, address?: string) =>
  lat != null && lng != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`
    : address ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}` : '';

const estPay = (o: RiderOrder, s: Board['settings']) => Math.round((s.riderBasePay || 0) + (s.riderPerKmPay || 0) * (o.tripKm || 0));

/** Shares the phone's GPS with the server every ~15 s while online (customers see the rider move). */
const useLiveLocation = (enabled: boolean) => {
  const [status, setStatus] = useState<'off' | 'waiting' | 'live' | 'denied' | 'error'>('off');
  const last = useRef<{ t: number; lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (!enabled) { setStatus('off'); return; }
    if (!('geolocation' in navigator)) { setStatus('error'); return; }
    setStatus('waiting');
    const send = (lat: number, lng: number) => {
      const now = Date.now();
      const prev = last.current;
      // throttle: every 15 s, or sooner after moving ~60 m
      const moved = prev ? Math.hypot(lat - prev.lat, lng - prev.lng) * 111000 : Infinity;
      if (prev && now - prev.t < 15000 && moved < 60) return;
      last.current = { t: now, lat, lng };
      apiJson(API_ENDPOINTS.RIDER_LOCATION, { method: 'POST', body: { lat, lng } }).catch(() => { /* retried on the next fix */ });
    };
    const id = navigator.geolocation.watchPosition(
      (p) => { setStatus('live'); send(p.coords.latitude, p.coords.longitude); },
      (err) => setStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'error'),
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled]);

  return status;
};

const OrderCard: React.FC<{
  o: RiderOrder;
  mode: 'available' | 'active' | 'recent';
  settings: Board['settings'];
  busy: boolean;
  onAccept?: () => void;
  onPickup?: () => void;
  onDeliver?: () => void;
  onRelease?: () => void;
}> = ({ o, mode, settings, busy, onAccept, onPickup, onDeliver, onRelease }) => {
  const pickedUp = o.status === 'Out for Delivery';
  const ready = o.status === 'Ready';
  return (
    <article className={`overflow-hidden rounded-2xl border bg-white ${mode === 'active' ? 'border-brand-300 shadow-card' : 'border-ink-200'}`}>
      <header className="flex items-center justify-between gap-3 border-b border-ink-100 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-extrabold text-ink-900">{shortId(o._id)} · {o.itemCount} item{o.itemCount === 1 ? '' : 's'}</p>
          <p className="text-xs text-ink-500">
            {mode === 'recent' ? `Delivered ${formatTime(o.deliveredAt)}` : pickedUp ? `Picked up ${timeAgo(o.pickedUpAt)}` : ready ? 'Ready for pickup' : `Kitchen is ${o.status === 'Preparing' ? 'preparing' : 'confirming'} · ordered ${timeAgo(o.orderDate)}`}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-extrabold tabular-nums text-brand-700">{formatINR(mode === 'recent' ? o.riderEarning : estPay(o, settings))}</p>
          <p className="text-[11px] font-semibold text-ink-500">{mode === 'recent' ? 'earned' : 'you earn'}{o.tripKm != null ? ` · ${o.tripKm} km` : ''}</p>
        </div>
      </header>

      <div className="space-y-3 px-4 py-3">
        {/* Pickup */}
        <div className={`flex gap-3 ${pickedUp ? 'opacity-50' : ''}`}>
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-700"><Store className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-500">Pickup{o.pickupKm != null && !pickedUp ? ` · ${o.pickupKm} km away` : ''}</p>
            <p className="truncate text-[15px] font-bold text-ink-900">{o.kitchen.name}</p>
            {o.kitchen.address && <p className="line-clamp-2 text-sm text-ink-600">{o.kitchen.address}</p>}
          </div>
          {mode === 'active' && !pickedUp && (
            <div className="flex shrink-0 flex-col gap-1.5">
              {o.kitchen.phone && <a href={`tel:${o.kitchen.phone}`} className="flex h-9 w-9 items-center justify-center rounded-full border border-ink-200 text-ink-700" aria-label="Call kitchen"><Phone className="h-4 w-4" /></a>}
              {directions(o.kitchen.lat, o.kitchen.lng, o.kitchen.address) && <a href={directions(o.kitchen.lat, o.kitchen.lng, o.kitchen.address)} target="_blank" rel="noopener noreferrer" className="flex h-9 w-9 items-center justify-center rounded-full bg-ink-900 text-white" aria-label="Directions to kitchen"><Navigation className="h-4 w-4" /></a>}
            </div>
          )}
        </div>

        {/* Drop */}
        <div className="flex gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><MapPin className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-500">Drop</p>
            <p className="truncate text-[15px] font-bold text-ink-900">{mode === 'available' ? o.customer.address.split(',').slice(-3).join(',').trim() || 'Customer' : o.customer.name}</p>
            {mode !== 'available' && <p className="line-clamp-2 text-sm text-ink-600">{o.customer.address}</p>}
            {mode !== 'available' && o.customer.landmark && <p className="text-xs text-ink-500">Landmark: {o.customer.landmark}</p>}
            {mode === 'active' && o.customer.instructions && <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">“{o.customer.instructions}”</p>}
          </div>
          {mode === 'active' && (
            <div className="flex shrink-0 flex-col gap-1.5">
              {o.customer.phone && <a href={`tel:${o.customer.phone}`} className="flex h-9 w-9 items-center justify-center rounded-full border border-ink-200 text-ink-700" aria-label="Call customer"><Phone className="h-4 w-4" /></a>}
              {directions(o.customer.lat, o.customer.lng, o.customer.address) && <a href={directions(o.customer.lat, o.customer.lng, o.customer.address)} target="_blank" rel="noopener noreferrer" className={`flex h-9 w-9 items-center justify-center rounded-full ${pickedUp ? 'bg-brand-600' : 'bg-ink-900'} text-white`} aria-label="Directions to customer"><Navigation className="h-4 w-4" /></a>}
            </div>
          )}
        </div>

        {mode !== 'recent' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {o.cashToCollect > 0
              ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 font-bold text-amber-800"><IndianRupee className="h-3.5 w-3.5" /> Collect cash {formatINR(o.cashToCollect)}</span>
              : <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 font-bold text-brand-700"><CheckCircle2 className="h-3.5 w-3.5" /> Paid online</span>}
            {mode === 'active' && <span className="truncate text-ink-500">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</span>}
          </div>
        )}
      </div>

      {mode === 'available' && (
        <div className="border-t border-ink-100 p-3">
          <Button className="w-full" size="lg" loading={busy} onClick={onAccept} icon={Bike}>Accept delivery</Button>
        </div>
      )}
      {mode === 'active' && (
        <div className="flex gap-2 border-t border-ink-100 p-3">
          {!pickedUp && <Button variant="secondary" size="lg" onClick={onRelease} disabled={busy} icon={Undo2} className="shrink-0" aria-label="Can't deliver">Can't do</Button>}
          {pickedUp
            ? <Button className="flex-1" size="lg" loading={busy} onClick={onDeliver} icon={KeyRound}>Mark delivered</Button>
            : <Button className="flex-1" size="lg" loading={busy} onClick={onPickup} icon={Package}>{ready ? 'Picked up' : 'Picked up (food in hand)'}</Button>}
        </div>
      )}
    </article>
  );
};

/** Delivery partner app: go online, accept requests, pick up, deliver with the customer's code. */
const RiderBoard: React.FC = () => {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [tab, setTab] = useState<'live' | 'earnings'>('live');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);
  const [deliverFor, setDeliverFor] = useState<RiderOrder | null>(null);
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState('');
  const seen = useRef<Set<string>>(new Set());

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['rider-board'],
    queryFn: () => apiJson<Board>(API_ENDPOINTS.RIDER_BOARD),
    refetchInterval: 12000,
    refetchIntervalInBackground: true,
  });
  const { data: payouts } = useQuery({
    queryKey: ['rider-payouts'],
    queryFn: () => apiJson<PayoutData>(API_ENDPOINTS.RIDER_MY_PAYOUTS),
    enabled: tab === 'earnings',
  });

  const online = Boolean(data?.rider.isOnline);
  const gps = useLiveLocation(online);

  // Ring + vibrate when a new request shows up
  useEffect(() => {
    if (!data) return;
    const fresh = data.available.filter((o) => !seen.current.has(o._id));
    const first = seen.current.size === 0;
    data.available.forEach((o) => seen.current.add(o._id));
    if (!first && fresh.length && online) {
      try { navigator.vibrate?.([200, 100, 200]); } catch { /* ignore */ }
      try {
        const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.15, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
        o.start(); o.stop(ctx.currentTime + 0.6);
      } catch { /* sound blocked */ }
      toast.success(`New delivery request${fresh.length > 1 ? 's' : ''} nearby`);
    }
  }, [data, online]);

  const act = useCallback(async (id: string, url: string, body?: unknown) => {
    setBusyId(id);
    try {
      const res = await apiJson<{ message: string }>(url, { method: 'POST', body });
      toast.success(res.message);
      await refetch();
      qc.invalidateQueries({ queryKey: ['rider-payouts'] });
      return true;
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Something went wrong');
      refetch();
      return false;
    } finally {
      setBusyId(null);
    }
  }, [refetch, qc]);

  const toggleOnline = async () => {
    setToggling(true);
    try {
      const res = await apiJson<{ message: string }>(API_ENDPOINTS.RIDER_ME, { method: 'PATCH', body: { isOnline: !online } });
      toast.success(res.message);
      await refetch();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not change status');
    } finally {
      setToggling(false);
    }
  };

  const release = async (o: RiderOrder) => {
    if (!(await confirm({ title: "Can't do this delivery?", description: 'It goes back to other delivery partners.', confirmLabel: 'Release order', tone: 'danger' }))) return;
    act(o._id, API_ENDPOINTS.RIDER_RELEASE(o._id));
  };

  const deliver = async (o: RiderOrder, code?: string) => {
    if (data?.settings.deliveryOtpEnabled && !code) { setOtp(''); setOtpError(''); setDeliverFor(o); return; }
    setBusyId(o._id);
    try {
      const res = await apiJson<{ message: string }>(API_ENDPOINTS.RIDER_DELIVER(o._id), { method: 'POST', body: { otp: code } });
      toast.success(res.message);
      setDeliverFor(null);
      await refetch();
      qc.invalidateQueries({ queryKey: ['rider-payouts'] });
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Could not mark delivered';
      if (deliverFor) { setOtpError(msg); setOtp(''); } else toast.error(msg);
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading || !data) return <LoadingBlock label="Loading your deliveries…" />;
  const { rider, stats, settings, active, available, recent } = data;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Duty card */}
      <section className={`relative overflow-hidden rounded-3xl p-5 text-white ${online ? 'bg-brand-700' : 'bg-ink-800'}`}>
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white/75">Hi {rider.name.split(' ')[0]} 👋</p>
            <p className="mt-0.5 text-2xl font-extrabold">{online ? "You're online" : "You're offline"}</p>
            <p className="mt-1 text-xs text-white/75">
              {online
                ? gps === 'live' ? 'Sharing live location · new requests appear below' : gps === 'denied' ? 'Allow location so customers can track you' : 'Getting your location…'
                : 'Go online to receive delivery requests'}
            </p>
          </div>
          <button
            onClick={toggleOnline}
            disabled={toggling}
            className={`relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-4 transition-all ${online ? 'border-white/30 bg-white text-brand-700' : 'border-white/20 bg-brand-500 text-white'} ${toggling ? 'opacity-60' : ''}`}
            aria-label={online ? 'Go offline' : 'Go online'}
          >
            {online && <span className="absolute inset-0 animate-ping rounded-full bg-white/30" />}
            {toggling ? <Loader2 className="h-7 w-7 animate-spin" /> : <Power className="h-7 w-7" strokeWidth={2.5} />}
          </button>
        </div>
        <div className="relative z-10 mt-5 grid grid-cols-3 divide-x divide-white/15 rounded-2xl bg-white/10 text-center backdrop-blur">
          <div className="px-2 py-2.5"><p className="text-lg font-extrabold tabular-nums">{formatINR(stats.todayEarnings)}</p><p className="text-[11px] text-white/70">Today</p></div>
          <div className="px-2 py-2.5"><p className="text-lg font-extrabold tabular-nums">{stats.todayDeliveries}</p><p className="text-[11px] text-white/70">Deliveries</p></div>
          <div className="px-2 py-2.5"><p className="text-lg font-extrabold tabular-nums">{formatINR(stats.balanceDue)}</p><p className="text-[11px] text-white/70">To be paid</p></div>
        </div>
      </section>

      {gps === 'denied' && online && (
        <Notice tone="warn" icon={LocateFixed}>Location is blocked. Tap the 🔒 icon in the address bar → Location → Allow, so customers can see you on the map.</Notice>
      )}

      <Segmented value={tab} onChange={(v) => setTab(v as 'live' | 'earnings')} items={[{ value: 'live', label: 'Deliveries', icon: Bike }, { value: 'earnings', label: 'Earnings', icon: Wallet }]} />

      {tab === 'live' ? (
        <>
          {active.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-ink-500">On the way ({active.length}/{settings.maxActive})</h2>
              {active.map((o) => (
                <OrderCard key={o._id} o={o} mode="active" settings={settings} busy={busyId === o._id}
                  onPickup={() => act(o._id, API_ENDPOINTS.RIDER_PICKUP(o._id))}
                  onDeliver={() => deliver(o)}
                  onRelease={() => release(o)} />
              ))}
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-ink-500">New delivery requests</h2>
            {!online ? (
              <EmptyState icon={Power} title="You're offline" description="Tap the power button above to start receiving orders." />
            ) : available.length === 0 ? (
              <div className="flex flex-col items-center rounded-2xl border border-dashed border-ink-300 bg-white px-6 py-10 text-center">
                <span className="rider-radar relative flex h-16 w-16 items-center justify-center rounded-full bg-brand-50 text-brand-600"><Bike className="h-7 w-7" /></span>
                <p className="mt-4 font-bold text-ink-900">Looking for orders near you…</p>
                <p className="mt-1 text-sm text-ink-500">Keep this screen open. We'll ring when one comes in.</p>
              </div>
            ) : (
              available.map((o) => (
                <OrderCard key={o._id} o={o} mode="available" settings={settings} busy={busyId === o._id} onAccept={() => act(o._id, API_ENDPOINTS.RIDER_ACCEPT(o._id))} />
              ))
            )}
          </section>

          {recent.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-ink-500">Delivered today</h2>
              {recent.map((o) => <OrderCard key={o._id} o={o} mode="recent" settings={settings} busy={false} />)}
            </section>
          )}
        </>
      ) : (
        <section className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-ink-200 bg-white p-4"><p className="text-xs text-ink-500">All-time deliveries</p><p className="mt-1 text-2xl font-extrabold text-ink-900">{stats.totalDeliveries}</p></div>
            <div className="rounded-2xl border border-ink-200 bg-white p-4"><p className="text-xs text-ink-500">All-time earnings</p><p className="mt-1 text-2xl font-extrabold text-ink-900">{formatINR(stats.totalEarnings)}</p></div>
          </div>
          <p className="flex items-center gap-2 rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-600"><Clock className="h-4 w-4 shrink-0" /> You earn {formatINR(settings.riderBasePay)} per delivery + {formatINR(settings.riderPerKmPay)} per km. The owner pays you out regularly.</p>
          {!payouts ? <LoadingBlock label="Loading payouts…" /> : (
            <>
              <PayoutSummary summary={payouts.summary} />
              <div className="overflow-hidden rounded-2xl border border-ink-200 bg-white">
                <p className="border-b border-ink-100 px-5 py-3 text-xs font-bold uppercase tracking-wider text-ink-500">Payout history</p>
                <PayoutList payouts={payouts.payouts} />
              </div>
            </>
          )}
        </section>
      )}

      {deliverFor && (
        <Modal title="Enter delivery code" onClose={() => setDeliverFor(null)}
          footer={<Button className="w-full" size="lg" loading={busyId === deliverFor._id} disabled={otp.length !== 4} onClick={() => deliver(deliverFor, otp)} icon={CheckCircle2}>Confirm delivery</Button>}>
          <p className="text-sm text-ink-600">Ask <b>{deliverFor.customer.name}</b> for the 4-digit code shown on their order page.</p>
          {deliverFor.cashToCollect > 0 && (
            <p className="mt-3 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800"><AlertTriangle className="h-4 w-4" /> Collect {formatINR(deliverFor.cashToCollect)} cash first</p>
          )}
          <div className="mx-auto mt-5 max-w-[260px]">
            <OtpInput length={4} value={otp} onChange={(v) => { setOtp(v); setOtpError(''); }} onComplete={(v) => deliver(deliverFor, v)} error={!!otpError} />
          </div>
          {otpError && <p className="mt-3 text-center text-sm font-semibold text-red-600">{otpError}</p>}
          {deliverFor.customer.phone && (
            <a href={`tel:${deliverFor.customer.phone}`} className="mt-4 flex items-center justify-center gap-1.5 text-sm font-bold text-brand-600"><Phone className="h-4 w-4" /> Call customer <ChevronRight className="h-4 w-4" /></a>
          )}
        </Modal>
      )}
    </div>
  );
};

export default RiderBoard;
