import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ShoppingBag, Search, RefreshCw, Phone, MapPin, ExternalLink, ChevronRight, ChevronLeft, MessageCircle, CreditCard, Banknote,
  Clock, Navigation, CheckCircle2, LayoutGrid, List, ChefHat, Bike, Ban, StickyNote, Trash2, Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAdminData, AdminOrder } from '@/contexts/AdminDataContext';
import { useAuth } from '@/contexts/AuthContext';
import {
  PageHeader, OrderStatusBadge, Badge, EmptyState, LoadingBlock, Button, Segmented, Tabs, Drawer, Modal, Notice, Checkbox,
  Pagination, usePagination, inputCls, formatINR, formatDateTime, timeAgo, shortId, ORDER_STATUS_LABEL,
} from '@/components/admin/AdminUI';
import { Select } from '@/components/admin/Dropdown';
import { useConfirm } from '@/components/admin/Confirm';
import { googleMapsLink } from '@/lib/geo';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { useRiders, type Rider } from '@/pages/admin/AdminRiders';

/* ------------------------------------------------------------------ */
/*  Order flow                                                         */
/* ------------------------------------------------------------------ */

const FLOW = ['Placed', 'Confirmed', 'Preparing', 'Ready', 'Out for Delivery', 'Delivered'];
const NEXT: Record<string, { status: string; label: string }> = {
  Placed: { status: 'Confirmed', label: 'Accept order' },
  Confirmed: { status: 'Preparing', label: 'Start preparing' },
  Processing: { status: 'Preparing', label: 'Start preparing' },
  Preparing: { status: 'Ready', label: 'Food is ready' },
  Ready: { status: 'Out for Delivery', label: 'Out for delivery' },
  'Out for Delivery': { status: 'Delivered', label: 'Mark delivered' },
};
/**
 * Next one-tap action. Once a delivery partner has the order, the kitchen stops at "Ready" —
 * the rider confirms pickup and delivery (with the customer's code) from their app.
 */
const nextFor = (o: AdminOrder, isKitchen: boolean) => {
  if (isKitchen && o.rider && ['Ready', 'Out for Delivery'].includes(o.status)) return undefined;
  return NEXT[o.status];
};
const KITCHEN_CAN_DECLINE = ['Placed', 'Confirmed', 'Processing'];

const COLUMNS = [
  { key: 'new', title: 'New', icon: ShoppingBag, match: (s: string) => s === 'Placed', empty: 'No new orders' },
  { key: 'kitchen', title: 'In kitchen', icon: ChefHat, match: (s: string) => ['Confirmed', 'Processing', 'Preparing'].includes(s), empty: 'Nothing cooking' },
  { key: 'delivery', title: 'Ready & on the way', icon: Bike, match: (s: string) => s === 'Ready' || s === 'Out for Delivery', empty: 'Nothing on the way' },
];

const TABS = [
  { value: 'all', label: 'All' },
  { value: 'Placed', label: 'New' },
  { value: 'Confirmed', label: 'Accepted' },
  { value: 'Preparing', label: 'Preparing' },
  { value: 'Ready', label: 'Ready' },
  { value: 'Out for Delivery', label: 'Out for delivery' },
  { value: 'Delivered', label: 'Delivered' },
  { value: 'Cancelled', label: 'Cancelled' },
];

const statusMatches = (o: AdminOrder, tab: string) => tab === 'all' || o.status === tab || (tab === 'Confirmed' && o.status === 'Processing');
const itemsText = (o: AdminOrder) => o.items.map((i) => `${i.name} ×${i.quantity}`).join(', ');
const isFresh = (o: AdminOrder) => o.status === 'Placed' && Date.now() - new Date(o.orderDate).getTime() < 2 * 60 * 1000;

const PaymentBadge: React.FC<{ o: AdminOrder }> = ({ o }) =>
  o.paymentMethod === 'COD'
    ? <Badge color={o.paymentStatus === 'Paid' ? 'green' : 'amber'}><Banknote className="h-3 w-3" /> {o.paymentStatus === 'Paid' ? 'Cash collected' : `Collect ${formatINR(o.total)}`}</Badge>
    : <Badge color={o.paymentStatus === 'Paid' ? 'green' : 'red'}><CreditCard className="h-3 w-3" /> {o.paymentStatus === 'Paid' ? 'Paid online' : o.paymentStatus}</Badge>;

/* ------------------------------------------------------------------ */

const BULK_STATUS_OPTIONS = [
  { value: 'Confirmed', label: 'Accept', hint: 'Move to Accepted' },
  { value: 'Preparing', label: 'Preparing' },
  { value: 'Ready', label: 'Ready for pickup' },
  { value: 'Out for Delivery', label: 'Out for delivery' },
  { value: 'Delivered', label: 'Delivered', hint: 'Cash orders are marked collected' },
  { value: 'Cancelled', label: 'Cancel orders' },
];

