import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { Toggle } from './AdminUI';
import { useConfirm } from './Confirm';
import { STORE_STATUS_EVENT, STORE_STATUS_KEY } from './storeStatus';

interface StoreStatus {
  isStoreOpen: boolean;
  isOpenNow?: boolean;
  enforceHours?: boolean;
  openingTime: string;
  closingTime: string;
}

const to12h = (t: string) => {
  const [h, m] = (t || '00:00').split(':').map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h >= 12 ? 'PM' : 'AM'}`;
};

/** Small bordered card at the bottom of the sidebar: status dot, two lines of text and a switch. */
const StatusShell: React.FC<{ on: boolean; title: string; subtitle: string; children: React.ReactNode }> = ({ on, title, subtitle, children }) => (
  <div className="flex items-center gap-3 rounded-2xl border border-ink-200 px-3.5 py-3">
    <div className="min-w-0 flex-1">
      <p className="flex items-center gap-2 text-sm font-bold text-ink-900">
        <span className={`h-2 w-2 shrink-0 rounded-full ${on ? 'bg-brand-600' : 'bg-red-500'}`} aria-hidden />
        <span className="truncate">{title}</span>
      </p>
      <p className="mt-0.5 truncate text-xs text-ink-500">{subtitle}</p>
    </div>
    {children}
  </div>
);

/** Owner / manager: the store's master open switch (only the Super Admin can flip it). */
export const StoreStatusCard: React.FC<{ canEdit: boolean }> = ({ canEdit }) => {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const { data } = useQuery({
    queryKey: STORE_STATUS_KEY,
    queryFn: async () => (await apiJson<{ settings: StoreStatus }>(API_ENDPOINTS.ADMIN_SETTINGS)).settings,
    staleTime: 60 * 1000,
    refetchInterval: 2 * 60 * 1000,
  });

  const update = useMutation({
    mutationFn: (isStoreOpen: boolean) => apiJson<{ settings: StoreStatus }>(API_ENDPOINTS.ADMIN_SETTINGS, { method: 'PUT', body: { isStoreOpen } }),
    onSuccess: ({ settings }) => {
      qc.setQueryData(STORE_STATUS_KEY, settings);
      qc.invalidateQueries({ queryKey: ['store-settings'] });
      window.dispatchEvent(new CustomEvent(STORE_STATUS_EVENT, { detail: { isStoreOpen: settings.isStoreOpen, isOpenNow: settings.isOpenNow } }));
      toast.success(settings.isStoreOpen ? 'Store is open for orders' : 'Store closed — customers can’t order now');
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not update the store'),
  });

  if (!data) return null;

  const change = async (open: boolean) => {
    if (!open && !(await confirm({
      title: 'Close the store?',
      description: 'Customers won’t be able to place new orders until you switch it back on. Orders already placed are not affected.',
      confirmLabel: 'Close store',
      tone: 'danger',
    }))) return;
    update.mutate(open);
  };

  const openNow = data.isOpenNow ?? data.isStoreOpen;
  const subtitle = !data.isStoreOpen
    ? 'Switched off'
    : data.enforceHours
      ? (openNow ? `Open till ${to12h(data.closingTime)}` : `Opens at ${to12h(data.openingTime)}`)
      : 'Taking orders now';

  return (
    <StatusShell on={openNow} title={openNow ? 'Store open' : 'Store closed'} subtitle={subtitle}>
      <span title={canEdit ? undefined : 'Only the owner can open or close the store'}>
        <Toggle size="sm" checked={data.isStoreOpen} disabled={!canEdit || update.isPending} onChange={change} label="Store accepting orders" />
      </span>
    </StatusShell>
  );
};

/** Kitchen partner: their own "accepting orders" switch. */
export const KitchenStatusCard: React.FC<{ accepting: boolean; active: boolean; updating: boolean; onChange: (v: boolean) => void }> = ({ accepting, active, updating, onChange }) => (
  <StatusShell
    on={active && accepting}
    title={!active ? 'Kitchen turned off' : accepting ? 'Accepting orders' : 'Paused'}
    subtitle={!active ? 'Ask the owner to turn it on' : accepting ? 'New orders come to you' : 'Orders go to other kitchens'}
  >
    <Toggle size="sm" checked={active && accepting} disabled={!active || updating} onChange={onChange} label="Accepting orders" />
  </StatusShell>
);
