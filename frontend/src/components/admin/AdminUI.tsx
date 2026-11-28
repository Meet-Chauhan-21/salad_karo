import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, LucideIcon, X, ChevronLeft, ChevronRight, Check, Minus } from 'lucide-react';
import { Select } from './Dropdown';
import { useSlidingIndicator } from '@/hooks/useSlidingIndicator';
import { Link } from 'react-router-dom';

/**
 * Admin panel UI kit.
 * Same visual language as the storefront (Blinkit / Zepto style): white surfaces, 1px ink hairlines,
 * brand green for actions, no shadows / gradients / coloured icon tiles.
 */

/* ------------------------------------------------------------------ */
/*  Layout                                                             */
/* ------------------------------------------------------------------ */

export const PageHeader: React.FC<{
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { to: string; label: string };
  /** @deprecated icons are no longer shown next to page titles */
  icon?: LucideIcon;
}> = ({ title, description, actions, back }) => (
  <div className="mb-6">
    {back && (
      <Link to={back.to} className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-ink-500 hover:text-ink-900">
        <ChevronLeft className="h-4 w-4" /> {back.label}
      </Link>
    )}
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink-900 md:text-[28px]">{title}</h1>
        {description && <p className="mt-1 text-sm text-ink-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  </div>
);

/** A titled block with a hairline border. Use `flush` for tables/lists that run edge to edge. */
export const Panel: React.FC<{
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  flush?: boolean;
  children: React.ReactNode;
}> = ({ title, description, actions, className = '', bodyClassName, flush, children }) => (
  <section className={`min-w-0 rounded-xl border border-ink-200 bg-white ${className}`}>
    {(title || actions) && (
      <header className="flex items-start justify-between gap-3 border-b border-ink-200 px-5 py-4">
        <div className="min-w-0">
          {title && <h2 className="text-base font-bold text-ink-900">{title}</h2>}
          {description && <p className="mt-0.5 text-[13px] text-ink-500">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
    )}
    <div className={bodyClassName ?? (flush ? '' : 'p-5')}>{children}</div>
  </section>
);

/** Section heading without a box (for simple flat pages). */
export const SectionTitle: React.FC<{ title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; className?: string }> = ({ title, description, actions, className = '' }) => (
  <div className={`mb-3 flex items-end justify-between gap-3 ${className}`}>
    <div>
      <h2 className="text-lg font-extrabold tracking-tight text-ink-900">{title}</h2>
      {description && <p className="text-[13px] text-ink-500">{description}</p>}
    </div>
    {actions}
  </div>
);

/* ------------------------------------------------------------------ */
/*  Stats                                                              */
/* ------------------------------------------------------------------ */

/** One bordered strip holding several stats separated by hairlines (instead of separate cards). */
export const StatGroup: React.FC<{ children: React.ReactNode; className?: string; cols?: 2 | 3 | 4 | 5 }> = ({ children, className = '', cols = 4 }) => {
  const grid = { 2: 'grid-cols-2', 3: 'grid-cols-2 md:grid-cols-3', 4: 'grid-cols-2 lg:grid-cols-4', 5: 'grid-cols-2 md:grid-cols-3 xl:grid-cols-5' }[cols];
  return (
    <div className={`overflow-hidden rounded-xl border border-ink-200 bg-white ${className}`}>
      <div className={`-m-px grid ${grid} [&>*]:border-b [&>*]:border-r [&>*]:border-ink-200 max-md:[&>*:last-child:nth-child(odd)]:col-span-2`}>{children}</div>
    </div>
  );
};

export const StatCard: React.FC<{
  label: string;
  value: React.ReactNode;
  icon?: LucideIcon;
  hint?: React.ReactNode;
  loading?: boolean;
  emphasis?: 'default' | 'brand' | 'warn';
  to?: string;
}> = ({ label, value, icon: Icon, hint, loading, emphasis = 'default', to }) => {
  const valueColor = emphasis === 'brand' ? 'text-brand-700' : emphasis === 'warn' ? 'text-amber-600' : 'text-ink-900';
  const body = (
    <>
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-ink-500">
        {Icon && <Icon className="h-4 w-4 text-ink-400" />}
        {label}
      </p>
      <div className={`mt-1.5 text-2xl font-extrabold tracking-tight tabular-nums ${valueColor}`}>
        {loading ? <span className="inline-block h-7 w-20 animate-pulse rounded bg-ink-100" /> : value}
      </div>
      {hint && <p className="mt-0.5 truncate text-xs text-ink-500">{hint}</p>}
    </>
  );
  return to
    ? <Link to={to} className="block bg-white px-5 py-4 transition-colors hover:bg-ink-50">{body}</Link>
    : <div className="bg-white px-5 py-4">{body}</div>;
};

/* ------------------------------------------------------------------ */
/*  Badges                                                             */
/* ------------------------------------------------------------------ */

const BADGE = {
  green: 'bg-brand-50 text-brand-700',
  red: 'bg-red-50 text-red-700',
  amber: 'bg-amber-50 text-amber-800',
  blue: 'bg-sky-50 text-sky-800',
  violet: 'bg-violet-50 text-violet-700',
  dark: 'bg-ink-900 text-white',
  slate: 'bg-ink-100 text-ink-700',
  // legacy names
  sky: 'bg-sky-50 text-sky-800',
  indigo: 'bg-sky-50 text-sky-800',
} as const;
export type BadgeColor = keyof typeof BADGE;

export const Badge: React.FC<{ color?: BadgeColor; children: React.ReactNode; className?: string }> = ({ color = 'slate', children, className = '' }) => (
  <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-semibold ${BADGE[color]} ${className}`}>
    {children}
  </span>
);

export const ORDER_STATUS_COLOR: Record<string, BadgeColor> = {
  'Pending Payment': 'slate',
  Placed: 'blue',
  Confirmed: 'blue',
  Processing: 'blue',
  Preparing: 'amber',
  Ready: 'amber',
  'Out for Delivery': 'violet',
  Delivered: 'green',
  Cancelled: 'red',
};

export const ORDER_STATUS_LABEL: Record<string, string> = {
  Placed: 'New',
  Confirmed: 'Accepted',
  Processing: 'Accepted',
  Preparing: 'Preparing',
  Ready: 'Ready for pickup',
  'Out for Delivery': 'Out for delivery',
  Delivered: 'Delivered',
  Cancelled: 'Cancelled',
  'Pending Payment': 'Awaiting payment',
};

export const OrderStatusBadge: React.FC<{ status: string }> = ({ status }) => (
  <Badge color={ORDER_STATUS_COLOR[status] || 'slate'}>
    <span className="h-1.5 w-1.5 rounded-full bg-current" />
    {ORDER_STATUS_LABEL[status] || status}
  </Badge>
);

/* ------------------------------------------------------------------ */
/*  Feedback                                                           */
/* ------------------------------------------------------------------ */

export const EmptyState: React.FC<{ icon: LucideIcon; title: string; description?: React.ReactNode; action?: React.ReactNode }> = ({ icon: Icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
    <Icon className="mb-3 h-9 w-9 text-ink-300" strokeWidth={1.6} />
    <p className="font-bold text-ink-900">{title}</p>
    {description && <p className="mt-1 max-w-sm text-sm text-ink-500">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const LoadingBlock: React.FC<{ label?: string }> = ({ label = 'Loading…' }) => (
  <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-500">
    <Loader2 className="h-5 w-5 animate-spin text-brand-600" /> {label}
  </div>
);

export const Notice: React.FC<{ tone?: 'info' | 'warn' | 'danger' | 'success'; icon?: LucideIcon; children: React.ReactNode; className?: string; action?: React.ReactNode }> = ({ tone = 'info', icon: Icon, children, className = '', action }) => {
  const t = {
    info: 'border-ink-200 bg-white text-ink-700',
    warn: 'border-amber-200 bg-amber-50 text-amber-900',
    danger: 'border-red-200 bg-red-50 text-red-800',
    success: 'border-brand-200 bg-brand-50 text-brand-800',
  }[tone];
  return (
    <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${t} ${className}`}>
      {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Controls                                                           */
/* ------------------------------------------------------------------ */

export const Button: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'dark' | 'outline';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: LucideIcon;
}> = ({ variant = 'primary', size = 'md', loading, icon: Icon, className = '', children, disabled, type = 'button', ...rest }) => {
  const v = { primary: 'btn-primary', secondary: 'btn-secondary', danger: 'btn-danger', ghost: 'btn-ghost', dark: 'btn-dark', outline: 'btn-outline-brand' }[variant];
  const sz = { xs: 'btn-xs', sm: 'btn-sm', md: 'h-10 px-4 text-sm', lg: 'btn-lg' }[size];
  return (
    <button {...rest} type={type} disabled={disabled || loading} className={`btn ${v} ${sz} ${className}`}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4" /> : null}
      {children}
    </button>
  );
};

export const Field: React.FC<{ label: React.ReactNode; hint?: React.ReactNode; error?: string; children: React.ReactNode; className?: string }> = ({ label, hint, error, children, className = '' }) => (
  <label className={`block ${className}`}>
    <span className="mb-1.5 block text-[13px] font-semibold text-ink-700">{label}</span>
    {children}
    {error ? <span className="mt-1 block text-xs text-red-600">{error}</span> : hint ? <span className="mt-1 block text-xs text-ink-500">{hint}</span> : null}
  </label>
);

export const inputCls = 'field field-sm';

/** Square checkbox (brand green), with an optional "some selected" state. 32 px tap target. */
export const Checkbox: React.FC<{ checked: boolean; indeterminate?: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; className?: string }> = ({ checked, indeterminate, onChange, label, disabled, className = '' }) => {
  const on = checked || indeterminate;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onChange(!checked); }}
      className={`group flex h-8 w-8 shrink-0 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:opacity-40 ${className}`}
    >
      <span className={`flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border-2 transition-all duration-150 ${on ? 'scale-100 border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white group-hover:border-ink-500'}`}>
        {indeterminate ? <Minus className="h-3 w-3" strokeWidth={3.5} /> : checked ? <Check className="h-3 w-3 animate-pop-in" strokeWidth={3.5} /> : null}
      </span>
    </button>
  );
};

