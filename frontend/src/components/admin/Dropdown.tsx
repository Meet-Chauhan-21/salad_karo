import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, MoreVertical, LucideIcon } from 'lucide-react';

/**
 * Themed dropdowns for the admin panel (replace the browser's native <select> / <datalist> popups).
 * The menu is rendered in a portal with fixed positioning, so it never gets clipped by tables or modals,
 * and flips upwards when there isn't room below.
 */

export interface SelectOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  /** Plain text used for type-ahead and when `label` is not a string */
  text?: string;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  disabled?: boolean;
}

const MENU_MAX_H = 300;
const EXIT_MS = 140;

interface MenuPos { top: number; left: number; width: number; up: boolean; maxH: number }

/**
 * Keeps a fixed-position menu attached to its trigger while the page scrolls or resizes.
 * Opens downwards, or upwards when there isn't enough room below (like a native select).
 * `wantH` = the menu's natural height, so short menus don't flip unnecessarily.
 */
const useMenuPosition = (anchor: React.RefObject<HTMLElement>, open: boolean, minWidth = 0, align: 'start' | 'end' = 'start', wantH = MENU_MAX_H) => {
  const [pos, setPos] = useState<MenuPos | null>(null);
  const update = useCallback(() => {
    const el = anchor.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.max(align === 'end' ? 0 : r.width, minWidth);
    const need = Math.min(MENU_MAX_H, wantH);
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < need && above > below;
    const preferred = align === 'end' ? r.right - width : r.left;
    const left = Math.min(Math.max(8, preferred), window.innerWidth - width - 8);
    const maxH = Math.max(120, Math.min(MENU_MAX_H, up ? above : below));
    setPos({ top: up ? r.top - 6 : r.bottom + 6, left, width, up, maxH });
  }, [anchor, minWidth, align, wantH]);

  useLayoutEffect(() => {
    if (!open) return;
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => { window.removeEventListener('scroll', update, true); window.removeEventListener('resize', update); };
  }, [open, update]);

  return pos;
};

/** Keeps the menu mounted for a moment after closing so it can animate out. */
const usePresence = (open: boolean) => {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) { setMounted(true); return; }
    const t = setTimeout(() => setMounted(false), EXIT_MS);
    return () => clearTimeout(t);
  }, [open]);
  return open || mounted;
};

/** Closes when clicking outside both the trigger and the menu. */
const useOutsideClose = (refs: React.RefObject<HTMLElement>[], open: boolean, close: () => void) => {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (refs.every((r) => !r.current || !r.current.contains(e.target as Node))) close();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, close, refs]);
};

