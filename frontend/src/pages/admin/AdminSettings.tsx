import React, { useEffect, useState } from 'react';
import { Save, Lock, LocateFixed, MapPin, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { PageHeader, Panel, Button, Field, LoadingBlock, Notice, ToggleRow, inputCls, formatDateTime } from '@/components/admin/AdminUI';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { StoreSettings } from '@/hooks/useStoreSettings';
import { getPreciseLocation, GeoError, GEO_ERROR_TEXT, googleMapsLink } from '@/lib/geo';
import { Select } from '@/components/admin/Dropdown';
import { STORE_STATUS_EVENT, STORE_STATUS_KEY } from '@/components/admin/storeStatus';

const to12h = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};
/** Every 30 minutes, plus the saved value if it isn't on the half hour. */
const timeOptions = (current: string) => {
  const list = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
  if (current && !list.includes(current)) list.push(current);
  return list.sort().map((t) => ({ value: t, label: to12h(t), text: to12h(t) }));
};

type S = StoreSettings & { storeAddress: string; updatedAt?: string; isOpenNow?: boolean; riderBasePay: number; riderPerKmPay: number; riderRadiusKm: number };

const AdminSettings: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [s, setS] = useState<S | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [saved, setSaved] = useState<S | null>(null);
  const ro = !isSuperAdmin;
  const dirty = !!s && !!saved && JSON.stringify(s) !== JSON.stringify(saved);

  useEffect(() => {
    apiJson<{ settings: S }>(API_ENDPOINTS.ADMIN_SETTINGS)
      .then((d) => { setS(d.settings); setSaved(d.settings); })
      .catch((e) => toast.error(e instanceof ApiError ? e.message : 'Could not load settings'));
  }, []);

  // The sidebar's "Store open" switch can change this while the page is open — keep both copies in step
  // so saving other settings never puts the old open/closed value back.
  useEffect(() => {
    const sync = (e: Event) => {
      const { isStoreOpen, isOpenNow } = (e as CustomEvent<{ isStoreOpen: boolean; isOpenNow?: boolean }>).detail;
      const patch = (prev: S | null) => (prev ? { ...prev, isStoreOpen, isOpenNow } : prev);
      setS(patch);
      setSaved(patch);
    };
    window.addEventListener(STORE_STATUS_EVENT, sync);
    return () => window.removeEventListener(STORE_STATUS_EVENT, sync);
  }, []);

  const set = <K extends keyof S>(k: K, v: S[K]) => setS((prev) => (prev ? { ...prev, [k]: v } : prev));
  const num = (k: keyof S) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, (e.target.value === '' ? '' : Number(e.target.value)) as any);

  const save = async () => {
    if (!s) return;
    setSaving(true);
    try {
      const { updatedAt, isOpenNow, closedReason, announcement, heroTitle, heroSubtitle, heroImage, homeSections, categoryImages, socialLinks, splashEnabled, splashTagline, ...body } = s;
      const data = await apiJson<{ settings: S }>(API_ENDPOINTS.ADMIN_SETTINGS, { method: 'PUT', body });
      setS(data.settings);
      setSaved(data.settings);
      queryClient.setQueryData(STORE_STATUS_KEY, data.settings);
      queryClient.invalidateQueries({ queryKey: ['store-settings'] });
      toast.success('Settings saved — live on the store now');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not save settings');
    } finally {
      setSaving(false);
    }
  };

  const useMyLocation = async () => {
    setLocating(true);
    try {
      const p = await getPreciseLocation({ desiredAccuracy: 30 });
      set('storeLat', Number(p.lat.toFixed(6)));
      set('storeLng', Number(p.lng.toFixed(6)));
      toast.success(`Store location set (±${Math.round(p.accuracy || 0)} m)`);
    } catch (e) {
      toast.error(e instanceof GeoError ? GEO_ERROR_TEXT[e.code].title : 'Could not get location');
    } finally {
      setLocating(false);
    }
  };

  if (!s) return <><LoadingBlock label="Loading settings…" /></>;

  return (
    <>
      <PageHeader
        title="Store settings"
        description={s.updatedAt ? `Last updated ${formatDateTime(s.updatedAt)}` : 'Pricing, delivery and payment rules used at checkout.'}
        actions={isSuperAdmin ? <Button icon={Save} loading={saving} disabled={!dirty} onClick={save}>Save changes</Button> : undefined}
      />

      {ro && (
        <Notice tone="warn" icon={Lock} className="mb-6">Only the owner (Super Admin) can change store settings. You can view them here.</Notice>
      )}

      <fieldset disabled={ro} className="grid gap-6 lg:grid-cols-2">
        <Panel title="Store status" description="Master switch for the whole store. Each kitchen can also pause itself.">
          <ToggleRow label="Accepting orders" description={s.isStoreOpen ? 'Customers can place orders now.' : 'Checkout is blocked and customers see the message below.'} checked={s.isStoreOpen} disabled={ro} onChange={(v) => set('isStoreOpen', v)} />
          <Field label="Message when closed" className="mt-2"><input className={inputCls} value={s.closedMessage} onChange={(e) => set('closedMessage', e.target.value)} maxLength={200} /></Field>
          <div className="mt-4 grid grid-cols-2 gap-4">
            <Field label="Opens at"><Select ariaLabel="Opens at" value={s.openingTime} onChange={(v) => set('openingTime', v)} options={timeOptions(s.openingTime)} /></Field>
            <Field label="Closes at"><Select ariaLabel="Closes at" value={s.closingTime} onChange={(v) => set('closingTime', v)} options={timeOptions(s.closingTime)} /></Field>
          </div>
          <div className="mt-2 border-t border-ink-100">
            <ToggleRow
              label="Open & close automatically"
              description={s.enforceHours ? `Customers can order only between ${to12h(s.openingTime)} and ${to12h(s.closingTime)} (India time).` : 'Off: the hours are only shown in the footer.'}
              checked={!!s.enforceHours}
              disabled={ro}
              onChange={(v) => set('enforceHours', v)}
            />
          </div>
          {saved && (
            <p className={`mt-1 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-bold ${saved.isOpenNow ? 'bg-brand-50 text-brand-700' : 'bg-red-50 text-red-700'}`}>
              <span className="h-1.5 w-1.5 rounded-full bg-current" /> Right now customers see: {saved.isOpenNow ? 'Open' : 'Closed'}
            </p>
          )}
        </Panel>

        <Panel title="Pricing" description="Applied by the server to every order — customers can't change them.">
          <div className="grid grid-cols-2 gap-4">
            <Field label="GST / tax (%)"><input type="number" min={0} max={50} step="0.5" className={inputCls} value={s.taxRate} onChange={num('taxRate')} /></Field>
            <Field label="Delivery fee (₹)"><input type="number" min={0} className={inputCls} value={s.deliveryFee} onChange={num('deliveryFee')} /></Field>
            <Field label="Free delivery above (₹)"><input type="number" min={0} className={inputCls} value={s.freeDeliveryThreshold} onChange={num('freeDeliveryThreshold')} /></Field>
            <Field label="Minimum order (₹)" hint="0 = no minimum"><input type="number" min={0} className={inputCls} value={s.minimumOrderValue} onChange={num('minimumOrderValue')} /></Field>
          </div>
        </Panel>

        <Panel title="Payments">
          <div className="divide-y divide-ink-100">
            <ToggleRow label="Online payment (Razorpay)" description="UPI, cards, netbanking, wallets" checked={s.onlinePaymentEnabled} disabled={ro} onChange={(v) => set('onlinePaymentEnabled', v)} />
            <ToggleRow label="Cash on delivery" description="Not offered for membership plans" checked={s.codEnabled} disabled={ro} onChange={(v) => set('codEnabled', v)} />
          </div>
        </Panel>

        <Panel title="Service area" description="Customers outside this radius can’t check out (0 = no limit). Each kitchen also has its own radius for routing orders.">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Delivery radius (km)"><input type="number" min={0} max={200} className={inputCls} value={s.deliveryRadiusKm} onChange={num('deliveryRadiusKm')} /></Field>
            <Field label="Avg. delivery time (min)"><input type="number" min={5} max={600} className={inputCls} value={s.estimatedDeliveryMins} onChange={num('estimatedDeliveryMins')} /></Field>
            <Field label="Centre latitude"><input type="number" step="any" className={inputCls} value={s.storeLat ?? ''} onChange={(e) => set('storeLat', e.target.value === '' ? null : Number(e.target.value))} /></Field>
            <Field label="Centre longitude"><input type="number" step="any" className={inputCls} value={s.storeLng ?? ''} onChange={(e) => set('storeLng', e.target.value === '' ? null : Number(e.target.value))} /></Field>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {!ro && <Button type="button" variant="secondary" size="sm" icon={LocateFixed} loading={locating} onClick={useMyLocation}>Use my current location</Button>}
            {s.storeLat != null && s.storeLng != null && (
              <a href={googleMapsLink(s.storeLat, s.storeLng)} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-ghost text-brand-700">
                <MapPin className="h-3.5 w-3.5" /> Check on map <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </Panel>

        <Panel title="Delivery partners" description="How riders are paid and which orders they see. Kitchens can still deliver orders themselves.">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Pay per delivery (₹)"><input type="number" min={0} max={1000} className={inputCls} value={s.riderBasePay} onChange={num('riderBasePay')} /></Field>
            <Field label="Pay per km (₹)" hint="Kitchen → customer distance"><input type="number" min={0} max={200} step="0.5" className={inputCls} value={s.riderPerKmPay} onChange={num('riderPerKmPay')} /></Field>
            <Field label="Request radius (km)" hint="Riders see orders from kitchens this close (0 = all)" className="col-span-2"><input type="number" min={0} max={100} className={inputCls} value={s.riderRadiusKm} onChange={num('riderRadiusKm')} /></Field>
          </div>
          <div className="mt-2 border-t border-ink-100">
            <ToggleRow
              label="Delivery code (OTP) at the door"
              description={s.deliveryOtpEnabled ? 'The customer reads a 4-digit code to the rider; the order is marked delivered only with the right code.' : 'Off: riders mark orders delivered without a code.'}
              checked={s.deliveryOtpEnabled !== false}
              disabled={ro}
              onChange={(v) => set('deliveryOtpEnabled', v)}
            />
          </div>
          <p className="mt-2 text-xs text-ink-500">Example: a 4 km order pays {'₹'}{Math.round((Number(s.riderBasePay) || 0) + (Number(s.riderPerKmPay) || 0) * 4)}.</p>
        </Panel>

        <Panel className="lg:col-span-2" title="Store information" description="Also editable (with social links) in Home page & banners → Footer & contact.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Store name"><input className={inputCls} value={s.storeName} onChange={(e) => set('storeName', e.target.value)} maxLength={80} /></Field>
            <Field label="Support email"><input type="email" className={inputCls} value={s.supportEmail} onChange={(e) => set('supportEmail', e.target.value)} /></Field>
            <Field label="Support phone"><input className={inputCls} value={s.supportPhone} onChange={(e) => set('supportPhone', e.target.value)} /></Field>
            <Field label="WhatsApp number" hint="With country code, e.g. 919876543210"><input className={inputCls} value={s.whatsappNumber} onChange={(e) => set('whatsappNumber', e.target.value.replace(/\D/g, ''))} /></Field>
            <Field label="Description" className="sm:col-span-2"><textarea className={`${inputCls} h-20 py-2`} value={s.storeDescription} onChange={(e) => set('storeDescription', e.target.value)} maxLength={300} /></Field>
            <Field label="Business address" className="sm:col-span-2"><textarea className={`${inputCls} h-20 py-2`} value={s.storeAddress} onChange={(e) => set('storeAddress', e.target.value)} maxLength={300} /></Field>
          </div>
        </Panel>
      </fieldset>

      {isSuperAdmin && dirty && (
        <>
          <div className="sticky bottom-20 z-20 -mx-4 mt-6 flex items-center justify-between gap-3 border-t border-ink-200 bg-white/95 px-4 py-3 backdrop-blur animate-fade-in sm:-mx-6 sm:px-6 lg:bottom-0 lg:-mx-8 lg:px-8">
            <p className="text-sm font-semibold text-ink-700">You have unsaved changes</p>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={saving} onClick={() => setS(saved)}>Discard</Button>
              <Button icon={Save} loading={saving} onClick={save}>Save changes</Button>
            </div>
          </div>
        </>
      )}
    </>
  );
};

export default AdminSettings;
