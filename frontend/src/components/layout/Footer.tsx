import React from 'react';
import { Link } from 'react-router-dom';
import { Instagram, Facebook, Youtube, Linkedin, Phone, Mail, MapPin, MessageCircle, Clock, Leaf, ShieldCheck, ArrowUpRight } from 'lucide-react';
import { useStoreSettings } from '@/hooks/useStoreSettings';
import Logo from '@/components/common/Logo';

const COLUMNS: { title: string; links: { label: string; to: string }[] }[] = [
  {
    title: 'Salad Karo',
    links: [
      { label: 'About us', to: '/about' },
      { label: 'Menu', to: '/menu' },
      { label: 'Subscription plans', to: '/membership' },
      { label: 'Favourites', to: '/likes' },
    ],
  },
  {
    title: 'For you',
    links: [
      { label: 'My orders', to: '/profile?tab=orders' },
      { label: 'Saved addresses', to: '/profile?tab=addresses' },
      { label: 'Help & support', to: '/profile?tab=help' },
      { label: 'Sign in', to: '/login' },
      { label: 'Partner & team login', to: '/staff/login' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Privacy policy', to: '/privacy-policy' },
      { label: 'Refund policy', to: '/refund-policy' },
      { label: 'Return policy', to: '/return-policy' },
      { label: 'Terms & disclaimer', to: '/disclaimer' },
    ],
  },
];

const to12h = (t: string) => {
  const [h, m] = (t || '00:00').split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

/** lucide has no "X" logo. */
const XLogo: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
    <path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.78L17.75 3Zm-1.08 16.2h1.7L7.4 4.73H5.58L16.67 19.2Z" />
  </svg>
);

const WhatsAppLogo: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
    <path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.93 9.93 0 1 0 12.04 2Zm0 18.1c-1.5 0-2.97-.4-4.25-1.17l-.3-.18-3.07.9.92-3-.2-.31a8.18 8.18 0 1 1 6.9 3.76Zm4.49-6.13c-.25-.12-1.46-.72-1.69-.8-.22-.08-.39-.12-.55.13-.16.24-.63.8-.77.96-.14.17-.29.19-.53.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.71-1.33.08-.16.04-.3-.02-.43-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47a.9.9 0 0 0-.65.3 2.73 2.73 0 0 0-.85 2.03c0 1.2.87 2.36 1 2.52.12.16 1.72 2.62 4.16 3.68 1.55.67 2.15.73 2.93.61.47-.07 1.46-.6 1.66-1.17.2-.58.2-1.07.15-1.17-.06-.1-.22-.17-.47-.29Z" />
  </svg>
);

/**
 * Site footer (dark, Swiggy / Zomato style). Every contact detail and social link comes from
 * Admin → Home page & banners → Footer, editable by the owner.
 *
 * The bottom padding equals the fixed cart bar / tab bar height (`--dock-h`, set by BottomDock)
 * and is cancelled by an equal negative margin, so the dark footer fills the space behind the
 * cart bar instead of leaving a white strip below it.
 */
