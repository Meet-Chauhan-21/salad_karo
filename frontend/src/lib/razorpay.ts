// Razorpay Checkout integration helper

export const loadRazorpayScript = (): Promise<boolean> => {
  return new Promise((resolve) => {
    if ((window as any).Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-razorpay]');
    const script = existing || document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpay = '1';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    if (!existing) document.body.appendChild(script);
  });
};

export interface RazorpayPaymentSuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: number; // in paise
  currency: string;
  name?: string;
  description?: string;
  image?: string;
  order_id: string;
  prefill?: { name?: string; email?: string; contact?: string };
  notes?: Record<string, string>;
  theme?: { color?: string };
  handler: (response: RazorpayPaymentSuccessResponse) => void;
  onFailed?: (error: { description?: string; reason?: string }) => void;
  modal?: { ondismiss?: () => void };
}

export const displayRazorpay = async (options: RazorpayCheckoutOptions): Promise<void> => {
  const isLoaded = await loadRazorpayScript();
  if (!isLoaded) {
    throw new Error('Payment gateway failed to load. Please check your internet connection.');
  }

  const RazorpayConstructor = (window as any).Razorpay;
  if (!RazorpayConstructor) throw new Error('Payment gateway is not available');

  const rzp = new RazorpayConstructor({
    key: options.key,
    amount: options.amount,
    currency: options.currency || 'INR',
    name: options.name || 'Salad Karo',
    description: options.description || 'Fresh & Healthy Salad Order',
    image: options.image || '/logo/logo-badge.png',
    order_id: options.order_id,
    prefill: options.prefill || {},
    notes: options.notes,
    theme: { color: options.theme?.color || '#16a34a' },
    handler: options.handler,
    modal: { confirm_close: true, ...(options.modal || {}) },
    retry: { enabled: true, max_count: 3 },
  });

  rzp.on('payment.failed', (response: any) => {
    options.onFailed?.(response?.error || {});
  });

  rzp.open();
};

// Preload the script in the background (call when the checkout page mounts) so "Pay" opens instantly.
export const preloadRazorpay = () => { loadRazorpayScript(); };
