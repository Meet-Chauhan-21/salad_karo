import React, { useEffect, useRef } from 'react';

interface Props {
  value: string;
  onChange: (v: string) => void;
  /** Called once all boxes are filled */
  onComplete?: (v: string) => void;
  length?: number;
  disabled?: boolean;
  error?: boolean;
  autoFocus?: boolean;
}

/**
 * One box per digit (Zomato / Swiggy style).
 *  - typing moves to the next box, Backspace goes back, arrows move between boxes
 *  - pasting "123456" (or an SMS line containing it) fills every box
 *  - autoComplete="one-time-code" lets iOS / Android suggest the code from the SMS
 */
const OtpInput: React.FC<Props> = ({ value, onChange, onComplete, length = 6, disabled, error, autoFocus = true }) => {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] || '');

  useEffect(() => {
    if (autoFocus) refs.current[Math.min(value.length, length - 1)]?.focus();
    // only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commit = (next: string) => {
    const clean = next.replace(/\D/g, '').slice(0, length);
    onChange(clean);
    if (clean.length === length) onComplete?.(clean);
    return clean;
  };

  const focus = (i: number) => {
    const el = refs.current[Math.max(0, Math.min(length - 1, i))];
    el?.focus();
    el?.select();
  };

  const handleChange = (i: number, raw: string) => {
    const typed = raw.replace(/\D/g, '');
    if (!typed) return;
    if (typed.length > 1) {
      // autofill / paste into one box
      const clean = commit(typed.length >= length ? typed : value.slice(0, i) + typed);
      focus(clean.length);
      return;
    }
    const arr = digits.slice();
    arr[i] = typed;
    const clean = commit(arr.join('').slice(0, length));
    focus(Math.min(i + 1, clean.length));
  };

  const handleKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (digits[i]) {
        onChange(value.slice(0, i) + value.slice(i + 1));
      } else if (i > 0) {
        onChange(value.slice(0, i - 1) + value.slice(i));
        focus(i - 1);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focus(i - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focus(i + 1);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    const code = (text.match(/\d{4,8}/)?.[0] || text).replace(/\D/g, '');
    if (!code) return;
    e.preventDefault();
    const clean = commit(code);
    focus(clean.length);
  };

  return (
    <div className="flex justify-between gap-2 sm:gap-3" role="group" aria-label={`${length}-digit OTP`}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={d}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKey(i, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.target.select()}
          disabled={disabled}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={i === 0 ? length : 1}
          aria-label={`Digit ${i + 1}`}
          className={`otp-box h-14 w-full min-w-0 rounded-xl border-2 bg-white text-center text-2xl font-extrabold text-ink-900 caret-brand-600 outline-none transition-all
            ${error ? 'border-red-400 bg-red-50 animate-otp-shake' : d ? 'border-brand-600 bg-brand-50/40' : 'border-ink-200'}
            focus:border-brand-600 focus:ring-4 focus:ring-brand-600/15 disabled:opacity-60 sm:h-16`}
        />
      ))}
    </div>
  );
};

export default OtpInput;
