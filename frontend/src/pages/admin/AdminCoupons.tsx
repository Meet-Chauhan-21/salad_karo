import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, TicketPercent, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import {
  PageHeader, StatGroup, StatCard, Badge, Button, Field, Modal, Tabs, Toggle, ToggleRow, LoadingBlock, EmptyState, Notice,
  inputCls, formatINR,
} from '@/components/admin/AdminUI';
import { Select } from '@/components/admin/Dropdown';
import { ActionMenu } from '@/components/admin/Dropdown';
import { useConfirm } from '@/components/admin/Confirm';
import { endOptions, resolveEnd, liveState, formatEnd } from '@/components/admin/schedule';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';

type CouponType = 'percent' | 'flat' | 'free_delivery';

interface AdminCoupon {
  _id: string;
  code: string;
  title: string;
  description: string;
  displayTitle: string;
  displayDescription: string;
  type: CouponType;
  value: number;
  maxDiscount: number;
  minOrder: number;
  firstOrderOnly: boolean;
  usageLimit: number;
  perUserLimit: number;
  startsAt: string | null;
  endsAt: string | null;
  isPublic: boolean;
  isActive: boolean;
  uses: number;
  totalDiscount: number;
  sales: number;
}

const TYPE_LABEL: Record<CouponType, string> = { percent: '% off', flat: '₹ off', free_delivery: 'Free delivery' };

const stateBadge = (c: AdminCoupon) => {
  const st = liveState(c);
  if (st === 'live' && c.usageLimit && c.uses >= c.usageLimit) return <Badge color="slate">Used up</Badge>;
  if (st === 'live') return <Badge color="green">Live</Badge>;
  if (st === 'scheduled') return <Badge color="blue">Scheduled</Badge>;
  if (st === 'expired') return <Badge color="slate">Expired</Badge>;
  return <Badge color="slate">Off</Badge>;
};

