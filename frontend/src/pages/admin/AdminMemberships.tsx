import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Pencil, Trash2, Search, Crown, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAdminData, AdminPlan } from '@/contexts/AdminDataContext';
import { useAuth } from '@/contexts/AuthContext';
import {
  PageHeader, StatGroup, StatCard, Badge, EmptyState, LoadingBlock, Button, Field, Modal, Tabs, Toggle, ToggleRow,
  Pagination, usePagination, inputCls, formatINR, formatDate,
} from '@/components/admin/AdminUI';
import { Select } from '@/components/admin/Dropdown';
import { useConfirm } from '@/components/admin/Confirm';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';

interface Subscription {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone?: string;
  planName: string;
  planType: AdminPlan['planType'];
  startDate: string;
  endDate: string;
  status: 'Active' | 'Expired' | 'Cancelled';
  ordersUsed: number;
  saladsPerWeek: string;
}

const PLAN_TYPES: AdminPlan['planType'][] = ['Starter', 'Popular', 'Elite'];
const SUB_STATUS_OPTIONS = [
  { value: 'Active' as const, label: 'Active' },
  { value: 'Expired' as const, label: 'Expired' },
  { value: 'Cancelled' as const, label: 'Cancelled' },
];
const TIER_COLOR = { Starter: 'slate', Popular: 'amber', Elite: 'dark' } as const;

const progress = (start: string, end: string) => {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  const n = Date.now();
  if (!s || !e || n <= s) return 0;
  return n >= e ? 100 : Math.round(((n - s) / (e - s)) * 100);
};
const daysLeft = (end: string) => Math.max(0, Math.ceil((new Date(end).getTime() - Date.now()) / 86400000));

