import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, ChefHat, CreditCard, Banknote, ShieldCheck, ChevronRight } from 'lucide-react';
import type { Order } from '@/contexts/OrderHistoryContext';

const AUTO_CLOSE_MS = 6500;
const CONFETTI_COLORS = ['#FFD23F', '#FFFFFF', '#7CC98C', '#FF8A3D', '#B1E0BB', '#FFE58A'];

const shortId = (id: string) => `#${id.slice(-6).toUpperCase()}`;
const inr = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/**
 * Full-screen "order placed" celebration (Zomato / Swiggy style): animated check, rings and
 * confetti, then the order summary. Closes itself after a few seconds or on "Track order".
 */
const OrderSuccess: React.FC<{ order: Order; onDone: () => void }> = ({ order, onDone }) => {
  const [leaving, setLeaving] = useState(false);
  const paidOnline = order.paymentMethod !== 'COD' && order.paymentStatus === 'Paid';
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const close = () => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(onDone, 280);
  };

  useEffect(() => {
    try { navigator.vibrate?.([30, 40, 60]); } catch { /* not supported */ }
    const t = setTimeout(close, AUTO_CLOSE_MS);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter') close(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Burst from the tick + a gentle shower from the top
  const pieces = useMemo(() => (reduceMotion ? [] : Array.from({ length: 64 }, (_, i) => {
    const burst = i < 28;
    const angle = (i / 28) * Math.PI * 2 + Math.random() * 0.3;
    const dist = 140 + Math.random() * 160;
    return {
      burst,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      left: burst ? 50 : Math.random() * 100,
      dx: burst ? Math.cos(angle) * dist : (Math.random() - 0.5) * 120,
      dy: burst ? Math.sin(angle) * dist : 0,
      rot: Math.round(Math.random() * 720 - 360),
      delay: burst ? 0.35 + Math.random() * 0.15 : 0.5 + Math.random() * 1.6,
      dur: burst ? 0.9 + Math.random() * 0.5 : 2.6 + Math.random() * 1.6,
      w: 6 + Math.random() * 6,
      h: Math.random() > 0.5 ? 6 + Math.random() * 4 : 12 + Math.random() * 6,
      round: Math.random() > 0.7,
    };
  })), [reduceMotion]);

  const eta = order.deliveryDate ? new Date(order.deliveryDate).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';

  return createPortal(
    <div
      className={`fixed inset-0 z-[95] flex flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-brand-600 to-brand-800 px-5 text-white transition-opacity duration-300 ${leaving ? 'opacity-0' : 'opacity-100'}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-success-title"
    >
      {/* confetti shower */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        {pieces.filter((p) => !p.burst).map((p, i) => (
          <span
            key={i}
            className={p.burst ? 'confetti-burst' : 'confetti-fall'}
            style={{
              left: `${p.left}%`,
              top: '-20px',
              width: p.w,
              height: p.h,
              background: p.color,
              borderRadius: p.round ? '50%' : 2,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.dur}s`,
              ['--dx' as string]: `${p.dx}px`,
              ['--dy' as string]: `${p.dy}px`,
              ['--rot' as string]: `${p.rot}deg`,
            } as React.CSSProperties}
          />
        ))}
      </div>

      <div className="relative flex w-full max-w-sm flex-col items-center text-center">
        {/* animated tick */}
        <div className="relative mb-7 h-28 w-28">
          {/* confetti burst out of the tick */}
          {pieces.filter((p) => p.burst).map((p, i) => (
            <span
              key={`b${i}`}
              aria-hidden
              className="confetti-burst pointer-events-none"
              style={{
                left: '50%',
                top: '50%',
                width: p.w,
                height: p.h,
                background: p.color,
                borderRadius: p.round ? '50%' : 2,
                animationDelay: `${p.delay}s`,
                animationDuration: `${p.dur}s`,
                ['--dx' as string]: `${p.dx}px`,
                ['--dy' as string]: `${p.dy}px`,
                ['--rot' as string]: `${p.rot}deg`,
              } as React.CSSProperties}
            />
          ))}
          <span className="success-ring absolute inset-0 rounded-full bg-white/25" />
          <span className="success-ring absolute inset-0 rounded-full bg-white/20" style={{ animationDelay: '0.45s' }} />
          <span className="success-pop relative flex h-28 w-28 items-center justify-center rounded-full bg-white shadow-[0_12px_40px_rgba(0,0,0,0.25)]">
            <svg viewBox="0 0 52 52" className="h-16 w-16" aria-hidden>
              <circle className="success-circle" cx="26" cy="26" r="23" fill="none" stroke="#0C831F" strokeWidth="3.5" />
              <path className="success-check" fill="none" stroke="#0C831F" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" d="M15 27.5l7.2 7.2L37.5 19" />
            </svg>
          </span>
        </div>

        <h1 id="order-success-title" className="success-rise text-[28px] font-extrabold leading-tight tracking-tight" style={{ animationDelay: '0.55s' }}>
          {paidOnline ? 'Payment successful!' : 'Order placed!'}
        </h1>
        <p className="success-rise mt-1.5 text-[15px] text-white/85" style={{ animationDelay: '0.65s' }}>
          {paidOnline ? `${inr(order.total)} paid securely · your order is confirmed` : 'Your fresh salad is on its way to the kitchen'}
        </p>

        {/* summary card */}
        <div className="success-rise mt-7 w-full overflow-hidden rounded-2xl bg-white text-left text-ink-900 shadow-[0_16px_48px_rgba(0,0,0,0.22)]" style={{ animationDelay: '0.8s' }}>
          <div className="flex items-center justify-between border-b border-dashed border-ink-200 px-4 py-3">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-500">Order {shortId(order._id)}</span>
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">Confirmed</span>
          </div>
          <ul className="space-y-3 px-4 py-3.5 text-sm">
            {eta && (
              <li className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><Clock className="h-[18px] w-[18px]" /></span>
                <span><span className="block text-xs text-ink-500">Arriving by</span><b className="text-[15px]">{eta}</b></span>
              </li>
            )}
            <li className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                {paidOnline ? <CreditCard className="h-[18px] w-[18px]" /> : <Banknote className="h-[18px] w-[18px]" />}
              </span>
              <span>
                <span className="block text-xs text-ink-500">{paidOnline ? 'Paid online' : 'Pay on delivery'}</span>
                <b className="text-[15px]">{inr(order.total)}</b>{!paidOnline && <span className="text-ink-500"> · cash or UPI at your door</span>}
              </span>
            </li>
            {order.kitchenName && (
              <li className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><ChefHat className="h-[18px] w-[18px]" /></span>
                <span><span className="block text-xs text-ink-500">Freshly prepared by</span><b className="text-[15px]">{order.kitchenName}</b></span>
              </li>
            )}
          </ul>
          {paidOnline && (
            <p className="flex items-center gap-1.5 bg-ink-50 px-4 py-2 text-[11px] font-semibold text-ink-500"><ShieldCheck className="h-3.5 w-3.5 text-brand-600" /> Payment verified by Razorpay</p>
          )}
        </div>

        <button
          onClick={close}
          autoFocus
          className="success-rise relative mt-6 flex h-14 w-full items-center justify-center gap-1 overflow-hidden rounded-2xl bg-white text-base font-extrabold text-brand-700 shadow-lg transition-transform active:scale-[0.98]"
          style={{ animationDelay: '0.95s' }}
        >
          Track your order <ChevronRight className="h-5 w-5" />
          {!reduceMotion && <span className="success-timer absolute inset-x-0 bottom-0 h-1 origin-left bg-brand-600/25" style={{ animationDuration: `${AUTO_CLOSE_MS}ms` }} />}
        </button>
      </div>
    </div>,
    document.body,
  );
};

export default OrderSuccess;
