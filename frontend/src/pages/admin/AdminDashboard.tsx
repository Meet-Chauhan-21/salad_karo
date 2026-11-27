import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  RefreshCw, ArrowRight, AlertTriangle, ChefHat, ShoppingBag, PauseCircle, TrendingUp, TrendingDown, Minus, Star, Users, Wallet, Receipt, Flame,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  PageHeader, Panel, OrderStatusBadge, EmptyState, Button, Segmented, Notice, Badge, Toggle, StatGroup, StatCard,
  formatINR, timeAgo, shortId,
} from '@/components/admin/AdminUI';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useMyKitchen } from '@/hooks/useMyKitchen';

interface RecentOrder {
  _id: string; userName: string; userEmail: string; total: number; subtotal: number; status: string; paymentMethod: string; orderDate: string;
  items: { name: string; quantity: number }[]; kitchenName?: string;
}
interface KitchenRow { _id: string; name: string; isActive: boolean; isAccepting: boolean; activeOrders: number; todayOrders: number; todayRevenue: number; deliveredOrders: number; earnings: number; balanceDue?: number }
interface DayPoint { date: string; revenue: number; orders: number; prevRevenue: number; prevOrders: number }
interface Totals { revenue: number; orders: number; aov: number; newCustomers?: number }
interface DashboardData {
  role: string;
  range: number;
  stats: Record<string, number>;
  statusCounts: Record<string, number>;
  period?: Totals & { prev: Totals };
  daily: DayPoint[];
  hourly?: { hour: number; orders: number; revenue: number }[];
  payments?: { method: string; orders: number; revenue: number }[];
  topItems: { name: string; quantity: number; revenue: number }[];
  recentOrders: RecentOrder[];
  kitchens?: KitchenRow[];
  kitchen?: { _id: string; name: string; isActive: boolean; isAccepting: boolean; commissionPercent: number };
}

/* Chart tokens: brand green for the data, greys for the frame (light UI only). */
const C = {
  series: '#0C831F',
  seriesSoft: '#B1E0BB',
  second: '#257de0', // validated against the green (CVD ΔE 26.5)
  prev: '#93959F',
  grid: '#E9E9EB',
  axis: '#686B78',
};

const RANGES = [{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }];
const RANGE_KEY = 'sk_dash_range';
const readRange = () => { try { return localStorage.getItem(RANGE_KEY) || '7'; } catch { return '7'; } };

const dayLabel = (iso: string, long = false) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });
const hourLabel = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? 'a' : 'p'}`;
const hourRange = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? ' AM' : ' PM'} – ${(((h + 1) + 11) % 12) + 1}${(h + 1) % 24 < 12 ? ' AM' : ' PM'}`;
const compactINR = (v: number) => (v >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : v >= 10000 ? `₹${Math.round(v / 1000)}K` : `₹${Math.round(v).toLocaleString('en-IN')}`);

/* ------------------------------------------------------------------ */
/*  Small building blocks                                              */
/* ------------------------------------------------------------------ */

/** Animates a number from its previous value (ease-out, ~0.9 s). */
const useCountUp = (value: number, duration = 900) => {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setShown(value); from.current = value; return; }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      setShown(a + (value - a) * e);
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return shown;
};

