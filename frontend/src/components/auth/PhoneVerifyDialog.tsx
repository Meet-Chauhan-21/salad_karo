import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, ShieldCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import OtpInput from './OtpInput';
import { useAuth, AuthUser } from '@/contexts/AuthContext';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { isIndianMobile } from '@/pages/auth/authShared';

interface Props {
  /** Pre-filled number (e.g. the one typed at checkout) */
  initialPhone?: string;
  onClose: () => void;
  onVerified?: (user: AuthUser) => void;
}

/** Verify / change the mobile number of the signed-in account with an OTP. */
const PhoneVerifyDialog: React.FC<Props> = ({ initialPhone = '', onClose, onVerified }) => {
  const { setUser } = useAuth();
  const [phone, setPhone] = useState(initialPhone);
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const [devOtp, setDevOtp] = useState('');

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    if (!isIndianMobile(phone)) { setError('Enter a valid 10-digit mobile number'); return; }
    setBusy(true);
    try {
      const data = await apiJson<{ message: string; resendIn?: number; devOtp?: string }>(API_ENDPOINTS.PHONE_SEND, { method: 'POST', body: { phone } });
      setStep('otp');
      setCode('');
      setResendIn(data.resendIn || 30);
      if (data.devOtp) { setDevOtp(data.devOtp); toast.info(`Test mode — your OTP is ${data.devOtp}`, { duration: 8000 }); }
      else toast.success(data.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the OTP');
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value: string) => {
    if (value.length !== 6 || busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await apiJson<{ user: AuthUser; message: string }>(API_ENDPOINTS.PHONE_VERIFY, { method: 'POST', body: { phone, code: value } });
      setUser(data.user);
      toast.success(data.message || 'Mobile number verified');
      onVerified?.(data.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not verify the OTP');
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[1300] flex items-end justify-center bg-black/50 sm:items-center" role="dialog" aria-modal="true" aria-label="Verify mobile number" onClick={onClose}>
      <div className="w-full max-w-md animate-pop-in rounded-t-3xl bg-white p-6 pb-[max(24px,env(safe-area-inset-bottom))] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-600"><ShieldCheck className="h-6 w-6" /></span>
          <button onClick={onClose} className="rounded-full p-2 text-ink-500 hover:bg-ink-100" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        <h2 className="mt-3 text-xl font-extrabold text-ink-900">{step === 'phone' ? 'Verify your mobile number' : 'Enter the OTP'}</h2>
        <p className="mt-1 text-sm text-ink-600">
          {step === 'phone' ? 'You can log in with this number and riders can call you.' : <>Sent to <b>+91 {phone}</b> · <button onClick={() => setStep('phone')} className="font-bold text-brand-600">Change</button></>}
        </p>

        {step === 'phone' ? (
          <form onSubmit={send} className="mt-5">
            <div className={`flex items-center overflow-hidden rounded-xl border-2 ${error ? 'border-red-400' : 'border-ink-200 focus-within:border-brand-600'}`}>
              <span className="flex h-12 items-center border-r border-ink-200 bg-ink-50 px-3 font-bold text-ink-700">+91</span>
              <input autoFocus type="tel" inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(e) => { setPhone(e.target.value.replace(/\D/g, '').slice(0, 10)); setError(''); }} className="h-12 w-full bg-transparent px-3 text-[17px] font-semibold outline-none" placeholder="Mobile number" />
            </div>
            {error && <p className="mt-2 text-sm font-semibold text-red-600">{error}</p>}
            <button type="submit" disabled={busy || phone.length !== 10} className="btn btn-lg btn-primary mt-4 w-full">{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Send OTP'}</button>
          </form>
        ) : (
          <div className="mt-5">
            <OtpInput value={code} onChange={(v) => { setCode(v); setError(''); }} onComplete={verify} disabled={busy} error={!!error} />
            {error && <p className="mt-2 text-sm font-semibold text-red-600">{error}</p>}
            {devOtp && <p className="mt-2 text-xs text-amber-700">Test mode code: <b className="tracking-widest">{devOtp}</b></p>}
            <button onClick={() => verify(code)} disabled={busy || code.length !== 6} className="btn btn-lg btn-primary mt-5 w-full">{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Verify'}</button>
            <p className="mt-4 text-center text-sm text-ink-600">
              {resendIn > 0 ? <span className="text-ink-400">Resend in {resendIn}s</span> : <button onClick={() => send()} className="font-bold text-brand-600">Resend OTP</button>}
            </p>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

export default PhoneVerifyDialog;