const AdminOrders: React.FC = () => {
  const { isKitchen, isSuperAdmin } = useAuth();
  const confirm = useConfirm();
  const { orders, ordersLoading, ordersError, fetchOrders, updateOrderStatus, retryRefund, assignOrderKitchen, rejectOrder, bulkOrders, kitchens, fetchKitchens } = useAdminData();
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [params, setParams] = useSearchParams();
  const tab = params.get('status') || 'all';
  const kitchenFilter = params.get('kitchen') || 'all';
  const view = params.get('view') || (params.get('status') || !isKitchen ? 'list' : 'board');
  const [search, setSearch] = useState('');
  const [payFilter, setPayFilter] = useState<'all' | 'Razorpay' | 'COD'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mobileCol, setMobileCol] = useState('new');
  const [declineFor, setDeclineFor] = useState<AdminOrder | null>(null);
  const { data: riders = [] } = useRiders(!isKitchen);

  useEffect(() => { fetchOrders(true); }, [fetchOrders]);
  useEffect(() => { if (!isKitchen) fetchKitchens().catch(() => undefined); }, [isKitchen, fetchKitchens]);

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key); else next.set(key, value);
    setParams(next, { replace: true });
  };

  // Search, payment and kitchen filters (shared by both views)
  const scoped = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (payFilter !== 'all' && (o.paymentMethod || 'Razorpay') !== payFilter) return false;
      if (kitchenFilter === 'unassigned' && o.kitchen) return false;
      if (kitchenFilter !== 'all' && kitchenFilter !== 'unassigned' && o.kitchen !== kitchenFilter) return false;
      if (!q) return true;
      return [o._id, o.userName, o.userEmail, o.userPhone, o.userAddress, o.kitchenName, itemsText(o)].some((v) => (v || '').toLowerCase().includes(q));
    });
  }, [orders, search, payFilter, kitchenFilter]);

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.value, scoped.filter((o) => statusMatches(o, t.value)).length])), [scoped]);
  const listItems = useMemo(() => scoped.filter((o) => statusMatches(o, tab)), [scoped, tab]);
  const pager = usePagination(listItems, { pageSize: 20, resetKey: [tab, search, payFilter, kitchenFilter].join("|") });
  const selected = orders.find((o) => o._id === selectedId) || null;
  const canBulk = !isKitchen;

  // Selection follows the filters: anything no longer in the list is dropped
  useEffect(() => {
    setChecked((prev) => {
      if (!prev.size) return prev;
      const visible = new Set(listItems.map((o) => o._id));
      const next = new Set([...prev].filter((id) => visible.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [listItems]);

  const pageIds = pager.pageItems.map((o) => o._id);
  const pageAllChecked = pageIds.length > 0 && pageIds.every((id) => checked.has(id));
  const pageSomeChecked = pageIds.some((id) => checked.has(id));
  const toggleOne = (id: string) => setChecked((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const togglePage = () => setChecked((prev) => {
    const n = new Set(prev);
    if (pageAllChecked) pageIds.forEach((id) => n.delete(id)); else pageIds.forEach((id) => n.add(id));
    return n;
  });
  const checkedOrders = listItems.filter((o) => checked.has(o._id));

  const runBulk = async (action: 'status' | 'paid' | 'assign' | 'delete', extra: { status?: string; kitchenId?: string | null } = {}, label = '') => {
    const n = checked.size;
    const danger = action === 'delete' || extra.status === 'Cancelled';
    const live = checkedOrders.filter((o) => !['Delivered', 'Cancelled'].includes(o.status)).length;
    const ok = await confirm({
      title: action === 'delete' ? `Delete ${n} order${n > 1 ? 's' : ''}?` : `${label} — ${n} order${n > 1 ? 's' : ''}?`,
      description: action === 'delete'
        ? <>
            They are removed permanently, including from revenue and kitchen earnings. This can’t be undone.
            {live > 0 && <span className="mt-2 block font-semibold text-red-700">{live} of them {live === 1 ? 'is' : 'are'} still live — {live === 1 ? 'it disappears' : 'they disappear'} from the kitchen board and the customer’s tracking page too.</span>}
          </>
        : extra.status === 'Cancelled' ? 'Customers see “Cancelled” on their tracking page. Paid online orders are refunded automatically through Razorpay.' : 'Orders that are already delivered or cancelled are skipped.',
      confirmLabel: action === 'delete' ? 'Delete permanently' : 'Apply',
      tone: danger ? 'danger' : 'default',
    });
    if (!ok) return;
    setBulkBusy(true);
    try {
      toast.success(await bulkOrders([...checked], action, extra));
      setChecked(new Set());
    } catch (e: any) {
      toast.error(e?.message || 'Could not update the selected orders');
    } finally {
      setBulkBusy(false);
    }
  };

  const deleteOne = async (o: AdminOrder) => {
    if (!(await confirm({ title: `Delete order ${shortId(o._id)}?`, description: 'It is removed permanently, including from revenue and kitchen earnings.', confirmLabel: 'Delete permanently', tone: 'danger' }))) return;
    setBusyId(o._id);
    try {
      toast.success(await bulkOrders([o._id], 'delete'));
      setSelectedId(null);
    } catch (e: any) {
      toast.error(e?.message || 'Could not delete the order');
    } finally {
      setBusyId(null);
    }
  };
  const unassignedLive = orders.filter((o) => !o.kitchen && ['Placed', 'Confirmed', 'Processing', 'Preparing'].includes(o.status) && o.items.some((i) => i.itemType !== 'membership')).length;

  const changeStatus = async (o: AdminOrder, status: string, paymentStatus?: string) => {
    setBusyId(o._id);
    try {
      const message = await updateOrderStatus(o._id, status, paymentStatus);
      if (/refund failed/i.test(message)) toast.error(message);
      else toast.success(status === 'Cancelled' && /refund/i.test(message) ? message : paymentStatus === 'Paid' && status === o.status ? 'Marked cash collected' : `${shortId(o._id)} → ${ORDER_STATUS_LABEL[status] || status}`);
    } catch (e: any) {
      toast.error(e?.message || 'Could not update order');
    } finally {
      setBusyId(null);
    }
  };

  const assign = async (o: AdminOrder, kitchenId: string | null) => {
    setBusyId(o._id);
    try {
      toast.success(await assignOrderKitchen(o._id, kitchenId));
    } catch (e: any) {
      toast.error(e?.message || 'Could not assign kitchen');
    } finally {
      setBusyId(null);
    }
  };

  const assignRider = async (o: AdminOrder, riderId: string | null) => {
    setBusyId(o._id);
    try {
      const res = await apiJson<{ message: string }>(API_ENDPOINTS.ASSIGN_ORDER_RIDER(o._id), { method: 'POST', body: { riderId } });
      toast.success(res.message);
      await fetchOrders(true);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not assign the delivery partner');
    } finally {
      setBusyId(null);
    }
  };

  const decline = async (o: AdminOrder, reason: string) => {
    setBusyId(o._id);
    try {
      toast.success(await rejectOrder(o._id, reason));
      setDeclineFor(null);
      setSelectedId(null);
    } catch (e: any) {
      toast.error(e?.message || 'Could not return the order');
    } finally {
      setBusyId(null);
    }
  };

  /* ---------------- Board card ---------------- */
  const renderCard = (o: AdminOrder) => {
    const next = nextFor(o, isKitchen);
    return (
      <article key={o._id} className={`rounded-xl border bg-white ${isFresh(o) ? 'animate-new-order border-brand-300' : 'border-ink-200'}`}>
        <button onClick={() => setSelectedId(o._id)} className="block w-full px-4 pb-3 pt-3.5 text-left">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-sm font-bold text-ink-900">{shortId(o._id)}</span>
            <span className="flex items-center gap-1 text-xs font-medium text-ink-500"><Clock className="h-3 w-3" /> {timeAgo(o.orderDate)}</span>
          </div>
          <ul className="mt-2 space-y-0.5">
            {o.items.map((i, idx) => (
              <li key={idx} className="flex gap-2 text-[15px] font-semibold text-ink-900"><span className="w-6 shrink-0 tabular-nums text-brand-700">{i.quantity}×</span><span className="min-w-0">{i.name}</span></li>
            ))}
          </ul>
          {o.deliveryInstructions && <p className="mt-2 flex items-start gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900"><StickyNote className="mt-0.5 h-3 w-3 shrink-0" /> {o.deliveryInstructions}</p>}
          <p className="mt-2 text-sm text-ink-700">{o.userName} <span className="text-ink-400">·</span> <span className="text-ink-500">{o.deliveryLocation?.area || o.userCity || ''}</span></p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <PaymentBadge o={o} />
            {!isKitchen && (o.kitchenName ? <Badge color="slate"><ChefHat className="h-3 w-3" /> {o.kitchenName}</Badge> : <Badge color="amber">Unassigned</Badge>)}
            {o.riderName ? <Badge color="violet"><Bike className="h-3 w-3" /> {o.riderName}</Badge> : ['Preparing', 'Ready'].includes(o.status) ? <Badge color="slate"><Bike className="h-3 w-3" /> Finding rider</Badge> : null}
          </div>
        </button>
        {next && (
          <div className="flex gap-2 border-t border-ink-100 p-3">
            {isKitchen && KITCHEN_CAN_DECLINE.includes(o.status) && (
              <Button size="sm" variant="ghost" className="text-ink-500" onClick={() => setDeclineFor(o)}>Can’t take</Button>
            )}
            <Button size="sm" className="flex-1" loading={busyId === o._id} onClick={() => changeStatus(o, next.status)}>{next.label}</Button>
          </div>
        )}
      </article>
    );
  };

  const boardFiltered = scoped;

  return (
    <>
      <PageHeader
        title={isKitchen ? 'Order board' : 'Orders'}
        description={isKitchen ? 'Accept, cook and deliver your orders. New orders ring and appear here automatically.' : 'Every order across your kitchens. Updates show on the customer’s tracking page instantly.'}
        actions={
          <>
            <Segmented value={view} onChange={(v) => setParam('view', v)} items={[{ value: 'board', label: 'Board', icon: LayoutGrid }, { value: 'list', label: 'List', icon: List }]} />
            <Button variant="secondary" icon={RefreshCw} loading={ordersLoading} onClick={() => fetchOrders(true)}>Refresh</Button>
          </>
        }
      />

      {!isKitchen && unassignedLive > 0 && kitchenFilter !== 'unassigned' && (
        <Notice tone="warn" className="mb-4" action={<button onClick={() => setParam('kitchen', 'unassigned')} className="btn btn-sm btn-dark">Show</button>}>
          <b>{unassignedLive} live order{unassignedLive > 1 ? 's need' : ' needs'} a kitchen.</b> Open the order and choose a kitchen.
        </Notice>
      )}

      {/* Filters */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input className={`${inputCls} pl-9`} placeholder="Search order ID, customer, phone, item…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {!isKitchen && (
          <div className="sm:w-56">
            <Select
              ariaLabel="Kitchen"
              value={kitchenFilter}
              onChange={(v) => setParam('kitchen', v === 'all' ? null : v)}
              options={[
                { value: 'all', label: 'All kitchens' },
                { value: 'unassigned', label: 'Unassigned' },
                ...kitchens.map((k) => ({
                  value: k._id,
                  label: k.name,
                  hint: !k.isActive ? 'Off' : k.isAccepting ? 'Open' : 'Paused',
                })),
              ]}
            />
          </div>
        )}
        <div className="sm:w-48">
          <Select
            ariaLabel="Payment method"
            value={payFilter}
            onChange={(v) => setPayFilter(v)}
            options={[
              { value: 'all', label: 'All payments' },
              { value: 'Razorpay', label: 'Paid online' },
              { value: 'COD', label: 'Cash on delivery' },
            ]}
          />
        </div>
      </div>

      {ordersError && !orders.length ? (
        <Notice tone="danger" action={<Button size="sm" variant="secondary" onClick={() => fetchOrders(true)}>Retry</Button>}>Couldn’t load orders: {ordersError}</Notice>
      ) : ordersLoading && !orders.length ? (
        <LoadingBlock label="Loading orders…" />
      ) : view === 'board' ? (
        <>
          {/* Phone: one column at a time */}
          <div className="mb-3 lg:hidden">
            <Tabs
              value={mobileCol}
              onChange={setMobileCol}
              items={COLUMNS.map((c) => ({ value: c.key, label: c.title, count: boardFiltered.filter((o) => c.match(o.status)).length, highlight: c.key === 'new' }))}
            />
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            {COLUMNS.map((col) => {
              const list = boardFiltered.filter((o) => col.match(o.status)).sort((a, b) => new Date(a.orderDate).getTime() - new Date(b.orderDate).getTime());
              return (
                <section key={col.key} className={`${mobileCol === col.key ? '' : 'hidden'} lg:block`}>
                  <header className="mb-3 hidden items-center justify-between lg:flex">
                    <h2 className="flex items-center gap-2 text-[15px] font-extrabold text-ink-900"><col.icon className="h-4 w-4 text-ink-500" /> {col.title}</h2>
                    <span className={`rounded-full px-2 text-xs font-bold leading-6 ${col.key === 'new' && list.length ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-600'}`}>{list.length}</span>
                  </header>
                  <div className="space-y-3 rounded-xl bg-ink-100/80 p-3 lg:min-h-[320px]">
                    {list.length ? list.map(renderCard) : <p className="py-10 text-center text-sm text-ink-400">{col.empty}</p>}
                  </div>
                </section>
              );
            })}
          </div>
          <p className="mt-4 text-center text-xs text-ink-400">Delivered and cancelled orders are in the <button className="font-semibold text-brand-600 hover:underline" onClick={() => setParam('view', 'list')}>List</button> view.</p>
        </>
      ) : (
        <>
          <Tabs className="mb-1" value={tab} onChange={(v) => { const n = new URLSearchParams(params); if (v === 'all') n.delete('status'); else n.set('status', v); n.set('view', 'list'); setParams(n, { replace: true }); }}
            items={TABS.map((t) => ({ ...t, count: counts[t.value], highlight: t.value === 'Placed' }))} />

          <div className="mt-3 overflow-clip rounded-xl border border-ink-200 bg-white">
          {/* Selection toolbar: stays under the top bar while the list scrolls */}
          {canBulk && pager.pageItems.length > 0 && (
            <div className={`sticky top-16 z-20 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-ink-200 px-2 py-2 transition-colors sm:px-3 ${checked.size ? 'bg-brand-50' : 'bg-white'}`}>
              <Checkbox checked={pageAllChecked} indeterminate={!pageAllChecked && pageSomeChecked} onChange={togglePage} label="Select all orders on this page" />
              {checked.size ? (
                <>
                  <span className="text-sm font-bold text-ink-900">{checked.size} selected</span>
                  <span className="hidden text-sm text-ink-500 md:inline">{formatINR(checkedOrders.reduce((t, o) => t + o.total, 0))}</span>
                  {checked.size < listItems.length && (
                    <button onClick={() => setChecked(new Set(listItems.map((o) => o._id)))} className="text-sm font-semibold text-brand-700 hover:underline">Select all {listItems.length}</button>
                  )}
                  <button onClick={() => setChecked(new Set())} className="text-sm font-semibold text-ink-500 hover:text-ink-900">Clear</button>

                  <div className="flex w-full flex-wrap items-center gap-2 lg:ml-auto lg:w-auto">
                    {bulkBusy && <Loader2 className="h-4 w-4 animate-spin text-brand-600" />}
                    <div className="w-[calc(50%-4px)] sm:w-44">
                      <Select
                        size="sm"
                        ariaLabel="Change status of selected orders"
                        placeholder="Change status…"
                        value=""
                        disabled={bulkBusy}
                        onChange={(v) => runBulk('status', { status: v }, `Mark as ${ORDER_STATUS_LABEL[v] || v}`)}
                        options={BULK_STATUS_OPTIONS}
                      />
                    </div>
                    {kitchens.length > 0 && (
                      <div className="w-[calc(50%-4px)] sm:w-44">
                        <Select
                          size="sm"
                          ariaLabel="Send selected orders to a kitchen"
                          placeholder="Send to kitchen…"
                          value=""
                          disabled={bulkBusy}
                          menuMinWidth={220}
                          onChange={(v) => runBulk('assign', { kitchenId: v === 'none' ? null : v }, v === 'none' ? 'Move to Unassigned' : `Send to ${kitchens.find((k) => k._id === v)?.name || 'kitchen'}`)}
                          options={[
                            ...kitchens.filter((k) => k.isActive).map((k) => ({ value: k._id, label: k.name, hint: k.isAccepting ? 'Open' : 'Paused' })),
                            { value: 'none', label: 'Unassigned', hint: 'Take back from kitchen' },
                          ]}
                        />
                      </div>
                    )}
                    <Button size="sm" variant="secondary" icon={Banknote} disabled={bulkBusy} onClick={() => runBulk('paid', {}, 'Mark cash collected')}>Cash collected</Button>
                    {isSuperAdmin && (
                      <Button size="sm" variant="danger" icon={Trash2} disabled={bulkBusy} onClick={() => runBulk('delete')}>Delete</Button>
                    )}
                  </div>
                </>
              ) : (
                <span className="text-sm text-ink-500">Tick orders to change their status, send them to a kitchen{isSuperAdmin ? ' or delete them' : ''}</span>
              )}
            </div>
          )}

          {pager.pageItems.length === 0 ? (
            <EmptyState icon={ShoppingBag} title="No orders found" description={search ? 'Try a different search.' : 'Orders in this stage will show up here.'} />
          ) : (
            <ul className="divide-y divide-ink-100">
              {pager.pageItems.map((o) => {
                const next = nextFor(o, isKitchen);
                const isChecked = checked.has(o._id);
                return (
                  <li key={o._id} className={`flex gap-2 py-4 pr-4 transition-colors sm:gap-3 ${canBulk ? 'pl-2 sm:pl-3' : 'pl-4'} ${isChecked ? 'bg-brand-50/60' : 'hover:bg-ink-50/60'}`}>
                    {canBulk && <Checkbox checked={isChecked} onChange={() => toggleOne(o._id)} label={`Select order ${shortId(o._id)}`} className="-mt-1" />}
                    <div className="flex min-w-0 flex-1 flex-col gap-3 lg:flex-row lg:items-center">
                    <button onClick={() => setSelectedId(o._id)} className="min-w-0 flex-1 text-left">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-ink-900">{shortId(o._id)}</span>
                        <OrderStatusBadge status={o.status} />
                        <PaymentBadge o={o} />
                        {!isKitchen && (o.kitchenName ? <Badge color="slate"><ChefHat className="h-3 w-3" /> {o.kitchenName}</Badge> : o.status !== 'Cancelled' && o.status !== 'Delivered' ? <Badge color="amber">Unassigned</Badge> : null)}
                        <span className="flex items-center gap-1 text-xs text-ink-500"><Clock className="h-3 w-3" /> {timeAgo(o.orderDate)}</span>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-ink-900">{o.userName} <span className="font-normal text-ink-500">· {o.userPhone}</span></p>
                      <p className="truncate text-[13px] text-ink-600">{itemsText(o)}</p>
                      <p className="truncate text-xs text-ink-400"><MapPin className="mr-1 inline h-3 w-3" />{o.userAddress}</p>
                    </button>
                    <div className="flex items-center justify-between gap-3 lg:justify-end">
                      <span className="text-base font-extrabold tabular-nums text-ink-900">{formatINR(o.total)}</span>
                      <div className="flex items-center gap-2">
                        {next && <Button size="sm" loading={busyId === o._id} onClick={() => changeStatus(o, next.status)}>{next.label}</Button>}
                        <Button size="sm" variant="secondary" onClick={() => setSelectedId(o._id)}>Details</Button>
                      </div>
                    </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <Pagination label="orders" page={pager.page} pages={pager.pages} total={pager.total} pageSize={pager.pageSize} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize} />
          </div>
        </>
      )}

      {selected && (
        <OrderDrawer
          order={selected}
          busy={busyId === selected._id}
          isKitchen={isKitchen}
          kitchens={kitchens}
          onClose={() => setSelectedId(null)}
          onChange={changeStatus}
          onAssign={assign}
          riders={riders}
          onAssignRider={assignRider}
          onDecline={() => setDeclineFor(selected)}
          onDelete={isSuperAdmin && ['Delivered', 'Cancelled'].includes(selected.status) ? () => deleteOne(selected) : undefined}
          onRetryRefund={async () => {
            setBusyId(selected._id);
            try { toast.success(await retryRefund(selected._id)); } catch (e: any) { toast.error(e?.message || 'Refund failed'); } finally { setBusyId(null); }
          }}
        />
      )}

      {declineFor && <DeclineModal order={declineFor} busy={busyId === declineFor._id} onClose={() => setDeclineFor(null)} onConfirm={(r) => decline(declineFor, r)} />}
    </>
  );
};

/* ------------------------------------------------------------------ */

const DeclineModal: React.FC<{ order: AdminOrder; busy: boolean; onClose: () => void; onConfirm: (reason: string) => void }> = ({ order, busy, onClose, onConfirm }) => {
  const [reason, setReason] = useState('');
  const REASONS = ['Too busy right now', 'Item not available', 'Too far from my kitchen', 'Closing soon'];
  return (
    <Modal
      size="sm"
      title={`Can’t take ${shortId(order._id)}?`}
      description="The order goes to the next nearest open kitchen, or to the store owner."
      onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Keep order</Button><Button variant="danger" loading={busy} onClick={() => onConfirm(reason)}>Return order</Button></>}
    >
      <div className="flex flex-wrap gap-2">
        {REASONS.map((r) => <button key={r} type="button" onClick={() => setReason(r)} className={`chip ${reason === r ? 'chip-active' : ''}`}>{r}</button>)}
      </div>
      <input className={`${inputCls} mt-3`} placeholder="Or type a reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} />
    </Modal>
  );
};

const OrderDrawer: React.FC<{
  order: AdminOrder;
  busy: boolean;
  isKitchen: boolean;
  kitchens: { _id: string; name: string; isActive: boolean; isAccepting: boolean }[];
  onClose: () => void;
  onChange: (o: AdminOrder, status: string, paymentStatus?: string) => void;
  onAssign: (o: AdminOrder, kitchenId: string | null) => void;
  riders: Rider[];
  onAssignRider: (o: AdminOrder, riderId: string | null) => void;
  onDecline: () => void;
  onDelete?: () => void;
  onRetryRefund?: () => void;
}> = ({ order: o, busy, isKitchen, kitchens, riders, onClose, onChange, onAssign, onAssignRider, onDecline, onDelete, onRetryRefund }) => {
  const confirm = useConfirm();
  const loc = o.deliveryLocation;
  const mapUrl = googleMapsLink(loc?.lat, loc?.lng);
  const next = nextFor(o, isKitchen);
  const hasFood = o.items.some((i) => i.itemType !== 'membership');
  const phone = (o.userPhone || '').replace(/\D/g, '').slice(-10);
  const closed = ['Delivered', 'Cancelled'].includes(o.status);
  const statusOptions = isKitchen
    ? (o.rider ? ['Confirmed', 'Preparing', 'Ready'] : ['Confirmed', 'Preparing', 'Ready', 'Out for Delivery', 'Delivered'])
    : [...FLOW, 'Cancelled'];

  return (
    <Drawer
      title={<span className="font-mono">Order {shortId(o._id)}</span>}
      subtitle={formatDateTime(o.orderDate)}
      headerRight={<OrderStatusBadge status={o.status} />}
      onClose={onClose}
      footer={next ? (
        <div className="flex gap-2">
          {isKitchen && KITCHEN_CAN_DECLINE.includes(o.status) && <Button variant="secondary" onClick={onDecline}>Can’t take</Button>}
          <Button className="flex-1" size="lg" loading={busy} onClick={() => onChange(o, next.status)}>{next.label}</Button>
        </div>
      ) : onDelete ? (
        <Button variant="ghost" className="w-full text-red-600 hover:bg-red-50" icon={Trash2} loading={busy} onClick={onDelete}>Delete this order</Button>
      ) : undefined}
    >
      <div className="divide-y divide-ink-100">
        {/* Items first — that's what the kitchen needs */}
        <section className="px-5 py-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-400">Items</h3>
          <ul className="space-y-1.5">
            {o.items.map((i, idx) => (
              <li key={idx} className="flex justify-between gap-3 text-[15px]">
                <span className="font-semibold text-ink-900"><span className="mr-2 tabular-nums text-brand-700">{i.quantity}×</span>{i.name}</span>
                <span className="tabular-nums text-ink-600">{formatINR(i.price * i.quantity)}</span>
              </li>
            ))}
          </ul>
          {o.deliveryInstructions && <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900"><StickyNote className="mt-0.5 h-4 w-4 shrink-0" /> {o.deliveryInstructions}</p>}
          <dl className="mt-3 space-y-1 border-t border-dashed border-ink-200 pt-3 text-sm">
            <div className="flex justify-between text-ink-500"><dt>Item total</dt><dd className="tabular-nums">₹{o.subtotal?.toFixed(2)}</dd></div>
            {!!o.discount && o.discount > 0 && (
              <div className="flex justify-between font-semibold text-brand-700"><dt>Coupon {o.couponCode}</dt><dd className="tabular-nums">−₹{o.discount.toFixed(2)}</dd></div>
            )}
            <div className="flex justify-between text-ink-500"><dt>Delivery</dt><dd className="tabular-nums">{o.delivery ? `₹${o.delivery.toFixed(2)}` : 'Free'}</dd></div>
            <div className="flex justify-between text-ink-500"><dt>Taxes</dt><dd className="tabular-nums">₹{o.tax?.toFixed(2)}</dd></div>
            <div className="flex justify-between pt-1 text-base font-extrabold text-ink-900"><dt>Total</dt><dd className="tabular-nums">₹{o.total.toFixed(2)}</dd></div>
          </dl>
          {o.rating?.stars && (
            <div className="mt-3 rounded-lg bg-ink-50 px-3 py-2 text-sm">
              <p className="font-bold text-ink-900">Customer rated {'★'.repeat(o.rating.stars)}<span className="text-ink-300">{'★'.repeat(5 - o.rating.stars)}</span></p>
              {o.rating.comment && <p className="mt-0.5 text-ink-600">“{o.rating.comment}”</p>}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <PaymentBadge o={o} />
            {o.razorpayPaymentId && <span className="font-mono text-xs text-ink-400">{o.razorpayPaymentId}</span>}
            {o.paymentMethod === 'COD' && o.paymentStatus !== 'Paid' && o.status !== 'Cancelled' && (
              <Button size="xs" variant="secondary" icon={CheckCircle2} onClick={() => onChange(o, o.status, 'Paid')}>Mark cash collected</Button>
            )}
          </div>
          {/* Refund state of cancelled online orders */}
          {o.status === 'Cancelled' && o.paymentMethod === 'Razorpay' && o.paymentStatus === 'Refunded' && (
            <p className="mt-2 text-xs text-ink-500">Refunded {o.refundedAt ? formatDateTime(o.refundedAt) : ''}{o.refundId ? <> · <span className="font-mono">{o.refundId}</span></> : null}</p>
          )}
          {o.status === 'Cancelled' && o.paymentMethod === 'Razorpay' && o.paymentStatus === 'Paid' && !isKitchen && (
            <Notice tone="danger" className="mt-3" action={onRetryRefund ? <Button size="xs" variant="danger" loading={busy} onClick={onRetryRefund}>Retry refund</Button> : undefined}>
              <b>Customer not refunded yet.</b> {o.refundError ? `Razorpay said: ${o.refundError}` : 'Refund the payment so the customer gets their money back.'}
            </Notice>
          )}
        </section>

        {/* Customer */}
        <section className="px-5 py-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-400">Customer</h3>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-bold text-ink-900">{o.userName}</p>
              <p className="text-sm text-ink-600">+91 {o.userPhone}</p>
              {!isKitchen && <p className="truncate text-xs text-ink-400">{o.userEmail}</p>}
              {!isKitchen && o.userId && <Link to={`/admin/users/${o.userId}`} className="text-xs font-bold text-brand-600 hover:underline">View customer →</Link>}
            </div>
            {phone && (
              <div className="flex shrink-0 gap-2">
                <a href={`tel:+91${phone}`} className="btn btn-sm btn-secondary" title="Call"><Phone className="h-4 w-4" /> Call</a>
                <a href={`https://wa.me/91${phone}`} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-secondary" title="WhatsApp"><MessageCircle className="h-4 w-4" /></a>
              </div>
            )}
          </div>
        </section>

        {/* Address */}
        <section className="px-5 py-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-400">Deliver to</h3>
          {loc?.label && <Badge color="slate" className="mb-1.5">{loc.label}</Badge>}
          <p className="text-sm text-ink-800">{o.userAddress}</p>
          {loc?.landmark && <p className="mt-0.5 text-xs text-ink-500">Landmark: {loc.landmark}</p>}
          {mapUrl ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={`https://www.google.com/maps/dir/?api=1&destination=${loc!.lat},${loc!.lng}`} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-dark"><Navigation className="h-4 w-4" /> Directions</a>
              <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-secondary"><MapPin className="h-4 w-4" /> Exact pin <ExternalLink className="h-3 w-3" /></a>
            </div>
          ) : (
            <p className="mt-2 text-xs text-ink-400">No GPS pin for this order (typed address)</p>
          )}
        </section>

        {/* Kitchen routing (owner / manager) */}
        {!isKitchen && (
          <section className="px-5 py-4">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-400">Kitchen</h3>
            {o.kitchenName
              ? <p className="text-sm text-ink-800"><b>{o.kitchenName}</b>{o.kitchenDistanceKm != null && <span className="text-ink-500"> · {o.kitchenDistanceKm} km from customer</span>}</p>
              : <p className="text-sm font-semibold text-amber-700">Not assigned to any kitchen</p>}
            {!closed && (
              <div className="mt-2">
                <Select
                  ariaLabel="Assign kitchen"
                  disabled={busy}
                  value={o.kitchen || 'none'}
                  onChange={(v) => onAssign(o, v === 'none' ? null : v)}
                  options={[
                    { value: 'none', label: 'Unassigned' },
                    ...kitchens.filter((k) => k.isActive || k._id === o.kitchen).map((k) => ({
                      value: k._id,
                      label: k.name,
                      hint: k.isAccepting ? 'Accepting orders' : 'Paused',
                    })),
                  ]}
                />
              </div>
            )}
            {!!o.kitchenLog?.length && (
              <ul className="mt-2 space-y-0.5 text-xs text-ink-500">
                {o.kitchenLog.slice(-4).map((l, i) => (
                  <li key={i}>{formatDateTime(l.at)} · {l.action === 'rejected' ? `Declined by ${l.kitchenName}` : l.action === 'unassigned' ? 'Unassigned' : `Sent to ${l.kitchenName}`}{l.by && l.action !== 'rejected' ? ` (${l.by})` : l.action === 'rejected' && l.by?.includes('—') ? ` — ${l.by.split('—')[1].trim()}` : ''}</li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Delivery partner */}
        {hasFood && o.status !== 'Pending Payment' && (
          <section className="px-5 py-4">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-400">Delivery partner</h3>
            {o.riderName ? (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink-900">🛵 {o.riderName}</p>
                  <p className="text-xs text-ink-500">
                    {o.pickedUpAt ? `Picked up ${timeAgo(o.pickedUpAt)}` : o.riderAssignedAt ? `Assigned ${timeAgo(o.riderAssignedAt)} · on the way to the kitchen` : ''}
                    {!isKitchen && o.status === 'Delivered' && o.riderEarning ? ` · earned ${formatINR(o.riderEarning)}` : ''}
                  </p>
                </div>
                {o.riderPhone && <a href={`tel:+91${o.riderPhone}`} className="btn btn-sm btn-secondary shrink-0"><Phone className="h-4 w-4" /> Call</a>}
              </div>
            ) : (
              <p className="text-sm text-ink-600">{closed ? 'Delivered without a delivery partner' : isKitchen ? 'No rider yet — online delivery partners nearby can accept it. You can also deliver it yourself.' : 'No rider yet — nearby online riders see this order and can accept it.'}</p>
            )}
            {!isKitchen && !closed && o.status !== 'Out for Delivery' && (
              <div className="mt-2">
                <Select
                  ariaLabel="Assign delivery partner"
                  disabled={busy}
                  value={o.rider || 'none'}
                  onChange={(v) => onAssignRider(o, v === 'none' ? null : v)}
                  options={[
                    { value: 'none', label: riders.length ? 'No rider (riders can accept it)' : 'No delivery partners yet' },
                    ...riders.filter((r) => !r.isBlocked).map((r) => ({
                      value: r._id,
                      label: r.name,
                      hint: r.isOnline ? (r.stats.active ? `Online · ${r.stats.active} active` : 'Online · free') : 'Offline',
                    })),
                  ]}
                />
              </div>
            )}
            {!isKitchen && !!o.riderLog?.length && (
              <ul className="mt-2 space-y-0.5 text-xs text-ink-500">
                {o.riderLog.slice(-4).map((l, i) => (
                  <li key={i}>{formatDateTime(l.at)} · {({ assigned: 'Assigned to', accepted: 'Accepted by', released: 'Released by', unassigned: 'Taken from', picked_up: 'Picked up by', delivered: 'Delivered by' } as Record<string, string>)[l.action] || l.action} {l.riderName}</li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Timeline */}
        {!!o.statusHistory?.length && (
          <section className="px-5 py-4">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-400">Timeline</h3>
            <ol className="space-y-2 border-l-2 border-ink-200 pl-4">
              {o.statusHistory.map((h, i) => (
                <li key={i} className="relative text-sm">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-600 ring-2 ring-white" />
                  <span className="font-semibold text-ink-800">{ORDER_STATUS_LABEL[h.status] || h.status}</span>
                  <span className="text-xs text-ink-500"> · {formatDateTime(h.at)}{!isKitchen && h.by ? ` · ${h.by}` : ''}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* Manual status */}
        {o.status !== 'Pending Payment' && !(isKitchen && closed) && (
          <section className="px-5 py-4">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-400">Change status</h3>
            <Select
              ariaLabel="Order status"
              disabled={busy}
              value={o.status === 'Processing' ? 'Confirmed' : o.status}
              onChange={async (v) => {
                if (v === 'Cancelled' && !(await confirm({
                  title: `Cancel ${shortId(o._id)}?`,
                  description: 'The customer sees the order as cancelled. Paid online orders are refunded automatically through Razorpay.',
                  confirmLabel: 'Cancel order',
                  cancelLabel: 'Keep order',
                  tone: 'danger',
                }))) return;
                onChange(o, v);
              }}
              options={[
                ...(!statusOptions.includes(o.status) && o.status !== 'Processing' ? [o.status] : []),
                ...statusOptions,
              ].map((s) => ({
                value: s,
                label: ORDER_STATUS_LABEL[s] || s,
              }))}
            />
            {isKitchen && <p className="mt-1.5 flex items-center gap-1 text-xs text-ink-400"><Ban className="h-3 w-3" /> Only the store team can cancel orders.</p>}
          </section>
        )}
      </div>
    </Drawer>
  );
};

export default AdminOrders;
