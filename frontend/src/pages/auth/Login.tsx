import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Loader2, Pencil, ShieldCheck, Smartphone, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth, AuthUser } from '@/contexts/AuthContext';
import GoogleSignInButton from '@/components/auth/GoogleSignInButton';
import OtpInput from '@/components/auth/OtpInput';
import { GOOGLE_CLIENT_ID } from '@/lib/google';
import { LOGO } from '@/components/common/Logo';
import { useStoreSettings } from '@/hooks/useStoreSettings';
import { isIndianMobile, postLoginPath } from './authShared';

type Step = 'phone' | 'otp' | 'name';

const STICKERS = ['🥗', '🥑', '🥒', '🍅', '🥕', '🫑', '🍋', '🥬'];

/** Floating food stickers on the brand panel (pure CSS animation). */
const StickerField: React.FC<{ dense?: boolean }> = ({ dense }) => (
  <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
    {STICKERS.slice(0, dense ? 8 : 6).map((s, i) => (
      <span
        key={s}
        className="login-sticker absolute select-none"
        style={{
          left: `${[6, 72, 18, 84, 44, 60, 30, 90][i]}%`,
          top: `${[14, 10, 58, 52, 26, 72, 82, 30][i]}%`,
          fontSize: `${[44, 38, 34, 46, 30, 36, 28, 32][i]}px`,
          animationDelay: `${i * -0.9}s`,
          animationDuration: `${6 + (i % 3)}s`,
        }}
      >
        {s}
      </span>
    ))}
  </div>
);

