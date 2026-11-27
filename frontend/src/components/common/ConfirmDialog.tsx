import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';

interface AskOptions {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'default';
}

/**
 * Storefront replacement for window.confirm() (bottom sheet on phones, dialog on desktop).
 *   const { ask, dialog } = useAskConfirm();
 *   if (!(await ask({ title: 'Clear cart?' }))) return;
 *   …render {dialog} somewhere in the page.
 */
export const useAskConfirm = () => {
  const [state, setState] = useState<AskOptions | null>(null);
  const resolver = useRef<(v: boolean) => void>();

  const ask = useCallback((options: AskOptions) => new Promise<boolean>((resolve) => {
    resolver.current = resolve;
    setState(options);
  }), []);

  const finish = useCallback((result: boolean) => {
    resolver.current?.(result);
    resolver.current = undefined;
    setState(null);
  }, []);

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, finish]);

  const danger = state?.tone === 'danger';
  const dialog = state ? createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4" role="alertdialog" aria-modal="true" aria-labelledby="ask-title">
      <div className="absolute inset-0 bg-ink-900/50 animate-fade-in" onClick={() => finish(false)} />
      <div className="relative w-full rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] animate-pop-in sm:max-w-sm sm:rounded-2xl">
        <div className="flex items-start gap-3">
          {danger && <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600"><AlertTriangle className="h-5 w-5" /></span>}
          <div className="min-w-0">
            <h2 id="ask-title" className="text-lg font-extrabold text-ink-900">{state.title}</h2>
            {state.description && <div className="mt-1 text-sm text-ink-600">{state.description}</div>}
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => finish(false)} className="btn btn-md btn-secondary">{state.cancelLabel || 'Cancel'}</button>
          <button type="button" autoFocus onClick={() => finish(true)} className={`btn btn-md ${danger ? 'btn-danger' : 'btn-primary'}`}>{state.confirmLabel || 'Confirm'}</button>
        </div>
      </div>
    </div>,
    document.body,
  ) : null;

  return { ask, dialog };
};
