import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Mail, Phone, MapPin, Calendar, ShoppingBag, Crown, Ban, UserCheck, UserX, ExternalLink,
  Home, Briefcase, MapPinned, LogIn, ShieldAlert, MessageCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { useAdminData } from '@/contexts/AdminDataContext';
import { Panel, StatGroup, StatCard, Badge, OrderStatusBadge, EmptyState, LoadingBlock, Button, Avatar, Pagination, usePagination, formatINR, formatDate, formatDateTime, timeAgo } from '@/components/admin/AdminUI';
import { useConfirm } from '@/components/admin/Confirm';
import { googleMapsLink } from '@/lib/geo';
import { CustomerStatusBadge } from '@/pages/admin/AdminUsers';

interface Detail {
  user: {
    _id: string; name: string; email: string; phone: string; city: string; address: string; picture: string; authProvider: string;
    addresses: { _id: string; label: string; houseNo?: string; landmark?: string; formattedAddress: string; lat?: number; lng?: number; isDefault?: boolean }[];
    createdAt: string; lastLoginAt: string | null; isActive: boolean; isBlocked: boolean; status: 'active' | 'inactive' | 'blocked';
    membership: { planName: string; planType: string; saladsPerWeek: string; startDate: string; endDate: string; status: string; ordersUsed: number } | null;
  };
  stats: { totalOrders: number; totalSpent: number; avgOrderValue: number; cancelledOrders: number; deliveredOrders: number; favouriteItem: string | null; lastOrderAt: string | null };
  orders: { _id: string; orderDate: string; status: string; total: number; paymentMethod: string; paymentStatus: string; items: { name: string; quantity: number }[]; userAddress: string }[];
}