/** On/off switch in brand green. */
export const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string; size?: 'sm' | 'md' }> = ({ checked, onChange, disabled, label, size = 'md' }) => {
  const dims = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11';
  const knob = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  const shift = size === 'sm' ? 'translate-x-4' : 'translate-x-5';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${dims} ${checked ? 'bg-brand-600' : 'bg-ink-300'}`}
    >
      <span className={`inline-block transform rounded-full bg-white shadow transition-transform ${knob} ${checked ? shift : 'translate-x-0.5'}`} />
    </button>
  );
};

export const ToggleRow: React.FC<{ label: React.ReactNode; description?: React.ReactNode; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }> = ({ label, description, checked, disabled, onChange }) => (
  <div className="flex items-start justify-between gap-4 py-3">
    <div>
      <p className="text-sm font-semibold text-ink-900">{label}</p>
      {description && <p className="text-xs text-ink-500">{description}</p>}
    </div>
    <Toggle checked={checked} disabled={disabled} onChange={onChange} label={typeof label === 'string' ? label : undefined} />
  </div>
);

/** Underline tabs (Zepto style) with optional counters. The underline glides to the selected tab. */
export const Tabs: React.FC<{
  value: string;
  onChange: (v: string) => void;
  items: { value: string; label: React.ReactNode; count?: number; highlight?: boolean }[];
  className?: string;
}> = ({ value, onChange, items, className = '' }) => {
  const { containerRef, rect, animate } = useSlidingIndicator<HTMLDivElement>('[aria-selected="true"]', [value, items.map((i) => `${i.value}:${i.count ?? ''}`).join('|')]);
  return (
    <div className={`no-scrollbar -mx-4 overflow-x-auto border-b border-ink-200 px-4 sm:mx-0 sm:px-0 ${className}`}>
      <div ref={containerRef} role="tablist" className="relative inline-flex min-w-full gap-6">
        {items.map((t) => {
          const active = t.value === value;
          return (
            <button
              key={t.value}
              role="tab"
              aria-selected={active}
              onClick={() => onChange(t.value)}
              className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap pb-3 pt-1 text-[15px] transition-colors duration-200 ${active ? 'font-bold text-ink-900' : 'font-medium text-ink-500 hover:text-ink-800'}`}
            >
              {t.label}
              {t.count !== undefined && (
                <span className={`rounded-full px-1.5 text-[11px] font-bold leading-[18px] transition-colors duration-200 ${t.highlight && t.count ? 'bg-brand-600 text-white' : active ? 'bg-ink-900 text-white' : 'bg-ink-100 text-ink-600'}`}>{t.count}</span>
              )}
            </button>
          );
        })}
        {rect && (
          <span
            aria-hidden
            className={`pointer-events-none absolute bottom-0 h-[3px] rounded-t-full bg-brand-600 ${animate ? 'transition-[left,width] duration-300 ease-out' : ''}`}
            style={{ left: rect.left, width: rect.width }}
          />
        )}
      </div>
    </div>
  );
};