/** Admin → Offers & coupons (Zomato / Swiggy style discount codes). */
const AdminCoupons: React.FC = () => {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [coupons, setCoupons] = useState<AdminCoupon[] | null>(null);
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState<{ coupon?: AdminCoupon } | null>(null);

  const load = useCallback(async () => {
    try {
      setCoupons((await apiJson<{ coupons: AdminCoupon[] }>(API_ENDPOINTS.ADMIN_COUPONS)).coupons);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not load coupons');
      setCoupons([]);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const refreshStore = () => queryClient.invalidateQueries({ queryKey: ['coupons-public'] });

  const list = useMemo(() => coupons || [], [coupons]);
  const live = list.filter((c) => liveState(c) === 'live');
  const shown = useMemo(() => list.filter((c) => (filter === 'live' ? liveState(c) === 'live' : filter === 'off' ? liveState(c) !== 'live' : true)), [list, filter]);
  const totals = useMemo(() => ({
    uses: list.reduce((s, c) => s + c.uses, 0),
    discount: list.reduce((s, c) => s + c.totalDiscount, 0),
    sales: list.reduce((s, c) => s + c.sales, 0),
  }), [list]);

  const toggle = async (c: AdminCoupon) => {
    setCoupons((prev) => (prev || []).map((x) => (x._id === c._id ? { ...x, isActive: !c.isActive } : x)));
    try {
      await apiJson(API_ENDPOINTS.COUPON(c._id), { method: 'PUT', body: { isActive: !c.isActive } });
      toast.success(c.isActive ? `${c.code} turned off` : `${c.code} is live`);
      refreshStore();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not update coupon');
      load();
    }
  };

  const remove = async (c: AdminCoupon) => {
    if (!(await confirm({ title: `Delete ${c.code}?`, description: c.uses ? 'Past orders keep their discount. Tip: turn it off instead to keep its stats.' : undefined, confirmLabel: 'Delete coupon', tone: 'danger' }))) return;
    try {
      await apiJson(API_ENDPOINTS.COUPON(c._id), { method: 'DELETE' });
      setCoupons((prev) => (prev || []).filter((x) => x._id !== c._id));
      toast.success('Coupon deleted');
      refreshStore();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not delete coupon');
    }
  };

  return (
    <>
      <PageHeader
        title="Offers & coupons"
        description="Discount codes customers apply at checkout. Public coupons also show on the home page."
        actions={<Button icon={Plus} onClick={() => setEditing({})}>Create coupon</Button>}
      />

      <StatGroup cols={4} className="mb-6">
        <StatCard label="Live coupons" value={live.length} emphasis={live.length ? 'brand' : 'default'} loading={!coupons} />
        <StatCard label="Times used" value={totals.uses} hint="Orders with a coupon" loading={!coupons} />
        <StatCard label="Discount given" value={formatINR(totals.discount)} loading={!coupons} />
        <StatCard label="Sales with coupons" value={formatINR(totals.sales)} loading={!coupons} />
      </StatGroup>

      <Tabs
        className="mb-3"
        value={filter}
        onChange={setFilter}
        items={[{ value: 'all', label: 'All', count: list.length }, { value: 'live', label: 'Live', count: live.length }, { value: 'off', label: 'Off / expired', count: list.length - live.length }]}
      />

      <div className="rounded-xl border border-ink-200 bg-white">
        {!coupons ? <LoadingBlock label="Loading coupons…" /> : !shown.length ? (
          <EmptyState
            icon={TicketPercent}
            title={list.length ? 'Nothing here' : 'No coupons yet'}
            description={list.length ? 'Try another tab.' : 'Create a welcome offer like WELCOME50 to get first orders.'}
            action={!list.length ? <Button icon={Plus} onClick={() => setEditing({})}>Create coupon</Button> : undefined}
          />
        ) : (
          <ul className="divide-y divide-ink-100">
            {shown.map((c) => (
              <li key={c._id} className={`flex items-center gap-4 px-4 py-4 sm:px-5 ${!c.isActive ? 'bg-ink-50/60' : ''}`}>
                <button
                  onClick={() => { navigator.clipboard?.writeText(c.code).catch(() => {}); toast.success(`${c.code} copied`); }}
                  className="hidden w-32 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-dashed border-ink-400 py-2 font-mono text-sm font-bold tracking-wide text-ink-800 hover:border-brand-600 sm:flex"
                  title="Copy code"
                >
                  {c.code} <Copy className="h-3 w-3 text-ink-400" />
                </button>
                <button onClick={() => setEditing({ coupon: c })} className="min-w-0 flex-1 text-left">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-ink-900 sm:hidden">{c.code}</span>
                    <span className="font-bold text-ink-900">{c.displayTitle}</span>
                    {stateBadge(c)}
                    {!c.isPublic && <Badge color="violet">Secret code</Badge>}
                    {c.firstOrderOnly && <Badge color="amber">First order</Badge>}
                  </p>
                  <p className="mt-0.5 text-[13px] text-ink-500">{c.displayDescription}</p>
                  <p className="mt-1 text-xs text-ink-400">
                    {formatEnd(c.endsAt)} · used {c.uses}{c.usageLimit ? `/${c.usageLimit}` : ''} time{c.uses !== 1 ? 's' : ''}
                    {c.perUserLimit ? ` · ${c.perUserLimit} per customer` : ''}
                  </p>
                </button>
                <div className="hidden w-28 shrink-0 text-right md:block">
                  <p className="font-extrabold tabular-nums text-ink-900">{formatINR(c.totalDiscount)}</p>
                  <p className="text-xs text-ink-400">discount given</p>
                </div>
                <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                  <Toggle size="sm" checked={c.isActive} onChange={() => toggle(c)} label={c.isActive ? `Turn off ${c.code}` : `Turn on ${c.code}`} />
                  <ActionMenu
                    ariaLabel={`Actions for ${c.code}`}
                    items={[
                      { label: 'Edit coupon', icon: Pencil, onClick: () => setEditing({ coupon: c }) },
                      { label: 'Delete', icon: Trash2, danger: true, onClick: () => remove(c) },
                    ]}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Notice className="mt-6" icon={TicketPercent}>
        <b>How it works:</b> the discount comes off the item total; GST is charged on the discounted amount. Kitchens are paid on the full food value — the platform covers the discount.
        Usage counts only placed orders, so a cancelled order gives the use back.
      </Notice>

      {editing && (
        <CouponModal
          coupon={editing.coupon}
          onClose={() => setEditing(null)}
          onSaved={(c) => {
            setCoupons((prev) => {
              const l = prev || [];
              return l.some((x) => x._id === c._id) ? l.map((x) => (x._id === c._id ? c : x)) : [c, ...l];
            });
            setEditing(null);
            refreshStore();
          }}
        />
      )}
    </>
  );
};

/* ------------------------------------------------------------------ */

const CouponModal: React.FC<{ coupon?: AdminCoupon; onClose: () => void; onSaved: (c: AdminCoupon) => void }> = ({ coupon, onClose, onSaved }) => {
  const [f, setF] = useState(() => ({
    code: coupon?.code || '',
    type: (coupon?.type || 'percent') as CouponType,
    value: coupon?.value ?? 20,
    maxDiscount: coupon?.maxDiscount ?? 100,
    minOrder: coupon?.minOrder ?? 199,
    title: coupon?.title || '',
    description: coupon?.description || '',
    firstOrderOnly: coupon?.firstOrderOnly ?? false,
    usageLimit: coupon?.usageLimit ?? 0,
    perUserLimit: coupon?.perUserLimit ?? 1,
    isPublic: coupon?.isPublic ?? true,
    isActive: coupon?.isActive ?? true,
    endPreset: coupon?.endsAt ? 'keep' : 'none',
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const num = (k: 'value' | 'maxDiscount' | 'minOrder' | 'usageLimit' | 'perUserLimit') => (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value === '' ? 0 : Number(e.target.value));

  const preview = f.type === 'free_delivery'
    ? 'Free delivery'
    : f.type === 'flat' ? `₹${f.value || 0} OFF` : `${f.value || 0}% OFF${f.maxDiscount ? ` up to ₹${f.maxDiscount}` : ''}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (f.code.trim().length < 3) { setError('Code must be at least 3 characters'); return; }
    if (f.type === 'percent' && (f.value <= 0 || f.value > 100)) { setError('Percentage must be between 1 and 100'); return; }
    if (f.type === 'flat' && f.value <= 0) { setError('Enter the discount amount'); return; }
    if (f.type === 'flat' && f.minOrder && f.value >= f.minOrder) { setError('Flat discount should be less than the minimum order'); return; }
    setSaving(true);
    try {
      const { endPreset, ...rest } = f;
      const body = { ...rest, code: f.code.trim().toUpperCase(), endsAt: resolveEnd(endPreset, coupon?.endsAt), startsAt: coupon?.startsAt ?? null };
      const data = coupon
        ? await apiJson<{ coupon: AdminCoupon }>(API_ENDPOINTS.COUPON(coupon._id), { method: 'PUT', body })
        : await apiJson<{ coupon: AdminCoupon }>(API_ENDPOINTS.COUPONS, { method: 'POST', body });
      toast.success(coupon ? 'Coupon saved' : `${body.code} created`);
      onSaved(data.coupon);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save coupon');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      as="form"
      onSubmit={submit}
      size="lg"
      title={coupon ? `Edit ${coupon.code}` : 'Create coupon'}
      onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={saving}>{coupon ? 'Save coupon' : 'Create coupon'}</Button></>}
    >
      {/* Live preview, as customers see it */}
      <div className="mb-5 flex items-stretch overflow-hidden rounded-2xl border border-ink-200">
        <span className="flex w-12 shrink-0 items-center justify-center bg-brand-600 text-white"><TicketPercent className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1 border-l border-dashed border-ink-200 px-4 py-3">
          <p className="font-extrabold text-ink-900">{f.title || preview}</p>
          <p className="text-xs text-ink-500">{f.description || `${f.minOrder ? `On orders above ₹${f.minOrder}` : 'On any order'}${f.firstOrderOnly ? ' · first order only' : ''}`}</p>
          <span className="mt-1.5 inline-block rounded border border-dashed border-brand-600 px-1.5 py-0.5 font-mono text-xs font-bold text-brand-700">{f.code || 'CODE'}</span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Coupon code" hint="Letters and numbers, e.g. WELCOME50">
          <input className={`${inputCls} font-mono uppercase tracking-wide`} value={f.code} onChange={(e) => set('code', e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20))} required minLength={3} placeholder="WELCOME50" />
        </Field>
        <Field label="Discount type">
          <Select
            ariaLabel="Discount type"
            value={f.type}
            onChange={(v) => set('type', v as CouponType)}
            options={[
              { value: 'percent', label: 'Percentage off', hint: 'e.g. 20% up to ₹100' },
              { value: 'flat', label: 'Flat amount off', hint: 'e.g. ₹50 off' },
              { value: 'free_delivery', label: 'Free delivery', hint: 'Waives the delivery fee' },
            ]}
          />
        </Field>
        {f.type !== 'free_delivery' && (
          <Field label={f.type === 'percent' ? 'Percentage (%)' : 'Amount (₹)'}>
            <input type="number" min={1} max={f.type === 'percent' ? 100 : 100000} className={inputCls} value={f.value || ''} onChange={num('value')} required />
          </Field>
        )}
        {f.type === 'percent' && (
          <Field label="Max discount (₹)" hint="0 = no cap">
            <input type="number" min={0} className={inputCls} value={f.maxDiscount} onChange={num('maxDiscount')} />
          </Field>
        )}
        <Field label="Minimum item total (₹)" hint="0 = any order">
          <input type="number" min={0} className={inputCls} value={f.minOrder} onChange={num('minOrder')} />
        </Field>
        <Field label="Valid">
          <Select ariaLabel="Valid until" value={f.endPreset} onChange={(v) => set('endPreset', v)} options={endOptions(coupon?.endsAt)} />
        </Field>
        <Field label="Total uses allowed" hint="0 = unlimited">
          <input type="number" min={0} className={inputCls} value={f.usageLimit} onChange={num('usageLimit')} />
        </Field>
        <Field label="Uses per customer" hint="0 = unlimited">
          <input type="number" min={0} className={inputCls} value={f.perUserLimit} onChange={num('perUserLimit')} />
        </Field>
        <Field label="Headline (optional)" hint={`Default: ${preview}`}><input className={inputCls} maxLength={60} value={f.title} onChange={(e) => set('title', e.target.value)} /></Field>
        <Field label="Details (optional)"><input className={inputCls} maxLength={200} value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="On orders above ₹199" /></Field>
      </div>

      <div className="mt-4 divide-y divide-ink-100 border-t border-ink-200">
        <ToggleRow label="New customers only" description="Valid only on a customer’s first order." checked={f.firstOrderOnly} onChange={(v) => set('firstOrderOnly', v)} />
        <ToggleRow label="Show to everyone" description="List it on the home page and checkout. Off = secret code you share yourself." checked={f.isPublic} onChange={(v) => set('isPublic', v)} />
        <ToggleRow label="Active" checked={f.isActive} onChange={(v) => set('isActive', v)} />
      </div>
      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
    </Modal>
  );
};

export default AdminCoupons;