const Change: React.FC<{ now: number; prev: number; label: string }> = ({ now, prev, label }) => {
  if (!prev && !now) return <span className="text-xs text-ink-400">No activity yet</span>;
  if (!prev) return <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700"><TrendingUp className="h-3.5 w-3.5" /> New vs {label}</span>;
  const pct = Math.round(((now - prev) / prev) * 100);
  const Icon = pct > 0 ? TrendingUp : pct < 0 ? TrendingDown : Minus;
  const tone = pct > 0 ? 'text-brand-700 bg-brand-50' : pct < 0 ? 'text-red-700 bg-red-50' : 'text-ink-600 bg-ink-100';
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-500">
      <span className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-bold ${tone}`}><Icon className="h-3.5 w-3.5" />{Math.abs(pct)}%</span>
      vs {label}
    </span>
  );
};

/** KPI with count-up value, change vs the previous period and a sparkline. */
const KpiCard: React.FC<{
  label: string; icon: React.ElementType; value: number; format: (n: number) => string;
  prev?: number; prevLabel: string; spark?: number[]; to?: string; loading?: boolean; delay?: number;
}> = ({ label, icon: Icon, value, format, prev, prevLabel, spark, to, loading, delay = 0 }) => {
  const shown = useCountUp(loading ? 0 : value);
  const body = (
    <div className="flex h-full flex-col animate-fade-in-up" style={{ animationDuration: '500ms', animationDelay: `${delay}ms`, animationFillMode: 'both' }}>
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-500"><Icon className="h-4 w-4 text-ink-400" /> {label}</p>
      <p className="mt-2 text-[26px] font-extrabold leading-none tracking-tight tabular-nums text-ink-900">
        {loading ? <span className="inline-block h-7 w-24 animate-pulse rounded bg-ink-100" /> : format(shown)}
      </p>
      <div className="mt-2 flex items-end justify-between gap-2">
        {prev !== undefined && !loading ? <Change now={value} prev={prev} label={prevLabel} /> : <span />}
        {spark && spark.some((v) => v > 0) && (
          <div className="h-9 w-24 shrink-0" aria-hidden>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={spark.map((v, i) => ({ i, v }))} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id={`spark-${label.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={C.series} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={C.series} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area type="monotone" dataKey="v" stroke={C.series} strokeWidth={2} fill={`url(#spark-${label.replace(/\W/g, '')})`} animationDuration={1100} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
  const cls = 'block rounded-xl border border-ink-200 bg-white p-4 transition-shadow';
  return to ? <Link to={to} className={`${cls} hover:shadow-card`}>{body}</Link> : <div className={cls}>{body}</div>;
};

/* ------------------------------------------------------------------ */
/*  Charts                                                             */
/* ------------------------------------------------------------------ */

const TrendTooltip = ({ active, payload, metric, valueLabel }: any) => {
  if (!active || !payload?.length) return null;
  const d: DayPoint = payload[0].payload;
  const now = metric === 'revenue' ? d.revenue : d.orders;
  const prev = metric === 'revenue' ? d.prevRevenue : d.prevOrders;
  const fmt = (v: number) => (metric === 'revenue' ? formatINR(v) : `${v} order${v !== 1 ? 's' : ''}`);
  return (
    <div className="min-w-[180px] rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-xs shadow-raise">
      <p className="mb-1.5 font-bold text-ink-900">{new Date(`${d.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}</p>
      <p className="flex items-center gap-2 text-ink-600"><span className="h-2 w-2 rounded-full" style={{ background: C.series }} /> {valueLabel} <b className="ml-auto pl-3 tabular-nums text-ink-900">{fmt(now)}</b></p>
      <p className="mt-1 flex items-center gap-2 text-ink-500"><span className="h-0.5 w-2.5" style={{ background: C.prev }} /> Previous period <span className="ml-auto pl-3 tabular-nums">{fmt(prev)}</span></p>
      {metric === 'revenue' && d.orders > 0 && <p className="mt-1.5 border-t border-ink-100 pt-1.5 text-ink-500">{d.orders} order{d.orders !== 1 ? 's' : ''} · avg {formatINR(d.revenue / d.orders)}</p>}
    </div>
  );
};

/** Revenue (or orders) per day, with the previous period as a dashed reference line. One axis. */
const TrendChart: React.FC<{ data: DayPoint[]; range: number; title: string; valueLabel: string; className?: string }> = ({ data, range, title, valueLabel, className }) => {
  const [metric, setMetric] = useState<'revenue' | 'orders'>('revenue');
  const key = metric === 'revenue' ? 'revenue' : 'orders';
  const prevKey = metric === 'revenue' ? 'prevRevenue' : 'prevOrders';
  const total = data.reduce((a, d) => a + d[key], 0);
  const prevTotal = data.reduce((a, d) => a + d[prevKey], 0);
  const tickEvery = range <= 7 ? 0 : range <= 30 ? 4 : 13;

  return (
    <Panel
      className={className}
      title={title}
      description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1"><b className="text-base font-extrabold text-ink-900">{metric === 'revenue' ? formatINR(total) : `${total} orders`}</b><Change now={total} prev={prevTotal} label={`previous ${range} days`} /></span>}
      actions={<Segmented value={metric} onChange={(v) => setMetric(v as 'revenue' | 'orders')} items={[{ value: 'revenue', label: valueLabel }, { value: 'orders', label: 'Orders' }]} />}
    >
      <div className="mb-2 flex items-center gap-4 text-xs text-ink-500">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: C.series }} /> Last {range} days</span>
        <span className="flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: C.prev }} /> Previous {range} days</span>
      </div>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={C.series} stopOpacity={0.26} />
                <stop offset="100%" stopColor={C.series} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={C.grid} />
            <XAxis dataKey="date" tickFormatter={(v) => dayLabel(v)} interval={tickEvery} tickLine={false} axisLine={{ stroke: C.grid }} tick={{ fontSize: 12, fill: C.axis }} minTickGap={8} />
            <YAxis tickLine={false} axisLine={false} width={metric === 'revenue' ? 58 : 36} allowDecimals={false} tick={{ fontSize: 12, fill: C.axis }}
              tickFormatter={(v) => (metric === 'revenue' ? compactINR(v) : String(v))} />
            <Tooltip content={<TrendTooltip metric={metric} valueLabel={valueLabel} />} cursor={{ stroke: C.axis, strokeWidth: 1, strokeDasharray: '4 4' }} />
            <Line type="monotone" dataKey={prevKey} stroke={C.prev} strokeWidth={2} strokeDasharray="5 5" dot={false} activeDot={false} animationDuration={1200} />
            <Area type="monotone" dataKey={key} stroke={C.series} strokeWidth={2.5} fill="url(#trendFill)" dot={range <= 7 ? { r: 4, fill: '#fff', stroke: C.series, strokeWidth: 2 } : false}
              activeDot={{ r: 6, fill: C.series, stroke: '#fff', strokeWidth: 2 }} animationDuration={1300} animationEasing="ease-out" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
};

/** Orders per hour of the day; the busiest hour is the darkest bar. */
const PeakHours: React.FC<{ hourly: { hour: number; orders: number; revenue: number }[]; range: number }> = ({ hourly, range }) => {
  const peak = hourly.reduce((m, h) => (h.orders > m.orders ? h : m), hourly[0] || { hour: 0, orders: 0, revenue: 0 });
  const any = hourly.some((h) => h.orders > 0);
  return (
    <Panel title={<span className="flex items-center gap-2"><Flame className="h-4 w-4 text-ink-500" /> Peak hours</span>} description={any ? <>Busiest: <b className="text-ink-900">{hourRange(peak.hour)}</b> · last {range} days</> : `Orders by hour · last ${range} days`}>
      {!any ? <p className="py-12 text-center text-sm text-ink-500">No orders in this period</p> : (
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hourly} margin={{ top: 8, right: 4, left: -18, bottom: 0 }} barCategoryGap={2}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="hour" tickFormatter={hourLabel} interval={2} tickLine={false} axisLine={{ stroke: C.grid }} tick={{ fontSize: 11, fill: C.axis }} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: C.axis }} />
              <Tooltip
                cursor={{ fill: '#F7F7F9' }}
                content={({ active, payload }: any) => active && payload?.length ? (
                  <div className="rounded-xl border border-ink-200 bg-white px-3 py-2 text-xs shadow-raise">
                    <p className="font-bold text-ink-900">{hourRange(payload[0].payload.hour)}</p>
                    <p className="text-ink-600">{payload[0].payload.orders} orders · {formatINR(payload[0].payload.revenue)}</p>
                  </div>
                ) : null}
              />
              <Bar dataKey="orders" radius={[4, 4, 0, 0]} maxBarSize={22} animationDuration={1100}>
                {hourly.map((h) => <Cell key={h.hour} fill={h.hour === peak.hour ? C.series : C.seriesSoft} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
};

/** Online vs cash: one 100% bar with a 2 px gap, direct labels and a legend. */
const PaymentSplit: React.FC<{ payments: { method: string; orders: number; revenue: number }[] }> = ({ payments }) => {
  const [grow, setGrow] = useState(false);
  useEffect(() => { const t = requestAnimationFrame(() => setGrow(true)); return () => cancelAnimationFrame(t); }, []);
  const total = payments.reduce((a, p) => a + p.orders, 0);
  const colors = [C.series, C.second];
  return (
    <Panel title={<span className="flex items-center gap-2"><Wallet className="h-4 w-4 text-ink-500" /> Payment mix</span>} description="Share of orders in this period">
      {!total ? <p className="py-12 text-center text-sm text-ink-500">No orders in this period</p> : (
        <>
          <div className="flex h-4 w-full gap-0.5 overflow-hidden rounded-full bg-ink-100">
            {payments.map((p, i) => p.orders > 0 && (
              <div key={p.method} className="h-full transition-[width] duration-1000 ease-out first:rounded-l-full last:rounded-r-full" style={{ width: grow ? `${(p.orders / total) * 100}%` : '0%', background: colors[i] }} title={`${p.method}: ${p.orders}`} />
            ))}
          </div>
          <ul className="mt-5 space-y-4">
            {payments.map((p, i) => (
              <li key={p.method} className="flex items-center gap-3">
                <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: colors[i] }} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink-900">{p.method}</span>
                  <span className="block text-xs text-ink-500">{p.orders} orders · {formatINR(p.revenue)}</span>
                </span>
                <span className="text-lg font-extrabold tabular-nums text-ink-900">{Math.round((p.orders / total) * 100)}%</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
};

const RecentOrders: React.FC<{ orders: RecentOrder[]; showKitchen?: boolean; className?: string }> = ({ orders, showKitchen, className }) => (
  <Panel className={className} title="Recent orders" flush actions={<Link to="/admin/orders" className="flex items-center gap-1 text-[13px] font-bold text-brand-600 hover:text-brand-700">View all <ArrowRight className="h-3.5 w-3.5" /></Link>}>
    {!orders.length ? (
      <EmptyState icon={ShoppingBag} title="No orders yet" description="New orders will show up here." />
    ) : (
      <div className="overflow-x-auto">
        <table className="table-flat min-w-[560px]">
          <thead><tr><th>Order</th><th>Items</th>{showKitchen && <th>Kitchen</th>}<th>Status</th><th className="!text-right">Total</th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o._id} className="hover:bg-ink-50">
                <td>
                  <p className="font-semibold text-ink-900">{o.userName || o.userEmail}</p>
                  <p className="text-xs text-ink-500">{shortId(o._id)} · {timeAgo(o.orderDate)}</p>
                </td>
                <td className="max-w-[220px] truncate text-ink-600">{o.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}</td>
                {showKitchen && <td className="whitespace-nowrap text-ink-600">{o.kitchenName || <span className="font-semibold text-amber-700">Unassigned</span>}</td>}
                <td><OrderStatusBadge status={o.status} /></td>
                <td className="text-right font-bold tabular-nums text-ink-900">{formatINR(o.total)}<p className="text-[11px] font-normal text-ink-500">{o.paymentMethod === 'COD' ? 'Cash' : 'Online'}</p></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </Panel>
);

const BestSellers: React.FC<{ items: DashboardData['topItems']; range: number }> = ({ items, range }) => {
  const [grow, setGrow] = useState(false);
  useEffect(() => { const t = requestAnimationFrame(() => setGrow(true)); return () => cancelAnimationFrame(t); }, [items]);
  return (
    <Panel title="Best sellers" description={`By quantity · last ${range} days`}>
      {!items.length ? (
        <p className="py-6 text-center text-sm text-ink-500">No sales in this period</p>
      ) : (
        <ol className="space-y-4">
          {items.map((t, i) => (
            <li key={t.name}>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${i === 0 ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-600'}`}>{i + 1}</span>
                  <span className="truncate font-semibold text-ink-800">{t.name}</span>
                </span>
                <span className="shrink-0 tabular-nums text-ink-500"><b className="text-ink-900">{t.quantity}</b> sold · {formatINR(t.revenue)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-ink-100">
                <div className="h-full rounded-full transition-[width] duration-1000 ease-out" style={{ width: grow ? `${(t.quantity / (items[0].quantity || 1)) * 100}%` : '0%', background: i === 0 ? C.series : '#3FAE57', transitionDelay: `${i * 90}ms` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
};

const PIPELINE = [
  { key: 'Placed', label: 'New' },
  { key: 'Confirmed', label: 'Accepted' },
  { key: 'Preparing', label: 'Preparing' },
  { key: 'Out for Delivery', label: 'Out for delivery' },
];

/* ------------------------------------------------------------------ */

const AdminDashboard: React.FC = () => {
  const { user, isKitchen } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState(readRange);
  const { kitchen, update: updateKitchen, updating } = useMyKitchen(isKitchen);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await apiJson<DashboardData>(`${API_ENDPOINTS.ADMIN_DASHBOARD}?range=${range}`));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not load dashboard');
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => { load(); }, [load]);
  // Live numbers: refresh every minute while the tab is visible
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60 * 1000);
    return () => clearInterval(t);
  }, [load]);

  const changeRange = (v: string) => { setRange(v); try { localStorage.setItem(RANGE_KEY, v); } catch { /* ignore */ } };

  const s = data?.stats || {};
  const sc = data?.statusCounts || {};
  const r = Number(data?.range || range);
  const first = user?.name?.split(' ')[0] || 'there';
  const greeting = (() => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; })();
  const busy = loading && !data;
  const daily = useMemo(() => data?.daily || [], [data]);
  const spark = (k: 'revenue' | 'orders') => daily.map((d) => d[k]);
  const headerActions = (
    <>
      <Segmented value={range} onChange={changeRange} items={RANGES} />
      <Button variant="secondary" icon={RefreshCw} onClick={load} loading={loading}>Refresh</Button>
    </>
  );

  /* ---------------- Kitchen partner ---------------- */
  if (isKitchen) {
    const accepting = kitchen ? kitchen.isAccepting : data?.kitchen?.isAccepting !== false;
    const periodEarnings = daily.reduce((a, d) => a + d.revenue, 0);
    const prevEarnings = daily.reduce((a, d) => a + d.prevRevenue, 0);
    return (
      <>
        <PageHeader
          title={`${greeting}, ${first}`}
          description={<>Today at <b className="text-ink-800">{data?.kitchen?.name || user?.kitchen?.name || 'your kitchen'}</b></>}
          actions={<>{headerActions}<Link to="/admin/orders" className="btn btn-primary h-10 px-4 text-sm">Order board <ArrowRight className="h-4 w-4" /></Link></>}
        />

        {data?.kitchen && !data.kitchen.isActive && (
          <Notice tone="danger" icon={AlertTriangle} className="mb-5">Your kitchen has been turned off by the store owner, so no new orders will reach you. Please contact the owner.</Notice>
        )}
        {data?.kitchen?.isActive && !accepting && (
          <Notice tone="warn" icon={PauseCircle} className="mb-5" action={<Toggle checked={false} disabled={updating} onChange={(v) => updateKitchen({ isAccepting: v })} label="Accept orders" />}>
            <b>You are paused.</b> New orders go to other kitchens until you switch “Accepting orders” back on.
          </Notice>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          <KpiCard label="New orders" icon={ShoppingBag} value={s.newOrders ?? 0} format={(n) => String(Math.round(n))} prevLabel="" to="/admin/orders" loading={busy} />
          <KpiCard label="In progress" icon={ChefHat} value={s.activeOrders ?? 0} format={(n) => String(Math.round(n))} prevLabel="" loading={busy} delay={60} />
          <KpiCard label={`Earnings · ${r} days`} icon={Wallet} value={periodEarnings} format={formatINR} prev={prevEarnings} prevLabel={`prev ${r}d`} spark={spark('revenue')} loading={busy} delay={120} />
          <KpiCard label="Balance due to you" icon={Receipt} value={Math.max(0, s.balanceDue || 0)} format={formatINR} prevLabel="" to="/admin/my-kitchen" loading={busy} delay={180} />
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-3">
          <TrendChart className="xl:col-span-2" data={daily} range={r} title="Your earnings" valueLabel="Earnings" />
          <Panel title="Payout summary" description={data?.kitchen?.commissionPercent ? `After ${data.kitchen.commissionPercent}% platform commission on food value` : 'Food value of delivered orders'}>
            <dl className="divide-y divide-ink-100 text-sm">
              <div className="flex justify-between py-2.5"><dt className="text-ink-500">Today</dt><dd className="font-bold tabular-nums text-ink-900">{formatINR(s.todayEarnings)}</dd></div>
              <div className="flex justify-between py-2.5"><dt className="text-ink-500">Last 7 days</dt><dd className="font-bold tabular-nums text-ink-900">{formatINR(s.weekEarnings)}</dd></div>
              <div className="flex justify-between py-2.5"><dt className="text-ink-500">All time</dt><dd className="font-bold tabular-nums text-ink-900">{formatINR(s.totalEarnings)}</dd></div>
              <div className="flex justify-between py-2.5"><dt className="text-ink-500">Orders delivered</dt><dd className="font-bold tabular-nums text-ink-900">{s.deliveredOrders ?? 0}</dd></div>
              <div className="flex justify-between py-2.5"><dt className="text-ink-500">Paid to you</dt><dd className="font-bold tabular-nums text-ink-900">{formatINR(s.paidOut)}</dd></div>
              <div className="flex justify-between py-2.5"><dt className="font-semibold text-ink-800">Balance due to you</dt><dd className={`font-extrabold tabular-nums ${(s.balanceDue || 0) > 0 ? 'text-amber-700' : 'text-brand-700'}`}>{formatINR(Math.max(0, s.balanceDue || 0))}</dd></div>
            </dl>
            <Link to="/admin/my-kitchen" className="mt-2 inline-flex items-center gap-1 text-[13px] font-bold text-brand-600 hover:text-brand-700">Payout history <ArrowRight className="h-3.5 w-3.5" /></Link>
          </Panel>
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-3">
          {data?.hourly && <PeakHours hourly={data.hourly} range={r} />}
          <BestSellers items={data?.topItems || []} range={r} />
          <RecentOrders className="xl:col-span-1" orders={(data?.recentOrders || []).slice(0, 5)} />
        </div>
      </>
    );
  }

  /* ---------------- Owner / store manager ---------------- */
  const kitchens = data?.kitchens || [];
  const p = data?.period;
  const prevLabel = `prev ${r}d`;
  return (
    <>
      <PageHeader title={`${greeting}, ${first}`} description="Here’s how Salad Karo is doing." actions={headerActions} />

      {/* Needs attention */}
      <div className="space-y-3 empty:hidden [&:not(:empty)]:mb-5">
        {(s.unassignedOrders || 0) > 0 && (
          <Notice tone="warn" icon={AlertTriangle} action={<Link to="/admin/orders?kitchen=unassigned" className="btn btn-sm btn-dark">Assign now</Link>}>
            <b>{s.unassignedOrders} order{s.unassignedOrders > 1 ? 's are' : ' is'} not assigned to a kitchen.</b> No kitchen near the customer was open — send it to one manually.
          </Notice>
        )}
        {data && s.kitchens === 0 && (
          <Notice icon={ChefHat} action={<Link to="/admin/kitchens" className="btn btn-sm btn-primary">Add kitchen</Link>}>
            <b>Add your first partner kitchen.</b> New orders are routed automatically to the nearest open kitchen.
          </Notice>
        )}
        {data && s.kitchens > 0 && s.kitchensOpen === 0 && (
          <Notice tone="danger" icon={PauseCircle}><b>All kitchens are paused or off.</b> New orders will wait in “Unassigned”.</Notice>
        )}
      </div>

      {/* Headline KPIs for the chosen period */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <KpiCard label={`Revenue · ${r} days`} icon={TrendingUp} value={p?.revenue || 0} format={formatINR} prev={p?.prev.revenue} prevLabel={prevLabel} spark={spark('revenue')} loading={busy} />
        <KpiCard label={`Orders · ${r} days`} icon={ShoppingBag} value={p?.orders || 0} format={(n) => Math.round(n).toLocaleString('en-IN')} prev={p?.prev.orders} prevLabel={prevLabel} spark={spark('orders')} to="/admin/orders?view=list" loading={busy} delay={60} />
        <KpiCard label="Avg. order value" icon={Receipt} value={p?.aov || 0} format={formatINR} prev={p?.prev.aov} prevLabel={prevLabel} loading={busy} delay={120} />
        <KpiCard label="New customers" icon={Users} value={p?.newCustomers || 0} format={(n) => Math.round(n).toLocaleString('en-IN')} prev={p?.prev.newCustomers} prevLabel={prevLabel} to="/admin/users" loading={busy} delay={180} />
      </div>

      {/* Right-now strip */}
      <StatGroup cols={4} className="mt-4">
        <StatCard label="Today's orders" value={s.todayOrders ?? 0} hint={`${formatINR(s.todayRevenue)} today`} loading={busy} />
        <StatCard label="Live orders" value={s.activeOrders ?? 0} hint="New → out for delivery" emphasis={(s.activeOrders || 0) > 0 ? 'brand' : 'default'} to="/admin/orders" loading={busy} />
        <StatCard label="Kitchens open" value={`${s.kitchensOpen ?? 0}/${s.kitchens ?? 0}`} hint="Accepting orders now" to="/admin/kitchens" loading={busy} />
        <StatCard label="Customer rating" value={s.ratingsCount ? <span className="inline-flex items-center gap-1">{(s.avgRating || 0).toFixed(1)} <Star className="h-5 w-5 fill-[#F5A623] text-[#F5A623]" /></span> : '—'} hint={s.ratingsCount ? `${s.ratingsCount} rated order${s.ratingsCount > 1 ? 's' : ''}` : 'No ratings yet'} loading={busy} />
      </StatGroup>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <TrendChart className="xl:col-span-2" data={daily} range={r} title="Sales trend" valueLabel="Revenue" />

        <Panel title="Live orders" description="Right now, by stage" flush>
          <ul className="divide-y divide-ink-100">
            {PIPELINE.map((st) => {
              const n = (sc[st.key] || 0) + (st.key === 'Confirmed' ? sc['Processing'] || 0 : 0);
              return (
                <li key={st.key}>
                  <Link to={`/admin/orders?status=${encodeURIComponent(st.key)}`} className="flex items-center justify-between px-5 py-3.5 hover:bg-ink-50">
                    <OrderStatusBadge status={st.key} />
                    <span className="text-lg font-extrabold tabular-nums text-ink-900">{n}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="grid grid-cols-2 divide-x divide-ink-100 border-t border-ink-200 text-center">
            <div className="py-3"><p className="text-lg font-extrabold text-ink-900">{s.deliveredOrders || 0}</p><p className="text-xs text-ink-500">Delivered</p></div>
            <div className="py-3"><p className="text-lg font-extrabold text-ink-900">{s.cancelledOrders || 0}</p><p className="text-xs text-ink-500">Cancelled</p></div>
          </div>
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        {data?.hourly && <PeakHours hourly={data.hourly} range={r} />}
        {data?.payments && <PaymentSplit payments={data.payments} />}
        <BestSellers items={data?.topItems || []} range={r} />
      </div>

      {kitchens.length > 0 && (
        <Panel className="mt-6" title="Kitchens" description="Live load and today’s sales per partner kitchen" flush actions={<Link to="/admin/kitchens" className="flex items-center gap-1 text-[13px] font-bold text-brand-600 hover:text-brand-700">Manage <ArrowRight className="h-3.5 w-3.5" /></Link>}>
          <div className="overflow-x-auto">
            <table className="table-flat min-w-[720px]">
              <thead><tr><th>Kitchen</th><th>Status</th><th className="!text-right">Live orders</th><th className="!text-right">Today</th><th className="!text-right">Today’s sales</th><th className="!text-right">Partner earnings</th><th className="!text-right">To pay</th></tr></thead>
              <tbody>
                {kitchens.map((k) => (
                  <tr key={k._id} className="hover:bg-ink-50">
                    <td className="font-semibold text-ink-900">{k.name}</td>
                    <td>{!k.isActive ? <Badge color="slate">Off</Badge> : k.isAccepting ? <Badge color="green">Open</Badge> : <Badge color="amber">Paused</Badge>}</td>
                    <td className="text-right tabular-nums">{k.activeOrders}</td>
                    <td className="text-right tabular-nums">{k.todayOrders}</td>
                    <td className="text-right tabular-nums">{formatINR(k.todayRevenue)}</td>
                    <td className="text-right font-semibold tabular-nums text-ink-900">{formatINR(k.earnings)}</td>
                    <td className={`text-right font-semibold tabular-nums ${(k.balanceDue ?? 0) > 0 ? 'text-amber-700' : 'text-ink-500'}`}>{formatINR(Math.max(0, k.balanceDue ?? 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <div className="mt-6">
        <RecentOrders orders={data?.recentOrders || []} showKitchen={kitchens.length > 0} />
      </div>
    </>
  );
};

export default AdminDashboard;
