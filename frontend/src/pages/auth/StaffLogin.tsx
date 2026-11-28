import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { AuthLayout } from './Login';
import { postLoginPath } from './authShared';

/**
 * Team login (owner, managers, kitchen partners, delivery partners) with email + password.
 * Customers sign in with their mobile number or Google on /login.
 */
const StaffLogin: React.FC = () => {
  const { login, user, isVerified } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isVerified && user) navigate(postLoginPath(user, from), { replace: true });
  }, [isVerified, user, from, navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email address');
    if (!password) return setError('Enter your password');
    setLoading(true);
    const res = await login(email.trim(), password);
    setLoading(false);
    if (res.ok && res.user) {
      toast.success(`Welcome back, ${res.user.name?.split(' ')[0] || ''}`);
      navigate(postLoginPath(res.user, from), { replace: true });
    } else setError(res.error || 'Login failed');
  };

  return (
    <AuthLayout onBack={() => navigate('/login')}>
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-ink-900 text-white"><ShieldCheck className="h-6 w-6" /></div>
      <h1 className="mt-4 text-[26px] font-extrabold tracking-tight text-ink-900">Team login</h1>
      <p className="mt-1 text-[15px] text-ink-600">Owner, managers, kitchen &amp; delivery partners</p>

      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="st-email" className="field-label">Email</label>
          <input id="st-email" type="email" autoComplete="username" className="field" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} />
        </div>
        <div>
          <label htmlFor="st-password" className="field-label">Password</label>
          <div className="relative">
            <input id="st-password" type={showPw ? 'text' : 'password'} autoComplete="current-password" className="field pr-12" value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} />
            <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-ink-500" aria-label={showPw ? 'Hide password' : 'Show password'}>
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        {error && <p className="text-sm font-semibold text-red-600" role="alert">{error}</p>}
        <button type="submit" disabled={loading} className="btn btn-lg btn-dark w-full">
          {loading && <Loader2 className="h-4 w-4 animate-spin" />} Login
        </button>
      </form>

      <p className="mt-6 rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-600">
        Kitchen and delivery partners can also log in with the <b>mobile number</b> the owner registered —{' '}
        <Link to="/login" className="font-bold text-brand-600">use OTP instead</Link>.
      </p>
    </AuthLayout>
  );
};

export default StaffLogin;
