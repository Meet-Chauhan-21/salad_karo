import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { ChefHat, Plus, Pencil, Trash2, UserPlus, MapPin, ExternalLink, LocateFixed, Power, Map as MapIcon, Phone, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { useAdminData, Kitchen } from '@/contexts/AdminDataContext';
import { useAuth } from '@/contexts/AuthContext';
import {
  PageHeader, StatGroup, StatCard, Badge, EmptyState, LoadingBlock, Button, Field, Modal, Notice, ToggleRow,
  Pagination, usePagination, inputCls, formatINR, timeAgo,
} from '@/components/admin/AdminUI';
import { useConfirm } from '@/components/admin/Confirm';
import { ActionMenu } from '@/components/admin/Dropdown';
import { MemberModal } from '@/pages/admin/AdminTeam';
import { PayoutsDrawer } from '@/components/admin/KitchenPayouts';
import { getPreciseLocation, GeoError, GEO_ERROR_TEXT, googleMapsLink } from '@/lib/geo';
import { lazyWithRetry as lazy } from '@/lib/lazyWithRetry';

const LocationPicker = lazy(() => import('@/components/location/LocationPicker'));

const statusBadge = (k: Kitchen) => (!k.isActive ? <Badge color="slate">Off</Badge> : k.isAccepting ? <Badge color="green">Open</Badge> : <Badge color="amber">Paused</Badge>);

/** Owner / managers: partner kitchens, their logins and performance. */
const AdminKitchens: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const confirm = useConfirm();
  const { kitchens, kitchensLoading, fetchKitchens, saveKitchen, deleteKitchen } = useAdminData();
  const [editing, setEditing] = useState<{ kitchen?: Kitchen } | null>(null);
  const [loginFor, setLoginFor] = useState<Kitchen | null>(null);
  const [payoutsFor, setPayoutsFor] = useState<Kitchen | null>(null);

  useEffect(() => { fetchKitchens(true).catch((e) => toast.error(e?.message || 'Could not load kitchens')); }, [fetchKitchens]);

  const pager = usePagination(kitchens, { pageSize: 10 });
  const totals = useMemo(() => ({
    open: kitchens.filter((k) => k.isActive && k.isAccepting).length,
    live: kitchens.reduce((s, k) => s + k.stats.activeOrders, 0),
    today: kitchens.reduce((s, k) => s + k.stats.todayOrders, 0),
    earnings: kitchens.reduce((s, k) => s + k.stats.earnings, 0),
    due: kitchens.reduce((s, k) => s + Math.max(0, k.stats.balanceDue ?? k.stats.earnings), 0),
  }), [kitchens]);

  const toggleActive = async (k: Kitchen) => {
    if (k.isActive && !(await confirm({
      title: `Turn off ${k.name}?`,
      description: 'It stops receiving new orders and its partners can’t switch it back on. Orders already with this kitchen are not affected.',
      confirmLabel: 'Turn off',
      tone: 'danger',
    }))) return;
    try {
      await saveKitchen({ isActive: !k.isActive }, k._id);
      toast.success(k.isActive ? `${k.name} turned off` : `${k.name} turned on`);
    } catch (e: any) { toast.error(e?.message || 'Could not update kitchen'); }
  };

  const remove = async (k: Kitchen) => {
    if (!(await confirm({ title: `Delete ${k.name}?`, description: 'This can’t be undone. Any logins linked to it will be unlinked.', confirmLabel: 'Delete kitchen', tone: 'danger' }))) return;
    try {
      await deleteKitchen(k._id);
      toast.success('Kitchen deleted');
    } catch (e: any) { toast.error(e?.message || 'Could not delete kitchen'); }
  };

  return (
    <>
      <PageHeader
        title="Kitchens"
        description="Partner kitchens that cook and deliver your orders. Each new order goes to the nearest open kitchen that covers the customer’s address."
        actions={isSuperAdmin ? <Button icon={Plus} onClick={() => setEditing({})}>Add kitchen</Button> : undefined}
      />

      <StatGroup cols={4} className="mb-6">
        <StatCard label="Open now" value={`${totals.open}/${kitchens.length}`} hint="Active and accepting orders" loading={kitchensLoading && !kitchens.length} />
        <StatCard label="Live orders" value={totals.live} hint="Being handled right now" loading={kitchensLoading && !kitchens.length} />
        <StatCard label="Orders today" value={totals.today} loading={kitchensLoading && !kitchens.length} />
        <StatCard label="To pay kitchens" value={formatINR(totals.due)} hint={`${formatINR(totals.earnings)} earned in total`} emphasis={totals.due > 0 ? 'warn' : 'default'} loading={kitchensLoading && !kitchens.length} />
      </StatGroup>

      {kitchensLoading && !kitchens.length ? (
        <LoadingBlock label="Loading kitchens…" />
      ) : !kitchens.length ? (
        <div className="rounded-xl border border-dashed border-ink-300 bg-white">
          <EmptyState
            icon={ChefHat}
            title="No kitchens yet"
            description="Add the first family kitchen, then create their login from Team & access (or right here). Orders will start routing to them automatically."
            action={isSuperAdmin ? <Button icon={Plus} onClick={() => setEditing({})}>Add kitchen</Button> : undefined}
          />
        </div>
      ) : (
        <div className="rounded-xl border border-ink-200 bg-white">
          <div className="overflow-x-auto">
            <table className="table-flat min-w-[980px]">
              <thead>
                <tr>
                  <th>Kitchen</th><th>Status</th><th>Logins</th><th className="!text-right">Live</th><th className="!text-right">Today</th>
                  <th className="!text-right">Delivered</th><th className="!text-right">Earnings</th><th className="!text-right">Balance due</th><th className="!text-right">Radius</th>{isSuperAdmin && <th />}
                </tr>
              </thead>
              <tbody>
                {pager.pageItems.map((k) => (
                  <tr key={k._id} className={`hover:bg-ink-50 ${!k.isActive ? 'opacity-60' : ''}`}>
                    <td>
                      <p className="font-bold text-ink-900">{k.name} {k.code && <span className="ml-1 font-mono text-xs font-semibold text-ink-400">{k.code}</span>}</p>
                      {(k.ownerName || k.area || k.city) && <p className="max-w-[260px] truncate text-xs text-ink-500">{[k.ownerName, k.area || k.city].filter(Boolean).join(' · ')}</p>}
                      {k.phone && <a href={`tel:+91${k.phone}`} className="text-xs font-semibold text-brand-700 hover:underline"><Phone className="mr-1 inline h-3 w-3" />{k.phone}</a>}
                    </td>
                    <td>{statusBadge(k)}{k.lat == null && <p className="mt-1 text-[11px] font-semibold text-amber-700">No map pin</p>}</td>
                    <td>
                      {k.members.length ? (
                        <ul className="space-y-0.5">
                          {k.members.map((m) => (
                            <li key={m._id} className="text-[13px] text-ink-700">{m.name}{m.isBlocked ? <span className="ml-1 text-xs text-red-600">(blocked)</span> : <span className="ml-1 text-xs text-ink-400">· {m.lastLoginAt ? timeAgo(m.lastLoginAt) : 'never logged in'}</span>}</li>
                          ))}
                        </ul>
                      ) : isSuperAdmin ? (
                        <button onClick={() => setLoginFor(k)} className="text-[13px] font-bold text-brand-600 hover:underline">+ Create login</button>
                      ) : <span className="text-ink-400">None</span>}
                    </td>
                    <td className="text-right font-semibold tabular-nums text-ink-900">{k.stats.activeOrders}</td>
                    <td className="text-right tabular-nums">{k.stats.todayOrders}<p className="text-xs text-ink-400">{formatINR(k.stats.todayRevenue)}</p></td>
                    <td className="text-right tabular-nums">{k.stats.deliveredOrders}</td>
                    <td className="text-right font-semibold tabular-nums text-ink-900">{formatINR(k.stats.earnings)}<p className="text-xs font-normal text-ink-400">{k.commissionPercent}% commission</p></td>
                    <td className="text-right">
                      <button onClick={() => setPayoutsFor(k)} className="group inline-flex flex-col items-end" title="Payouts">
                        <span className={`font-bold tabular-nums ${(k.stats.balanceDue ?? 0) > 0 ? 'text-amber-700' : 'text-ink-900'}`}>{formatINR(Math.max(0, k.stats.balanceDue ?? k.stats.earnings))}</span>
                        <span className="text-xs font-semibold text-brand-700 group-hover:underline">Payouts</span>
                      </button>
                    </td>
                    <td className="text-right tabular-nums">{k.serviceRadiusKm ? `${k.serviceRadiusKm} km` : 'Any'}</td>
                    {isSuperAdmin && (
                      <td className="text-right">
                        <ActionMenu
                          ariaLabel={`Actions for ${k.name}`}
                          items={[
                            { label: 'Edit kitchen', icon: Pencil, onClick: () => setEditing({ kitchen: k }) },
                            { label: 'Add login', icon: UserPlus, onClick: () => setLoginFor(k) },
                            { label: 'Payouts', icon: Wallet, onClick: () => setPayoutsFor(k) },
                            { label: k.isActive ? 'Turn off' : 'Turn on', icon: Power, onClick: () => toggleActive(k) },
                            { label: 'Delete', icon: Trash2, danger: true, hidden: k.stats.totalOrders > 0, onClick: () => remove(k) },
                          ]}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination label="kitchens" page={pager.page} pages={pager.pages} total={pager.total} pageSize={pager.pageSize} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize} />
        </div>
      )}

      <Notice className="mt-6" icon={MapIcon}>
        <b>How routing works:</b> when a customer orders, Salad Karo picks the nearest kitchen that is <b>on</b>, <b>accepting orders</b> and within its delivery radius (busiest kitchens are skipped on ties).
        If none fits, the order waits in <b>Unassigned</b> on the Orders page for you to send manually. A kitchen can also tap “Can’t take” to pass an order on.
      </Notice>

      {editing && <KitchenModal kitchen={editing.kitchen} onClose={() => setEditing(null)} onSave={async (body) => { await saveKitchen(body, editing.kitchen?._id); toast.success(editing.kitchen ? 'Kitchen updated' : 'Kitchen added'); setEditing(null); }} />}
      {payoutsFor && (
        <PayoutsDrawer kitchenId={payoutsFor._id} kitchenName={payoutsFor.name} canEdit={isSuperAdmin} onClose={() => setPayoutsFor(null)} onChanged={() => fetchKitchens(true)} />
      )}
      {loginFor && (
        <MemberModal mode="create" kitchens={kitchens} presetKitchenId={loginFor._id} onClose={() => setLoginFor(null)} onSaved={() => { setLoginFor(null); fetchKitchens(true); }} />
      )}
    </>
  );
};

/* ------------------------------------------------------------------ */

type KitchenForm = Pick<Kitchen, 'name' | 'code' | 'ownerName' | 'phone' | 'address' | 'area' | 'city' | 'lat' | 'lng' | 'serviceRadiusKm' | 'commissionPercent' | 'isActive' | 'isAccepting' | 'notes'>;

const KitchenModal: React.FC<{ kitchen?: Kitchen; onClose: () => void; onSave: (body: KitchenForm) => Promise<void> }> = ({ kitchen, onClose, onSave }) => {
  const [f, setF] = useState<KitchenForm>(() => ({
    name: kitchen?.name || '', code: kitchen?.code || '', ownerName: kitchen?.ownerName || '', phone: kitchen?.phone || '',
    address: kitchen?.address || '', area: kitchen?.area || '', city: kitchen?.city || '',
    lat: kitchen?.lat ?? null, lng: kitchen?.lng ?? null,
    serviceRadiusKm: kitchen?.serviceRadiusKm ?? 5, commissionPercent: kitchen?.commissionPercent ?? 20,
    isActive: kitchen?.isActive ?? true, isAccepting: kitchen?.isAccepting ?? true, notes: kitchen?.notes || '',
  }));
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof KitchenForm>(k: K, v: KitchenForm[K]) => setF((p) => ({ ...p, [k]: v }));

  const useMyLocation = async () => {
    setLocating(true);
    try {
      const p = await getPreciseLocation({ desiredAccuracy: 30 });
      setF((prev) => ({ ...prev, lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) }));
      toast.success(`Location set (±${Math.round(p.accuracy || 0)} m)`);
    } catch (e) {
      toast.error(e instanceof GeoError ? GEO_ERROR_TEXT[e.code].title : 'Could not get location');
    } finally {
      setLocating(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSave(f);
    } catch (err: any) {
      setError(err?.message || 'Could not save kitchen');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        as="form"
        onSubmit={submit}
        size="lg"
        title={kitchen ? `Edit ${kitchen.name}` : 'Add kitchen'}
        description="The map pin and delivery radius decide which orders this kitchen receives."
        onClose={onClose}
        footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={saving}>{kitchen ? 'Save changes' : 'Add kitchen'}</Button></>}
      >
        <div className="grid gap-4 sm:grid-cols-6">
          <Field label="Kitchen name" className="sm:col-span-4"><input className={inputCls} value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Patel Rasoi" required minLength={2} maxLength={80} /></Field>
          <Field label="Short code" hint="Shown on orders" className="sm:col-span-2"><input className={`${inputCls} uppercase`} value={f.code} onChange={(e) => set('code', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))} placeholder="PTL" /></Field>
          <Field label="Run by" className="sm:col-span-3"><input className={inputCls} value={f.ownerName} onChange={(e) => set('ownerName', e.target.value)} placeholder="Family / owner name" maxLength={80} /></Field>
          <Field label="Kitchen phone" className="sm:col-span-3"><input className={inputCls} inputMode="numeric" value={f.phone} onChange={(e) => set('phone', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10-digit number" /></Field>
          <Field label="Address" className="sm:col-span-6"><input className={inputCls} value={f.address} onChange={(e) => set('address', e.target.value)} placeholder="House / society, street" maxLength={300} /></Field>
          <Field label="Area" className="sm:col-span-3"><input className={inputCls} value={f.area} onChange={(e) => set('area', e.target.value)} maxLength={120} /></Field>
          <Field label="City" className="sm:col-span-3"><input className={inputCls} value={f.city} onChange={(e) => set('city', e.target.value)} maxLength={80} /></Field>
        </div>

        <div className="mt-5 border-t border-ink-200 pt-5">
          <p className="text-[13px] font-semibold text-ink-700">Map location</p>
          <p className="text-xs text-ink-500">Needed for nearest-kitchen routing. Without a pin the kitchen still gets orders, but distance isn’t considered.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" icon={MapPin} onClick={() => setPickerOpen(true)}>Pick on map</Button>
            <Button variant="secondary" size="sm" icon={LocateFixed} loading={locating} onClick={useMyLocation}>I’m at the kitchen</Button>
            {f.lat != null && f.lng != null ? (
              <a href={googleMapsLink(f.lat, f.lng)} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-ghost text-brand-700">
                {f.lat.toFixed(5)}, {f.lng.toFixed(5)} <ExternalLink className="h-3 w-3" />
              </a>
            ) : <span className="text-xs font-semibold text-amber-700">No pin yet</span>}
          </div>
        </div>

        <div className="mt-5 grid gap-4 border-t border-ink-200 pt-5 sm:grid-cols-2">
          <Field label="Delivery radius (km)" hint="0 = take orders from any distance">
            <input type="number" min={0} max={100} step="0.5" className={inputCls} value={f.serviceRadiusKm} onChange={(e) => set('serviceRadiusKm', Number(e.target.value))} />
          </Field>
          <Field label="Platform commission (%)" hint="Kitchen earns the rest of the food value">
            <input type="number" min={0} max={100} step="0.5" className={inputCls} value={f.commissionPercent} onChange={(e) => set('commissionPercent', Number(e.target.value))} />
          </Field>
          <Field label="Internal notes" className="sm:col-span-2"><textarea className={`${inputCls} h-20 py-2`} value={f.notes} onChange={(e) => set('notes', e.target.value)} maxLength={500} placeholder="Payout UPI, timings, specialities… (only visible to you)" /></Field>
        </div>

        <div className="mt-3 divide-y divide-ink-100 border-t border-ink-200">
          <ToggleRow label="Kitchen is on" description="Turn off to stop all orders to this kitchen (partners can’t override)." checked={f.isActive} onChange={(v) => set('isActive', v)} />
          <ToggleRow label="Accepting orders" description="The partner controls this from their phone; you can change it too." checked={f.isAccepting} onChange={(v) => set('isAccepting', v)} />
        </div>
        {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      </Modal>

      {pickerOpen && (
        <Suspense fallback={null}>
          <LocationPicker
            initial={f.lat != null && f.lng != null ? { lat: f.lat, lng: f.lng, formattedAddress: f.address || `${f.lat}, ${f.lng}` } : null}
            requireDetails={false}
            autoDetect={f.lat == null}
            onClose={() => setPickerOpen(false)}
            onConfirm={(loc) => {
              setF((prev) => ({
                ...prev,
                lat: loc.lat != null ? Number(loc.lat.toFixed(6)) : prev.lat,
                lng: loc.lng != null ? Number(loc.lng.toFixed(6)) : prev.lng,
                address: prev.address || loc.formattedAddress || '',
                area: prev.area || loc.area || '',
                city: prev.city || loc.city || '',
              }));
              setPickerOpen(false);
            }}
          />
        </Suspense>
      )}
    </>
  );
};

export default AdminKitchens;
