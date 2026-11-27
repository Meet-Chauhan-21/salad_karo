import React from 'react';
import { Link } from 'react-router-dom';
import { Leaf, ChefHat, Bike, ShieldCheck, HeartHandshake, Clock, Phone, Mail, MapPin, MessageCircle, ArrowRight, Salad, Home as HomeIcon } from 'lucide-react';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import { useStoreSettings } from '@/hooks/useStoreSettings';

/**
 * About Salad Karo. Every fact here is true for the platform (no made-up numbers or people);
 * contact details come from Admin → Home page & banners → Footer & contact.
 */
const About: React.FC = () => {
  const { settings } = useStoreSettings();
  const name = settings.storeName || 'Salad Karo';
  const phone = (settings.supportPhone || '').replace(/[^\d+]/g, '');
  const wa = (settings.whatsappNumber || '').replace(/\D/g, '');

  const values = [
    { icon: Leaf, title: 'Made after you order', text: 'Nothing sits in a fridge waiting for you. Your bowl is chopped and tossed when your order arrives.' },
    { icon: ShieldCheck, title: '100% vegetarian', text: 'Every salad on the menu is vegetarian, prepared in clean, hygienic kitchens.' },
    { icon: HomeIcon, title: 'Home kitchens near you', text: 'Orders go to the nearest partner home kitchen, so food travels less and arrives fresher.' },
    { icon: Bike, title: 'Fast delivery', text: `Most orders reach you in about ${settings.estimatedDeliveryMins} minutes, with live tracking.` },
  ];

  const steps = [
    { icon: Salad, title: 'You pick your bowl', text: 'Choose from the menu, pay online or cash on delivery.' },
    { icon: ChefHat, title: 'A home kitchen prepares it', text: 'The nearest open partner kitchen accepts and makes it fresh.' },
    { icon: Bike, title: 'It reaches your door', text: 'Follow every step on your order page until it’s delivered.' },
  ];

  const contacts = [
    phone && { icon: Phone, label: 'Call us', value: settings.supportPhone, href: `tel:${phone}` },
    settings.supportEmail && { icon: Mail, label: 'Email us', value: settings.supportEmail, href: `mailto:${settings.supportEmail}` },
    wa && { icon: MessageCircle, label: 'WhatsApp', value: 'Chat with us', href: `https://wa.me/${wa}` },
    settings.storeAddress && { icon: MapPin, label: 'Address', value: settings.storeAddress, href: '' },
  ].filter(Boolean) as { icon: React.ElementType; label: string; value: string; href: string }[];

  return (
    <div className="min-h-screen bg-white">
      <Header />

      <main>
        {/* Hero */}
        <section className="bg-brand-900 text-white">
          <div className="container-page py-12 md:py-20">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-brand-200"><Leaf className="h-3.5 w-3.5" /> About {name}</p>
            <h1 className="mt-4 max-w-3xl text-[32px] font-extrabold leading-[1.1] tracking-tight md:text-5xl">
              Healthy food, cooked fresh by home kitchens near you
            </h1>
            <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-white/80 md:text-lg">
              {settings.storeDescription || `${name} connects you with partner home kitchens that prepare fresh, vegetarian salads the moment you order — and deliver them to your door.`}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/menu" className="btn btn-lg bg-white text-brand-800 hover:bg-brand-50">Browse the menu <ArrowRight className="h-5 w-5" /></Link>
              <Link to="/membership" className="btn btn-lg border border-white/40 text-white hover:bg-white/10">See plans</Link>
            </div>
          </div>
        </section>

        {/* Values */}
        <section className="container-page py-12 md:py-16">
          <h2 className="section-title">What we stand for</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {values.map((v) => (
              <div key={v.title} className="rounded-2xl border border-ink-200 p-5">
                <v.icon className="h-6 w-6 text-brand-600" strokeWidth={1.8} />
                <p className="mt-3 text-[15px] font-bold text-ink-900">{v.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-500">{v.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="bg-ink-50">
          <div className="container-page py-12 md:py-16">
            <h2 className="section-title">How it works</h2>
            <ol className="mt-6 grid gap-4 md:grid-cols-3">
              {steps.map((s, i) => (
                <li key={s.title} className="flex gap-4 rounded-2xl bg-white p-5 shadow-sm">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-extrabold text-white">{i + 1}</span>
                  <div>
                    <p className="flex items-center gap-2 text-[15px] font-bold text-ink-900"><s.icon className="h-4 w-4 text-brand-600" /> {s.title}</p>
                    <p className="mt-1 text-sm text-ink-500">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Partner kitchens */}
        <section className="container-page py-12 md:py-16">
          <div className="flex flex-col gap-5 rounded-2xl border border-ink-200 p-6 md:flex-row md:items-center md:p-8">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><HeartHandshake className="h-7 w-7" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-lg font-extrabold text-ink-900">Cook from home with {name}</p>
              <p className="mt-1 text-sm text-ink-600">Families with a clean home kitchen can partner with us, receive nearby orders on their phone and earn on every delivered bowl.</p>
            </div>
            {wa && <a href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hi ${name}, I'd like to become a partner kitchen.`)}`} target="_blank" rel="noopener noreferrer" className="btn btn-md btn-dark shrink-0">Talk to us</a>}
          </div>
        </section>

        {/* Contact */}
        {contacts.length > 0 && (
          <section className="bg-ink-50">
            <div className="container-page py-12 md:py-16">
              <h2 className="section-title">Get in touch</h2>
              <p className="section-sub flex items-center gap-1.5"><Clock className="h-4 w-4" /> We’re open {settings.openingTime} – {settings.closingTime}</p>
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {contacts.map((c) => {
                  const body = (
                    <>
                      <c.icon className="h-5 w-5 text-brand-600" />
                      <p className="mt-3 text-xs font-bold uppercase tracking-wider text-ink-500">{c.label}</p>
                      <p className="mt-1 break-words text-[15px] font-semibold text-ink-900">{c.value}</p>
                    </>
                  );
                  return c.href ? (
                    <a key={c.label} href={c.href} target={c.href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="rounded-2xl bg-white p-5 shadow-sm transition-shadow hover:shadow-card">{body}</a>
                  ) : (
                    <div key={c.label} className="rounded-2xl bg-white p-5 shadow-sm">{body}</div>
                  );
                })}
              </div>
            </div>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
};

export default About;
