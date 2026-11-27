import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { Button, Modal } from './AdminUI';

interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger = red button (delete, block, cancel order) */
  tone?: 'danger' | 'default';
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/** Themed replacement for window.confirm() — `if (!(await confirm({...}))) return;` */
export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<(v: boolean) => void>();

  const confirm = useCallback<ConfirmFn>((options) => new Promise<boolean>((resolve) => {
    resolver.current = resolve;
    setState(options);
  }), []);

  const finish = (result: boolean) => {
    resolver.current?.(result);
    resolver.current = undefined;
    setState(null);
  };

  const danger = state?.tone === 'danger';

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {state && (
        <Modal
          size="sm"
          title={
            <span className="flex items-center gap-3">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${danger ? 'bg-red-50 text-red-600' : 'bg-ink-100 text-ink-600'}`}>
                {danger ? <AlertTriangle className="h-5 w-5" /> : <HelpCircle className="h-5 w-5" />}
              </span>
              {state.title}
            </span>
          }
          onClose={() => finish(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => finish(false)}>{state.cancelLabel || 'Cancel'}</Button>
              <Button variant={danger ? 'danger' : 'primary'} onClick={() => finish(true)} autoFocus>{state.confirmLabel || 'Confirm'}</Button>
            </>
          }
        >
          {state.description && <div className="text-sm leading-relaxed text-ink-600">{state.description}</div>}
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
};

export const useConfirm = (): ConfirmFn => {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider');
  return ctx;
};
