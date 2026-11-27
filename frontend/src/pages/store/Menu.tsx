import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, X, Clock, Bike, Star, BookOpen, ChevronDown, Store, Leaf, LayoutGrid } from 'lucide-react';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import SaladCard, { SaladCardSkeleton } from '@/components/store/SaladCard';
import { useSalads, popularity, Product } from '@/hooks/useSalads';
import { useStoreSettings } from '@/hooks/useStoreSettings';

type Filter = 'bestseller' | 'rated' | 'under200';
type Sort = 'relevance' | 'price-asc' | 'price-desc';
interface Section { title: string; items: Product[]; image?: string }

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const HEADER_OFFSET = 88; // sticky header height + breathing room (desktop)

/**
 * Menu page.
 *  Phones:  Swiggy-style list with collapsible sections and a floating "Menu" jump button.
 *  Desktop: Zepto-style layout — sticky category rail on the left, product grid on the right.
 */
const Menu: React.FC = () => {
  const { products, loading, error, refetch } = useSalads();
  const { settings } = useStoreSettings();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') || '');
  const [filters, setFilters] = useState<Set<Filter>>(new Set());
  const [sort, setSort] = useState<Sort>('relevance');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (params.get('focus') === 'search') searchRef.current?.focus();
  }, [params]);

  const toggleFilter = (f: Filter) => setFilters((prev) => {
    const next = new Set(prev);
    if (next.has(f)) next.delete(f); else next.add(f);
    return next;
  });

  const clearAll = () => { setQuery(''); setFilters(new Set()); setSort('relevance'); setParams({}, { replace: true }); };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((p) => {
      if (q && ![p.name, p.description, p.category, ...(p.ingredients || [])].some((v) => (v || '').toLowerCase().includes(q))) return false;
      if (filters.has('bestseller') && !/best/i.test(p.badge || '')) return false;
      if (filters.has('rated') && !(p.reviews && p.rating >= 4)) return false;
      if (filters.has('under200') && p.price >= 200) return false;
      return true;
    });
    if (sort === 'price-asc') list.sort((a, b) => a.price - b.price);
    else if (sort === 'price-desc') list.sort((a, b) => b.price - a.price);
    else list.sort((a, b) => popularity(b) - popularity(a));
    return list;
  }, [products, query, filters, sort]);

  // "Recommended" + one section per category
  const sections = useMemo<Section[]>(() => {
    const out: Section[] = [];
    const recommended = visible.filter((p) => /best/i.test(p.badge || '') || (p.reviews && p.rating >= 4.3));
    if (recommended.length && !query && filters.size === 0) out.push({ title: 'Recommended', items: recommended, image: recommended[0]?.image });
    const byCat = new Map<string, Product[]>();
    visible.forEach((p) => {
      const c = p.category || 'Classic';
      byCat.set(c, [...(byCat.get(c) || []), p]);
    });
    byCat.forEach((items, title) => out.push({ title, items, image: items[0]?.image }));
    return out;
  }, [visible, query, filters]);

  // Jump to ?category= on load
  useEffect(() => {
    const cat = params.get('category');
    if (!cat || loading) return;
    const mobile = window.matchMedia('(max-width: 767px)').matches;
    const el = document.getElementById(`${mobile ? 'm-' : ''}cat-${slug(cat)}`);
    if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
  }, [params, loading]);

  // Scroll-spy for the desktop category rail
  useEffect(() => {
    if (!sections.length) return;
    const els = sections.map((s) => document.getElementById(`cat-${slug(s.title)}`)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActiveSection(top.target.getAttribute('data-title') || '');
      },
      { rootMargin: `-${HEADER_OFFSET + 140}px 0px -55% 0px` }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sections]);

  const rated = products.filter((p) => p.reviews);
  const totalRatings = rated.reduce((s, p) => s + p.reviews, 0);
  const avgRating = totalRatings ? rated.reduce((s, p) => s + p.rating * p.reviews, 0) / totalRatings : 0;

  const jumpTo = (title: string) => {
    setMenuOpen(false);
    setCollapsed((prev) => { const n = new Set(prev); n.delete(title); return n; });
    setActiveSection(title);
    setTimeout(() => document.getElementById(`cat-${slug(title)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const filterChips = (
    <>
      <button onClick={() => toggleFilter('bestseller')} className={`chip ${filters.has('bestseller') ? 'chip-active' : ''}`}>Bestseller</button>
      <button onClick={() => toggleFilter('rated')} className={`chip ${filters.has('rated') ? 'chip-active' : ''}`}>Rated 4.0+</button>
      <button onClick={() => toggleFilter('under200')} className={`chip ${filters.has('under200') ? 'chip-active' : ''}`}>Under ₹200</button>
      <button onClick={() => setSort(sort === 'price-asc' ? 'relevance' : 'price-asc')} className={`chip ${sort === 'price-asc' ? 'chip-active' : ''}`}>Price: low to high</button>
      <button onClick={() => setSort(sort === 'price-desc' ? 'relevance' : 'price-desc')} className={`chip ${sort === 'price-desc' ? 'chip-active' : ''}`}>Price: high to low</button>
      {(filters.size > 0 || sort !== 'relevance' || query) && (
        <button onClick={clearAll} className="flex h-9 shrink-0 items-center gap-1 px-2 text-sm font-semibold text-brand-600 hover:text-brand-700"><X className="h-4 w-4" /> Clear</button>
      )}
    </>
  );

  const searchBox = (
    <label className="flex h-12 items-center gap-3 rounded-xl bg-ink-100 px-4 focus-within:bg-white focus-within:ring-1 focus-within:ring-ink-300">
      <Search className="h-5 w-5 shrink-0 text-ink-500" />
      <input
        ref={searchRef}
        value={query}
        onChange={(e) => { setQuery(e.target.value); setParams(e.target.value ? { q: e.target.value } : {}, { replace: true }); }}
        placeholder="Search for salads, ingredients…"
        className="h-full w-full bg-transparent text-[15px] text-ink-900 outline-none placeholder:text-ink-500"
        aria-label="Search menu"
      />
      {query && <button onClick={() => { setQuery(''); setParams({}, { replace: true }); }} aria-label="Clear search"><X className="h-5 w-5 text-ink-500" /></button>}
    </label>
  );

  const emptyOrError = error ? (
    <div className="py-16 text-center">
      <p className="text-lg font-bold text-ink-900">Couldn’t load the menu</p>
      <p className="mt-1 text-sm text-ink-500">Please check your connection and try again.</p>
      <button onClick={() => refetch()} className="btn btn-md btn-primary mt-5">Retry</button>
    </div>
  ) : !loading && sections.length === 0 ? (
    <div className="py-16 text-center">
      <p className="text-lg font-bold text-ink-900">No salads match “{query || 'these filters'}”</p>
      <p className="mt-1 text-sm text-ink-500">Try a different search or clear the filters.</p>
      <button onClick={clearAll} className="btn btn-md btn-secondary mt-5">Clear all</button>
    </div>
  ) : null;

  return (
    <div className="min-h-screen bg-white">
      <Header />

      <main className="container-page pb-16 pt-4 md:pt-6">
        <nav className="mb-3 text-xs text-ink-400" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-ink-700">Home</Link> <span className="mx-1">/</span> <span className="text-ink-600">Menu</span>
        </nav>

        {/* Store header */}
        <section className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:border-b md:border-ink-200 md:pb-5">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink-900 md:text-[32px]">{settings.storeName || 'Salad Karo'}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-bold text-ink-800">
              {totalRatings > 0 && (
                <>
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rating"><Star className="h-3 w-3 fill-white" strokeWidth={0} /></span>
                  <span>{avgRating.toFixed(1)} <span className="font-medium text-ink-500">({totalRatings.toLocaleString('en-IN')} ratings)</span></span>
                  <span className="text-ink-300">•</span>
                </>
              )}
              <span className="flex items-center gap-1"><Leaf className="h-4 w-4 text-brand-600" /> 100% Veg</span>
              <span className="text-ink-300">•</span>
              <span>{products.length} salads</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-ink-200 py-3 text-sm md:border-0 md:py-0">
            <span className="flex items-center gap-2 font-semibold text-ink-800"><Clock className="h-4 w-4 text-ink-500" /> {settings.estimatedDeliveryMins}–{settings.estimatedDeliveryMins + 10} mins</span>
            <span className="flex items-center gap-2 text-ink-600"><Bike className="h-4 w-4 text-ink-500" /> Free delivery above ₹{settings.freeDeliveryThreshold}</span>
          </div>
        </section>
        {!settings.isStoreOpen && (
          <p className="mt-4 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700"><Store className="h-4 w-4" /> {settings.closedMessage || 'Closed right now'}</p>
        )}

        <div className="lg:mt-6 lg:grid lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-10">
          {/* Desktop category rail */}
          <aside className="hidden lg:block">
            <nav className="sticky top-[88px] max-h-[calc(100vh-104px)] overflow-y-auto pb-6" aria-label="Menu categories">
              <p className="mb-2 px-3 text-xs font-bold uppercase tracking-wider text-ink-400">Categories</p>
              <ul className="space-y-0.5">
                {loading
                  ? [0, 1, 2, 3, 4].map((i) => <li key={i} className="mx-3 my-2 h-10 animate-pulse rounded-lg bg-ink-100" />)
                  : sections.map((s) => {
                    const active = (activeSection || sections[0]?.title) === s.title;
                    return (
                      <li key={s.title}>
                        <button
                          onClick={() => jumpTo(s.title)}
                          className={`relative flex w-full items-center gap-3 rounded-lg py-2 pl-3 pr-3 text-left text-[15px] transition-colors ${active ? 'bg-brand-50 font-bold text-ink-900' : 'font-medium text-ink-600 hover:bg-ink-50 hover:text-ink-900'}`}
                          aria-current={active ? 'true' : undefined}
                        >
                          {active && <span className="absolute inset-y-1.5 left-0 w-1 rounded-r-full bg-brand-600" />}
                          {s.image
                            ? <img src={s.image} alt="" className="h-9 w-9 shrink-0 rounded-full bg-ink-100 object-cover" />
                            : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-100"><LayoutGrid className="h-4 w-4 text-ink-500" /></span>}
                          <span className="min-w-0 flex-1 truncate">{s.title}</span>
                          <span className={`text-xs ${active ? 'text-brand-700' : 'text-ink-400'}`}>{s.items.length}</span>
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </nav>
          </aside>

          <div className="min-w-0">
            {/* Search + filters (sticky) */}
            <div className="sticky top-[60px] z-20 -mx-4 border-b border-ink-100 bg-white px-4 pb-3 pt-4 md:top-[72px] md:-mx-6 md:px-6 lg:mx-0 lg:px-0">
              {searchBox}
              {/* Phones: one scrollable row · Desktop: chips wrap, so nothing is ever cut off */}
              <div className="no-scrollbar -mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
                {filterChips}
              </div>
            </div>

            {emptyOrError}

            {/* Phones: list view */}
            {!error && (
              <div className="md:hidden">
                {loading ? (
                  <div className="mt-2">{[0, 1, 2, 3].map((i) => <SaladCardSkeleton key={i} />)}</div>
                ) : sections.map((sec, i) => {
                  const isCollapsed = collapsed.has(sec.title);
                  return (
                    <section key={sec.title} id={`m-cat-${slug(sec.title)}`} className="scroll-mt-[200px]">
                      {i > 0 && <div className="-mx-4 h-4 bg-ink-100" />}
                      <button
                        onClick={() => setCollapsed((prev) => { const n = new Set(prev); if (n.has(sec.title)) n.delete(sec.title); else n.add(sec.title); return n; })}
                        className="flex w-full items-center justify-between py-5 text-left"
                        aria-expanded={!isCollapsed}
                      >
                        <h2 className="text-lg font-extrabold text-ink-900">{sec.title} ({sec.items.length})</h2>
                        <ChevronDown className={`h-5 w-5 text-ink-700 transition-transform ${isCollapsed ? '' : 'rotate-180'}`} />
                      </button>
                      {!isCollapsed && (
                        <div className="-mt-2">
                          {sec.items.map((p) => <SaladCard key={`${sec.title}-${p.id}`} product={p} variant="list" storeOpen={settings.isStoreOpen} />)}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}

            {/* Tablet & desktop: grid per category */}
            {!error && (
              <div className="hidden md:block">
                {loading ? (
                  <div className="grid grid-cols-3 gap-x-5 gap-y-8 pt-4 xl:grid-cols-4">
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <SaladCardSkeleton key={i} variant="grid" />)}
                  </div>
                ) : sections.map((sec) => (
                  <section key={sec.title} id={`cat-${slug(sec.title)}`} data-title={sec.title} className="scroll-mt-[215px] pb-10 pt-4">
                    <div className="mb-4 flex items-baseline justify-between gap-4">
                      <h2 className="text-xl font-extrabold tracking-tight text-ink-900">{sec.title}</h2>
                      <span className="text-sm text-ink-500">{sec.items.length} item{sec.items.length !== 1 ? 's' : ''}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-x-5 gap-y-8 xl:grid-cols-4">
                      {sec.items.map((p) => <SaladCard key={`${sec.title}-${p.id}`} product={p} variant="grid" storeOpen={settings.isStoreOpen} />)}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Phones / tablets: floating category menu */}
      {sections.length > 1 && (
        <div className="lg:hidden">
          <button
            onClick={() => setMenuOpen(true)}
            className="fixed right-4 z-30 flex h-12 items-center gap-2 rounded-full bg-ink-900 px-5 text-sm font-bold uppercase tracking-wide text-white shadow-raise md:right-8"
            style={{ bottom: 'calc(var(--dock-h, 0px) + 16px)' }}
          >
            <BookOpen className="h-4 w-4" /> Menu
          </button>
          {menuOpen && (
            <div className="fixed inset-0 z-50" onClick={() => setMenuOpen(false)}>
              <div className="absolute inset-0 bg-black/40" />
              <div
                className="absolute right-4 w-[280px] overflow-hidden rounded-2xl bg-ink-900 py-3 text-white shadow-raise md:right-8"
                style={{ bottom: 'calc(var(--dock-h, 0px) + 76px)' }}
                onClick={(e) => e.stopPropagation()}
              >
                {sections.map((s) => (
                  <button
                    key={s.title}
                    onClick={() => {
                      setMenuOpen(false);
                      setCollapsed((prev) => { const n = new Set(prev); n.delete(s.title); return n; });
                      const mobile = window.matchMedia('(max-width: 767px)').matches;
                      setTimeout(() => document.getElementById(`${mobile ? 'm-' : ''}cat-${slug(s.title)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
                    }}
                    className="flex w-full items-center justify-between px-5 py-2.5 text-left text-[15px] hover:bg-white/10"
                  >
                    <span className="font-semibold">{s.title}</span>
                    <span className="text-white/70">{s.items.length}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <Footer />
    </div>
  );
};

export default Menu;
