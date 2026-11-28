import React, { Suspense, lazy, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bike, Plus, Phone, Wallet, Power, MapPin, Copy, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import {
  PageHeader, Panel, StatGroup, StatCard, Badge, Button, EmptyState, LoadingBlock, Modal, Field, inputCls, Notice,
  formatINR, timeAgo, Segmented,
} from '@/components/admin/AdminUI';
import { Select } from '@/components/admin/Dropdown';
import { useConfirm } from '@/components/admin/Confirm';
import { PayoutsDrawer } from '@/components/admin/KitchenPayouts';
import type { MapMarker } from '@/components/location/LiveMap';

const LiveMap = lazy(() => import('@/components/location/LiveMap'));

export interface Rider {
  _id: string;
  name: string;
  phone: string;
  email: string;
  isBlocked: boolean;
  vehicleType: string;
  vehicleNumber: string;
  isOnline: boolean;
  lat: number | null;
  lng: number | null;
  locationAt: string | null;
  locationFresh: boolean;
  lastLoginAt: string | null;
  stats: { active: number; delivered: number; todayDelivered: number; earnings: number; paidOut: number; balanceDue: number };
}

const VEHICLES = [
  { value: 'bike', label: '🏍️ Bike' },
  { value: 'scooter', label: '🛵 Scooter' },
  { value: 'ev', label: '⚡ Electric' },
  { value: 'cycle', label: '🚲 Cycle' },
  { value: 'other', label: 'Other' },
];
const vehicleLabel = (v: string) => VEHICLES.find((x) => x.value === v)?.label || v;

export const useRiders = (enabled = true) => useQuery({
  queryKey: ['riders'],
  queryFn: async () => (await apiJson<{ riders: Rider[] }>(API_ENDPOINTS.RIDERS)).riders,
  refetchInterval: 20000,
  enabled,
});

const AddRiderModal: React.FC<{ onClose: () => void; onCreated: () => void }> = ({ onClose, onCreated }) => {
  const [f, setF] = useState({ name: '', phone: '', vehicleType: 'bike', vehicleNumber: '', email: '', password: '' });
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ name: string; phone: string; email: string; password: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.name.trim().length < 2) return toast.error('Enter the name');
    if (!/^[6-9]\d{9}$/.test(f.phone)) return toast.error('Enter a valid 10-digit mobile number');
    setSaving(true);
    try {
      await apiJson(API_ENDPOINTS.CREATE_ADMIN, {
        method: 'POST',
        body: { role: 'delivery', name: f.name.trim(), phone: f.phone, vehicleType: f.vehicleType, vehicleNumber: f.vehicleNumber, ...(f.email.trim() ? { email: f.email.trim(), password: f.password } : {}) },
      });
      setCreated({ name: f.name.trim(), phone: f.phone, email: f.email.trim(), password: f.password });
      onCreated();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not add delivery partner');
    } finally {
      setSaving(false);
    }
  };

  if (created) {
    const text = `Salad Karo delivery partner login\nOpen: ${window.location.origin}/login\nMobile: ${created.phone} (log in with the OTP you receive)${created.email ? `\nOr email: ${created.email}\nPassword: ${created.password}` : ''}`;
    return (
      <Modal title="Delivery partner added 🎉" onClose={onClose} footer={<>
        <Button variant="secondary" onClick={onClose}>Done</Button>
        <Button icon={Copy} onClick={() => { navigator.clipboard?.writeText(text); toast.success('Copied — share it on WhatsApp'); }}>Copy login details</Button>
      </>}>
        <p className="text-sm text-ink-600"><b>{created.name}</b> can now open <b>{window.location.host}/login</b>, enter <b>{created.phone}</b> and log in with the OTP. They'll land straight on their delivery screen.</p>
        <pre className="mt-4 whitespace-pre-wrap rounded-xl bg-ink-50 p-3 text-xs text-ink-700">{text}</pre>
      </Modal>
    );
  }

  return (
    <Modal title="Add delivery partner" description="They log in with this mobile number (OTP) — no password needed." onClose={onClose} as="form" onSubmit={submit}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={saving} icon={Plus}>Add partner</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" className="sm:col-span-2"><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus maxLength={80} /></Field>
        <Field label="Mobile number" hint="Used for OTP login and customer calls">
          <div className="flex h-10 items-center rounded-lg border border-ink-300 bg-white focus-within:border-brand-600 focus-within:ring-1 focus-within:ring-brand-600">
            <span className="border-r border-ink-200 px-2.5 text-sm text-ink-500">+91</span>
            <input className="h-full w-full bg-transparent px-2.5 text-sm outline-none" inputMode="numeric" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} />
          </div>
        </Field>
        <Field label="Vehicle"><Select ariaLabel="Vehicle" value={f.vehicleType} onChange={(v) => setF({ ...f, vehicleType: v })} options={VEHICLES} /></Field>
        <Field label="Vehicle number" hint="Optional"><input className={inputCls} value={f.vehicleNumber} onChange={(e) => setF({ ...f, vehicleNumber: e.target.value.toUpperCase() })} maxLength={20} placeholder="GJ01AB1234" /></Field>
        <Field label="Email (optional)" hint="Only if they also want a password login"><input type="email" className={inputCls} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="off" /></Field>
        {f.email.trim() && <Field label="Password" hint="8+ characters, letters and numbers"><input className={inputCls} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" /></Field>}
      </div>
    </Modal>
  );
};

