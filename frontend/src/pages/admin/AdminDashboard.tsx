import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  RefreshCw, ArrowRight, AlertTriangle, ChefHat, ShoppingBag, PauseCircle, TrendingUp, TrendingDown, Minus, Star, Wallet, Receipt, Flame,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  PageHeader, Panel, OrderStatusBadge, EmptyState, Button, Segmented, Notice, Toggle,
  formatINR, timeAgo, shortId,
} from '@/components/admin/AdminUI';
import { Select } from '@/components/admin/Dropdown';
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

const RANGES = [{ value: '1', label: 'Today' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }];
/** Kitchen partners see earnings trends, which need more than one day. */
const KITCHEN_RANGES = RANGES.filter((r) => r.value !== '1');
const RANGE_KEY = 'sk_dash_range';
const readRange = () => { try { return localStorage.getItem(RANGE_KEY) || '1'; } catch { return '1'; } };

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
  { key: 'Ready', label: 'Ready' },
  { key: 'Out for Delivery', label: 'Out for delivery' },
];

/* ------------------------------------------------------------------ */
/*  Owner dashboard: white cards on the grey canvas                    */
/* ------------------------------------------------------------------ */

const CARD = 'min-w-0 rounded-[20px] bg-white';

/** Stage colours match the order status badges (blue → amber → violet). */
const STAGE_COLOR: Record<string, string> = {
  Placed: '#2563EB', Confirmed: '#93B4F5', Preparing: '#D97706', Ready: '#FBBF24', 'Out for Delivery': '#7C3AED',
};
const PAY_COLORS = [C.series, '#868995'];

const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).filter(Boolean).join('').slice(0, 2).toUpperCase() || '?';

/** Short change vs the previous period under a mini stat: "↑ 18%", "↓ 3%" or "+2". */
const Delta: React.FC<{ now: number; prev?: number; diff?: boolean }> = ({ now, prev, diff }) => {
  if (prev === undefined || (!now && !prev)) return null;
  const tone = (d: number) => (d > 0 ? 'text-brand-700' : d < 0 ? 'text-red-700' : 'text-ink-500');
  if (diff) {
    const d = now - prev;
    return <span className={`text-xs font-bold ${tone(d)}`}>{d > 0 ? '+' : ''}{d}</span>;
  }
  if (!prev) return <span className="text-xs font-bold text-brand-700">New</span>;
  const pct = Math.round(((now - prev) / prev) * 100);
  return <span className={`text-xs font-bold ${tone(pct)}`}>{pct > 0 ? '↑ ' : pct < 0 ? '↓ ' : ''}{Math.abs(pct)}%</span>;
};

const MiniStat: React.FC<{ label: string; value: React.ReactNode; foot?: React.ReactNode; loading?: boolean }> = ({ label, value, foot, loading }) => (
  <div className="min-w-0 sm:border-l sm:border-ink-100 sm:px-4 sm:first:border-l-0 sm:first:pl-0">
    <p className="truncate text-xs font-semibold text-ink-500">{label}</p>
    <p className="mt-1 text-xl font-extrabold tabular-nums text-ink-900">
      {loading ? <span className="inline-block h-6 w-14 animate-pulse rounded bg-ink-100" /> : value}
    </p>
    <div className="mt-0.5 h-4 leading-4">{!loading && foot}</div>
  </div>
);

const CardTitle: React.FC<{ title: string; right?: React.ReactNode; sub?: React.ReactNode }> = ({ title, right, sub }) => (
  <div>
    <div className="flex items-baseline gap-2">
      <h2 className="min-w-0 flex-1 truncate text-[15px] font-extrabold text-ink-900">{title}</h2>
      {right}
    </div>
    {sub && <p className="mt-0.5 text-[13px] text-ink-500">{sub}</p>}
  </div>
);

const HourTooltip = ({ active, payload }: any) => (active && payload?.length ? (
  <div className="rounded-xl border border-ink-200 bg-white px-3 py-2 text-xs shadow-raise">
    <p className="font-bold text-ink-900">{hourRange(payload[0].payload.hour)}</p>
    <p className="text-ink-600">{payload[0].payload.orders} orders · {formatINR(payload[0].payload.revenue)}</p>
  </div>
) : null);

