import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus, Search, Pencil, Ban, UserCheck, Trash2, LogOut, Eye, EyeOff, Wand2, Copy, ShieldCheck, ChefHat, Crown, Bike } from 'lucide-react';
import { toast } from 'sonner';
import {
  PageHeader, StatGroup, StatCard, Badge, EmptyState, LoadingBlock, Button, Field, Avatar, Modal, Tabs, Notice,
  Pagination, usePagination, inputCls, formatDate, timeAgo,
} from '@/components/admin/AdminUI';
import { Select, ActionMenu } from '@/components/admin/Dropdown';
import { useConfirm } from '@/components/admin/Confirm';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminData } from '@/contexts/AdminDataContext';

type Role = 'kitchen' | 'delivery' | 'admin' | 'super_admin';

interface Member {
  _id: string; name: string; email: string; phone: string; picture?: string; role: Role;
  kitchen: { _id: string; name: string } | null;
  rider?: { vehicleType: string; vehicleNumber: string; isOnline: boolean } | null;
  isBlocked: boolean; isActive: boolean; lastLoginAt: string | null; createdAt: string;
}

type FormState = { name: string; email: string; phone: string; role: Role; kitchenId: string; password: string; vehicleType: string; vehicleNumber: string };
const EMPTY: FormState = { name: '', email: '', phone: '', role: 'kitchen', kitchenId: '', password: '', vehicleType: 'bike', vehicleNumber: '' };
/** Kitchen and delivery partners can log in with just their mobile number (OTP). */
const PHONE_LOGIN: Role[] = ['kitchen', 'delivery'];

export const ROLES: { value: Role; title: string; text: string; icon: React.ElementType }[] = [
  { value: 'kitchen', title: 'Kitchen partner', text: 'Sees only their kitchen’s orders. Accepts, cooks and delivers.', icon: ChefHat },
  { value: 'delivery', title: 'Delivery partner', text: 'Accepts nearby deliveries, shares live location, earns per order.', icon: Bike },
  { value: 'admin', title: 'Store manager', text: 'All orders, menu, plans and customers. Can’t manage the team.', icon: ShieldCheck },
  { value: 'super_admin', title: 'Super Admin', text: 'Full control: settings, kitchens, team and payouts.', icon: Crown },
];
const ROLE_BADGE: Record<Role, { label: string; color: 'green' | 'blue' | 'dark' }> = {
  kitchen: { label: 'Kitchen partner', color: 'green' },
  delivery: { label: 'Delivery partner', color: 'blue' },
  admin: { label: 'Store manager', color: 'blue' },
  super_admin: { label: 'Super Admin', color: 'dark' },
};

const generatePassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const arr = new Uint32Array(14);
  crypto.getRandomValues(arr);
  const base = Array.from(arr, (n) => chars[n % chars.length]).join('');
  return `${base.slice(0, 6)}-${base.slice(6, 12)}${(arr[12] % 10)}${chars[arr[13] % 24]}`;
};

