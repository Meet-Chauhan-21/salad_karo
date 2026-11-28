import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, Plus, Trash2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Drawer, EmptyState, Field, LoadingBlock, inputCls, formatINR, formatDate } from './AdminUI';
import { Select } from './Dropdown';
import { useConfirm } from './Confirm';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';

export interface Payout { _id: string; amount: number; method: string; reference: string; note: string; paidAt: string; by: string }
export interface PayoutData {
  kitchen?: { _id: string; name: string; commissionPercent: number };
  rider?: { _id: string; name: string; phone: string };
  summary: { earnings: number; paidOut: number; balanceDue: number; deliveredOrders: number; lastPayoutAt: string | null };
  payouts: Payout[];
}

const METHODS = ['UPI', 'Bank transfer', 'Cash', 'Other'];

/** Earned · Paid · Balance strip. */
export const PayoutSummary: React.FC<{ summary: PayoutData['summary'] }> = ({ summary }) => (
  <div className="grid grid-cols-3 divide-x divide-ink-200 overflow-hidden rounded-xl border border-ink-200 bg-white text-center">
    <div className="px-3 py-3">
      <p className="text-xs font-medium text-ink-500">Earned</p>
      <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink-900">{formatINR(summary.earnings)}</p>
    </div>
    <div className="px-3 py-3">
      <p className="text-xs font-medium text-ink-500">Paid</p>
      <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink-900">{formatINR(summary.paidOut)}</p>
    </div>
    <div className="px-3 py-3">
      <p className="text-xs font-medium text-ink-500">{summary.balanceDue < 0 ? 'Paid in advance' : 'Balance due'}</p>
      <p className={`mt-0.5 text-lg font-extrabold tabular-nums ${summary.balanceDue > 0 ? 'text-amber-700' : 'text-brand-700'}`}>{formatINR(Math.abs(summary.balanceDue))}</p>
    </div>
  </div>
);

export const PayoutList: React.FC<{ payouts: Payout[]; onDelete?: (p: Payout) => void }> = ({ payouts, onDelete }) =>
  !payouts.length ? (
    <EmptyState icon={Wallet} title="No payouts yet" description="Payments will be listed here." />
  ) : (
    <ul className="divide-y divide-ink-100">
      {payouts.map((p) => (
        <li key={p._id} className="flex items-start gap-3 px-5 py-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><Banknote className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-bold tabular-nums text-ink-900">{formatINR(p.amount)} <span className="text-xs font-semibold text-ink-500">· {p.method}</span></p>
            <p className="text-xs text-ink-500">{formatDate(p.paidAt)}{p.reference ? ` · Ref ${p.reference}` : ''}</p>
            {p.note && <p className="mt-0.5 text-xs text-ink-600">{p.note}</p>}
          </div>
          {onDelete && (
            <button onClick={() => onDelete(p)} className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove payout"><Trash2 className="h-4 w-4" /></button>
          )}
        </li>
      ))}
    </ul>
  );

const dayOptions = () => Array.from({ length: 8 }, (_, i) => {
  const d = new Date();
  d.setDate(d.getDate() - i);
  d.setHours(12, 0, 0, 0);
  return { value: String(i), label: i === 0 ? 'Today' : i === 1 ? 'Yesterday' : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) };
});