/** Today, hour by hour: the busiest hour is darkest, the current hour is light green, later hours are empty stubs. */
const HourlyBars: React.FC<{ hourly: { hour: number; orders: number; revenue: number }[] }> = ({ hourly }) => {
  const nowH = new Date().getHours();
  const busy = hourly.filter((h) => h.orders > 0);
  const from = Math.min(9, ...busy.map((h) => h.hour));
  const to = Math.max(21, nowH, ...busy.map((h) => h.hour));
  const rows = hourly.filter((h) => h.hour >= from && h.hour <= to);
  const peak = busy.reduce<(typeof busy)[number] | undefined>((m, h) => (!m || h.orders > m.orders ? h : m), undefined);
  const fill = (h: { hour: number; orders: number }) => (
    h.hour === nowH ? '#B1E0BB' : !h.orders ? '#E9E9EB' : peak && h.hour === peak.hour ? '#085A16' : C.series
  );
  return (
    <>
      <CardTitle
        title="Orders by hour"
        right={<span className="shrink-0 text-[13px] text-ink-500">{peak ? <>Busiest: <b className="text-ink-900">{hourRange(peak.hour)}</b></> : 'No orders yet today'}</span>}
      />
      <div className="mt-4 h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 20, right: 0, left: 0, bottom: 0 }} barCategoryGap="16%">
            <XAxis dataKey="hour" tickFormatter={hourLabel} interval={rows.length > 12 ? 1 : 0} tickLine={false} axisLine={{ stroke: C.grid }} tick={{ fontSize: 11, fill: C.axis }} />
            <YAxis hide allowDecimals={false} />
            <Tooltip cursor={{ fill: '#F7F7F9' }} content={<HourTooltip />} />
            <Bar dataKey="orders" radius={[6, 6, 0, 0]} minPointSize={3} animationDuration={900}>
              {rows.map((h) => <Cell key={h.hour} fill={fill(h)} stroke={h.hour === nowH ? C.series : undefined} strokeWidth={h.hour === nowH ? 1.5 : 0} />)}
              <LabelList
                dataKey="orders"
                content={(p: any) => {
                  const h = rows[p.index];
                  if (!h || !h.orders || !(h.hour === peak?.hour || h.hour === nowH)) return null;
                  return <text x={p.x + p.width / 2} y={p.y - 6} textAnchor="middle" fontSize={12} fontWeight={800} fill="#0A3D17">{h.hour === nowH ? `Now · ${h.orders}` : h.orders}</text>;
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
};

/** 7 / 30 / 90 days: revenue per day, best day darkest; the tooltip shows the previous period too. */
const DailyBars: React.FC<{ daily: DayPoint[]; range: number }> = ({ daily, range }) => {
  const best = daily.reduce<DayPoint | undefined>((m, d) => (!m || d.revenue > m.revenue ? d : m), undefined);
  const tickEvery = range <= 7 ? 0 : range <= 30 ? 4 : 13;
  return (
    <>
      <CardTitle
        title="Sales by day"
        right={best?.revenue ? <span className="shrink-0 text-[13px] text-ink-500">Best: <b className="text-ink-900">{dayLabel(best.date, true)}</b></span> : undefined}
      />
      <div className="mt-4 h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={daily} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barCategoryGap="18%">
            <CartesianGrid vertical={false} stroke={C.grid} />
            <XAxis dataKey="date" tickFormatter={(v) => dayLabel(v)} interval={tickEvery} tickLine={false} axisLine={{ stroke: C.grid }} tick={{ fontSize: 11, fill: C.axis }} minTickGap={6} />
            <YAxis tickLine={false} axisLine={false} width={52} allowDecimals={false} tick={{ fontSize: 11, fill: C.axis }} tickFormatter={(v) => compactINR(v)} />
            <Tooltip cursor={{ fill: '#F7F7F9' }} content={<TrendTooltip metric="revenue" valueLabel="Revenue" />} />
            <Bar dataKey="revenue" radius={[5, 5, 0, 0]} maxBarSize={36} animationDuration={900}>
              {daily.map((d) => <Cell key={d.date} fill={best && d.date === best.date && d.revenue > 0 ? '#085A16' : C.series} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
};

/** Big revenue number with the four supporting numbers, and the period's bar chart beside it. */
const HeroCard: React.FC<{ data: DashboardData | null; range: number; loading: boolean }> = ({ data, range, loading }) => {
  const p = data?.period;
  const s = data?.stats || {};
  const revenue = useCountUp(loading ? 0 : p?.revenue || 0);
  return (
    <section className={`${CARD} flex flex-wrap gap-x-8 gap-y-6 p-5 sm:p-6`}>
      <div className="flex min-w-0 flex-[1_1_320px] flex-col">
        <p className="text-sm font-semibold text-ink-500">{range === 1 ? 'Today’s revenue' : `Revenue · last ${range} days`}</p>
        <p className="mt-2 text-[40px] font-extrabold leading-none tracking-tight tabular-nums text-ink-900 sm:text-[46px]">
          {loading ? <span className="inline-block h-10 w-44 animate-pulse rounded-lg bg-ink-100" /> : formatINR(revenue)}
        </p>
        <div className="mt-3 min-h-[22px]">{p && <Change now={p.revenue} prev={p.prev.revenue} label={range === 1 ? 'yesterday' : `previous ${range} days`} />}</div>
        <div className="mt-auto grid grid-cols-2 gap-y-4 pt-6 sm:grid-cols-4">
          <MiniStat label="Orders" value={(p?.orders || 0).toLocaleString('en-IN')} foot={p && <Delta now={p.orders} prev={p.prev.orders} />} loading={loading} />
          <MiniStat label="Avg. order" value={formatINR(p?.aov || 0)} foot={p && <Delta now={p.aov} prev={p.prev.aov} />} loading={loading} />
          <MiniStat label="New customers" value={(p?.newCustomers || 0).toLocaleString('en-IN')} foot={p && <Delta diff now={p.newCustomers || 0} prev={p.prev.newCustomers || 0} />} loading={loading} />
          <MiniStat
            label="Rating"
            value={s.ratingsCount ? <span className="inline-flex items-center gap-1">{(s.avgRating || 0).toFixed(1)} <Star className="h-4 w-4 fill-[#F5A623] text-[#F5A623]" /></span> : '—'}
            foot={<span className="text-xs text-ink-500">{s.ratingsCount ? `${s.ratingsCount} rated` : 'No ratings yet'}</span>}
            loading={loading}
          />
        </div>
      </div>
      <div className="min-w-0 flex-[1.4_1_420px]">
        {range === 1 ? <HourlyBars hourly={data?.hourly || []} /> : <DailyBars daily={data?.daily || []} range={range} />}
      </div>
    </section>
  );
};

const LiveOrdersCard: React.FC<{ statusCounts: Record<string, number>; total: number; className?: string }> = ({ statusCounts, total, className = '' }) => {
  const stages = PIPELINE.map((st) => ({ ...st, n: (statusCounts[st.key] || 0) + (st.key === 'Confirmed' ? statusCounts.Processing || 0 : 0) }));
  return (
    <section className={`${CARD} flex flex-col p-5 ${className}`}>
      <CardTitle title="Live orders" right={<span className="text-2xl font-extrabold leading-none tabular-nums text-ink-900">{total}</span>} />
      <div className="mt-4 flex h-2.5 gap-[3px] overflow-hidden rounded-full bg-ink-100" aria-hidden>
        {stages.filter((st) => st.n > 0).map((st) => (
          <span key={st.key} className="h-full first:rounded-l-full last:rounded-r-full" style={{ flex: st.n, background: STAGE_COLOR[st.key] }} />
        ))}
      </div>
      <ul className="mt-2 divide-y divide-ink-100">
        {stages.map((st) => (
          <li key={st.key}>
            <Link to={`/admin/orders?status=${encodeURIComponent(st.key)}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-ink-50">
              <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: STAGE_COLOR[st.key] }} />
              <span className="flex-1 text-sm font-semibold text-ink-800">{st.label}</span>
              <span className="text-[15px] font-extrabold tabular-nums text-ink-900">{st.n}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-3">
        <Link to="/admin/orders" className="flex items-center justify-center gap-1.5 rounded-xl bg-brand-50 py-2.5 text-sm font-bold text-brand-700 hover:bg-brand-100">
          Open orders board <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
};

const KitchensCard: React.FC<{ kitchens: KitchenRow[]; open: number; className?: string }> = ({ kitchens, open, className = '' }) => {
  const isOpen = (k: KitchenRow) => (k.isActive && k.isAccepting ? 1 : 0);
  const rows = [...kitchens].sort((a, b) => isOpen(b) - isOpen(a) || b.activeOrders - a.activeOrders || b.todayOrders - a.todayOrders).slice(0, 5);
  return (
    <section className={`${CARD} flex flex-col p-5 ${className}`}>
      <CardTitle title="Kitchens" right={kitchens.length > 0 && <span className="shrink-0 text-[13px] text-ink-500">{open} of {kitchens.length} open</span>} />
      {kitchens.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
          <ChefHat className="h-8 w-8 text-ink-300" />
          <p className="mt-2 text-sm font-semibold text-ink-800">No partner kitchens yet</p>
          <Link to="/admin/kitchens" className="btn btn-sm btn-primary mt-3">Add kitchen</Link>
        </div>
      ) : (
        <ul className="mt-2 divide-y divide-ink-100">
          {rows.map((k) => {
            const st = !k.isActive ? { t: 'Off', c: 'text-red-700' } : k.isAccepting ? { t: 'Open', c: 'text-brand-700' } : { t: 'Paused', c: 'text-amber-700' };
            return (
              <li key={k._id}>
                <Link to="/admin/kitchens" className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-ink-50">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-100 text-xs font-extrabold text-ink-700">{initials(k.name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-ink-900">{k.name}</span>
                    <span className="block truncate text-xs text-ink-500">{k.activeOrders} live · {k.todayOrders} today · {formatINR(k.todayRevenue)}</span>
                  </span>
                  <span className={`shrink-0 text-xs font-bold ${st.c}`}>{st.t}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {kitchens.length > 5 && (
        <div className="mt-auto pt-3">
          <Link to="/admin/kitchens" className="text-[13px] font-bold text-brand-600 hover:text-brand-700">View all {kitchens.length} kitchens</Link>
        </div>
      )}
    </section>
  );
};

const PaymentsCard: React.FC<{ payments: { method: string; orders: number; revenue: number }[]; range: number; due: number; showDue: boolean; className?: string }> = ({ payments, range, due, showDue, className = '' }) => {
  const total = payments.reduce((a, p) => a + p.orders, 0);
  return (
    <section className={`${CARD} flex flex-col p-5 ${className}`}>
      <CardTitle title={range === 1 ? 'Payments today' : `Payments · last ${range} days`} />
      {!total ? (
        <p className="py-6 text-sm text-ink-500">No orders in this period</p>
      ) : (
        <>
          <div className="mt-4 flex h-2.5 gap-[3px] overflow-hidden rounded-full bg-ink-100" aria-hidden>
            {payments.map((p, i) => p.orders > 0 && (
              <span key={p.method} className="h-full first:rounded-l-full last:rounded-r-full" style={{ flex: p.orders, background: PAY_COLORS[i] }} />
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {payments.map((p, i) => (
              <div key={p.method} className="min-w-0">
                <p className="flex items-center gap-1.5 text-[13px] text-ink-600">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: PAY_COLORS[i] }} />
                  <span className="truncate">{p.method === 'Cash on delivery' ? 'Cash' : p.method} · {Math.round((p.orders / total) * 100)}%</span>
                </p>
                <p className="mt-1 text-lg font-extrabold tabular-nums text-ink-900">{formatINR(p.revenue)}</p>
                <p className="text-xs text-ink-500">{p.orders} order{p.orders !== 1 ? 's' : ''}</p>
              </div>
            ))}
          </div>
        </>
      )}
      {showDue && (
        <div className="mt-auto pt-4">
          <div className="flex items-center gap-3 rounded-2xl bg-ink-50 p-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-ink-500">Due to kitchens</p>
              <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink-900">{formatINR(due)}</p>
            </div>
            <Link to="/admin/kitchens" className="btn btn-sm btn-primary shrink-0">Record payout</Link>
          </div>
        </div>
      )}
    </section>
  );
};

const RecentOrdersList: React.FC<{ orders: RecentOrder[]; showKitchen: boolean; className?: string }> = ({ orders, showKitchen, className = '' }) => (
  <section className={`${CARD} p-5 pb-2 ${className}`}>
    <CardTitle title="Recent orders" right={<Link to="/admin/orders" className="shrink-0 text-[13px] font-bold text-brand-600 hover:text-brand-700">See all</Link>} />
    {!orders.length ? (
      <EmptyState icon={ShoppingBag} title="No orders yet" description="New orders will show up here." />
    ) : (
      <ul className="mt-1 divide-y divide-ink-100">
        {orders.map((o) => (
          <li key={o._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
            <div className="min-w-0 flex-[1_1_220px]">
              <p className="truncate text-sm font-bold text-ink-900">{o.userName || o.userEmail} <span className="font-medium text-ink-500">· {shortId(o._id)}</span></p>
              <p className="mt-0.5 truncate text-[13px] text-ink-500">
                {o.items.map((i) => (i.quantity > 1 ? `${i.quantity}× ${i.name}` : i.name)).join(', ')}
                {showKitchen && <> · {o.kitchenName || <b className="font-semibold text-amber-700">Unassigned</b>}</>}
              </p>
            </div>
            <OrderStatusBadge status={o.status} />
            <div className="w-28 text-right">
              <p className="text-sm font-extrabold tabular-nums text-ink-900">{formatINR(o.total)}</p>
              <p className="text-xs text-ink-500">{timeAgo(o.orderDate)} · {o.paymentMethod === 'COD' ? 'Cash' : 'Online'}</p>
            </div>
          </li>
        ))}
      </ul>
    )}
  </section>
);

const BestSellersList: React.FC<{ items: DashboardData['topItems']; range: number; className?: string }> = ({ items, range, className = '' }) => (
  <section className={`${CARD} p-5 ${className}`}>
    <CardTitle title="Best sellers" sub={`${range === 1 ? 'Today' : `Last ${range} days`} · by quantity`} />
    {!items.length ? (
      <p className="py-6 text-center text-sm text-ink-500">No sales in this period</p>
    ) : (
      <ol className="mt-2 divide-y divide-ink-100">
        {items.map((t, i) => (
          <li key={t.name} className="flex items-center gap-3 py-3">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[13px] font-extrabold ${i === 0 ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-700'}`}>{i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-ink-900">{t.name}</span>
              <span className="block text-xs text-ink-500">{t.quantity} sold</span>
            </span>
            <span className="shrink-0 text-sm font-extrabold tabular-nums text-ink-900">{formatINR(t.revenue)}</span>
          </li>
        ))}
      </ol>
    )}
  </section>
);

/* ------------------------------------------------------------------ */

const AdminDashboard: React.FC = () => {
  const { user, isKitchen } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState(readRange);
  const { kitchen, update: updateKitchen, updating } = useMyKitchen(isKitchen);
  // "Today" is an owner view; kitchen partners fall back to 7 days
  const apiRange = isKitchen && range === '1' ? '7' : range;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await apiJson<DashboardData>(`${API_ENDPOINTS.ADMIN_DASHBOARD}?range=${apiRange}`));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not load dashboard');
    } finally {
      setLoading(false);
    }
  }, [apiRange]);

  useEffect(() => { load(); }, [load]);
  // Live numbers: refresh every minute while the tab is visible
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60 * 1000);
    return () => clearInterval(t);
  }, [load]);

  const changeRange = (v: string) => { setRange(v); try { localStorage.setItem(RANGE_KEY, v); } catch { /* ignore */ } };

  const s = data?.stats || {};
  const sc = data?.statusCounts || {};
  const r = Number(data?.range || apiRange);
  const first = user?.name?.split(' ')[0] || 'there';
  const greeting = (() => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; })();
  const busy = loading && !data;
  const daily = useMemo(() => data?.daily || [], [data]);
  const spark = (k: 'revenue' | 'orders') => daily.map((d) => d[k]);
  const headerActions = (
    <>
      <Segmented value={apiRange} onChange={changeRange} items={KITCHEN_RANGES} />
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
  const due = kitchens.reduce((a, k) => a + Math.max(0, k.balanceDue ?? 0), 0);
  const todayLabel = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${greeting}, ${first} · ${todayLabel}`}
        actions={(
          <>
            <div className="w-36"><Select ariaLabel="Date range" value={range} onChange={changeRange} options={RANGES} /></div>
            <Button variant="secondary" icon={RefreshCw} onClick={load} loading={loading}>Refresh</Button>
          </>
        )}
      />

      {/* Needs attention */}
      <div className="space-y-3 empty:hidden [&:not(:empty)]:mb-4">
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

      <HeroCard data={data} range={r} loading={busy} />

      <div className="mt-4 flex flex-wrap gap-4">
        <LiveOrdersCard className="flex-[1_1_300px]" statusCounts={sc} total={s.activeOrders || 0} />
        <KitchensCard className="flex-[1_1_300px]" kitchens={kitchens} open={s.kitchensOpen || 0} />
        <PaymentsCard className="flex-[1_1_300px]" payments={data?.payments || []} range={r} due={due} showDue={kitchens.length > 0} />
      </div>

      <div className="mt-4 flex flex-wrap gap-4">
        <RecentOrdersList className="flex-[2_1_520px]" orders={(data?.recentOrders || []).slice(0, 6)} showKitchen={kitchens.length > 0} />
        <BestSellersList className="flex-[1_1_300px]" items={data?.topItems || []} range={r} />
      </div>
    </>
  );
};

export default AdminDashboard;