/** Subscription plans and the customers subscribed to them. */
const AdminMemberships: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const confirm = useConfirm();
  const { memberships: plans, membershipsLoading, fetchMemberships, addMembership, updateMembership, deleteMembership, toggleMembershipStatus } = useAdminData();
  const [tab, setTab] = useState('plans');
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [subsLoading, setSubsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [subStatus, setSubStatus] = useState('all');
  const [editing, setEditing] = useState<{ plan?: AdminPlan } | null>(null);

  const loadSubs = useCallback(async () => {
    setSubsLoading(true);
    try {
      const data = await apiJson<Subscription[] | { subscriptions: Subscription[] }>(API_ENDPOINTS.GET_ALL_SUBSCRIPTIONS);
      setSubs(Array.isArray(data) ? data : Array.isArray(data?.subscriptions) ? data.subscriptions : []);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not load subscriptions');
    } finally {
      setSubsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMemberships(true).catch((e) => toast.error(e?.message || 'Could not load plans'));
    loadSubs();
  }, [fetchMemberships, loadSubs]);

  const filteredSubs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subs.filter((s) => (subStatus === 'all' || s.status === subStatus) && (!q || [s.userName, s.userEmail, s.planName, s.userPhone].some((v) => (v || '').toLowerCase().includes(q))));
  }, [subs, search, subStatus]);

  const activeSubs = subs.filter((s) => s.status === 'Active').length;
  const planPager = usePagination(plans, { pageSize: 10 });
  const subPager = usePagination(filteredSubs, { pageSize: 20, resetKey: [search, subStatus].join('|') });

  const setSubscriptionStatus = async (s: Subscription, status: Subscription['status']) => {
    const prev = subs;
    setSubs((list) => list.map((x) => (x.id === s.id ? { ...x, status } : x)));
    try {
      await apiJson(`${API_ENDPOINTS.UPDATE_SUBSCRIPTION_STATUS}/${s.userId}`, { method: 'PUT', body: { status } });
      toast.success(`${s.userName}’s plan marked ${status.toLowerCase()}`);
    } catch (e) {
      setSubs(prev);
      toast.error(e instanceof ApiError ? e.message : 'Could not update subscription');
    }
  };

  const togglePlan = async (p: AdminPlan) => {
    try {
      await toggleMembershipStatus(p.id);
      toast.success(p.isActive ? `${p.planName} hidden from customers` : `${p.planName} is live`);
    } catch (e: any) { toast.error(e?.message || 'Could not update plan'); }
  };

  const removePlan = async (p: AdminPlan) => {
    if (!(await confirm({
      title: `Delete the ${p.planName} plan?`,
      description: 'Customers can no longer buy it. Existing subscribers keep their current period.',
      confirmLabel: 'Delete plan',
      tone: 'danger',
    }))) return;
    try {
      await deleteMembership(p.id);
      toast.success('Plan deleted');
    } catch (e: any) { toast.error(e?.message || 'Could not delete plan'); }
  };

  return (
    <>
      <PageHeader
        title="Memberships"
        description="Weekly salad subscriptions customers can buy from the Plans page."
        actions={<Button icon={Plus} onClick={() => setEditing({})}>Add plan</Button>}
      />

      <StatGroup cols={4} className="mb-6">
        <StatCard label="Plans" value={plans.length} hint={`${plans.filter((p) => p.isActive).length} live`} loading={membershipsLoading && !plans.length} />
        <StatCard label="Active subscribers" value={activeSubs} emphasis={activeSubs ? 'brand' : 'default'} loading={subsLoading && !subs.length} />
        <StatCard label="Expired" value={subs.filter((s) => s.status === 'Expired').length} loading={subsLoading && !subs.length} />
        <StatCard label="Cancelled" value={subs.filter((s) => s.status === 'Cancelled').length} loading={subsLoading && !subs.length} />
      </StatGroup>

      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'plans', label: 'Plans', count: plans.length }, { value: 'subscribers', label: 'Subscribers', count: subs.length }]} />

      {tab === 'plans' ? (
        <div className="rounded-xl border border-ink-200 bg-white">
          {membershipsLoading && !plans.length ? (
            <LoadingBlock label="Loading plans…" />
          ) : !plans.length ? (
            <EmptyState icon={Crown} title="No plans yet" description="Create a weekly plan to offer subscriptions." action={<Button icon={Plus} onClick={() => setEditing({})}>Add plan</Button>} />
          ) : (
            <ul className="divide-y divide-ink-100">
              {planPager.pageItems.map((p) => {
                const off = p.originalPrice > p.price ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100) : 0;
                return (
                  <li key={p.id} className={`flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center ${!p.isActive ? 'bg-ink-50/60' : ''}`}>
                    <button onClick={() => setEditing({ plan: p })} className="min-w-0 flex-1 text-left">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-ink-900">{p.planName}</span>
                        <Badge color={TIER_COLOR[p.planType] || 'slate'}>{p.planType}</Badge>
                        {!p.isActive && <Badge color="slate">Hidden</Badge>}
                      </p>
                      <p className="mt-0.5 text-[13px] text-ink-500">{p.saladsPerWeek} · {p.duration} month{p.duration > 1 ? 's' : ''}{p.features?.length ? ` · ${p.features.length} benefits` : ''}</p>
                    </button>
                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <div className="text-right">
                        <p className="font-extrabold tabular-nums text-ink-900">{formatINR(p.price)}</p>
                        {off > 0 && <p className="text-xs text-ink-400"><span className="line-through">{formatINR(p.originalPrice)}</span> <span className="font-bold text-brand-600">{off}% off</span></p>}
                      </div>
                      <div className="flex items-center gap-1 sm:gap-3">
                        <div className="flex flex-col items-center gap-0.5">
                          <Toggle size="sm" checked={p.isActive} onChange={() => togglePlan(p)} label={p.isActive ? 'Hide plan' : 'Show plan'} />
                          <span className="text-[10px] font-semibold text-ink-400">{p.isActive ? 'Live' : 'Hidden'}</span>
                        </div>
                        <button onClick={() => setEditing({ plan: p })} className="rounded-lg p-2 text-ink-500 hover:bg-ink-100 hover:text-ink-900" aria-label={`Edit ${p.planName}`}><Pencil className="h-4 w-4" /></button>
                        {isSuperAdmin && <button onClick={() => removePlan(p)} className="rounded-lg p-2 text-ink-400 hover:bg-red-50 hover:text-red-600" aria-label={`Delete ${p.planName}`}><Trash2 className="h-4 w-4" /></button>}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <Pagination label="plans" page={planPager.page} pages={planPager.pages} total={planPager.total} pageSize={planPager.pageSize} onPageChange={planPager.setPage} onPageSizeChange={planPager.setPageSize} />
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input className={`${inputCls} pl-9`} placeholder="Search customer or plan…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="sm:w-48">
              <Select ariaLabel="Status" value={subStatus} onChange={setSubStatus} options={[{ value: 'all', label: 'All statuses' }, ...SUB_STATUS_OPTIONS]} />
            </div>
          </div>
          <div className="rounded-xl border border-ink-200 bg-white">
            {subsLoading && !subs.length ? (
              <LoadingBlock label="Loading subscribers…" />
            ) : !filteredSubs.length ? (
              <EmptyState icon={Users} title="No subscribers" description={search ? 'Try a different search.' : 'Customers who buy a plan will appear here.'} />
            ) : (
              <div className="overflow-x-auto">
                <table className="table-flat min-w-[760px]">
                  <thead><tr><th>Customer</th><th>Plan</th><th>Period</th><th className="!text-right">Orders used</th><th>Status</th></tr></thead>
                  <tbody>
                    {subPager.pageItems.map((s) => {
                      const pct = progress(s.startDate, s.endDate);
                      return (
                        <tr key={s.id} className="hover:bg-ink-50">
                          <td>
                            <Link to={`/admin/users/${s.userId}`} className="font-semibold text-ink-900 hover:text-brand-700">{s.userName}</Link>
                            <p className="text-xs text-ink-500">{s.userEmail}</p>
                          </td>
                          <td><p className="font-semibold text-ink-800">{s.planName}</p><p className="text-xs text-ink-500">{s.saladsPerWeek}</p></td>
                          <td className="min-w-[180px]">
                            <p className="text-xs text-ink-600">{formatDate(s.startDate)} → {formatDate(s.endDate)}</p>
                            <div className="mt-1.5 h-1.5 rounded-full bg-ink-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} /></div>
                            <p className="mt-1 text-[11px] text-ink-400">{s.status === 'Active' ? `${daysLeft(s.endDate)} days left` : `${pct}% of period`}</p>
                          </td>
                          <td className="text-right tabular-nums">{s.ordersUsed}</td>
                          <td>
                            <div className="w-36">
                              <Select size="xs" ariaLabel={`Status for ${s.userName}`} value={s.status} onChange={(v) => setSubscriptionStatus(s, v)} options={SUB_STATUS_OPTIONS} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination label="subscribers" page={subPager.page} pages={subPager.pages} total={subPager.total} pageSize={subPager.pageSize} onPageChange={subPager.setPage} onPageSizeChange={subPager.setPageSize} />
          </div>
        </>
      )}

      {editing && (
        <PlanModal
          plan={editing.plan}
          onClose={() => setEditing(null)}
          onSave={async (data) => {
            if (editing.plan) await updateMembership(editing.plan.id, data);
            else await addMembership(data);
            toast.success(editing.plan ? 'Plan updated' : 'Plan created');
            setEditing(null);
          }}
        />
      )}
    </>
  );
};

/* ------------------------------------------------------------------ */

const PlanModal: React.FC<{ plan?: AdminPlan; onClose: () => void; onSave: (data: Partial<AdminPlan>) => Promise<void> }> = ({ plan, onClose, onSave }) => {
  const [f, setF] = useState<Partial<AdminPlan>>(() => plan
    ? { ...plan, features: plan.features || [] }
    : { planName: '', planType: 'Starter', price: undefined, originalPrice: undefined, duration: 1, saladsPerWeek: '3 salads / week', features: [], discount: 0, isActive: true });
  const [feature, setFeature] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof AdminPlan>(k: K, v: AdminPlan[K] | undefined) => setF((p) => ({ ...p, [k]: v }));
  const features = f.features || [];

  const addFeature = () => {
    const v = feature.trim();
    if (!v) return;
    set('features', [...features, v]);
    setFeature('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!f.price || !f.originalPrice) { setError('Enter both the plan price and the regular price'); return; }
    const discount = f.originalPrice > f.price ? Math.round(((f.originalPrice - f.price) / f.originalPrice) * 100) : 0;
    setSaving(true);
    try {
      await onSave({
        planName: f.planName, planType: f.planType, price: f.price, originalPrice: f.originalPrice, duration: f.duration,
        saladsPerWeek: f.saladsPerWeek, features: feature.trim() ? [...features, feature.trim()] : features, discount, isActive: f.isActive !== false,
      });
    } catch (err: any) {
      setError(err?.message || 'Could not save plan');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      as="form"
      onSubmit={submit}
      size="lg"
      title={plan ? `Edit ${plan.planName}` : 'Add plan'}
      onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={saving}>{plan ? 'Save changes' : 'Create plan'}</Button></>}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plan name"><input className={inputCls} value={f.planName || ''} onChange={(e) => set('planName', e.target.value)} required maxLength={80} placeholder="e.g. Fit Week" /></Field>
        <Field label="Tier">
          <Select
            ariaLabel="Tier"
            value={f.planType || 'Starter'}
            onChange={(v) => set('planType', v)}
            options={PLAN_TYPES.map((t) => ({ value: t, label: t }))}
          />
        </Field>
        <Field label="Plan price (₹)"><input type="number" min={1} className={inputCls} value={f.price ?? ''} onChange={(e) => set('price', e.target.value === '' ? undefined : Number(e.target.value))} required /></Field>
        <Field label="Regular price (₹)" hint="Shown struck-through"><input type="number" min={1} className={inputCls} value={f.originalPrice ?? ''} onChange={(e) => set('originalPrice', e.target.value === '' ? undefined : Number(e.target.value))} required /></Field>
        <Field label="Duration (months)"><input type="number" min={1} max={36} className={inputCls} value={f.duration ?? 1} onChange={(e) => set('duration', Number(e.target.value))} /></Field>
        <Field label="Salads per week"><input className={inputCls} value={f.saladsPerWeek || ''} onChange={(e) => set('saladsPerWeek', e.target.value)} required maxLength={60} /></Field>
      </div>

      <div className="mt-5 border-t border-ink-200 pt-5">
        <p className="mb-2 text-[13px] font-semibold text-ink-700">Benefits</p>
        <ul className="mb-2 space-y-1.5">
          {features.map((ft, i) => (
            <li key={`${ft}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-800">
              {ft}
              <button type="button" onClick={() => set('features', features.filter((_, idx) => idx !== i))} className="text-ink-400 hover:text-red-600" aria-label="Remove benefit"><X className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input className={inputCls} value={feature} onChange={(e) => setFeature(e.target.value)} placeholder="e.g. Free delivery on every order"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addFeature(); } }} />
          <Button variant="secondary" onClick={addFeature}>Add</Button>
        </div>
      </div>

      <div className="mt-3 border-t border-ink-200">
        <ToggleRow label="Live for customers" description="Hidden plans can’t be bought" checked={f.isActive !== false} onChange={(v) => set('isActive', v)} />
      </div>
      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
    </Modal>
  );
};

export default AdminMemberships;