/** Small segmented control (e.g. Board / List). The dark pill glides to the selected option. */
export const Segmented: React.FC<{ value: string; onChange: (v: string) => void; items: { value: string; label: React.ReactNode; icon?: LucideIcon }[] }> = ({ value, onChange, items }) => {
  const { containerRef, rect, animate } = useSlidingIndicator<HTMLDivElement>('[aria-pressed="true"]', [value]);
  return (
    <div ref={containerRef} className="relative inline-flex rounded-lg border border-ink-200 bg-white p-0.5">
      {rect && (
        <span
          aria-hidden
          className={`pointer-events-none absolute rounded-md bg-ink-900 ${animate ? 'transition-[left,width] duration-300 ease-out' : ''}`}
          style={{ left: rect.left, width: rect.width, top: rect.top, height: rect.height }}
        />
      )}
      {items.map((i) => {
        const active = value === i.value;
        return (
          <button
            key={i.value}
            onClick={() => onChange(i.value)}
            aria-pressed={active}
            className={`relative z-10 flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-semibold transition-colors duration-200 ${active ? 'text-white' : 'text-ink-600 hover:text-ink-900'}`}
          >
            {i.icon && <i.icon className="h-3.5 w-3.5" />}
            {i.label}
          </button>
        );
      })}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Overlays                                                           */
/* ------------------------------------------------------------------ */

const useEscape = (onClose: () => void) => {
  useEffect(() => {
    // Dropdowns inside a modal handle Escape themselves (they call preventDefault)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);
};

/** Centered dialog on desktop, bottom sheet on phones. */
export const Modal: React.FC<{
  title: React.ReactNode;
  description?: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
  as?: 'div' | 'form';
  onSubmit?: (e: React.FormEvent) => void;
}> = ({ title, description, onClose, footer, size = 'md', children, as = 'div', onSubmit }) => {
  useEscape(onClose);
  const width = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' }[size];
  const Wrapper = as as any;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-ink-900/50 animate-fade-in" onClick={onClose} />
      <Wrapper onSubmit={onSubmit} className={`relative flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white animate-pop-in sm:rounded-2xl ${width}`}>
        <header className="flex items-start justify-between gap-4 border-b border-ink-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-ink-900">{title}</h2>
            {description && <p className="mt-0.5 text-[13px] text-ink-500">{description}</p>}
          </div>
          <button type="button" onClick={onClose} className="-mr-1 rounded-lg p-1.5 text-ink-500 hover:bg-ink-100" aria-label="Close"><X className="h-5 w-5" /></button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <footer className="flex flex-col-reverse gap-2 border-t border-ink-200 px-5 py-4 sm:flex-row sm:justify-end">{footer}</footer>}
      </Wrapper>
    </div>,
    document.body
  );
};

/** Right-side panel (full screen on phones). */
export const Drawer: React.FC<{ title: React.ReactNode; subtitle?: React.ReactNode; headerRight?: React.ReactNode; onClose: () => void; footer?: React.ReactNode; children: React.ReactNode }> = ({ title, subtitle, headerRight, onClose, footer, children }) => {
  useEscape(onClose);
  return createPortal(
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-ink-900/40 animate-fade-in" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-lg flex-col bg-white animate-sheet-in">
        <header className="flex items-center justify-between gap-3 border-b border-ink-200 px-5 py-4">
          <div className="min-w-0">
            <div className="truncate text-base font-extrabold text-ink-900">{title}</div>
            {subtitle && <p className="text-xs text-ink-500">{subtitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerRight}
            <button onClick={onClose} className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100" aria-label="Close"><X className="h-5 w-5" /></button>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">{children}</div>
        {footer && <footer className="border-t border-ink-200 p-4">{footer}</footer>}
      </aside>
    </div>,
    document.body
  );
};

/** Label / value row used in detail drawers. */
export const DetailRow: React.FC<{ label: React.ReactNode; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-start justify-between gap-4 py-2 text-sm">
    <span className="text-ink-500">{label}</span>
    <span className="text-right font-medium text-ink-900">{children}</span>
  </div>
);

/* ------------------------------------------------------------------ */
/*  Avatar & formatting                                                */
/* ------------------------------------------------------------------ */

export const Avatar: React.FC<{ name?: string; src?: string; size?: number; className?: string }> = ({ name = '', src, size = 36, className = '' }) => {
  const initials = name.split(' ').map((p) => p[0]).filter(Boolean).join('').slice(0, 2).toUpperCase() || '?';
  const style = { width: size, height: size, fontSize: Math.max(11, size / 2.8) };
  return src ? (
    <img src={src} alt="" referrerPolicy="no-referrer" style={style} className={`shrink-0 rounded-full object-cover ${className}`} />
  ) : (
    <span style={style} className={`flex shrink-0 items-center justify-center rounded-full bg-brand-600 font-bold text-white ${className}`}>{initials}</span>
  );
};

export const formatINR = (n: number) => `₹${(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
export const formatDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const formatDateTime = (d?: string | null) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
export const formatTime = (d?: string | null) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '—');
export const timeAgo = (d?: string | null) => {
  if (!d) return '—';
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return formatDate(d);
};
export const shortId = (id: string) => `#${id.slice(-6).toUpperCase()}`;

/* ------------------------------------------------------------------ */
/*  Pagination                                                         */
/* ------------------------------------------------------------------ */

export const PAGE_SIZES = [10, 20, 50, 100];

/**
 * Client-side paging for a filtered list.
 * `resetKey` — change it (e.g. join the active filters) to jump back to page 1.
 */
export const usePagination = <T,>(items: T[], { pageSize: initial = 20, resetKey = '' }: { pageSize?: number; resetKey?: string } = {}) => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(initial);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));

  useEffect(() => { setPage(1); }, [resetKey]);
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);

  const current = Math.min(page, pages);
  const pageItems = useMemo(() => items.slice((current - 1) * pageSize, current * pageSize), [items, current, pageSize]);
  const setPageSize = (n: number) => { setPageSizeState(n); setPage(1); };

  return { page: current, setPage, pageSize, setPageSize, pages, total: items.length, pageItems };
};