const AdminUserDetail: React.FC = () => {
  const { userId = '' } = useParams();
  const { updateUserStatus } = useAdminData();
  const [data, setData] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await apiJson<Detail>(API_ENDPOINTS.ADMIN_USER(userId)));
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load customer');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => { load(); }, [load]);
  const confirm = useConfirm();
  const orderPager = usePagination(data?.orders || [], { pageSize: 10 });

  const act = async (action: 'block' | 'unblock' | 'activate' | 'deactivate') => {
    const ask = {
      block: { title: 'Block this customer?', description: 'They will be logged out and can’t order until you unblock them.', confirmLabel: 'Block customer' },
      deactivate: { title: 'Deactivate this account?', description: 'The customer will be logged out. You can activate it again any time.', confirmLabel: 'Deactivate' },
    } as const;
    if ((action === 'block' || action === 'deactivate') && !(await confirm({ ...ask[action], tone: 'danger' }))) return;
    setBusy(action);
    try {
      await updateUserStatus(userId, action);
      toast.success(`Customer ${action === 'block' ? 'blocked' : action === 'unblock' ? 'unblocked' : action === 'activate' ? 'activated' : 'deactivated'}`);
      await load();
    } catch (e: any) {
      toast.error(e?.message || 'Action failed');
    } finally {
      setBusy(null);
    }
  };

  if (loading && !data) return <><LoadingBlock label="Loading customer…" /></>;
  if (error || !data) {
    return (
      <>
        <EmptyState icon={ShieldAlert} title={error || 'Customer not found'} action={<Link to="/admin/users" className="text-sm font-semibold text-brand-700">← Back to customers</Link>} />
      </>
    );
  }

  const { user: u, stats, orders } = data;
  const phone = (u.phone || '').replace(/\D/g, '').slice(-10);

  return (
    <>

      {/* Profile header */}
      <section className="mb-6 border-b border-ink-200 pb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar name={u.name} src={u.picture} size={64} />
            <div>
              <h1 className="flex flex-wrap items-center gap-2 text-2xl font-extrabold tracking-tight text-ink-900">
                {u.name}
                <CustomerStatusBadge status={u.status} />
                {u.membership?.status === 'Active' && <Badge color="amber"><Crown className="h-3 w-3" /> Member</Badge>}
              </h1>
              <p className="text-sm text-ink-500">Customer since {formatDate(u.createdAt)} · {u.authProvider === 'google' ? 'Google sign-in' : 'Email sign-in'}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {phone && <a href={`tel:+91${phone}`} className="btn btn-secondary h-10 px-3 text-sm"><Phone className="h-4 w-4" /> Call</a>}
            {phone && <a href={`https://wa.me/91${phone}`} target="_blank" rel="noopener noreferrer" className="btn btn-secondary h-10 px-3 text-sm"><MessageCircle className="h-4 w-4" /> WhatsApp</a>}
            {u.isBlocked
              ? <Button icon={UserCheck} loading={busy === 'unblock'} onClick={() => act('unblock')}>Unblock</Button>
              : <Button variant="danger" icon={Ban} loading={busy === 'block'} onClick={() => act('block')}>Block</Button>}
            {!u.isBlocked && (u.isActive
              ? <Button variant="secondary" icon={UserX} loading={busy === 'deactivate'} onClick={() => act('deactivate')}>Deactivate</Button>
              : <Button variant="secondary" icon={UserCheck} loading={busy === 'activate'} onClick={() => act('activate')}>Activate</Button>)}
          </div>
        </div>
      </section>

      <StatGroup className="mb-6">
        <StatCard label="Orders" value={stats.totalOrders} hint={`${stats.deliveredOrders} delivered · ${stats.cancelledOrders} cancelled`} />
        <StatCard label="Total spent" value={formatINR(stats.totalSpent)} />
        <StatCard label="Avg. order value" value={formatINR(stats.avgOrderValue)} />
        <StatCard label="Favourite" value={<span className="text-base">{stats.favouriteItem || '—'}</span>} hint={stats.lastOrderAt ? `Last order ${timeAgo(stats.lastOrderAt)}` : 'No orders yet'} />
      </StatGroup>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Panel title="Contact & account">
            <ul className="space-y-3 text-sm">
              <li className="flex items-center gap-3"><Mail className="h-4 w-4 text-ink-400" /><a href={`mailto:${u.email}`} className="truncate text-ink-800 hover:text-brand-700">{u.email}</a></li>
              <li className="flex items-center gap-3"><Phone className="h-4 w-4 text-ink-400" /><span className="text-ink-800">{u.phone ? `+91 ${u.phone}` : <span className="text-ink-400">Not added</span>}</span></li>
              <li className="flex items-center gap-3"><Calendar className="h-4 w-4 text-ink-400" /><span className="text-ink-800">Joined {formatDate(u.createdAt)}</span></li>
              <li className="flex items-center gap-3"><LogIn className="h-4 w-4 text-ink-400" /><span className="text-ink-800">Last login {u.lastLoginAt ? timeAgo(u.lastLoginAt) : '—'}</span></li>
            </ul>
          </Panel>

          {u.membership && (
            <Panel title="Membership">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold text-ink-900">{u.membership.planName}</p>
                  <p className="text-xs text-ink-500">{u.membership.planType} · {u.membership.saladsPerWeek} salads/week</p>
                </div>
                <Badge color={u.membership.status === 'Active' ? 'green' : 'slate'}>{u.membership.status}</Badge>
              </div>
              <p className="mt-3 text-xs text-ink-500">{formatDate(u.membership.startDate)} → {formatDate(u.membership.endDate)} · {u.membership.ordersUsed} used</p>
            </Panel>
          )}

          <Panel title={`Saved addresses (${u.addresses.length})`}>
            {u.addresses.length === 0 ? (
              u.address ? <p className="text-sm text-ink-700">{u.address}{u.city ? `, ${u.city}` : ''}</p> : <p className="text-sm text-ink-400">No addresses saved</p>
            ) : (
              <ul className="-my-3 divide-y divide-ink-100">
                {u.addresses.map((a) => {
                  const Icon = a.label === 'Work' ? Briefcase : a.label === 'Other' ? MapPinned : Home;
                  return (
                    <li key={a._id} className="py-3 text-sm">
                      <p className="flex items-center gap-2 font-semibold text-ink-900"><Icon className="h-4 w-4 text-ink-500" /> {a.label} {a.isDefault && <Badge color="green">Default</Badge>}</p>
                      <p className="mt-1 text-ink-600">{[a.houseNo, a.formattedAddress].filter(Boolean).join(', ')}</p>
                      {a.landmark && <p className="text-xs text-ink-500">Landmark: {a.landmark}</p>}
                      {a.lat != null && (
                        <a href={googleMapsLink(a.lat, a.lng)} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                          <MapPin className="h-3 w-3" /> View pin <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>

        <Panel className="lg:col-span-2" title={`Order history (${orders.length})`} bodyClassName="p-0">
          {orders.length === 0 ? (
            <EmptyState icon={ShoppingBag} title="No orders yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-flat min-w-[600px]">
                <thead>
                  <tr><th className="px-5 py-3">Order</th><th className="px-5 py-3">Items</th><th className="px-5 py-3">Payment</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Total</th></tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {orderPager.pageItems.map((o) => (
                    <tr key={o._id} className="hover:bg-ink-50">
                      <td className="px-5 py-3">
                        <p className="font-mono font-semibold text-ink-900">#{o._id.slice(-6).toUpperCase()}</p>
                        <p className="text-xs text-ink-500">{formatDateTime(o.orderDate)}</p>
                      </td>
                      <td className="max-w-[220px] truncate px-5 py-3 text-ink-600">{o.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}</td>
                      <td className="px-5 py-3 text-xs text-ink-600">{o.paymentMethod === 'COD' ? 'COD' : 'Online'} · {o.paymentStatus}</td>
                      <td className="px-5 py-3"><OrderStatusBadge status={o.status} /></td>
                      <td className="px-5 py-3 text-right font-semibold tabular-nums">{formatINR(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination label="orders" page={orderPager.page} pages={orderPager.pages} total={orderPager.total} pageSize={orderPager.pageSize} onPageChange={orderPager.setPage} onPageSizeChange={orderPager.setPageSize} />
        </Panel>
      </div>
    </>
  );
};

export default AdminUserDetail;
