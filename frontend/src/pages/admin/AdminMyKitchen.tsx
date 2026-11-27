import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, ExternalLink, MapPin, Save } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useMyKitchen } from '@/hooks/useMyKitchen';
import { PageHeader, Panel, StatGroup, StatCard, Notice, Toggle, Button, Field, LoadingBlock, DetailRow, inputCls, formatINR } from '@/components/admin/AdminUI';
import { googleMapsLink } from '@/lib/geo';
import { useQuery } from '@tanstack/react-query';
import { API_ENDPOINTS, apiJson } from '@/lib/api';
import { PayoutList, PayoutSummary, type PayoutData } from '@/components/admin/KitchenPayouts';

const STEPS = [
  ['Switch on “Accepting orders”', 'Keep it on during your cooking hours. Pause it any time you’re busy or closed.'],
  ['A new order rings', 'Keep this page open on your phone or computer. New orders appear on the board with a sound.'],
  ['Accept → Start preparing', 'Tap Accept within a few minutes, then Start preparing when cooking begins.'],
  ['Out for delivery → Delivered', 'Use Directions to reach the customer. For cash orders, collect the amount shown.'],
  ['Can’t take an order?', 'Tap “Can’t take” before cooking — it goes to the next nearest kitchen.'],
];

/** Kitchen partner: their own kitchen, open / pause switch and payouts. */
const AdminMyKitchen: React.FC = () => {
  const { isKitchen } = useAuth();
  const { kitchen, loading, update, updating, refetch } = useMyKitchen(isKitchen);
  const [phone, setPhone] = useState('');
  const { data: payouts } = useQuery({
    queryKey: ['my-payouts'],
    queryFn: () => apiJson<PayoutData>(API_ENDPOINTS.MY_PAYOUTS),
    enabled: isKitchen,
    staleTime: 60 * 1000,
  });

  useEffect(() => { refetch(); }, [refetch]);
  useEffect(() => { if (kitchen) setPhone(kitchen.phone || ''); }, [kitchen?.phone]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading || !kitchen) return <LoadingBlock label="Loading your kitchen…" />;

  const accepting = kitchen.isAccepting;
  const mapUrl = googleMapsLink(kitchen.lat ?? undefined, kitchen.lng ?? undefined);

  return (
    <>
      <PageHeader
        title={kitchen.name}
        description={[kitchen.ownerName, kitchen.area || kitchen.city].filter(Boolean).join(' · ') || 'Your kitchen on Salad Karo'}
        actions={<Link to="/admin/orders" className="btn btn-primary h-10 px-4 text-sm">Order board <ArrowRight className="h-4 w-4" /></Link>}
      />

      {!kitchen.isActive && (
        <Notice tone="danger" icon={AlertTriangle} className="mb-5">The store owner has turned your kitchen off, so you won’t get new orders. Please contact them.</Notice>
      )}

      {/* Open / pause */}
      <section className={`mb-6 flex items-center justify-between gap-4 rounded-xl border p-5 ${accepting && kitchen.isActive ? 'border-brand-200 bg-brand-50' : 'border-ink-200 bg-white'}`}>
        <div>
          <p className="text-lg font-extrabold text-ink-900">{accepting ? 'You are accepting orders' : 'Your kitchen is paused'}</p>
          <p className="text-sm text-ink-600">{accepting ? 'New orders near you are sent here automatically.' : 'New orders go to other kitchens until you switch this on.'}</p>
        </div>
        <Toggle checked={accepting} disabled={updating || !kitchen.isActive} onChange={(v) => update({ isAccepting: v })} label="Accepting orders" />
      </section>

      <StatGroup cols={4}>
        <StatCard label="Live orders" value={kitchen.stats.activeOrders} to="/admin/orders" emphasis={kitchen.stats.activeOrders ? 'brand' : 'default'} />
        <StatCard label="Orders today" value={kitchen.stats.todayOrders} hint={`${formatINR(kitchen.stats.todayRevenue)} food value`} />
        <StatCard label="Delivered" value={kitchen.stats.deliveredOrders} hint="All time" />
        <StatCard label="Your earnings" value={formatINR(kitchen.stats.earnings)} hint={kitchen.commissionPercent ? `After ${kitchen.commissionPercent}% commission` : 'All time'} />
      </StatGroup>

      <Panel className="mt-6" title="Payouts" description="Money from Salad Karo for your delivered orders. Ask the owner if something looks wrong." flush>
        <div className="p-5">{payouts ? <PayoutSummary summary={payouts.summary} /> : <div className="h-[68px] animate-pulse rounded-xl bg-ink-100" />}</div>
        {payouts && <div className="border-t border-ink-200"><PayoutList payouts={payouts.payouts} /></div>}
      </Panel>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Kitchen details" description="Ask the owner to change the address, radius or commission.">
          <div className="divide-y divide-ink-100">
            <DetailRow label="Address">{[kitchen.address, kitchen.area, kitchen.city].filter(Boolean).join(', ') || '—'}</DetailRow>
            <DetailRow label="Delivery radius">{kitchen.serviceRadiusKm ? `${kitchen.serviceRadiusKm} km` : 'No limit'}</DetailRow>
            <DetailRow label="Platform commission">{kitchen.commissionPercent}%</DetailRow>
            <DetailRow label="Map pin">
              {mapUrl ? <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline"><MapPin className="h-3.5 w-3.5" /> Open <ExternalLink className="h-3 w-3" /></a> : <span className="text-amber-700">Not set</span>}
            </DetailRow>
          </div>
          <form
            className="mt-4 flex items-end gap-2 border-t border-ink-200 pt-4"
            onSubmit={(e) => { e.preventDefault(); update({ phone }); }}
          >
            <Field label="Kitchen phone (for the store team)" className="flex-1">
              <input className={inputCls} inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10-digit number" />
            </Field>
            <Button type="submit" variant="secondary" icon={Save} loading={updating} disabled={phone === (kitchen.phone || '')}>Save</Button>
          </form>
        </Panel>

        <Panel title="How it works">
          <ol className="space-y-4">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-900 text-xs font-bold text-white">{i + 1}</span>
                <div>
                  <p className="text-sm font-bold text-ink-900">{title}</p>
                  <p className="text-[13px] text-ink-500">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </>
  );
};

export default AdminMyKitchen;