/** 1 … 4 5 [6] 7 8 … 20 */
const pageWindow = (page: number, pages: number): (number | '…')[] => {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out: (number | '…')[] = [1];
  const from = Math.max(2, page - 1);
  const to = Math.min(pages - 1, page + 1);
  if (from > 2) out.push('…');
  for (let i = from; i <= to; i++) out.push(i);
  if (to < pages - 1) out.push('…');
  out.push(pages);
  return out;
};

export const Pagination: React.FC<{
  page: number;
  pages: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  label?: string;
  /** false = no side padding (the list already sits flush with the page) */
  inset?: boolean;
  className?: string;
}> = ({ page, pages, total, pageSize, onPageChange, onPageSizeChange, label = 'items', inset = true, className = '' }) => {
  const navRef = React.useRef<HTMLElement>(null);
  if (!total) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  /** Change page, then bring the top of the list (not the top of the whole page) into view. */
  const go = (p: number) => {
    const next = Math.min(pages, Math.max(1, p));
    if (next === page) return;
    onPageChange(next);
    const host = navRef.current?.parentElement;
    if (host) {
      const top = host.getBoundingClientRect().top;
      if (top < 80) window.scrollTo({ top: top + window.scrollY - 88, behavior: 'smooth' });
    }
  };

  const base = 'flex h-9 min-w-[36px] items-center justify-center rounded-lg border text-sm font-semibold tabular-nums transition-all duration-150 disabled:pointer-events-none disabled:opacity-40';
  const idle = `${base} border-ink-200 bg-white px-2.5 text-ink-700 hover:border-ink-300 hover:bg-ink-50 active:scale-95`;

  return (
    <nav ref={navRef} className={`flex flex-col gap-3 border-t border-ink-200 py-3 sm:flex-row sm:items-center sm:justify-between ${inset ? 'px-4' : ''} ${className}`} aria-label="Pagination">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-500">
        <span>Showing <b className="font-semibold text-ink-900">{from.toLocaleString('en-IN')}–{to.toLocaleString('en-IN')}</b> of <b className="font-semibold text-ink-900">{total.toLocaleString('en-IN')}</b> {label}</span>
        {onPageSizeChange && total > PAGE_SIZES[0] && (
          <span className="flex items-center gap-2">
            <span className="text-ink-500">Rows per page</span>
            <span className="w-[76px]">
              <Select
                size="xs"
                ariaLabel="Rows per page"
                value={String(pageSize)}
                onChange={(v) => onPageSizeChange(Number(v))}
                options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
              />
            </span>
          </span>
        )}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between gap-1.5 sm:justify-end">
          <button onClick={() => go(page - 1)} disabled={page === 1} className={`${idle} gap-1`} aria-label="Previous page">
            <ChevronLeft className="h-4 w-4" /> <span className="hidden sm:inline">Prev</span>
          </button>
          {/* Phones: compact */}
          <span className="px-2 text-sm text-ink-500 sm:hidden">Page <b className="text-ink-900">{page}</b> of <b className="text-ink-900">{pages}</b></span>
          {/* Larger screens: numbered */}
          <span className="hidden items-center gap-1.5 sm:flex">
            {pageWindow(page, pages).map((p, i) => p === '…'
              ? <span key={`gap-${i}`} className="w-6 text-center text-ink-400">…</span>
              : (
                <button
                  key={p}
                  onClick={() => go(p)}
                  aria-current={p === page ? 'page' : undefined}
                  className={p === page ? `${base} border-brand-600 bg-brand-600 px-2.5 text-white shadow-sm` : idle}
                >
                  {p}
                </button>
              ))}
          </span>
          <button onClick={() => go(page + 1)} disabled={page === pages} className={`${idle} gap-1`} aria-label="Next page">
            <span className="hidden sm:inline">Next</span> <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </nav>
  );
};
