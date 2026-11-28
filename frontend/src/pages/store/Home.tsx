import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, ChevronRight, Leaf, Bike, ShieldCheck, Clock, Store, Crown } from 'lucide-react';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import SaladCard, { SaladCardSkeleton } from '@/components/store/SaladCard';
import { Rail, SectionHeading } from '@/components/store/bits';
import { HeroCarousel, StripBanner, OfferBannerCard, CouponTicket, PromoPopup } from '@/components/store/Banners';
import { useSalads, popularity, Product } from '@/hooks/useSalads';
import { useStoreSettings } from '@/hooks/useStoreSettings';
import { useBanners, useCoupons } from '@/hooks/useStorefront';
import { API_ENDPOINTS, apiJson } from '@/lib/api';
import { imgUrl, onImgError } from '@/lib/image';

type Sort = 'relevance' | 'rating' | 'price-asc' | 'price-desc';

const SORTS: { key: Sort; label: string }[] = [
  { key: 'relevance', label: 'Relevance' },
  { key: 'rating', label: 'Rating' },
  { key: 'price-asc', label: 'Price: low to high' },
  { key: 'price-desc', label: 'Price: high to low' },
];

interface PublicPlan { isActive: boolean; price: number; originalPrice: number }

/**
 * Home page (Swiggy / Zomato / Zepto layout). Everything on it is managed from
 * Admin → Home page: hero slider, offer cards, GIF strips, announcement, section switches.
 */