/** Owner / managers: a kitchen's (or delivery partner's) payouts. Only the owner can record or remove one. */
export const PayoutsDrawer: React.FC<{ kitchenId: string; kitchenName: string; canEdit: boolean; onClose: () => void; onChanged?: () => void; kind?: 'kitchen' | 'rider' }> = ({ kitchenId, kitchenName, canEdit, onClose, onChanged, kind = 'kitchen' }) => {
  const listUrl = kind === 'rider' ? API_ENDPOINTS.RIDER_PAYOUTS(kitchenId) : API_ENDPOINTS.KITCHEN_PAYOUTS(kitchenId);
  const itemUrl = (payoutId: string) => (kind === 'rider' ? API_ENDPOINTS.RIDER_PAYOUT(kitchenId, payoutId) : API_ENDPOINTS.KITCHEN_PAYOUT(kitchenId, payoutId));
  const confirm = useConfirm();
  const [data, setData] = useState<PayoutData | null>(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ amount: '', method: 'UPI', reference: '', note: '', day: '0' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await apiJson<PayoutData>(listUrl));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not load payouts');
    }
  }, [listUrl]);
  useEffect(() => { load(); }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(f.amount);
    if (!amount || amount < 1) { toast.error('Enter the amount paid'); return; }
    setSaving(true);
    try {
      const paidAt = new Date();
      paidAt.setDate(paidAt.getDate() - Number(f.day));
      if (f.day !== '0') paidAt.setHours(12, 0, 0, 0);
      const res = await apiJson<PayoutData & { message: string }>(listUrl, {
        method: 'POST',
        body: { amount, method: f.method, reference: f.reference.trim(), note: f.note.trim(), paidAt: paidAt.toISOString() },
      });
      setData(res);
      setAdding(false);
      setF({ amount: '', method: 'UPI', reference: '', note: '', day: '0' });
      toast.success(res.message);
      onChanged?.();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not record payout');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: Payout) => {
    if (!(await confirm({ title: `Remove ${formatINR(p.amount)} payout?`, description: 'Use this only if it was entered by mistake. The balance due goes up again.', confirmLabel: 'Remove', tone: 'danger' }))) return;
    try {
      const res = await apiJson<PayoutData>(itemUrl(p._id), { method: 'DELETE' });
      setData(res);
      toast.success('Payout removed');
      onChanged?.();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not remove payout');
    }
  };

  const due = data?.summary.balanceDue || 0;

  return (
    <Drawer
      title={`Payouts · ${kitchenName}`}
      subtitle={data ? `${data.summary.deliveredOrders} delivered orders${data.kitchen ? ` · ${data.kitchen.commissionPercent}% commission` : ''}` : undefined}
      onClose={onClose}
      footer={canEdit && !adding ? (
        <Button className="w-full" icon={Plus} onClick={() => { setAdding(true); setF((p) => ({ ...p, amount: due > 0 ? String(Math.round(due)) : '' })); }}>Record a payout</Button>
      ) : undefined}
    >
      {!data ? <LoadingBlock label="Loading payouts…" /> : (
        <>
          <div className="p-5"><PayoutSummary summary={data.summary} /></div>

          {adding && (
            <form onSubmit={save} className="mx-5 mb-5 space-y-3 rounded-xl border border-ink-200 p-4">
              <p className="text-sm font-bold text-ink-900">Record money sent to {kitchenName}</p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Amount (₹)"><input type="number" min={1} step="0.01" className={inputCls} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required autoFocus /></Field>
                <Field label="Paid on"><Select ariaLabel="Paid on" value={f.day} onChange={(v) => setF({ ...f, day: v })} options={dayOptions()} /></Field>
                <Field label="Method"><Select ariaLabel="Method" value={f.method} onChange={(v) => setF({ ...f, method: v })} options={METHODS.map((m) => ({ value: m, label: m }))} /></Field>
                <Field label="UTR / reference"><input className={inputCls} maxLength={80} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder="Optional" /></Field>
                <Field label="Note" className="col-span-2"><input className={inputCls} maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Weekly payout 18–24 Nov" /></Field>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setAdding(false)}>Cancel</Button>
                <Button type="submit" size="sm" loading={saving}>Save payout</Button>
              </div>
            </form>
          )}

          <p className="border-t border-ink-200 px-5 pb-1 pt-4 text-xs font-bold uppercase tracking-wider text-ink-500">History</p>
          <PayoutList payouts={data.payouts} onDelete={canEdit ? remove : undefined} />
        </>
      )}
    </Drawer>
  );
};
