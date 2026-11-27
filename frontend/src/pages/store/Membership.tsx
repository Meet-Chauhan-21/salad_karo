import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Crown, CreditCard, Salad, CalendarCheck, MessageCircle } from 'lucide-react';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import { useCart } from '@/contexts/CartContext';
import { useStoreSettings } from '@/hooks/useStoreSettings';
import { API_ENDPOINTS, apiJson } from '@/lib/api';

interface Plan {
  _id: string;
  planName: string;
  planType: 'Starter' | 'Popular' | 'Elite';
  price: number;
  originalPrice: number;
  duration?: number;
  saladsPerWeek: string;
  features: string[];
  isActive: boolean;
}

const ORDER = { Starter: 0, Popular: 1, Elite: 2 } as const;

const Membership: React.FC = () => {
  const navigate = useNavigate();
  const { addToCart, cart } = useCart();
  const { settings } = useStoreSettings();

  const { data: plans = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['plans-public'],
    queryFn: async () => (await apiJson<Plan[]>(API_ENDPOINTS.GET_ALL_PLANS)).filter((p) => p.isActive),
    staleTime: 5 * 60 * 1000,
  });
  const sorted = [...plans].sort((a, b) => (ORDER[a.planType] ?? 9) - (ORDER[b.planType] ?? 9));
  const inCartId = cart.items.find((i) => i.kind === 'membership')?.id;

  const choose = (plan: Plan) => {
    addToCart({
      id: plan._id,
      name: `${plan.planName} Membership`,
      description: `${plan.saladsPerWeek} salads per week`,
      price: plan.price,
      originalPrice: plan.originalPrice,
      image: '',
      rating: 0,
      reviews: 0,
      kind: 'membership',
    });
    navigate('/cart');
  };

  const period = (d?: number) => (!d || d === 1 ? 'month' : `${d} months`);

  return (
    <div className="min-h-screen bg-white">
      <Header />

      <section className="bg-[#FFF8EC]">
        <div className="container-page py-10 text-center md:py-14">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#8A5A00]"><Crown className="h-4 w-4" /> Salad Karo Plans</span>
          <h1 className="mx-auto mt-3 max-w-2xl text-3xl font-extrabold leading-tight tracking-tight text-ink-900 md:text-[44px]">Eat fresh every week. Pay once.</h1>
          <p className="mx-auto mt-3 max-w-xl text-[15px] text-ink-600 md:text-lg">Pick a plan that fits your routine. Salads are prepared fresh and delivered to your door.</p>
        </div>
      </section>

      <main className="container-page py-10 md:py-14">
        {isLoading ? (
          <div className="grid gap-5 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-[420px] animate-pulse rounded-2xl bg-ink-100" />)}</div>
        ) : isError ? (
          <div className="surface p-8 text-center">
            <p className="font-bold text-ink-900">Couldn’t load plans</p>
            <button onClick={() => refetch()} className="btn btn-md btn-primary mt-4">Retry</button>
          </div>
        ) : sorted.length === 0 ? (
          <p className="py-10 text-center text-ink-500">Plans will be available soon.</p>
        ) : (
          <div className={`grid gap-5 ${sorted.length >= 3 ? 'md:grid-cols-3' : sorted.length === 2 ? 'md:grid-cols-2 md:mx-auto md:max-w-3xl' : 'md:mx-auto md:max-w-md'}`}>
            {sorted.map((plan) => {
              const popular = plan.planType === 'Popular';
              const off = plan.originalPrice > plan.price ? Math.round(((plan.originalPrice - plan.price) / plan.originalPrice) * 100) : 0;
              const selected = inCartId === plan._id;
              return (
                <article key={plan._id} className={`relative flex flex-col rounded-2xl border bg-white p-6 ${popular ? 'border-ink-900 shadow-card' : 'border-ink-200'}`}>
                  {popular && <span className="absolute -top-3 left-6 rounded-md bg-ink-900 px-2.5 py-1 text-xs font-bold text-white">Most popular</span>}
                  {plan.planType.toLowerCase() !== plan.planName.toLowerCase() && (
                    <p className="mb-1 text-sm font-bold uppercase tracking-wide text-ink-500">{plan.planType}</p>
                  )}
                  <h2 className="text-xl font-extrabold text-ink-900">{plan.planName}</h2>
                  <p className="mt-1 text-sm text-ink-600">{plan.saladsPerWeek} salads per week</p>

                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="text-[34px] font-extrabold leading-none text-ink-900">₹{plan.price}</span>
                    <span className="text-sm text-ink-500">/ {period(plan.duration)}</span>
                  </div>
                  {off > 0 && (
                    <p className="mt-1.5 text-sm"><span className="text-ink-400 line-through">₹{plan.originalPrice}</span> <span className="font-bold text-brand-600">Save {off}%</span></p>
                  )}

                  <ul className="mt-6 flex-1 space-y-3 border-t border-ink-200 pt-5">
                    {(plan.features || []).map((f, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-sm text-ink-700">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" strokeWidth={3} /> {f}
                      </li>
                    ))}
                  </ul>

                  <button onClick={() => choose(plan)} className={`btn btn-lg mt-6 w-full ${popular ? 'btn-primary' : 'btn-secondary'}`}>
                    {selected ? 'In your cart — checkout' : 'Choose plan'}
                  </button>
                </article>
              );
            })}
          </div>
        )}

        {/* How it works */}
        <section className="mt-14 md:mt-20">
          <h2 className="section-title text-center">How it works</h2>
          <ol className="mx-auto mt-8 grid max-w-4xl gap-6 md:grid-cols-3">
            {[
              { icon: Salad, title: 'Choose a plan', text: 'Pick how many salads you want each week.' },
              { icon: CreditCard, title: 'Pay securely', text: 'UPI, cards or netbanking via Razorpay.' },
              { icon: CalendarCheck, title: 'Enjoy every week', text: 'Fresh salads delivered on your schedule.' },
            ].map((s, i) => (
              <li key={s.title} className="flex gap-4 md:flex-col md:items-center md:text-center">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink-100 text-ink-800"><s.icon className="h-5 w-5" strokeWidth={1.8} /></span>
                <div>
                  <p className="text-[15px] font-bold text-ink-900">{i + 1}. {s.title}</p>
                  <p className="mt-0.5 text-sm text-ink-500">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className="mx-auto mt-14 flex max-w-3xl flex-col items-start gap-4 rounded-2xl border border-ink-200 p-6 sm:flex-row sm:items-center">
          <div className="flex-1">
            <p className="text-[17px] font-bold text-ink-900">Not sure which plan is right for you?</p>
            <p className="text-sm text-ink-500">Chat with us and we’ll help you choose.</p>
          </div>
          <a href={`https://wa.me/${settings.whatsappNumber || '919265379915'}`} target="_blank" rel="noopener noreferrer" className="btn btn-md btn-secondary">
            <MessageCircle className="h-4 w-4" /> Chat on WhatsApp
          </a>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Membership;
