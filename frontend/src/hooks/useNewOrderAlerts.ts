import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAdminData } from '@/contexts/AdminDataContext';

const POLL_MS = 20 * 1000;

/** Short two-tone chime generated with Web Audio (no sound file needed). */
const playChime = () => {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch { /* audio blocked until the first tap — fine */ }
};

/**
 * Keeps the order list fresh while the panel is open and alerts on new orders
 * (sound + toast + system notification when allowed). Returns the number of new ("Placed") orders.
 */
export const useNewOrderAlerts = (enabled: boolean) => {
  const { orders, ordersVersion, fetchOrders } = useAdminData();
  const known = useRef<Set<string> | null>(null);
  const [soundOn, setSoundOn] = useState(() => {
    try { return localStorage.getItem('skfb_admin_sound') !== 'off'; } catch { return true; }
  });

  useEffect(() => {
    if (!enabled) return;
    fetchOrders();
    const t = setInterval(() => { if (document.visibilityState === 'visible') fetchOrders(true); }, POLL_MS);
    return () => clearInterval(t);
  }, [enabled, fetchOrders]);

  useEffect(() => {
    if (!enabled) return;
    const placed = orders.filter((o) => o.status === 'Placed');
    const ids = new Set(placed.map((o) => o._id));
    if (!ordersVersion) return;
    if (known.current === null) { known.current = ids; return; } // first load: don't alert for existing orders
    const fresh = placed.filter((o) => !known.current!.has(o._id));
    known.current = ids;
    if (!fresh.length) return;

    if (soundOn) playChime();
    const label = fresh.length === 1 ? `New order from ${fresh[0].userName || 'a customer'}` : `${fresh.length} new orders`;
    toast.success(label, { description: fresh[0].items.map((i) => `${i.name} ×${i.quantity}`).join(', ') });
    try {
      if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
        new Notification('Salad Karo — new order', { body: label, icon: '/logo/icon-192.png', tag: 'new-order' });
      }
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordersVersion, enabled]);

  const toggleSound = () => {
    setSoundOn((on) => {
      const next = !on;
      try { localStorage.setItem('skfb_admin_sound', next ? 'on' : 'off'); } catch { /* ignore */ }
      if (next) {
        playChime();
        if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => undefined);
      }
      return next;
    });
  };

  return { newCount: orders.filter((o) => o.status === 'Placed').length, soundOn, toggleSound };
};