/** Owner / managers: delivery partners, who is online, live map, money owed. */
const AdminRiders: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const confirm = useConfirm();
  const { data: riders = [], isLoading, refetch } = useRiders();
  const [adding, setAdding] = useState(false);
  const [payoutFor, setPayoutFor] = useState<Rider | null>(null);
  const [filter, setFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [q, setQ] = useState('');

  const shown = useMemo(() => riders.filter((r) =>
    (filter === 'all' || (filter === 'online' ? r.isOnline : !r.isOnline)) &&
    (!q || [r.name, r.phone, r.vehicleNumber].some((v) => (v || '').toLowerCase().includes(q.toLowerCase())))
  ), [riders, filter, q]);

  const online = riders.filter((r) => r.isOnline);
  const busy = riders.filter((r) => r.stats.active > 0);
  const totalDue = riders.reduce((s, r) => s + Math.max(0, r.stats.balanceDue), 0);
  const markers: MapMarker[] = online.filter((r) => r.lat != null && r.lng != null).map((r) => ({
    id: r._id, lat: r.lat!, lng: r.lng!, kind: 'rider', label: `${r.name}${r.stats.active ? ` · ${r.stats.active} order${r.stats.active > 1 ? 's' : ''}` : ' · free'}`, muted: !r.locationFresh,
  }));

  const setOnline = async (r: Rider, isOnline: boolean) => {
    if (!isOnline && !(await confirm({ title: `Switch ${r.name} offline?`, description: 'They stop getting new delivery requests until they go online again.', confirmLabel: 'Switch offline' }))) return;
    try {
      const res = await apiJson<{ message: string }>(API_ENDPOINTS.RIDER_ONLINE(r._id), { method: 'PATCH', body: { isOnline } });
      toast.success(res.message);
      refetch();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not update');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Delivery partners"
        description="Riders accept orders from nearby kitchens, share live location and confirm delivery with the customer's code."
        actions={isSuperAdmin ? <Button icon={Plus} onClick={() => setAdding(true)}>Add delivery partner</Button> : undefined}
      />

      <StatGroup cols={4}>
        <StatCard label="Partners" value={riders.length} />
        <StatCard label="Online now" value={online.length} />
        <StatCard label="On a delivery" value={busy.length} />
        <StatCard label="Balance due" value={formatINR(totalDue)} />
      </StatGroup>

      {riders.length > 0 && (
        <Panel title="Live map" description={markers.length ? 'Online riders (faded = no GPS update in the last 3 minutes)' : 'Online riders appear here once they share their location'} flush>
          <Suspense fallback={<div className="h-[320px] animate-pulse bg-ink-100" />}>
            <LiveMap markers={markers} route={false} className="h-[320px] rounded-b-xl" />
          </Suspense>
        </Panel>
      )}

      <Panel
        title="All partners"
        flush
        actions={<Segmented value={filter} onChange={(v) => setFilter(v as typeof filter)} items={[{ value: 'all', label: 'All' }, { value: 'online', label: 'Online' }, { value: 'offline', label: 'Offline' }]} />}
      >
        {isLoading ? <LoadingBlock /> : riders.length === 0 ? (
          <EmptyState icon={Bike} title="No delivery partners yet" description="Add riders with their mobile number. Until then, kitchens deliver orders themselves." action={isSuperAdmin ? <Button icon={Plus} onClick={() => setAdding(true)}>Add delivery partner</Button> : undefined} />
        ) : (
          <>
            <div className="border-b border-ink-100 px-5 py-3">
              <label className="flex h-10 items-center gap-2 rounded-lg border border-ink-200 px-3 focus-within:border-brand-600">
                <Search className="h-4 w-4 text-ink-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, vehicle" className="w-full bg-transparent text-sm outline-none" />
              </label>
            </div>
            {shown.length === 0 ? <EmptyState icon={Users} title="No partners match" /> : (
              <ul className="divide-y divide-ink-100">
                {shown.map((r) => (
                  <li key={r._id} className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink-100 text-xl">
                        {r.vehicleType === 'cycle' ? '🚲' : r.vehicleType === 'scooter' ? '🛵' : '🏍️'}
                        <span className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white ${r.isOnline ? 'bg-brand-500' : 'bg-ink-300'}`} />
                      </span>
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 truncate font-bold text-ink-900">
                          {r.name}
                          {r.isBlocked ? <Badge color="red">Blocked</Badge> : r.isOnline ? <Badge color="green">Online</Badge> : <Badge>Offline</Badge>}
                          {r.stats.active > 0 && <Badge color="amber">{r.stats.active} active</Badge>}
                        </p>
                        <p className="truncate text-xs text-ink-500">
                          +91 {r.phone} · {vehicleLabel(r.vehicleType)}{r.vehicleNumber ? ` ${r.vehicleNumber}` : ''}
                          {r.locationAt ? ` · GPS ${timeAgo(r.locationAt)}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-4 text-sm lg:w-[320px]">
                      <div><p className="text-xs text-ink-500">Today</p><p className="font-bold tabular-nums text-ink-900">{r.stats.todayDelivered}</p></div>
                      <div><p className="text-xs text-ink-500">Delivered</p><p className="font-bold tabular-nums text-ink-900">{r.stats.delivered}</p></div>
                      <div><p className="text-xs text-ink-500">Due</p><p className={`font-bold tabular-nums ${r.stats.balanceDue > 0 ? 'text-amber-700' : 'text-ink-900'}`}>{formatINR(r.stats.balanceDue)}</p></div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {r.phone && <a href={`tel:${r.phone}`} className="btn btn-sm btn-secondary" aria-label={`Call ${r.name}`}><Phone className="h-4 w-4" /></a>}
                      {r.lat != null && <a href={`https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}`} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-secondary" aria-label="Open location"><MapPin className="h-4 w-4" /></a>}
                      <Button size="sm" variant="secondary" icon={Wallet} onClick={() => setPayoutFor(r)}>Payouts</Button>
                      {r.isOnline && <Button size="sm" variant="ghost" icon={Power} onClick={() => setOnline(r, false)}>Offline</Button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Panel>

      <Notice icon={Bike}>
        Riders earn the base pay + per-km pay set in <b>Store Settings → Delivery partners</b>. Edit or block a rider from <b>Team &amp; access</b>.
      </Notice>

      {adding && <AddRiderModal onClose={() => setAdding(false)} onCreated={() => refetch()} />}
      {payoutFor && <PayoutsDrawer kind="rider" kitchenId={payoutFor._id} kitchenName={payoutFor.name} canEdit={isSuperAdmin} onClose={() => setPayoutFor(null)} onChanged={() => refetch()} />}
    </div>
  );
};

export default AdminRiders;