/** Floating list. Slides open from the trigger (top → down, or bottom → up when it flips) and fades out on close. */
const Menu = React.forwardRef<HTMLUListElement, {
  id: string;
  pos: MenuPos;
  role?: 'listbox' | 'menu';
  closing?: boolean;
  onKeyDown?: React.KeyboardEventHandler;
  children: React.ReactNode;
}>(({ id, pos, role = 'listbox', closing, onKeyDown, children }, ref) => createPortal(
  <ul
    ref={ref}
    id={id}
    role={role}
    onKeyDown={onKeyDown}
    data-up={pos.up}
    data-state={closing ? 'closed' : 'open'}
    className="dd-menu fixed z-[80] overflow-y-auto overscroll-contain rounded-xl border border-ink-200 bg-white py-1.5 shadow-raise"
    style={{ left: pos.left, width: pos.width, maxHeight: pos.maxH, pointerEvents: closing ? 'none' : undefined, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}
    onMouseDown={(e) => e.preventDefault()} // keep focus on the trigger
  >
    {children}
  </ul>,
  document.body
));
Menu.displayName = 'DropdownMenu';

const optionText = (o: SelectOption) => (o.text ?? (typeof o.label === 'string' ? o.label : String(o.value))).toLowerCase();

/* ------------------------------------------------------------------ */
/*  Select                                                             */
/* ------------------------------------------------------------------ */

export function Select<T extends string = string>({
  value, onChange, options, placeholder = 'Select…', className = '', size = 'md', disabled, ariaLabel, menuMinWidth, required,
}: {
  value: T | '' | null | undefined;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  placeholder?: string;
  className?: string;
  size?: 'xs' | 'sm' | 'md';
  disabled?: boolean;
  ariaLabel?: string;
  menuMinWidth?: number;
  /** Renders a hidden input so the parent <form> can't submit without a value */
  required?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const wantH = options.reduce((h, o) => h + (o.hint ? 52 : 38), 14);
  const pos = useMenuPosition(triggerRef, open, menuMinWidth, 'start', wantH);
  const shown = usePresence(open);
  const close = useCallback(() => setOpen(false), []);
  useOutsideClose(useMemo(() => [triggerRef, menuRef], []), open, close);

  const selected = options.find((o) => o.value === value);
  const enabledIdx = (from: number, dir: 1 | -1) => {
    for (let i = 1; i <= options.length; i++) {
      const idx = (from + dir * i + options.length) % options.length;
      if (!options[idx].disabled) return idx;
    }
    return from;
  };

  const openMenu = () => {
    if (disabled) return;
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };

  const choose = (o: SelectOption<T>) => {
    if (o.disabled) return;
    if (o.value !== value) onChange(o.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  // Keep the highlighted option visible
  useEffect(() => {
    if (!open || active < 0) return;
    menuRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { stop(); openMenu(); }
      return;
    }
    if (e.key === 'Escape') { stop(); close(); return; }
    if (e.key === 'Tab') { close(); return; }
    if (e.key === 'ArrowDown') { stop(); setActive((a) => enabledIdx(a, 1)); return; }
    if (e.key === 'ArrowUp') { stop(); setActive((a) => enabledIdx(a, -1)); return; }
    if (e.key === 'Home') { stop(); setActive(enabledIdx(-1, 1)); return; }
    if (e.key === 'End') { stop(); setActive(enabledIdx(options.length, -1)); return; }
    if (e.key === 'Enter' || e.key === ' ') { stop(); if (options[active]) choose(options[active]); return; }
    if (e.key.length === 1 && /\S/.test(e.key)) {
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
      const hit = options.findIndex((o) => !o.disabled && optionText(o).startsWith(typed.current.text));
      if (hit >= 0) setActive(hit);
    }
  };

  const h = size === 'xs' ? 'h-8 px-2.5 text-xs' : size === 'sm' ? 'h-9 px-3 text-sm' : 'h-10 px-3.5 text-sm';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onKeyDown}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border bg-white text-left transition-colors focus:outline-none disabled:cursor-not-allowed disabled:bg-ink-50 disabled:text-ink-400 ${h}
          ${open ? 'border-brand-600 ring-1 ring-brand-600' : 'border-ink-300 hover:border-ink-400 focus-visible:border-brand-600 focus-visible:ring-1 focus-visible:ring-brand-600'} ${className}`}
      >
        <span className={`flex min-w-0 items-center gap-2 truncate ${selected ? 'text-ink-900' : 'text-ink-400'}`}>
          {selected?.icon}
          <span className="truncate">{selected ? selected.label : placeholder}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-ink-500 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {required && <input tabIndex={-1} aria-hidden className="sr-only" value={value || ''} required onChange={() => undefined} />}

      {shown && pos && (
        <Menu ref={menuRef} id={id} pos={pos} closing={!open}>
          {options.map((o, i) => {
            const isSel = o.value === value;
            return (
              <li
                key={o.value}
                id={`${id}-${i}`}
                data-idx={i}
                role="option"
                aria-selected={isSel}
                aria-disabled={o.disabled}
                onMouseEnter={() => !o.disabled && setActive(i)}
                onClick={() => choose(o)}
                className={`mx-1.5 flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors
                  ${o.disabled ? 'cursor-not-allowed opacity-40' : ''} ${i === active ? 'bg-ink-100' : ''} ${isSel ? 'font-semibold text-brand-700' : 'text-ink-800'}`}
              >
                {o.icon && <span className="shrink-0">{o.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{o.label}</span>
                  {o.hint && <span className="block truncate text-xs font-normal text-ink-500">{o.hint}</span>}
                </span>
                {isSel && <Check className="h-4 w-4 shrink-0 text-brand-600" strokeWidth={2.5} />}
              </li>
            );
          })}
        </Menu>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  ComboInput: free text with themed suggestions                      */
/* ------------------------------------------------------------------ */

export const ComboInput: React.FC<{
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
  ariaLabel?: string;
}> = ({ value, onChange, suggestions, placeholder, required, maxLength, ariaLabel }) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useOutsideClose(useMemo(() => [inputRef, menuRef], []), open, close);

  const q = value.trim().toLowerCase();
  const list = useMemo(() => {
    const exact = suggestions.some((s) => s.toLowerCase() === q);
    return exact || !q ? suggestions : suggestions.filter((s) => s.toLowerCase().includes(q));
  }, [suggestions, q]);
  const pos = useMenuPosition(inputRef, open, 0, 'start', list.length * 38 + 14);
  const shown = usePresence(open);

  const pick = (s: string) => { onChange(s); setOpen(false); };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(list.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter' && open && list[active]) { e.preventDefault(); pick(list[active]); }
    else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); close(); }
  };

  return (
    <div className="relative">
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        className="field field-sm pr-9"
        value={value}
        placeholder={placeholder}
        required={required}
        maxLength={maxLength}
        autoComplete="off"
        onFocus={() => { setOpen(true); setActive(-1); }}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }}
        onKeyDown={onKeyDown}
      />
      <button type="button" tabIndex={-1} onClick={() => { setOpen((o) => !o); inputRef.current?.focus(); }} className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-ink-500" aria-label="Show suggestions">
        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {shown && pos && list.length > 0 && (
        <Menu ref={menuRef} id={id} pos={pos} closing={!open}>
          {list.map((s, i) => (
            <li
              key={s}
              role="option"
              aria-selected={s === value}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(s)}
              className={`mx-1.5 flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm ${i === active ? 'bg-ink-100' : ''} ${s === value ? 'font-semibold text-brand-700' : 'text-ink-800'}`}
            >
              {s}
              {s === value && <Check className="h-4 w-4 text-brand-600" strokeWidth={2.5} />}
            </li>
          ))}
        </Menu>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  ActionMenu: "⋮" row actions that float above tables               */
/* ------------------------------------------------------------------ */

export interface ActionItem {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  danger?: boolean;
  hidden?: boolean;
}

export const ActionMenu: React.FC<{ items: ActionItem[]; ariaLabel: string; disabled?: boolean; width?: number }> = ({ items, ariaLabel, disabled, width = 208 }) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const visible = items.filter((i) => !i.hidden);
  const pos = useMenuPosition(triggerRef, open, width, 'end', visible.length * 40 + 18);
  const shown = usePresence(open);
  const close = useCallback(() => setOpen(false), []);
  useOutsideClose(useMemo(() => [triggerRef, menuRef], []), open, close);

  // Focus the first item when the menu opens (keyboard users)
  useEffect(() => {
    if (open && pos) menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [open, pos]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button') || []);
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); buttons[(idx + 1) % buttons.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); buttons[(idx - 1 + buttons.length) % buttons.length]?.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); triggerRef.current?.focus(); }
    else if (e.key === 'Tab') close();
  };

  if (!visible.length) return null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        className={`rounded-lg p-2 transition-colors disabled:opacity-40 ${open ? 'bg-ink-100 text-ink-900' : 'text-ink-500 hover:bg-ink-100 hover:text-ink-900'}`}
      >
        <MoreVertical className="h-4 w-4" />
      </button>
      {shown && pos && (
        <Menu ref={menuRef} id={id} pos={pos} role="menu" closing={!open} onKeyDown={onMenuKey}>
            {visible.map((item, i) => {
              const prevDanger = i > 0 && !visible[i - 1].danger;
              return (
                <li key={item.label} role="none" className={item.danger && prevDanger ? 'mt-1 border-t border-ink-100 pt-1' : ''}>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { close(); item.onClick(); }}
                    className={`mx-1.5 flex w-[calc(100%-12px)] items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-none transition-colors
                      ${item.danger ? 'text-red-600 hover:bg-red-50 focus:bg-red-50' : 'text-ink-800 hover:bg-ink-100 focus:bg-ink-100'}`}
                  >
                    {item.icon && <item.icon className="h-4 w-4 shrink-0" />}
                    {item.label}
                  </button>
                </li>
              );
            })}
        </Menu>
      )}
    </>
  );
};
