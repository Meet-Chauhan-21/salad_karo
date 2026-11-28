import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Heart, Share2, Clock, Flame, Scale, Bike, ChevronRight, MapPin, ShoppingBag } from 'lucide-react';
import { toast } from 'sonner';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import SaladCard from '@/components/store/SaladCard';
import SaladReviews from '@/components/store/SaladReviews';
import { BestsellerTag, Price, RatingPill, Rail, SectionHeading } from '@/components/store/bits';
import { QtyStepper, VegMark } from '@/components/store/QtyStepper';
import { useCart, MAX_QTY_PER_ITEM } from '@/contexts/CartContext';
import { useLikes } from '@/contexts/LikesContext';
import { useAuth } from '@/contexts/AuthContext';
import { useDeliveryLocation } from '@/contexts/LocationContext';
import { useSalads, popularity, Product, toProduct } from '@/hooks/useSalads';
import { useStoreSettings } from '@/hooks/useStoreSettings';
import { API_ENDPOINTS, apiJson } from '@/lib/api';
import { imgUrl, onImgError } from '@/lib/image';



const SaladDetail: React.FC = () => {
  const { id = '' } = useParams();
  const routerLocation = useLocation();
  const navigate = useNavigate();
  const { products, loading } = useSalads();
  const { settings } = useStoreSettings();
  const { addToCart, updateQuantity, getItemQuantity, cart } = useCart();
  const { isLiked, toggleLike } = useLikes();
  const { isLoggedIn } = useAuth();
  const { location: deliveryLocation, openPicker } = useDeliveryLocation();

  const [product, setProduct] = useState<Product | null>((routerLocation.state as any)?.product || null);
  const [notFound, setNotFound] = useState(false);
  const [qty, setQty] = useState(1);
  const [slide, setSlide] = useState(0);
  const galleryRef = useRef<HTMLDivElement>(null);

  // Prefer fresh data from the menu list; fall back to the single-salad API for shared links.
  useEffect(() => {
    setNotFound(false);
    const fromList = products.find((p) => p.id === id);
    if (fromList) { setProduct(fromList); return; }
    if (loading) return;
    apiJson(API_ENDPOINTS.GET_SALAD(id))
      .then(({ salad }) => setProduct(toProduct(salad)))
      .catch(() => setNotFound(true));
  }, [id, products, loading]);

  useEffect(() => { window.scrollTo(0, 0); setSlide(0); setQty(1); }, [id]);

  const inCart = product ? getItemQuantity(product.id) : 0;
  const images = product ? (product.images?.length ? product.images : [product.image]) : [];
  const cartCount = cart.items.reduce((t, i) => t + i.quantity, 0);

  const related = useMemo(() => {
    if (!product) return [];
    const others = products.filter((p) => p.id !== product.id);
    const same = others.filter((p) => p.category === product.category);
    const rest = others.filter((p) => p.category !== product.category).sort((a, b) => popularity(b) - popularity(a));
    return [...same, ...rest].slice(0, 8);
  }, [products, product]);

  if (notFound) {
    return (
      <div className="min-h-screen bg-white">
        <Header />
        <div className="mx-auto max-w-md px-6 py-24 text-center">
          <p className="text-xl font-extrabold text-ink-900">This salad isn’t available</p>
          <p className="mt-2 text-ink-500">It may have been removed from the menu.</p>
          <Link to="/menu" className="btn btn-md btn-primary mt-6">Browse menu</Link>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-white">
        <div className="hidden md:block"><Header /></div>
        <div className="mx-auto max-w-6xl animate-pulse md:px-6 md:py-10">
          <div className="aspect-[4/3] w-full bg-ink-100 md:max-w-xl md:rounded-2xl" />
          <div className="space-y-3 p-4">
            <div className="h-6 w-2/3 rounded bg-ink-100" />
            <div className="h-4 w-1/3 rounded bg-ink-100" />
            <div className="h-4 w-full rounded bg-ink-100" />
          </div>
        </div>
      </div>
    );
  }

  const liked = isLiked(product.id);
  const cartProduct = {
    id: product.id, name: product.name, price: product.price, originalPrice: product.originalPrice, image: product.image,
    description: product.description, rating: product.rating, reviews: product.reviews, badge: product.badge, kind: 'salad' as const,
  };

  const addItem = () => {
    if (inCart) updateQuantity(product.id, inCart + qty);
    else addToCart(cartProduct, qty);
    toast.success(`${qty} × ${product.name} added`);
    setQty(1);
  };

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: product.name, text: `${product.name} on ${settings.storeName || 'Salad Karo'}`, url });
      else { await navigator.clipboard.writeText(url); toast.success('Link copied'); }
    } catch { /* cancelled */ }
  };

  const like = () => {
    if (!isLoggedIn) { toast('Login to save favourites'); return; }
    toggleLike(product.id);
  };

  const onGalleryScroll = () => {
    const el = galleryRef.current;
    if (el) setSlide(Math.round(el.scrollLeft / el.clientWidth));
  };

  const goTo = (i: number) => {
    setSlide(i);
    galleryRef.current?.scrollTo({ left: i * (galleryRef.current?.clientWidth || 0), behavior: 'smooth' });
  };

  const facts = [
    product.prepTimeMins ? { icon: Clock, label: 'Prep time', value: `${product.prepTimeMins} min` } : null,
    product.servingSize ? { icon: Scale, label: 'Serving', value: product.servingSize } : null,
    product.calories ? { icon: Flame, label: 'Energy', value: `${product.calories} kcal` } : null,
  ].filter(Boolean) as { icon: React.ElementType; label: string; value: string }[];

  const macros = [
    ['Calories', product.calories, 'kcal'],
    ['Protein', product.protein, 'g'],
    ['Carbs', product.carbs, 'g'],
    ['Fat', product.fat, 'g'],
    ['Fiber', product.fiber, 'g'],
  ].filter(([, v]) => v != null && v !== 0) as [string, number, string][];

  const deliverTo = deliveryLocation ? (deliveryLocation.label && deliveryLocation.addressId ? deliveryLocation.label : deliveryLocation.area || 'your location') : null;

  return (
    <div className="min-h-screen bg-white pb-[88px] md:pb-0">
      <div className="hidden md:block"><Header /></div>

      <main className="md:container-page md:py-8">
        <nav className="mb-5 hidden text-xs text-ink-400 md:block" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-ink-700">Home</Link><span className="mx-1">/</span>
          <Link to="/menu" className="hover:text-ink-700">Menu</Link><span className="mx-1">/</span>
          <span className="text-ink-600">{product.name}</span>
        </nav>

        <div className="md:grid md:grid-cols-[1.1fr_1fr] md:gap-10 lg:gap-14">
          {/* Gallery */}
          <div className="relative">
            <div
              ref={galleryRef}
              onScroll={onGalleryScroll}
              className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto bg-ink-100 md:rounded-2xl"
            >
              {images.map((src, i) => (
                <img key={i} src={imgUrl(src, 1200)} alt={`${product.name}${i ? ` photo ${i + 1}` : ''}`} onError={onImgError} className="aspect-[4/3] w-full shrink-0 snap-center object-cover" />
              ))}
            </div>

            {/* Mobile overlay actions */}
            <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3 md:hidden" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
              <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/menu'))} className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-ink-900 shadow-card" aria-label="Back">
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="flex gap-2">
                <button onClick={share} className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-ink-900 shadow-card" aria-label="Share"><Share2 className="h-[18px] w-[18px]" /></button>
                <button onClick={like} className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-ink-900 shadow-card" aria-label={liked ? 'Remove from favourites' : 'Save to favourites'} aria-pressed={liked}>
                  <Heart className={`h-[18px] w-[18px] ${liked ? 'fill-red-500 text-red-500' : ''}`} />
                </button>
              </div>
            </div>

            {images.length > 1 && (
              <>
                <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5 md:hidden">
                  {images.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === slide ? 'w-4 bg-white' : 'w-1.5 bg-white/60'}`} />)}
                </div>
                <div className="mt-3 hidden gap-3 md:flex">
                  {images.map((src, i) => (
                    <button key={i} onClick={() => goTo(i)} className={`h-20 w-20 overflow-hidden rounded-xl border-2 ${i === slide ? 'border-ink-900' : 'border-transparent opacity-70 hover:opacity-100'}`} aria-label={`Show photo ${i + 1}`}>
                      <img src={imgUrl(src, 200)} alt="" onError={onImgError} className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Details */}
          <div className="px-4 pt-5 md:sticky md:top-24 md:self-start md:px-0 md:pt-0">
            <div className="flex items-center gap-2">
              <VegMark />
              {/best/i.test(product.badge || '') ? <BestsellerTag /> : product.badge ? <span className="text-xs font-bold text-[#E8800B]">{product.badge}</span> : null}
            </div>
            <div className="mt-2 flex items-start justify-between gap-3">
              <h1 className="text-[22px] font-extrabold leading-tight tracking-tight text-ink-900 md:text-[30px]">{product.name}</h1>
              <div className="hidden shrink-0 gap-2 md:flex">
                <button onClick={share} className="btn btn-sm btn-secondary w-9 px-0" aria-label="Share"><Share2 className="h-4 w-4" /></button>
                <button onClick={like} className="btn btn-sm btn-secondary w-9 px-0" aria-label={liked ? 'Remove from favourites' : 'Save to favourites'} aria-pressed={liked}>
                  <Heart className={`h-4 w-4 ${liked ? 'fill-red-500 text-red-500' : ''}`} />
                </button>
              </div>
            </div>
            <div className="mt-2 flex items-center gap-2 text-sm text-ink-500">
              <a href="#reviews" className="inline-flex items-center gap-1.5 rounded-md hover:opacity-80" aria-label="See ratings and reviews">
                <RatingPill rating={product.rating} reviews={product.reviews} showCount />
                {product.reviews > 0 && <span className="text-xs font-semibold text-ink-600 underline decoration-ink-300 underline-offset-2">Reviews</span>}
              </a>
              <span>·</span>
              <span>{product.category || 'Salad'}</span>
            </div>
            <div className="mt-3"><Price price={product.price} original={product.originalPrice} size="lg" /></div>
            <p className="mt-4 text-[15px] leading-relaxed text-ink-600">{product.description}</p>

            {facts.length > 0 && (
              <div className={`mt-5 grid divide-x divide-ink-200 rounded-xl border border-ink-200 ${facts.length === 3 ? 'grid-cols-3' : facts.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {facts.map((f) => (
                  <div key={f.label} className="px-3 py-3 text-center">
                    <f.icon className="mx-auto h-5 w-5 text-ink-500" strokeWidth={1.8} />
                    <p className="mt-1 text-sm font-bold text-ink-900">{f.value}</p>
                    <p className="text-xs text-ink-500">{f.label}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Desktop add to cart */}
            <div className="mt-6 hidden items-center gap-3 md:flex">
              <QtyStepper size="lg" quantity={qty} onIncrement={() => setQty((q) => Math.min(MAX_QTY_PER_ITEM, q + 1))} onDecrement={() => setQty((q) => Math.max(1, q - 1))} />
              <button onClick={addItem} disabled={!settings.isStoreOpen} className="btn btn-lg btn-primary flex-1">
                {settings.isStoreOpen ? `Add item · ₹${product.price * qty}` : 'Store closed'}
              </button>
            </div>
            {inCart > 0 && (
              <Link to="/cart" className="mt-3 hidden items-center justify-between rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-800 md:flex">
                {inCart} in your cart <span className="flex items-center gap-1">View cart <ChevronRight className="h-4 w-4" /></span>
              </Link>
            )}

            {/* Delivery */}
            <div className="mt-6 flex items-start gap-3 rounded-xl bg-ink-50 p-4">
              <Bike className="mt-0.5 h-5 w-5 shrink-0 text-ink-700" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-bold text-ink-900">Delivery in {settings.estimatedDeliveryMins}–{settings.estimatedDeliveryMins + 10} mins</p>
                <p className="text-ink-500">Free delivery on orders above ₹{settings.freeDeliveryThreshold}</p>
                <button onClick={() => openPicker({ autoDetect: !deliveryLocation })} className="mt-2 flex items-center gap-1.5 text-left font-semibold text-ink-800">
                  <MapPin className="h-4 w-4 text-brand-600" />
                  {deliverTo ? <>Deliver to <span className="underline decoration-ink-300 underline-offset-2">{deliverTo}</span></> : 'Set delivery location'}
                </button>
              </div>
            </div>

            {!!product.ingredients?.length && (
              <div className="mt-6">
                <h2 className="text-base font-extrabold text-ink-900">Ingredients</h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  {product.ingredients.map((ing) => (
                    <span key={ing} className="rounded-full border border-ink-200 px-3 py-1.5 text-sm text-ink-700">{ing}</span>
                  ))}
                </div>
              </div>
            )}

            {macros.length > 0 && (
              <div className="mt-6">
                <h2 className="text-base font-extrabold text-ink-900">Nutrition per serving</h2>
                <dl className="mt-3 grid divide-x divide-ink-200 overflow-hidden rounded-xl border border-ink-200" style={{ gridTemplateColumns: `repeat(${macros.length}, minmax(0, 1fr))` }}>
                  {macros.map(([label, v, unit]) => (
                    <div key={label} className="px-1 py-3 text-center">
                      <dt className="text-xs text-ink-500">{label}</dt>
                      <dd className="mt-0.5 text-[15px] font-bold text-ink-900">{v}<span className="ml-0.5 text-xs font-medium text-ink-500">{unit}</span></dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        </div>

        <SaladReviews saladId={product.id} className="mt-10 border-t-8 border-ink-100 px-4 pt-8 md:mt-14 md:border-t md:border-ink-200 md:px-0" />

        {related.length > 0 && (
          <section className="mt-10 border-t-8 border-ink-100 px-4 pb-10 pt-8 md:mt-14 md:border-t md:border-ink-200 md:px-0">
            <SectionHeading title="You may also like" action={<Link to="/menu" className="flex items-center gap-0.5 text-sm font-bold text-brand-600">See all <ChevronRight className="h-4 w-4" /></Link>} />
            <Rail>
              {related.map((p) => <SaladCard key={p.id} product={p} variant="rail" storeOpen={settings.isStoreOpen} />)}
            </Rail>
          </section>
        )}
      </main>

      <div className="hidden md:block"><Footer /></div>

      {/* Mobile sticky action bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 md:hidden">
        {inCart > 0 && (
          <Link to="/cart" className="mb-3 flex items-center justify-between text-sm font-semibold text-ink-700">
            <span className="flex items-center gap-2"><ShoppingBag className="h-4 w-4 text-brand-600" /> {cartCount} item{cartCount !== 1 ? 's' : ''} in cart · ₹{cart.total.toFixed(0)}</span>
            <span className="flex items-center gap-0.5 font-bold text-brand-600">View cart <ChevronRight className="h-4 w-4" /></span>
          </Link>
        )}
        <div className="flex items-center gap-3">
          <QtyStepper size="lg" quantity={qty} onIncrement={() => setQty((q) => Math.min(MAX_QTY_PER_ITEM, q + 1))} onDecrement={() => setQty((q) => Math.max(1, q - 1))} />
          <button onClick={addItem} disabled={!settings.isStoreOpen} className="btn btn-lg btn-primary flex-1">
            {settings.isStoreOpen ? `Add item · ₹${product.price * qty}` : 'Store closed'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SaladDetail;
