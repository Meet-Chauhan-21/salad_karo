import type { OrderStatus } from '@/contexts/OrderHistoryContext';

/** Customer-facing tracking steps (Zomato / Swiggy style). */
export const TRACKING_STEPS: { key: OrderStatus; title: string; subtitle: string }[] = [
  { key: 'Placed', title: 'Order placed', subtitle: 'We have received your order' },
  { key: 'Confirmed', title: 'Order confirmed', subtitle: 'The kitchen accepted your order' },
  { key: 'Preparing', title: 'Preparing', subtitle: 'Your salad is being freshly prepared' },
  { key: 'Ready', title: 'Packed & ready', subtitle: 'Waiting for the delivery partner' },
  { key: 'Out for Delivery', title: 'Out for delivery', subtitle: 'Our rider is on the way' },
  { key: 'Delivered', title: 'Delivered', subtitle: 'Enjoy your healthy meal!' },
];

/** Legacy 'Processing' is treated as 'Confirmed'. */
export const stepIndex = (status: OrderStatus) => {
  if (status === 'Processing') return 1;
  return TRACKING_STEPS.findIndex((s) => s.key === status);
};

export const STATUS_STYLES: Record<string, string> = {
  'Pending Payment': 'bg-slate-100 text-slate-700 border-slate-200',
  Placed: 'bg-sky-50 text-sky-700 border-sky-200',
  Confirmed: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Processing: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Preparing: 'bg-amber-50 text-amber-700 border-amber-200',
  Ready: 'bg-amber-50 text-amber-800 border-amber-200',
  'Out for Delivery': 'bg-violet-50 text-violet-700 border-violet-200',
  Delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
};

export const ACTIVE_STATUSES: OrderStatus[] = ['Placed', 'Confirmed', 'Processing', 'Preparing', 'Ready', 'Out for Delivery'];

export const shortOrderId = (id: string) => `#${id.slice(-6).toUpperCase()}`;

export const formatDateTime = (d?: string) =>
  d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