/** Bottom sheet card with the brand panel above it on phones, side by side on desktop. */
export const AuthLayout: React.FC<{ children: React.ReactNode; onBack?: () => void }> = ({ children, onBack }) => {
  const { settings } = useStoreSettings();
  return (
    <div className="min-h-[100dvh] bg-brand-700 md:grid md:place-items-center md:bg-ink-100 md:p-6">
      <div className="relative flex min-h-[100dvh] flex-col md:min-h-0 md:w-full md:max-w-[960px] md:flex-row md:overflow-hidden md:rounded-[28px] md:bg-white md:shadow-raise">
        {/* Brand panel */}
        <div className="login-hero relative flex h-[36vh] min-h-[240px] shrink-0 flex-col items-center justify-center overflow-hidden px-6 text-center text-white md:h-auto md:min-h-[600px] md:w-[46%]">
          <StickerField dense />
          {onBack && (
            <button onClick={onBack} className="absolute left-4 top-[max(16px,env(safe-area-inset-top))] z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur hover:bg-white/25" aria-label="Back">
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <Link to="/" className="relative z-10 flex flex-col items-center" aria-label="Salad Karo home">
            <span className="login-logo flex h-20 w-20 items-center justify-center rounded-[24px] bg-white shadow-raise md:h-24 md:w-24">
              <img src={LOGO.mark} alt="" className="h-14 w-14 object-contain md:h-16 md:w-16" />
            </span>
            <span className="mt-3 text-[26px] font-extrabold tracking-tight md:text-3xl">Salad<span className="text-[#FFE27A]">Karo</span></span>
          </Link>
          <p className="relative z-10 mt-1 max-w-[280px] text-sm font-medium text-white/85 md:text-base">
            Fresh salads at your door in {settings.estimatedDeliveryMins} minutes
          </p>
          <div className="relative z-10 mt-5 hidden gap-2 md:flex">
            {['100% veg', 'Made fresh', 'Live tracking'].map((t) => (
              <span key={t} className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold backdrop-blur">{t}</span>
            ))}
          </div>
        </div>

        {/* Sheet */}
        <div className="relative z-10 -mt-6 flex flex-1 flex-col rounded-t-[28px] bg-white px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-7 md:mt-0 md:justify-center md:rounded-none md:px-12 md:py-12">
          <div className="mx-auto w-full max-w-[400px] animate-fade-in">{children}</div>
          <p className="mx-auto mt-auto max-w-[400px] pt-8 text-center text-xs leading-relaxed text-ink-500 md:mt-10">
            By continuing, you agree to our <Link to="/disclaimer" className="font-semibold text-ink-700 underline">Terms of Service</Link> and <Link to="/privacy-policy" className="font-semibold text-ink-700 underline">Privacy Policy</Link>.
          </p>
        </div>
      </div>
    </div>
  );
};

export const OrDivider: React.FC<{ label?: string }> = ({ label = 'or' }) => (
  <div className="my-6 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-ink-400">
    <span className="h-px flex-1 bg-ink-200" /> {label} <span className="h-px flex-1 bg-ink-200" />
  </div>
);

const RESEND_SECONDS = 30;

const Login: React.FC = () => {
  const { user, isVerified, sendOtp, verifyOtp, updateProfile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const [devOtp, setDevOtp] = useState('');
  const pendingUser = useRef<AuthUser | null>(null);
  const verifying = useRef(false);

  // Already signed in (e.g. opened /login by hand) → leave, unless we're asking for the name
  useEffect(() => {
    if (isVerified && user && step !== 'name' && !verifying.current) navigate(postLoginPath(user, from), { replace: true });
  }, [isVerified, user, from, navigate, step]);

  // Resend countdown
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const finish = useCallback((u: AuthUser, isNew?: boolean) => {
    const first = u.name?.split(' ')[0] || '';
    toast.success(isNew ? `Welcome to Salad Karo${first ? `, ${first}` : ''}! 🥗` : `Welcome back${first ? `, ${first}` : ''}!`);
    navigate(postLoginPath(u, from), { replace: true });
  }, [navigate, from]);

  const requestOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    if (!isIndianMobile(phone)) { setError('Enter a valid 10-digit mobile number'); return; }
    setBusy(true);
    const res = await sendOtp(phone);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Could not send the OTP');
      if (res.retryAfter && res.retryAfter < 120) setResendIn(res.retryAfter);
      return;
    }
    setCode('');
    setStep('otp');
    setResendIn(res.resendIn || RESEND_SECONDS);
    if (res.devOtp) {
      setDevOtp(res.devOtp);
      toast.info(`Test mode — your OTP is ${res.devOtp}`, { duration: 8000 });
    } else {
      toast.success(res.message || 'OTP sent');
    }
  };

  const submitOtp = useCallback(async (value: string) => {
    if (value.length !== 6 || busy) return;
    setBusy(true);
    setError('');
    verifying.current = true;
    const res = await verifyOtp(phone, value);
    setBusy(false);
    if (!res.ok || !res.user) {
      verifying.current = false;
      setError(res.error || 'Could not verify the OTP');
      setCode('');
      return;
    }
    if (res.needsName) {
      pendingUser.current = res.user;
      setStep('name');
      return;
    }
    finish(res.user, res.isNewUser);
  }, [busy, verifyOtp, phone, finish]);

  // Android Chrome: read the code straight from the SMS (Web OTP API) while the OTP step is open
  useEffect(() => {
    if (step !== 'otp' || !('OTPCredential' in window)) return;
    const ctrl = new AbortController();
    (navigator.credentials as unknown as { get: (o: unknown) => Promise<{ code?: string } | null> })
      .get({ otp: { transport: ['sms'] }, signal: ctrl.signal })
      .then((cred) => { if (cred?.code) { setCode(cred.code); submitOtp(cred.code); } })
      .catch(() => { /* user typed it instead */ });
    return () => ctrl.abort();
  }, [step, submitOtp]);

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = name.trim();
    if (v.length < 2) { setError('Enter your name'); return; }
    setBusy(true);
    const res = await updateProfile({ name: v });
    setBusy(false);
    if (!res.ok) { setError(res.error || 'Could not save your name'); return; }
    finish(res.user || pendingUser.current!, true);
  };

  /* ------------------------------ Steps ------------------------------ */

  if (step === 'otp') {
    return (
      <AuthLayout onBack={() => { setStep('phone'); setError(''); }}>
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600"><ShieldCheck className="h-6 w-6" /></div>
        <h1 className="mt-4 text-[26px] font-extrabold tracking-tight text-ink-900">OTP verification</h1>
        <p className="mt-1 text-[15px] text-ink-600">
          Enter the 6-digit code sent to <b className="text-ink-900">+91 {phone.slice(0, 5)} {phone.slice(5)}</b>
          <button onClick={() => { setStep('phone'); setError(''); }} className="ml-2 inline-flex items-center gap-1 font-bold text-brand-600 hover:underline">
            <Pencil className="h-3.5 w-3.5" /> Edit
          </button>
        </p>

        <div className="mt-7">
          <OtpInput value={code} onChange={(v) => { setCode(v); setError(''); }} onComplete={submitOtp} disabled={busy} error={!!error} />
        </div>
        {error && <p className="mt-3 text-sm font-semibold text-red-600" role="alert">{error}</p>}
        {devOtp && (
          <button type="button" onClick={() => { setCode(devOtp); submitOtp(devOtp); }} className="mt-3 w-full rounded-xl border border-dashed border-amber-300 bg-amber-50 px-3 py-2 text-left text-xs text-amber-800">
            <b>Test mode:</b> SMS isn't set up yet, so your code is <b className="tracking-widest">{devOtp}</b> — tap to fill
          </button>
        )}

        <button onClick={() => submitOtp(code)} disabled={busy || code.length !== 6} className="btn btn-lg btn-primary mt-6 w-full">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Verify & continue'}
        </button>

        <p className="mt-5 text-center text-sm text-ink-600">
          Didn't get the code?{' '}
          {resendIn > 0 ? (
            <span className="font-semibold text-ink-400">Resend in 0:{String(resendIn).padStart(2, '0')}</span>
          ) : (
            <button onClick={() => requestOtp()} disabled={busy} className="font-bold text-brand-600 hover:underline">Resend OTP</button>
          )}
        </p>
      </AuthLayout>
    );
  }

  if (step === 'name') {
    return (
      <AuthLayout>
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600"><UserRound className="h-6 w-6" /></div>
        <h1 className="mt-4 text-[26px] font-extrabold tracking-tight text-ink-900">Almost there!</h1>
        <p className="mt-1 text-[15px] text-ink-600">What should we call you?</p>
        <form onSubmit={saveName} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="lg-name" className="field-label">Your name</label>
            <input id="lg-name" autoFocus autoComplete="name" className={`field ${error ? 'field-error' : ''}`} value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="e.g. Priya Shah" />
            {error && <p className="mt-1.5 text-sm font-semibold text-red-600" role="alert">{error}</p>}
          </div>
          <button type="submit" disabled={busy} className="btn btn-lg btn-primary w-full">
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <>Start ordering <ArrowRight className="h-5 w-5" /></>}
          </button>
          <button type="button" onClick={() => finish(pendingUser.current!, true)} className="w-full text-center text-sm font-semibold text-ink-500 hover:text-ink-800">Skip for now</button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout onBack={() => navigate(-1)}>
      <h1 className="text-[26px] font-extrabold tracking-tight text-ink-900">Log in or sign up</h1>
      <p className="mt-1 text-[15px] text-ink-600">We'll send you a one-time code by SMS</p>

      <form onSubmit={requestOtp} className="mt-6" noValidate>
        <label htmlFor="lg-phone" className="sr-only">Mobile number</label>
        <div className={`flex h-14 items-center overflow-hidden rounded-xl border-2 bg-white transition-colors focus-within:ring-4 ${error ? 'border-red-400 focus-within:ring-red-500/10' : 'border-ink-200 focus-within:border-brand-600 focus-within:ring-brand-600/15'}`}>
          <span className="flex h-full items-center gap-2 border-r border-ink-200 bg-ink-50 px-3.5 text-[15px] font-bold text-ink-800">
            <span aria-hidden className="text-lg leading-none">🇮🇳</span> +91
          </span>
          <input
            id="lg-phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            autoFocus
            placeholder="Enter mobile number"
            value={phone}
            onChange={(e) => { setPhone(e.target.value.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '').slice(0, 10)); setError(''); }}
            className="h-full w-full bg-transparent px-3.5 text-[17px] font-semibold tracking-wide text-ink-900 outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-400"
          />
          {isIndianMobile(phone) && <Smartphone className="mr-3 h-5 w-5 shrink-0 text-brand-600" />}
        </div>
        {error && <p className="mt-2 text-sm font-semibold text-red-600" role="alert">{error}</p>}
        <button type="submit" disabled={busy || phone.length !== 10} className="btn btn-lg btn-primary mt-4 w-full">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Continue'}
        </button>
        {resendIn > 0 && <p className="mt-2 text-center text-xs text-ink-500">You can request a new code in {resendIn}s</p>}
      </form>

      {GOOGLE_CLIENT_ID && (
        <>
          <OrDivider />
          <GoogleSignInButton onSuccess={finish} text="continue_with" />
        </>
      )}

      <p className="mt-8 text-center text-sm text-ink-500">
        Kitchen partner, delivery partner or admin?{' '}
        <Link to="/staff/login" state={{ from }} className="font-bold text-ink-800 underline-offset-2 hover:underline">Team login</Link>
      </p>
    </AuthLayout>
  );
};

export default Login;