const Footer: React.FC = () => {
  const { settings } = useStoreSettings();
  const year = new Date().getFullYear();
  const phone = (settings.supportPhone || '').replace(/[^\d+]/g, '');
  const wa = (settings.whatsappNumber || '').replace(/\D/g, '');
  const name = settings.storeName || 'Salad Karo';
  const links = settings.socialLinks || ({} as Record<string, string>);

  const socials = [
    { label: 'Instagram', href: links.instagram, icon: <Instagram className="h-[18px] w-[18px]" /> },
    { label: 'Facebook', href: links.facebook, icon: <Facebook className="h-[18px] w-[18px]" /> },
    { label: 'YouTube', href: links.youtube, icon: <Youtube className="h-[18px] w-[18px]" /> },
    { label: 'X', href: links.twitter, icon: <XLogo className="h-4 w-4" /> },
    { label: 'LinkedIn', href: links.linkedin, icon: <Linkedin className="h-[18px] w-[18px]" /> },
    { label: 'WhatsApp', href: wa ? `https://wa.me/${wa}` : '', icon: <WhatsAppLogo className="h-[18px] w-[18px]" /> },
  ].filter((x) => x.href);

  const payments = [
    ...(settings.onlinePaymentEnabled ? ['UPI', 'Cards', 'Netbanking'] : []),
    ...(settings.codEnabled ? ['Cash on delivery'] : []),
  ];

  return (
    <footer
      className="bg-ink-900 text-ink-300"
      style={{ paddingBottom: 'var(--dock-h, 0px)', marginBottom: 'calc(-1 * var(--dock-h, 0px))' }}
    >
      {/* Top: brand + quick contact */}
      <div className="container-page flex flex-col gap-6 border-b border-white/10 py-10 md:flex-row md:items-center md:justify-between">
        <div className="max-w-md">
          <Link to="/" aria-label={`${name} home`}><Logo tone="dark" /></Link>
          <p className="mt-4 text-sm leading-relaxed text-ink-400">
            {settings.storeDescription || 'Fresh, healthy salads prepared to order by partner home kitchens and delivered to your door.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {wa && (
            <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#25D366] px-4 text-sm font-bold text-white transition hover:brightness-95">
              <WhatsAppLogo className="h-5 w-5" /> Order on WhatsApp
            </a>
          )}
          <Link to="/menu" className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white transition hover:bg-brand-700">
            Order now <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* Link columns + contact */}
      <div className="container-page grid grid-cols-2 gap-x-6 gap-y-10 py-10 md:grid-cols-[1fr_1fr_1fr_1.4fr]">
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-white">{col.title}</h3>
            <ul className="mt-4 space-y-3">
              {col.links.map((l) => (
                <li key={l.to}><Link to={l.to} className="text-sm text-ink-400 transition-colors hover:text-white">{l.label}</Link></li>
              ))}
            </ul>
          </div>
        ))}

        <div className="col-span-2 md:col-span-1">
          <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-white">Contact us</h3>
          <ul className="mt-4 space-y-3 text-sm">
            {phone && (
              <li><a href={`tel:${phone}`} className="flex items-center gap-3 text-ink-400 hover:text-white"><Phone className="h-4 w-4 shrink-0 text-brand-400" /> {settings.supportPhone}</a></li>
            )}
            {settings.supportEmail && (
              <li><a href={`mailto:${settings.supportEmail}`} className="flex items-center gap-3 break-all text-ink-400 hover:text-white"><Mail className="h-4 w-4 shrink-0 text-brand-400" /> {settings.supportEmail}</a></li>
            )}
            {wa && (
              <li><a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 text-ink-400 hover:text-white"><MessageCircle className="h-4 w-4 shrink-0 text-brand-400" /> Chat on WhatsApp</a></li>
            )}
            <li className="flex items-center gap-3 text-ink-400">
              <Clock className="h-4 w-4 shrink-0 text-brand-400" />
              <span>{to12h(settings.openingTime)} – {to12h(settings.closingTime)}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${settings.isStoreOpen ? 'bg-brand-600/20 text-brand-300' : 'bg-red-500/15 text-red-300'}`}>{settings.isStoreOpen ? 'Open now' : 'Closed'}</span>
            </li>
            {settings.storeAddress && (
              <li className="flex items-start gap-3 text-ink-400"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-400" /> {settings.storeAddress}</li>
            )}
          </ul>

          {socials.length > 0 && (
            <>
              <h3 className="mt-8 text-xs font-bold uppercase tracking-[0.12em] text-white">Follow us</h3>
              <div className="mt-3 flex flex-wrap gap-2.5">
                {socials.map((x) => (
                  <a
                    key={x.label}
                    href={x.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={x.label}
                    title={x.label}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] text-ink-300 ring-1 ring-white/10 transition hover:bg-white hover:text-ink-900"
                  >
                    {x.icon}
                  </a>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Trust + payments */}
      <div className="container-page flex flex-col gap-4 border-t border-white/10 py-6 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-ink-400">
          <span className="flex items-center gap-2"><Leaf className="h-4 w-4 text-brand-400" /> 100% vegetarian</span>
          <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand-400" /> Secure payments{settings.onlinePaymentEnabled ? ' by Razorpay' : ''}</span>
        </div>
        {payments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {payments.map((p) => <span key={p} className="rounded-md border border-white/15 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-300">{p}</span>)}
          </div>
        )}
      </div>

      <div className="bg-black/30">
        <p className="container-page py-4 text-xs text-ink-500">
          © {year} {name}. All rights reserved. Prices include applicable taxes at checkout.
        </p>
      </div>
    </footer>
  );
};

export default Footer;
