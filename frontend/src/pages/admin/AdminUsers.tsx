import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Search, RefreshCw, ChevronRight, Crown, Ban, Download } from 'lucide-react';
import { useAdminData, AdminCustomer } from '@/contexts/AdminDataContext';
import { PageHeader, Panel, StatGroup, StatCard, Badge, EmptyState, LoadingBlock, Button, Avatar, Pagination, usePagination, inputCls, formatINR, formatDate, timeAgo } from '@/components/admin/AdminUI';
import { Select } from '@/components/admin/Dropdown';

type SortKey = 'recent' | 'orders' | 'spent' | 'name';

export const CustomerStatusBadge: React.FC<{ status: AdminCustomer['status'] }> = ({ status }) =>
  status === 'blocked' ? <Badge color="red"><Ban className="h-3 w-3" /> Blocked</Badge>
    : status === 'inactive' ? <Badge color="amber">Inactive</Badge>
      : <Badge color="green">Active</Badge>;

const AdminUsers: React.FC = () => {
  const navigate = useNavigate();
  const { users, usersLoading, fetchUsers } = useAdminData();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive' | 'blocked'>('all');
  const [sort, setSort] = useState<SortKey>('recent');

  useEffect(() => { fetchUsers(true); }, [fetchUsers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = users.filter((u) => {
      if (status !== 'all' && u.status !== status) return false;
      if (!q) return true;
      return [u.name, u.email, u.phone, u.city].some((v) => (v || '').toLowerCase().includes(q));
    });
    const sorted = [...list];
    if (sort === 'orders') sorted.sort((a, b) => b.totalOrders - a.totalOrders);
    else if (sort === 'spent') sorted.sort((a, b) => b.totalSpent - a.totalSpent);
    else if (sort === 'name') sorted.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    return sorted;
  }, [users, search, status, sort]);

  const pager = usePagination(filtered, { pageSize: 20, resetKey: [search, status, sort].join('|') });
  const pageItems = pager.pageItems;

  const totals = useMemo(() => ({
    active: users.filter((u) => u.status === 'active').length,
    revenue: users.reduce((s, u) => s + (u.totalSpent || 0), 0),
    members: users.filter((u) => u.membershipStatus === 'Active').length,
  }), [users]);

  const exportCsv = () => {
    const header = ['Name', 'Email', 'Phone', 'City', 'Orders', 'Total spent', 'Status', 'Joined'];
    const rows = filtered.map((u) => [u.name, u.email, u.phone || '', u.city || '', u.totalOrders, u.totalSpent, u.status, formatDate(u.joinDate)]);
    // Prefix cells starting with = + - @ so spreadsheet apps don't execute them as formulas
    const cell = (c: unknown) => {
      const v = String(c ?? '');
      return `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    };
    const csv = [header, ...rows].map((r) => r.map(cell).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHeader
        icon={Users}
        title="Customers"
        description="Everyone who has signed up. Click a customer to see their orders, addresses and account status."
        actions={<>
          <Button variant="secondary" icon={Download} onClick={exportCsv} disabled={!filtered.length}>Export CSV</Button>
          <Button variant="secondary" icon={RefreshCw} loading={usersLoading} onClick={() => fetchUsers(true)}>Refresh</Button>
        </>}
      />

      <StatGroup className="mb-6">
        <StatCard label="Total customers" value={users.length} loading={usersLoading && !users.length} />
        <StatCard label="Active" value={totals.active} loading={usersLoading && !users.length} />
        <StatCard label="Lifetime value" value={formatINR(totals.revenue)} loading={usersLoading && !users.length} />
        <StatCard label="Members" value={totals.members} loading={usersLoading && !users.length} />
      </StatGroup>

      <Panel bodyClassName="p-0">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 md:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input className={`${inputCls} pl-9`} placeholder="Search name, email, phone or city…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="md:w-44">
            <Select
              ariaLabel="Status filter"
              value={status}
              onChange={(v) => setStatus(v as typeof status)}
              options={[
                { value: 'all', label: 'All statuses' },
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Inactive' },
                { value: 'blocked', label: 'Blocked' },
              ]}
            />
          </div>
          <div className="md:w-48">
            <Select
              ariaLabel="Sort"
              value={sort}
              onChange={(v) => setSort(v as SortKey)}
              options={[
                { value: 'recent', label: 'Newest first' },
                { value: 'orders', label: 'Most orders' },
                { value: 'spent', label: 'Highest spend' },
                { value: 'name', label: 'Name A–Z' },
              ]}
            />
          </div>
        </div>

        {usersLoading && !users.length ? (
          <LoadingBlock label="Loading customers…" />
        ) : !pageItems.length ? (
          <EmptyState icon={Users} title="No customers found" description={search ? 'Try a different search.' : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-ink-50 text-left text-xs uppercase tracking-wide text-ink-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Customer</th>
                  <th className="px-5 py-3 font-semibold">Phone / City</th>
                  <th className="px-5 py-3 text-right font-semibold">Orders</th>
                  <th className="px-5 py-3 text-right font-semibold">Spent</th>
                  <th className="px-5 py-3 font-semibold">Last order</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {pageItems.map((u) => (
                  <tr key={u._id} onClick={() => navigate(`/admin/users/${u._id}`)} className="cursor-pointer hover:bg-ink-50">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={u.name} src={u.picture} size={36} />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate font-medium text-ink-900">
                            {u.name}
                            {u.membershipStatus === 'Active' && <Crown className="h-3.5 w-3.5 text-amber-500" aria-label="Member" />}
                          </p>
                          <p className="truncate text-xs text-ink-500">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-ink-600">
                      <p>{u.phone || '—'}</p>
                      <p className="text-xs text-ink-400">{u.city || ''}</p>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">{u.totalOrders}</td>
                    <td className="px-5 py-3 text-right font-semibold tabular-nums">{formatINR(u.totalSpent)}</td>
                    <td className="px-5 py-3 text-ink-600">{u.lastOrderAt ? timeAgo(u.lastOrderAt) : <span className="text-ink-400">Never</span>}</td>
                    <td className="px-5 py-3"><CustomerStatusBadge status={u.status} /></td>
                    <td className="px-5 py-3 text-right"><ChevronRight className="ml-auto h-4 w-4 text-ink-400" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination label="customers" page={pager.page} pages={pager.pages} total={pager.total} pageSize={pager.pageSize} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize} />
      </Panel>
    </>
  );
};

export default AdminUsers;