const Home: React.FC = () => {
  const navigate = useNavigate();
  const { products, loading, error, refetch } = useSalads();
  const { settings } = useStoreSettings();
  const { hero, offers: offerBanners, strips, popups } = useBanners();
  const { coupons } = useCoupons();
  const [sort, setSort] = useState<Sort>('relevance');
  const show = settings.homeSections;

  const { data: plans = [] } = useQuery({
    queryKey: ['plans-public'],
    queryFn: async () => (await apiJson<PublicPlan[]>(API_ENDPOINTS.GET_ALL_PLANS)).filter((p) => p.isActive),
    staleTime: 5 * 60 * 1000,
  });
  const bestSaving = plans.reduce((m, p) => Math.max(m, p.originalPrice > p.price ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100) : 0), 0);

  const categories = useMemo(() => {
    const photo = new Map(settings.categoryImages.map((c) => [c.name.toLowerCase(), c.image]));
    const map = new Map<string, Product>();
    products.forEach((p) => { const c = p.category || 'Classic'; if (!map.has(c)) map.set(c, p); });
    return Array.from(map.entries()).map(([name, p]) => ({ name, image: photo.get(name.toLowerCase()) || p.image }));
  }, [products, settings.categoryImages]);

  const bestsellers = useMemo(() => [...products].sort((a, b) => popularity(b) - popularity(a)).slice(0, 8), [products]);

  const sorted = useMemo(() => {
    const list = [...products];
    if (sort === 'rating') list.sort((a, b) => (b.reviews ? b.rating : 0) - (a.reviews ? a.rating : 0));
    else if (sort === 'price-asc') list.sort((a, b) => a.price - b.price);
    else if (sort === 'price-desc') list.sort((a, b) => b.price - a.price);
    else list.sort((a, b) => popularity(b) - popularity(a));
    return list;
  }, [products, sort]);

  // Brand hero photos: the admin's hero image, otherwise three real menu photos
  const heroPhotos = settings.heroImage ? [settings.heroImage] : products.slice(0, 3).map((p) => p.image);
  const heroTitle = settings.heroTitle || `Fresh salads, delivered in ${settings.estimatedDeliveryMins} minutes`;
  const heroSubtitle = settings.heroSubtitle || '100% vegetarian. Prepared after you order.';
  const [strip1, ...moreStrips] = strips;
  const hasOffers = show.offers && (coupons.length > 0 || offerBanners.length > 0);

  const closedNote = !settings.isStoreOpen && (
    <p className="mt-4 inline-flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
      <Store className="h-4 w-4 shrink-0" /> {settings.closedMessage || 'We are closed right now.'}
    </p>
  );

  const searchButton = (className = '') => (
    <button
      onClick={() => navigate('/menu?focus=search')}
      className={`flex h-12 w-full items-center gap-3 rounded-xl px-4 text-left text-[15px] text-ink-500 ${className}`}
    >
      <Search className="h-5 w-5 text-ink-500" />
      Search for a salad, ingredient…
    </button>
  );

  return (
    <div className="min-h-screen bg-white">
      <Header />

      <main>
        {/* Hero: admin slider, or the brand hero when no slides are live */}
        {hero.length > 0 ? (
          <section className="container-page pt-4 md:pt-6">
            {searchButton('mb-4 bg-ink-100 md:hidden')}
            <HeroCarousel banners={hero} />
            {closedNote}
          </section>
        ) : (
          <section className="bg-brand-900">
            <div className="container-page grid items-center gap-8 py-8 md:grid-cols-[1.2fr_1fr] md:py-14">
              <div>
                <h1 className="text-[28px] font-extrabold leading-[1.15] tracking-tight text-white md:text-5xl">{heroTitle}</h1>
                <p className="mt-3 text-[15px] text-white/75 md:text-lg">{heroSubtitle}</p>
                {searchButton('mt-6 h-14 max-w-xl bg-white text-ink-400')}
                {!settings.isStoreOpen && (
                  <p className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm font-medium text-white">
                    <Store className="h-4 w-4" /> {settings.closedMessage || 'We are closed right now.'}
                  </p>
                )}
              </div>
              {heroPhotos.length > 0 && (
                <div className="relative hidden h-[340px] md:block">
                  {heroPhotos.length === 1 ? (
                    <img src={imgUrl(heroPhotos[0], 800)} alt="" onError={onImgError} className="absolute right-0 top-1/2 aspect-square w-[340px] -translate-y-1/2 rounded-full border-[10px] border-white/10 object-cover" />
                  ) : (
                    heroPhotos.map((src, i) => (
                      <img
                        key={src + i}
                        src={imgUrl(src, 500)}
                        alt=""
                        onError={onImgError}
                        className={`absolute aspect-square rounded-full border-[6px] border-brand-900 object-cover ${[
                          'right-[120px] top-0 w-[240px]',
                          'right-0 top-[120px] w-[200px]',
                          'right-[250px] top-[170px] w-[160px]',
                        ][i]}`}
                      />
                    ))
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Offers for you: coupons + offer cards */}
        {hasOffers && (
          <section className="container-page pt-8 md:pt-12">
            <SectionHeading title="Offers for you" subtitle="Tap a coupon — it’s applied automatically at checkout" />
            <Rail>
              {coupons.map((c) => <CouponTicket key={c.code} coupon={c} />)}
              {offerBanners.map((b) => <OfferBannerCard key={b._id} banner={b} />)}
            </Rail>
          </section>
        )}

        {/* Categories */}
        {show.categories && categories.length > 1 && (
          <section className="container-page pt-8 md:pt-12">
            <SectionHeading title="What's on your mind?" />
            <Rail className="gap-5 md:gap-8">
              {categories.map((c) => (
                <Link key={c.name} to={`/menu?category=${encodeURIComponent(c.name)}`} className="flex w-[84px] shrink-0 snap-start flex-col items-center gap-2 md:w-[120px]">
                  <img src={imgUrl(c.image, 260)} alt="" loading="lazy" onError={onImgError} className="aspect-square w-full rounded-full bg-ink-100 object-cover" />
                  <span className="text-center text-sm font-semibold text-ink-700">{c.name}</span>
                </Link>
              ))}
            </Rail>
          </section>
        )}

        {/* First full-width banner / GIF */}
        {strip1 && <section className="container-page pt-8 md:pt-12"><StripBanner banner={strip1} /></section>}

        {/* Bestsellers */}
        {show.bestsellers && (loading || bestsellers.length > 0) && (
          <section className="container-page pt-8 md:pt-12">
            <SectionHeading
              title="Bestsellers"
              subtitle="Most loved by our customers"
              action={<Link to="/menu" className="flex items-center gap-0.5 text-sm font-bold text-brand-600">See all <ChevronRight className="h-4 w-4" /></Link>}
            />
            <Rail>
              {loading
                ? [0, 1, 2, 3].map((i) => <div key={i} className="w-[220px] shrink-0 sm:w-[250px]"><SaladCardSkeleton variant="grid" /></div>)
                : bestsellers.map((p) => <SaladCard key={p.id} product={p} variant="rail" storeOpen={settings.isStoreOpen} />)}
            </Rail>
          </section>
        )}

        {/* Plans banner */}
        {show.plans && plans.length > 0 && (
          <section className="container-page pt-8 md:pt-12">
            <Link to="/membership" className="flex items-center gap-4 overflow-hidden rounded-2xl border border-ink-200 bg-[#FFF8EC] p-5 transition-shadow hover:shadow-card md:p-7">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#F7E3B5] text-[#8A5A00] md:h-14 md:w-14">
                <Crown className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-extrabold text-ink-900 md:text-xl">Salad Karo Plans</p>
                <p className="text-sm text-ink-600">Fresh salads every week{bestSaving ? ` · save up to ${bestSaving}%` : ''}</p>
              </div>
              <span className="btn btn-sm btn-dark hidden sm:inline-flex">View plans</span>
              <ChevronRight className="h-5 w-5 shrink-0 text-ink-500 sm:hidden" />
            </Link>
          </section>
        )}

        {/* More banners / GIFs */}
        {moreStrips.map((b) => <section key={b._id} className="container-page pt-8 md:pt-12"><StripBanner banner={b} /></section>)}

        {/* All salads */}
        {show.allSalads && (
          <section className="container-page pb-12 pt-10 md:pb-16 md:pt-14">
            <SectionHeading title={`All salads${products.length ? ` (${products.length})` : ''}`} />
            <div className="no-scrollbar -mx-4 mb-2 flex items-center gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
              {SORTS.map((s) => (
                <button key={s.key} onClick={() => setSort(s.key)} className={`chip ${sort === s.key ? 'chip-active' : ''}`}>{s.label}</button>
              ))}
            </div>

            {error ? (
              <div className="surface mt-6 p-8 text-center">
                <p className="font-bold text-ink-900">Couldn’t load the menu</p>
                <p className="mt-1 text-sm text-ink-500">Please check your connection and try again.</p>
                <button onClick={() => refetch()} className="btn btn-md btn-primary mt-4">Retry</button>
              </div>
            ) : (
              <>
                {/* Phones: Swiggy-style list */}
                <div className="md:hidden">
                  {loading ? [0, 1, 2].map((i) => <SaladCardSkeleton key={i} />) : sorted.map((p) => <SaladCard key={p.id} product={p} variant="list" storeOpen={settings.isStoreOpen} />)}
                </div>
                {/* Tablet & desktop: grid */}
                <div className="hidden gap-x-6 gap-y-10 pt-4 md:grid md:grid-cols-3 lg:grid-cols-4">
                  {loading ? [0, 1, 2, 3].map((i) => <SaladCardSkeleton key={i} variant="grid" />) : sorted.map((p) => <SaladCard key={p.id} product={p} variant="grid" storeOpen={settings.isStoreOpen} />)}
                </div>
              </>
            )}
          </section>
        )}

        {/* Why us */}
        {show.whyUs && (
          <section className={`border-t border-ink-200 bg-ink-50 ${show.allSalads ? '' : 'mt-12'}`}>
            <div className="container-page grid grid-cols-2 gap-6 py-10 md:grid-cols-4">
              {[
                { icon: Leaf, title: 'Freshly prepared', text: 'Made when you order' },
                { icon: ShieldCheck, title: '100% vegetarian', text: 'Clean, hygienic kitchens' },
                { icon: Clock, title: 'Live tracking', text: 'Follow your order in real time' },
                { icon: Bike, title: 'Fast delivery', text: `In about ${settings.estimatedDeliveryMins} minutes` },
              ].map((f) => (
                <div key={f.title} className="flex items-start gap-3">
                  <f.icon className="mt-0.5 h-6 w-6 shrink-0 text-brand-600" strokeWidth={1.8} />
                  <div>
                    <p className="text-[15px] font-bold text-ink-900">{f.title}</p>
                    <p className="text-sm text-ink-500">{f.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
        {!show.whyUs && !show.allSalads && <div className="pb-12" />}
      </main>

      <Footer />
      <PromoPopup banners={popups} />
    </div>
  );
};

export default Home;
