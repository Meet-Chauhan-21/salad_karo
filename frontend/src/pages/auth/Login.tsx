import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import Header from '@/components/layout/Header';
import { useAuth, AuthUser } from '@/contexts/AuthContext';
import GoogleSignInButton from '@/components/auth/GoogleSignInButton';
import { GOOGLE_CLIENT_ID } from '@/lib/google';
import { LOGO } from '@/components/common/Logo';

export const postLoginPath = (user: AuthUser, from?: string) => {
  const isStaff = ['kitchen', 'admin', 'super_admin'].includes(String(user.role));
  // Only same-site paths ("/menu"), never "//evil.com" or "/\evil.com" (open redirect)
  const safeFrom = typeof from === 'string' && /^\/(?![/\\])[^\s\\]*$/.test(from) ? from : undefined;
  from = safeFrom;
  if (from && !from.startsWith('/login') && !from.startsWith('/register')) {
    if (from.startsWith('/admin') && !isStaff) return '/';
    return from;
  }
  // Kitchen partners land straight on their live order board
  if (user.role === 'kitchen') return '/admin/orders';
  return isStaff ? '/admin/dashboard' : '/';
};

export const AuthShell: React.FC<{ title: string; subtitle: React.ReactNode; children: React.ReactNode }> = ({ title, subtitle, children }) => (
  <div className="min-h-screen bg-white md:bg-ink-50">
    <Header />
    <main className="mx-auto w-full max-w-[440px] px-4 py-8 md:py-14">
      <div className="md:rounded-2xl md:border md:border-ink-200 md:bg-white md:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-extrabold tracking-tight text-ink-900">{title}</h1>
            <p className="mt-1 text-sm text-ink-600">{subtitle}</p>
            <span className="mt-4 block h-0.5 w-8 bg-ink-900" />
          </div>
          <img src={LOGO.mark} alt="" className="h-20 w-20 shrink-0 object-contain" />
        </div>
        <div className="mt-8">{children}</div>
      </div>
      <p className="mt-6 text-center text-xs leading-relaxed text-ink-500">
        By continuing, you agree to our <Link to="/disclaimer" className="font-semibold text-ink-700 underline">Terms</Link> and <Link to="/privacy-policy" className="font-semibold text-ink-700 underline">Privacy Policy</Link>.
      </p>
    </main>
  </div>
);

export const OrDivider = () => (
  <div className="my-6 flex items-center gap-3 text-xs font-medium text-ink-400">
    <span className="h-px flex-1 bg-ink-200" /> or <span className="h-px flex-1 bg-ink-200" />
  </div>
);

const Login: React.FC = () => {
  const { login, user, isVerified } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as any)?.from as string | undefined;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isVerified && user) navigate(postLoginPath(user, from), { replace: true });
  }, [isVerified, user, from, navigate]);

  const done = (u: AuthUser, isNewUser?: boolean) => {
    toast.success(isNewUser ? `Welcome to Salad Karo, ${u.name?.split(' ')[0] || ''}` : `Welcome back, ${u.name?.split(' ')[0] || ''}`);
    navigate(postLoginPath(u, from), { replace: true });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email address');
    if (!password) return setError('Enter your password');
    setLoading(true);
    const res = await login(email.trim(), password);
    setLoading(false);
    if (res.ok && res.user) done(res.user);
    else setError(res.error || 'Login failed');
  };

  return (
    <AuthShell title="Login" subtitle={<>or <Link to="/register" state={{ from }} className="font-bold text-brand-600">create an account</Link></>}>
      <GoogleSignInButton onSuccess={done} />
      {GOOGLE_CLIENT_ID && <OrDivider />}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="login-email" className="field-label">Email</label>
          <input id="login-email" type="email" autoComplete="email" className="field" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} />
        </div>
        <div>
          <label htmlFor="login-password" className="field-label">Password</label>
          <div className="relative">
            <input id="login-password" type={showPw ? 'text' : 'password'} autoComplete="current-password" className="field pr-12" value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} />
            <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-ink-500" aria-label={showPw ? 'Hide password' : 'Show password'}>
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        {error && <p className="text-sm font-medium text-red-600" role="alert">{error}</p>}
        <button type="submit" disabled={loading} className="btn btn-lg btn-primary w-full">
          {loading && <Loader2 className="h-4 w-4 animate-spin" />} Login
        </button>
      </form>
    </AuthShell>
  );
};

export default Login;
