import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { KeyRound, ShieldCheck, Mail, Eye, EyeOff, Check, X, LogOut, Save, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader, Panel, Button, Field, inputCls, Avatar, Badge, Tabs, formatDate, timeAgo } from '@/components/admin/AdminUI';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/components/admin/Confirm';

interface AdminProfileData {
  _id: string; name: string; email: string; phone: string; city: string; address: string; picture?: string;
  role: 'kitchen' | 'admin' | 'super_admin'; kitchen?: { _id: string; name: string } | null; hasPassword: boolean; lastLoginAt: string | null; createdAt: string;
}

const pwRules = (pw: string) => [
  { ok: pw.length >= 8, label: '8+ characters' },
  { ok: /[A-Za-z]/.test(pw), label: 'A letter' },
  { ok: /\d/.test(pw), label: 'A number' },
];

const AdminProfile: React.FC = () => {
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'security' ? 'security' : 'profile';
  const navigate = useNavigate();
  const { setUser, logoutAllDevices } = useAuth();

  const [profile, setProfile] = useState<AdminProfileData | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', city: '', address: '' });
  const [saving, setSaving] = useState(false);

  const [cred, setCred] = useState({ currentPassword: '', newEmail: '', newPassword: '', confirmPassword: '' });
  const [showPw, setShowPw] = useState(false);
  const [credSaving, setCredSaving] = useState(false);
  const [credError, setCredError] = useState('');

  const load = async () => {
    try {
      const data = await apiJson<{ admin: AdminProfileData }>(API_ENDPOINTS.ADMIN_PROFILE);
      setProfile(data.admin);
      setForm({ name: data.admin.name || '', phone: data.admin.phone || '', city: data.admin.city || '', address: data.admin.address || '' });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not load profile');
    }
  };
  useEffect(() => { load(); }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) return toast.error('Name must be at least 2 characters');
    if (form.phone && !/^[6-9]\d{9}$/.test(form.phone)) return toast.error('Enter a valid 10-digit mobile number');
    setSaving(true);
    try {
      const data = await apiJson<{ admin: AdminProfileData }>(API_ENDPOINTS.ADMIN_PROFILE, { method: 'PUT', body: form });
      setProfile((p) => ({ ...(p as AdminProfileData), ...data.admin }));
      setUser({ ...(await apiJson(API_ENDPOINTS.ME)).user });
      toast.success('Profile updated');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const saveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredError('');
    const changingEmail = cred.newEmail.trim() && cred.newEmail.trim().toLowerCase() !== profile?.email;
    const changingPw = !!cred.newPassword;
    if (!changingEmail && !changingPw) return setCredError('Enter a new email or a new password');
    if (changingEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cred.newEmail.trim())) return setCredError('Enter a valid email address');
    if (changingPw) {
      if (!pwRules(cred.newPassword).every((r) => r.ok)) return setCredError('New password must be 8+ characters with a letter and a number');
      if (cred.newPassword !== cred.confirmPassword) return setCredError('New passwords do not match');
    }
    if (profile?.hasPassword !== false && !cred.currentPassword) return setCredError('Enter your current password to confirm');

    setCredSaving(true);
    try {
      const data = await apiJson(API_ENDPOINTS.ADMIN_CREDENTIALS, {
        method: 'PUT',
        body: {
          currentPassword: cred.currentPassword,
          ...(changingEmail ? { newEmail: cred.newEmail.trim() } : {}),
          ...(changingPw ? { newPassword: cred.newPassword } : {}),
        },
      });
      setProfile((p) => ({ ...(p as AdminProfileData), ...data.admin }));
      setUser(data.user);
      setCred({ currentPassword: '', newEmail: '', newPassword: '', confirmPassword: '' });
      toast.success(data.message || 'Login credentials updated');
    } catch (e) {
      setCredError(e instanceof ApiError ? e.message : 'Could not update credentials');
    } finally {
      setCredSaving(false);
    }
  };

  const isSuper = profile?.role === 'super_admin';
  const roleName = isSuper
    ? 'Owner · Super Admin'
    : profile?.role === 'kitchen'
      ? `Kitchen partner${profile?.kitchen?.name ? ` · ${profile.kitchen.name}` : ''}`
      : 'Store manager';

  return (
    <>
      <PageHeader title="My profile" description="Your personal details and login credentials." />

      {/* Identity */}
      <section className="mb-6 flex flex-col gap-4 border-b border-ink-200 pb-6 sm:flex-row sm:items-center">
        <Avatar name={profile?.name} src={profile?.picture} size={64} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-lg font-bold text-ink-900">
            {profile?.name || '…'}
            <Badge color="green"><ShieldCheck className="h-3 w-3" /> {roleName}</Badge>
          </p>
          <p className="truncate text-sm text-ink-500">{profile?.email || (profile?.phone ? `+91 ${profile.phone}` : '')}</p>
        </div>
        <div className="grid grid-cols-2 gap-4 text-xs text-ink-500 sm:text-right">
          <div><p className="font-semibold text-ink-700">Member since</p>{formatDate(profile?.createdAt)}</div>
          <div><p className="font-semibold text-ink-700">Last login</p>{timeAgo(profile?.lastLoginAt)}</div>
        </div>
      </section>

      <Tabs
        className="mb-5"
        value={tab}
        onChange={(v) => setParams(v === 'profile' ? {} : { tab: v }, { replace: true })}
        items={[{ value: 'profile', label: 'Profile details' }, { value: 'security', label: 'Login & security' }]}
      />

      {tab === 'profile' ? (
        <Panel title="Profile details" description="Shown to your team in the panel.">
          <form onSubmit={saveProfile} className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Mobile number"><input className={inputCls} inputMode="numeric" maxLength={10} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="10-digit number" /></Field>
            <Field label="City"><input className={inputCls} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
            <Field label="Login email" hint="Change it from Login & security"><input className={inputCls} value={profile?.email || ''} disabled /></Field>
            <Field label="Address" className="sm:col-span-2"><textarea className={`${inputCls} h-20 py-2`} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Button type="submit" icon={Save} loading={saving}>Save changes</Button></div>
          </form>
        </Panel>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <Panel className="lg:col-span-2" title="Change login email / password" description="For your security, confirm with your current password. Other devices will be signed out.">
            <form onSubmit={saveCredentials} className="space-y-4" autoComplete="off">
              <Field label="New login email" hint={`Current: ${profile?.email || ''}`}>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                  <input className={`${inputCls} pl-9`} type="email" placeholder="Leave empty to keep current email" value={cred.newEmail} onChange={(e) => setCred({ ...cred, newEmail: e.target.value })} autoComplete="off" />
                </div>
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="New password">
                  <div className="relative">
                    <input className={`${inputCls} pr-10`} type={showPw ? 'text' : 'password'} placeholder="Leave empty to keep current" value={cred.newPassword} onChange={(e) => setCred({ ...cred, newPassword: e.target.value })} autoComplete="new-password" />
                    <button type="button" onClick={() => setShowPw((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400" aria-label="Toggle password visibility">{showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                  </div>
                </Field>
                <Field label="Confirm new password">
                  <input className={inputCls} type={showPw ? 'text' : 'password'} value={cred.confirmPassword} onChange={(e) => setCred({ ...cred, confirmPassword: e.target.value })} autoComplete="new-password" />
                </Field>
              </div>
              {cred.newPassword && (
                <div className="flex flex-wrap gap-3">
                  {pwRules(cred.newPassword).map((r) => (
                    <span key={r.label} className={`flex items-center gap-1 text-xs ${r.ok ? 'text-brand-600' : 'text-ink-400'}`}>{r.ok ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />} {r.label}</span>
                  ))}
                </div>
              )}

              <div className="border-t border-ink-100 pt-4">
                <Field label="Current password" hint={profile?.hasPassword === false ? 'Your account has no password yet (Google sign-in) — not required.' : 'Required to confirm it’s you'}>
                  <input className={inputCls} type="password" value={cred.currentPassword} onChange={(e) => setCred({ ...cred, currentPassword: e.target.value })} autoComplete="current-password" disabled={profile?.hasPassword === false} />
                </Field>
              </div>

              {credError && <p className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert"><AlertTriangle className="h-4 w-4" /> {credError}</p>}
              <Button type="submit" icon={KeyRound} loading={credSaving}>Update credentials</Button>
            </form>
          </Panel>

          <div className="space-y-6">
            <Panel title="Security tips">
              <ul className="space-y-2 text-sm text-ink-600">
                <li>• Use a unique password you don't use anywhere else.</li>
                <li>• Never share admin credentials — {isSuper ? 'create a separate login for each person' : 'ask the owner for a separate login'} instead.</li>
                <li>• Changing your password signs out all other devices immediately.</li>
              </ul>
            </Panel>
            <Panel title="Sessions">
              <p className="mb-3 text-sm text-ink-600">Signed in on a shared or lost device?</p>
              <Button variant="danger" icon={LogOut} onClick={async () => { if (!(await confirm({ title: 'Sign out everywhere?', description: 'You will be logged out on every device, including this one.', confirmLabel: 'Sign out everywhere', tone: 'danger' }))) return; await logoutAllDevices(); toast.success('Signed out everywhere'); navigate('/login', { replace: true }); }}>
                Sign out everywhere
              </Button>
            </Panel>
          </div>
        </div>
      )}
    </>
  );
};

export default AdminProfile;
