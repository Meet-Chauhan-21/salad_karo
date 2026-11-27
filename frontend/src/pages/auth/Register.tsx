import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth, AuthUser } from '@/contexts/AuthContext';
import GoogleSignInButton from '@/components/auth/GoogleSignInButton';
import { GOOGLE_CLIENT_ID } from '@/lib/google';
import { AuthShell, OrDivider, postLoginPath } from '@/pages/auth/Login';

export const passwordChecks = (pw: string) => [
  { ok: pw.length >= 8, label: '8+ characters' },
  { ok: /[A-Za-z]/.test(pw), label: 'a letter' },
  { ok: /\d/.test(pw), label: 'a number' },
];

const Register: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as any)?.from as string | undefined;
  const { register, user, isVerified } = useAuth();

  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [showPw, setShowPw] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isVerified && user) navigate(postLoginPath(user, from), { replace: true });
  }, [isVerified, user, from, navigate]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = k === 'phone' ? e.target.value.replace(/\D/g, '').slice(0, 10) : e.target.value;
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((er) => ({ ...er, [k]: '', form: '' }));
  };

  const validate = () => {
    const next: Record<string, string> = {};
    if (form.name.trim().length < 2) next.name = 'Enter your full name';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid email';
    if (form.phone && !/^[6-9]\d{9}$/.test(form.phone)) next.phone = 'Enter a valid 10-digit mobile number';
    if (!passwordChecks(form.password).every((c) => c.ok)) next.password = 'Use 8+ characters with a letter and a number';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const done = (u: AuthUser, isNewUser?: boolean) => {
    toast.success(isNewUser === false ? `Welcome back, ${u.name?.split(' ')[0] || ''}` : `Account created. Welcome, ${u.name?.split(' ')[0] || ''}`);
    navigate(postLoginPath(u, from), { replace: true });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setLoading(true);
    const res = await register({ name: form.name.trim(), email: form.email.trim(), phone: form.phone, password: form.password });
    setLoading(false);
    if (res.ok && res.user) done(res.user, true);
    else setErrors({ form: res.error || 'Could not create account' });
  };

  return (
    <AuthShell title="Sign up" subtitle={<>or <Link to="/login" state={{ from }} className="font-bold text-brand-600">login to your account</Link></>}>
      <GoogleSignInButton onSuccess={done} text="signup_with" oneTap={false} />
      {GOOGLE_CLIENT_ID && <OrDivider />}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="rg-name" className="field-label">Full name</label>
          <input id="rg-name" className={`field ${errors.name ? 'field-error' : ''}`} autoComplete="name" value={form.name} onChange={set('name')} />
          {errors.name && <p className="mt-1 text-sm text-red-600">{errors.name}</p>}
        </div>
        <div>
          <label htmlFor="rg-email" className="field-label">Email</label>
          <input id="rg-email" type="email" className={`field ${errors.email ? 'field-error' : ''}`} autoComplete="email" value={form.email} onChange={set('email')} />
          {errors.email && <p className="mt-1 text-sm text-red-600">{errors.email}</p>}
        </div>
        <div>
          <label htmlFor="rg-phone" className="field-label">Mobile number <span className="font-normal text-ink-400">(optional)</span></label>
          <div className={`flex h-12 items-center rounded-lg border bg-white focus-within:ring-1 ${errors.phone ? 'border-red-500 focus-within:ring-red-500' : 'border-ink-300 focus-within:border-brand-600 focus-within:ring-brand-600'}`}>
            <span className="border-r border-ink-200 px-3 text-[15px] text-ink-500">+91</span>
            <input id="rg-phone" type="tel" inputMode="numeric" autoComplete="tel-national" className="h-full w-full bg-transparent px-3 text-[15px] outline-none" value={form.phone} onChange={set('phone')} />
          </div>
          {errors.phone && <p className="mt-1 text-sm text-red-600">{errors.phone}</p>}
        </div>
        <div>
          <label htmlFor="rg-password" className="field-label">Password</label>
          <div className="relative">
            <input id="rg-password" type={showPw ? 'text' : 'password'} autoComplete="new-password" className={`field pr-12 ${errors.password ? 'field-error' : ''}`} value={form.password} onChange={set('password')} />
            <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-ink-500" aria-label={showPw ? 'Hide password' : 'Show password'}>
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <p className={`mt-1 text-xs ${errors.password ? 'text-red-600' : 'text-ink-500'}`}>
            Must include {passwordChecks(form.password).map((c, i) => <span key={c.label} className={form.password && c.ok ? 'text-brand-700' : ''}>{i ? ', ' : ''}{c.label}</span>)}
          </p>
        </div>
        {errors.form && <p className="text-sm font-medium text-red-600" role="alert">{errors.form}</p>}
        <button type="submit" disabled={loading} className="btn btn-lg btn-primary w-full">
          {loading && <Loader2 className="h-4 w-4 animate-spin" />} Create account
        </button>
      </form>
    </AuthShell>
  );
};

export default Register;
