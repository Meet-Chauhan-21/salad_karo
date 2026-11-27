/**
 * "Show until" presets for banners and coupons — avoids the browser's native date pickers
 * (the admin panel uses themed dropdowns only).
 */
import type { SelectOption } from './Dropdown';

const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 0, 0); return d; };
const inDays = (n: number) => { const d = endOfToday(); d.setDate(d.getDate() + n); return d; };

const fmt = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export const endOptions = (current?: string | null): SelectOption[] => [
  ...(current ? [{ value: 'keep', label: `Until ${fmt(current)}`, text: 'Keep current end date' }] : []),
  { value: 'none', label: 'No end date (always on)' },
  { value: '0', label: 'Until tonight, 11:59 PM' },
  { value: '1', label: 'Until tomorrow night' },
  { value: '3', label: 'For 3 days' },
  { value: '7', label: 'For 1 week' },
  { value: '15', label: 'For 15 days' },
  { value: '30', label: 'For 30 days' },
  { value: '90', label: 'For 3 months' },
];

/** Turns a preset into the value sent to the API (ISO string, null, or undefined = unchanged). */
export const resolveEnd = (preset: string, current?: string | null): string | null | undefined => {
  if (preset === 'keep') return current ?? null;
  if (preset === 'none') return null;
  const n = Number(preset);
  return Number.isFinite(n) ? inDays(n).toISOString() : undefined;
};

export type LiveState = 'live' | 'scheduled' | 'expired' | 'off';

export const liveState = (x: { isActive: boolean; startsAt?: string | null; endsAt?: string | null }): LiveState => {
  if (!x.isActive) return 'off';
  const now = Date.now();
  if (x.startsAt && new Date(x.startsAt).getTime() > now) return 'scheduled';
  if (x.endsAt && new Date(x.endsAt).getTime() < now) return 'expired';
  return 'live';
};

export const formatEnd = (endsAt?: string | null) => (endsAt ? `Until ${fmt(endsAt)}` : 'No end date');