/** Super Admin: manage everyone who can log in to the panel. */
const AdminTeam: React.FC = () => {
  const { user } = useAuth();
  const confirm = useConfirm();
  const { kitchens, fetchKitchens } = useAdminData();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');
  const [modal, setModal] = useState<{ mode: 'create' | 'edit'; member?: Member } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiJson<{ admins: Member[] }>(API_ENDPOINTS.ADMINS);
      setMembers(Array.isArray(data.admins) ? data.admins : []);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not load the team');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); fetchKitchens().catch(() => undefined); }, [fetchKitchens]);


  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => (roleFilter === 'all' || m.role === roleFilter) && (!q || [m.name, m.email, m.phone, m.kitchen?.name].some((v) => (v || '').toLowerCase().includes(q))));
  }, [members, search, roleFilter]);

  const count = (r: Role) => members.filter((m) => m.role === r).length;
  const pager = usePagination(filtered, { pageSize: 20, resetKey: [search, roleFilter].join('|') });

  const run = async (id: string, fn: () => Promise<any>) => {
    setBusy(id);
    try {
      const data = await fn();
      toast.success(data?.message || 'Done');
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Action failed');
    } finally {
      setBusy(null);
    }
  };

  const toggleBlock = async (m: Member) => {
    if (!m.isBlocked && !(await confirm({ title: `Block ${m.name}?`, description: 'They will be logged out on every device immediately and can’t sign in until you unblock them.', confirmLabel: 'Block access', tone: 'danger' }))) return;
    run(m._id, () => apiJson(API_ENDPOINTS.BLOCK_ADMIN(m._id), { method: 'PATCH' }));
  };
  const forceLogout = async (m: Member) => {
    if (!(await confirm({ title: `Log ${m.name} out everywhere?`, description: 'They will need to sign in again on every phone and computer.', confirmLabel: 'Log out everywhere' }))) return;
    run(m._id, () => apiJson(API_ENDPOINTS.FORCE_LOGOUT_ADMIN(m._id), { method: 'POST' }));
  };
  const remove = async (m: Member) => {
    if (!(await confirm({ title: `Remove ${m.name}?`, description: <>{m.email || m.phone} will lose access to the panel permanently.</>, confirmLabel: 'Remove', tone: 'danger' }))) return;
    run(m._id, () => apiJson(API_ENDPOINTS.DELETE_ADMIN(m._id), { method: 'DELETE' }));
  };

  return (
    <>
      <PageHeader
        title="Team & access"
        description="Give each kitchen family and staff member their own login. They can sign in from any phone or computer."
        actions={<Button icon={UserPlus} onClick={() => setModal({ mode: 'create' })}>Add login</Button>}
      />

      <StatGroup cols={5} className="mb-6">
        <StatCard label="Kitchen partners" value={count('kitchen')} loading={loading && !members.length} />
        <StatCard label="Delivery partners" value={count('delivery')} loading={loading && !members.length} />
        <StatCard label="Store managers" value={count('admin')} loading={loading && !members.length} />
        <StatCard label="Super Admins" value={count('super_admin')} loading={loading && !members.length} />
        <StatCard label="Blocked" value={members.filter((m) => m.isBlocked).length} loading={loading && !members.length} />
      </StatGroup>

      {!kitchens.length && !loading && (
        <Notice icon={ChefHat} className="mb-5" action={<Link to="/admin/kitchens" className="btn btn-sm btn-primary">Add kitchen</Link>}>
          Create a kitchen first — every kitchen-partner login is linked to one kitchen.
        </Notice>
      )}

      <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <Tabs
          className="md:border-0"
          value={roleFilter}
          onChange={(v) => setRoleFilter(v as any)}
          items={[
            { value: 'all', label: 'Everyone', count: members.length },
            { value: 'kitchen', label: 'Kitchen partners', count: count('kitchen') },
            { value: 'delivery', label: 'Delivery partners', count: count('delivery') },
            { value: 'admin', label: 'Managers', count: count('admin') },
            { value: 'super_admin', label: 'Super Admins', count: count('super_admin') },
          ]}
        />
        <div className="relative md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input className={`${inputCls} pl-9`} placeholder="Search name, email, kitchen…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="rounded-xl border border-ink-200 bg-white">
        {loading && !members.length ? (
          <LoadingBlock label="Loading team…" />
        ) : !filtered.length ? (
          <EmptyState icon={UserPlus} title="No one here yet" description="Add a login for each kitchen partner or manager." />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-flat min-w-[760px]">
              <thead><tr><th>Person</th><th>Role</th><th>Kitchen</th><th>Last login</th><th>Status</th><th /></tr></thead>
              <tbody>
                {pager.pageItems.map((m) => {
                  const self = m._id === user?._id;
                  return (
                    <tr key={m._id} className="hover:bg-ink-50">
                      <td>
                        <div className="flex items-center gap-3">
                          <Avatar name={m.name} src={m.picture} size={36} />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-ink-900">{m.name} {self && <span className="text-xs font-normal text-ink-400">(you)</span>}</p>
                            <p className="truncate text-xs text-ink-500">{[m.email, m.phone && `+91 ${m.phone}`].filter(Boolean).join(' · ')}</p>
                          </div>
                        </div>
                      </td>
                      <td><Badge color={ROLE_BADGE[m.role]?.color || 'slate'}>{ROLE_BADGE[m.role]?.label || m.role}</Badge></td>
                      <td className="text-ink-700">{m.role === 'kitchen' ? (m.kitchen?.name || <span className="font-semibold text-red-600">Not linked</span>) : <span className="text-ink-300">—</span>}</td>
                      <td className="text-ink-600">{m.lastLoginAt ? timeAgo(m.lastLoginAt) : <span className="text-ink-400">Never</span>}<p className="text-xs text-ink-400">Added {formatDate(m.createdAt)}</p></td>
                      <td>{m.isBlocked ? <Badge color="red">Blocked</Badge> : <Badge color="green">Active</Badge>}</td>
                      <td className="text-right">
                        <ActionMenu
                          ariaLabel={`Actions for ${m.name}`}
                          disabled={busy === m._id}
                          items={[
                            { label: 'Edit details', icon: Pencil, onClick: () => setModal({ mode: 'edit', member: m }) },
                            { label: 'Log out everywhere', icon: LogOut, hidden: self, onClick: () => forceLogout(m) },
                            { label: m.isBlocked ? 'Unblock' : 'Block access', icon: m.isBlocked ? UserCheck : Ban, hidden: self, onClick: () => toggleBlock(m) },
                            { label: 'Remove', icon: Trash2, danger: true, hidden: self, onClick: () => remove(m) },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination label="people" page={pager.page} pages={pager.pages} total={pager.total} pageSize={pager.pageSize} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize} />
      </div>

      {modal && (
        <MemberModal
          mode={modal.mode}
          member={modal.member}
          isSelf={modal.member?._id === user?._id}
          kitchens={kitchens}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load(); }}
        />
      )}
    </>
  );
};

/* ------------------------------------------------------------------ */

export const MemberModal: React.FC<{
  mode: 'create' | 'edit';
  member?: Member;
  isSelf?: boolean;
  kitchens: { _id: string; name: string; isActive: boolean }[];
  presetKitchenId?: string;
  onClose: () => void;
  onSaved: () => void;
}> = ({ mode, member, isSelf, kitchens, presetKitchenId, onClose, onSaved }) => {
  const [form, setForm] = useState<FormState>(() => member
    ? { name: member.name, email: member.email || '', phone: member.phone || '', role: member.role, kitchenId: member.kitchen?._id || '', password: '', vehicleType: member.rider?.vehicleType || 'bike', vehicleNumber: member.rider?.vehicleNumber || '' }
    : { ...EMPTY, kitchenId: presetKitchenId || '' });
  const [showPw, setShowPw] = useState(mode === 'create');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{ email: string; password: string; phone: string } | null>(null);
  const phoneLogin = PHONE_LOGIN.includes(form.role);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.role === 'kitchen' && !form.kitchenId) { setError('Choose the kitchen this login belongs to'); return; }
    if (phoneLogin && !form.email.trim() && !/^[6-9]\d{9}$/.test(form.phone)) { setError('Add their mobile number (they log in with an OTP) or an email + password'); return; }
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: form.name, phone: form.phone, role: form.role,
        kitchenId: form.role === 'kitchen' ? form.kitchenId : undefined,
        ...(form.role === 'delivery' ? { vehicleType: form.vehicleType, vehicleNumber: form.vehicleNumber } : {}),
      };
      if (mode === 'create') {
        await apiJson(API_ENDPOINTS.CREATE_ADMIN, { method: 'POST', body: { ...body, ...(form.email.trim() ? { email: form.email.trim(), password: form.password } : {}) } });
        setCreated({ email: form.email.trim(), password: form.password, phone: form.phone });
      } else if (member) {
        if (!isSelf) { if (form.email.trim()) body.email = form.email.trim(); if (form.password) body.password = form.password; }
        const data = await apiJson<{ message: string }>(API_ENDPOINTS.UPDATE_ADMIN(member._id), { method: 'PUT', body });
        toast.success(data.message);
        onSaved();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  if (created) {
    const roleWord = form.role === 'kitchen' ? 'kitchen' : form.role === 'delivery' ? 'delivery partner' : 'admin';
    const lines = [`Salad Karo ${roleWord} login`];
    if (created.phone && PHONE_LOGIN.includes(form.role)) lines.push(`Open: ${window.location.origin}/login`, `Mobile: ${created.phone} (log in with the OTP you receive)`);
    if (created.email) lines.push(`Team login: ${window.location.origin}/staff/login`, `Email: ${created.email}`, `Password: ${created.password}`);
    const text = lines.join('\n');
    return (
      <Modal size="sm" title="Login created" description="Share these details privately (WhatsApp / in person). The password is shown only once." onClose={onSaved}
        footer={<Button onClick={onSaved}>Done</Button>}>
        <pre className="whitespace-pre-wrap rounded-lg bg-ink-50 p-4 font-mono text-sm text-ink-800">{text}</pre>
        <div className="mt-3 flex gap-2">
          <Button variant="secondary" icon={Copy} onClick={() => { navigator.clipboard?.writeText(text); toast.success('Copied'); }}>Copy</Button>
          <a className="btn btn-secondary h-10 px-4 text-sm" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
        </div>
      </Modal>
    );
  }

  const activeKitchens = kitchens.filter((k) => k.isActive || k._id === form.kitchenId);

  return (
    <Modal
      as="form"
      onSubmit={submit}
      size="lg"
      title={mode === 'create' ? 'Add a login' : `Edit ${member?.name}`}
      description={mode === 'create' ? (phoneLogin ? 'Kitchen & delivery partners log in with their mobile number (OTP). Email + password is optional.' : 'They sign in at the Team login page with this email and password.') : 'Changing mobile, email, password, role or kitchen logs them out of every device.'}
      onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={saving}>{mode === 'create' ? 'Create login' : 'Save changes'}</Button></>}
    >
      {!isSelf && (
        <fieldset className="mb-5">
          <legend className="mb-2 text-[13px] font-semibold text-ink-700">Role</legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {ROLES.map((r) => (
              <button key={r.value} type="button" onClick={() => setForm({ ...form, role: r.value })} aria-pressed={form.role === r.value}
                className={`rounded-xl border p-3 text-left transition-colors ${form.role === r.value ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'border-ink-200 hover:border-ink-300'}`}>
                <r.icon className={`h-5 w-5 ${form.role === r.value ? 'text-brand-700' : 'text-ink-400'}`} />
                <p className="mt-1.5 text-sm font-bold text-ink-900">{r.title}</p>
                <p className="mt-0.5 text-xs leading-snug text-ink-500">{r.text}</p>
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {form.role === 'kitchen' && !isSelf && (
          <Field label="Kitchen" className="sm:col-span-2" hint={!activeKitchens.length ? 'No kitchens yet — add one on the Kitchens page.' : undefined}>
            <Select
              ariaLabel="Kitchen"
              placeholder="Choose kitchen…"
              value={form.kitchenId}
              onChange={(v) => setForm({ ...form, kitchenId: v })}
              options={activeKitchens.map((k) => ({ value: k._id, label: k.name }))}
            />
          </Field>
        )}
        <Field label="Full name"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} maxLength={80} /></Field>
        <Field label="Mobile number" hint={phoneLogin ? 'They log in with an OTP on this number' : undefined}><input className={inputCls} inputMode="numeric" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="10-digit number" required={phoneLogin && !form.email} /></Field>
        {form.role === 'delivery' && !isSelf && (
          <>
            <Field label="Vehicle">
              <Select ariaLabel="Vehicle" value={form.vehicleType} onChange={(v) => setForm({ ...form, vehicleType: v })}
                options={[{ value: 'bike', label: 'Bike' }, { value: 'scooter', label: 'Scooter' }, { value: 'ev', label: 'Electric' }, { value: 'cycle', label: 'Cycle' }, { value: 'other', label: 'Other' }]} />
            </Field>
            <Field label="Vehicle number" hint="Optional"><input className={inputCls} value={form.vehicleNumber} onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value.toUpperCase() })} maxLength={20} /></Field>
          </>
        )}
        <Field label={phoneLogin ? 'Login email (optional)' : 'Login email'} hint={isSelf ? 'Change your own email from My profile' : phoneLogin ? 'Only if they also want a password login' : undefined}>
          <input className={inputCls} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required={!phoneLogin} disabled={isSelf} autoComplete="off" />
        </Field>
        {!isSelf && (!phoneLogin || form.email.trim() || mode === 'edit') && (
          <Field label={mode === 'create' ? 'Password' : 'New password'} hint={mode === 'edit' ? 'Leave empty to keep the current password' : 'At least 8 characters with letters and numbers'}>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input className={`${inputCls} pr-9`} type={showPw ? 'text' : 'password'} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required={mode === 'create' && Boolean(form.email.trim())} autoComplete="new-password" />
                <button type="button" onClick={() => setShowPw((s) => !s)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-400" aria-label="Show password">{showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
              </div>
              <Button variant="secondary" icon={Wand2} onClick={() => { setForm({ ...form, password: generatePassword() }); setShowPw(true); }} title="Generate a strong password">Generate</Button>
            </div>
          </Field>
        )}
      </div>
      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
    </Modal>
  );
};

export default AdminTeam;
