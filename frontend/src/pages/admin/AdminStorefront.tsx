import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus, Pencil, Trash2, ArrowUp, ArrowDown, ExternalLink, Save, Image as ImageIcon, Megaphone, LayoutTemplate, Link2,
  GalleryHorizontal, TicketPercent, Film, Eye, EyeOff, Lock, Phone, Sparkles, Wand2, Smartphone,
} from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  PageHeader, Panel, Badge, Button, Field, Modal, Tabs, Toggle, ToggleRow, LoadingBlock, EmptyState, Notice, inputCls,
} from '@/components/admin/AdminUI';
import { Select, ComboInput } from '@/components/admin/Dropdown';
import { useConfirm } from '@/components/admin/Confirm';
import ImageUpload from '@/components/admin/ImageUpload';
import { endOptions, resolveEnd, liveState, formatEnd } from '@/components/admin/schedule';
import { useAdminData } from '@/contexts/AdminDataContext';
import { useAuth } from '@/contexts/AuthContext';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { imgUrl, isGif, onImgError } from '@/lib/image';
import type { HomeSectionKey, StoreSettings } from '@/hooks/useStoreSettings';
import { DEFAULT_HOME_SECTIONS } from '@/hooks/useStoreSettings';
import AnimatedBanner from '@/components/store/AnimatedBanner';
import type { Banner, BannerAnimation, BannerTheme } from '@/hooks/useStorefront';

type Placement = 'hero' | 'offer' | 'strip' | 'popup';

interface AdminBanner {
  _id: string;
  kind?: 'image' | 'animated';
  theme?: BannerTheme;
  animation?: BannerAnimation;
  stickers?: string[];
  badge?: string;
  eyebrow?: string;
  couponCode?: string;
  updatedAt?: string;
  title: string;
  subtitle: string;
  image: string;
  mobileImage: string;
  link: string;
  ctaLabel: string;
  showText: boolean;
  placement: Placement;
  sortOrder: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
}

type Storefront = Pick<StoreSettings,
  'announcement' | 'heroTitle' | 'heroSubtitle' | 'heroImage' | 'homeSections' | 'categoryImages' | 'socialLinks'
  | 'storeDescription' | 'supportEmail' | 'supportPhone' | 'whatsappNumber' | 'splashEnabled' | 'splashTagline'> & { storeAddress: string };

const THEMES: { key: BannerTheme; label: string }[] = [
  { key: 'fresh', label: 'Fresh green' }, { key: 'sunrise', label: 'Sunrise' }, { key: 'berry', label: 'Berry' }, { key: 'ocean', label: 'Ocean' },
  { key: 'mango', label: 'Mango' }, { key: 'festive', label: 'Festive' }, { key: 'midnight', label: 'Midnight' }, { key: 'mint', label: 'Mint' },
];
const ANIMATIONS: { value: BannerAnimation; label: string; hint: string }[] = [
  { value: 'float', label: 'Float', hint: 'Stickers drift up and down' },
  { value: 'bounce', label: 'Bounce', hint: 'Playful bouncing stickers' },
  { value: 'orbit', label: 'Orbit', hint: 'Stickers circle around' },
  { value: 'confetti', label: 'Confetti', hint: 'Celebration, festivals, launches' },
  { value: 'rain', label: 'Rain', hint: 'Stickers falling like leaves' },
];
const STICKER_SUGGESTIONS = ['🥗', '🥑', '🥒', '🍅', '🥕', '🫑', '🥬', '🥦', '🍋', '🍓', '🥝', '🫐', '🍇', '🥚', '🫘', '🥜', '💪', '🔥', '✨', '🎉', '🛵', '⚡', '❤️', '🌿'];

/** Footer fields only the owner (Super Admin) can change. */
const FOOTER_KEYS = ['socialLinks', 'storeDescription', 'supportEmail', 'supportPhone', 'whatsappNumber', 'storeAddress'] as const;

const SOCIALS: { key: keyof StoreSettings['socialLinks']; label: string; placeholder: string }[] = [
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/saladkaro' },
  { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/saladkaro' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@saladkaro' },
  { key: 'twitter', label: 'X (Twitter)', placeholder: 'https://x.com/saladkaro' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/company/saladkaro' },
];

const PLACEMENTS: { key: Placement; title: string; where: string; size: string; aspect: string; icon: React.ElementType }[] = [
  { key: 'hero', title: 'Top slider', where: 'Big sliding banners at the very top of the home page.', size: 'Desktop 1600 × 500 px · phone 1080 × 608 px', aspect: 'aspect-[16/5]', icon: GalleryHorizontal },
  { key: 'offer', title: 'Offer cards', where: 'Cards in the “Offers for you” row, next to your coupons.', size: '1280 × 720 px (16:9)', aspect: 'aspect-[16/9]', icon: TicketPercent },
  { key: 'strip', title: 'Full-width banners & GIFs', where: 'Wide banners between sections. The first one shows after categories, the rest after Plans.', size: 'Any shape, 1600 px wide · GIFs welcome', aspect: 'aspect-[16/6]', icon: Film },
  { key: 'popup', title: 'Welcome popup', where: 'Full-screen offer shown once per visit when someone opens the app (only the first live one).', size: 'Portrait 1080 × 1440 px (3:4)', aspect: 'aspect-[3/4] max-w-[240px]', icon: Smartphone },
];
const PREVIEW_ASPECT: Record<Placement, string> = { hero: 'aspect-[16/9] sm:aspect-[16/5]', offer: 'aspect-[16/9] max-w-[340px]', strip: 'aspect-[16/7] sm:aspect-[16/4]', popup: 'aspect-[3/4] max-w-[260px]' };
const toPreview = (b: Partial<AdminBanner> & { placement: Placement }): Banner => ({
  _id: b._id || 'preview', kind: 'animated', title: b.title || 'Your headline here', subtitle: b.subtitle || '', image: '', mobileImage: '', link: '', ctaLabel: b.ctaLabel || '',
  showText: false, theme: b.theme || 'fresh', animation: b.animation || 'float', stickers: b.stickers || [], badge: b.badge || '', eyebrow: b.eyebrow || '', couponCode: b.couponCode || '', placement: b.placement,
});

const LINK_SUGGESTIONS = ['/menu', '/membership', '/menu?focus=search', '/likes', '/profile?tab=orders'];

const SECTION_LABELS: { key: HomeSectionKey; label: string; hint: string }[] = [
  { key: 'offers', label: 'Offers for you', hint: 'Coupons + offer cards row' },
  { key: 'categories', label: 'What’s on your mind?', hint: 'Round category photos' },
  { key: 'bestsellers', label: 'Bestsellers', hint: 'Top salads rail' },
  { key: 'plans', label: 'Plans banner', hint: 'Link to membership plans' },
  { key: 'allSalads', label: 'All salads', hint: 'Full menu with sorting' },
  { key: 'whyUs', label: 'Why Salad Karo', hint: 'Four trust points above the footer' },
];

const stateBadge = (b: { isActive: boolean; startsAt?: string | null; endsAt?: string | null }) => {
  const st = liveState(b);
  if (st === 'live') return <Badge color="green">Live</Badge>;
  if (st === 'scheduled') return <Badge color="blue">Scheduled</Badge>;
  if (st === 'expired') return <Badge color="slate">Ended</Badge>;
  return <Badge color="slate">Hidden</Badge>;
};

const pickStorefront = (s: StoreSettings): Storefront => ({
  announcement: s.announcement || { enabled: false, text: '', link: '' },
  heroTitle: s.heroTitle || '',
  heroSubtitle: s.heroSubtitle || '',
  heroImage: s.heroImage || '',
  homeSections: { ...DEFAULT_HOME_SECTIONS, ...(s.homeSections || {}) },
  categoryImages: s.categoryImages || [],
  socialLinks: { instagram: '', facebook: '', youtube: '', twitter: '', linkedin: '', ...(s.socialLinks || {}) },
  storeDescription: s.storeDescription || '',
  supportEmail: s.supportEmail || '',
  supportPhone: s.supportPhone || '',
  whatsappNumber: s.whatsappNumber || '',
  storeAddress: s.storeAddress || '',
  splashEnabled: s.splashEnabled !== false,
  splashTagline: s.splashTagline || '',
});

/** Admin → Home page: banners, GIFs, announcement, hero text, sections, category photos, social links. */
const AdminStorefront: React.FC = () => {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const { isSuperAdmin } = useAuth();
  const { salads, fetchSalads } = useAdminData();
  const [tab, setTab] = useState('banners');
  const [banners, setBanners] = useState<AdminBanner[] | null>(null);
  const [editing, setEditing] = useState<{ banner?: AdminBanner; placement: Placement } | null>(null);
  const [form, setForm] = useState<Storefront | null>(null);
  const [saved, setSaved] = useState<Storefront | null>(null);
  const [saving, setSaving] = useState(false);
  const [couponCount, setCouponCount] = useState<number | null>(null);
  const dirty = !!form && !!saved && JSON.stringify(form) !== JSON.stringify(saved);

  const refreshStore = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['banners-public'] });
    queryClient.invalidateQueries({ queryKey: ['store-settings'] });
  }, [queryClient]);

  const loadBanners = useCallback(async () => {
    try {
      const data = await apiJson<{ banners: AdminBanner[] }>(API_ENDPOINTS.ADMIN_BANNERS);
      setBanners(data.banners);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not load banners');
      setBanners([]);
    }
  }, []);

  useEffect(() => {
    loadBanners();
    apiJson<{ settings: StoreSettings }>(API_ENDPOINTS.ADMIN_SETTINGS)
      .then((d) => { const f = pickStorefront(d.settings); setForm(f); setSaved(f); })
      .catch((e) => toast.error(e instanceof ApiError ? e.message : 'Could not load home page settings'));
    apiJson<{ coupons: { isActive: boolean; isPublic: boolean }[] }>(API_ENDPOINTS.ADMIN_COUPONS)
      .then((d) => setCouponCount(d.coupons.filter((c) => c.isActive && c.isPublic).length))
      .catch(() => setCouponCount(null));
    fetchSalads().catch(() => {});
  }, [loadBanners, fetchSalads]);

  const categories = useMemo(() => Array.from(new Set(salads.map((s) => s.category || 'Classic'))).sort(), [salads]);
  const byPlacement = (p: Placement) => (banners || []).filter((b) => b.placement === p).sort((a, b) => a.sortOrder - b.sortOrder);
  const liveCount = (p: Placement) => byPlacement(p).filter((b) => liveState(b) === 'live').length;

  /* ---------------- banners ---------------- */
  const move = async (p: Placement, id: string, dir: -1 | 1) => {
    const list = byPlacement(p);
    const i = list.findIndex((b) => b._id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    const ids = list.map((b) => b._id);
    setBanners((prev) => (prev || []).map((b) => (b.placement === p ? { ...b, sortOrder: ids.indexOf(b._id) } : b)));
    try {
      await apiJson(API_ENDPOINTS.BANNERS_REORDER, { method: 'PUT', body: { ids } });
      refreshStore();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not save the order');
      loadBanners();
    }
  };

  const toggleBanner = async (b: AdminBanner) => {
    setBanners((prev) => (prev || []).map((x) => (x._id === b._id ? { ...x, isActive: !b.isActive } : x)));
    try {
      await apiJson(API_ENDPOINTS.BANNER(b._id), { method: 'PUT', body: { isActive: !b.isActive } });
      toast.success(b.isActive ? 'Banner hidden' : 'Banner is live');
      refreshStore();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not update banner');
      loadBanners();
    }
  };

  const removeBanner = async (b: AdminBanner) => {
    if (!(await confirm({ title: 'Delete this banner?', description: 'It disappears from the home page and the image is removed from storage.', confirmLabel: 'Delete banner', tone: 'danger' }))) return;
    try {
      await apiJson(API_ENDPOINTS.BANNER(b._id), { method: 'DELETE' });
      setBanners((prev) => (prev || []).filter((x) => x._id !== b._id));
      toast.success('Banner deleted');
      refreshStore();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not delete banner');
    }
  };

  /* ---------------- storefront content ---------------- */
  const set = <K extends keyof Storefront>(k: K, v: Storefront[K]) => setForm((p) => (p ? { ...p, [k]: v } : p));

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      // Managers can't change footer contact details, so those fields are only sent by the owner
      const body: Partial<Storefront> = { ...form };
      if (!isSuperAdmin) FOOTER_KEYS.forEach((k) => { delete body[k]; });
      const data = await apiJson<{ settings: StoreSettings }>(API_ENDPOINTS.ADMIN_STOREFRONT, { method: 'PUT', body });
      const f = pickStorefront(data.settings);
      setForm(f);
      setSaved(f);
      refreshStore();
      toast.success('Home page updated — live now');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const categoryImage = (name: string) => form?.categoryImages.find((c) => c.name.toLowerCase() === name.toLowerCase())?.image || '';
  const setCategoryImage = (name: string, image: string) => setForm((p) => {
    if (!p) return p;
    const rest = p.categoryImages.filter((c) => c.name.toLowerCase() !== name.toLowerCase());
    return { ...p, categoryImages: image ? [...rest, { name, image }] : rest };
  });

  const bannerCount = banners?.length ?? 0;
  const [seeding, setSeeding] = useState(false);
  const addStarter = async () => {
    setSeeding(true);
    try {
      const res = await apiJson<{ message: string; added: number }>(API_ENDPOINTS.BANNERS_STARTER, { method: 'POST' });
      toast.success(res.message);
      await loadBanners();
      refreshStore();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not add banners');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Home page"
        description="Banners, GIFs, offers and everything customers see first. Changes go live within a minute."
        actions={<>
          <Button variant="secondary" icon={Wand2} loading={seeding} onClick={addStarter}>Add ready-made animated banners</Button>
          <a href="/" target="_blank" rel="noopener" className="btn btn-secondary h-10 px-4 text-sm"><ExternalLink className="h-4 w-4" /> View home page</a>
        </>}
      />

      <Tabs
        className="mb-6"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'banners', label: 'Banners & GIFs', count: bannerCount },
          { value: 'content', label: 'Top of page' },
          { value: 'layout', label: 'Sections & categories' },
          { value: 'links', label: 'Footer & contact' },
        ]}
      />

      {tab === 'banners' && (
        banners === null ? <LoadingBlock label="Loading banners…" /> : (
          <div className="space-y-6">
            {PLACEMENTS.map((pl) => {
              const list = byPlacement(pl.key);
              return (
                <Panel
                  key={pl.key}
                  title={<span className="flex items-center gap-2"><pl.icon className="h-4 w-4 text-ink-500" /> {pl.title} <span className="text-sm font-medium text-ink-400">· {liveCount(pl.key)} live</span></span>}
                  description={<>{pl.where} <span className="text-ink-400">Best size: {pl.size}.</span></>}
                  actions={<Button size="sm" icon={Plus} onClick={() => setEditing({ placement: pl.key })}>Add</Button>}
                  flush
                >
                  {!list.length ? (
                    <EmptyState
                      icon={ImageIcon}
                      title="No banners here yet"
                      description={pl.key === 'hero' ? 'Without slider banners the home page shows your brand hero (text + photos from “Top of page”).' : pl.key === 'popup' ? 'Add one to greet visitors with an offer when they open the app.' : 'Design an animated banner or upload an image / GIF.'}
                      action={<Button size="sm" variant="secondary" icon={Plus} onClick={() => setEditing({ placement: pl.key })}>Add banner</Button>}
                    />
                  ) : (
                    <ul className="divide-y divide-ink-100">
                      {list.map((b, i) => (
                        <li key={b._id} className={`flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5 ${!b.isActive ? 'bg-ink-50/70' : ''}`}>
                          <div className="flex flex-col">
                            <button onClick={() => move(pl.key, b._id, -1)} disabled={i === 0} className="rounded p-1 text-ink-500 hover:bg-ink-100 disabled:opacity-25" aria-label="Move up"><ArrowUp className="h-4 w-4" /></button>
                            <button onClick={() => move(pl.key, b._id, 1)} disabled={i === list.length - 1} className="rounded p-1 text-ink-500 hover:bg-ink-100 disabled:opacity-25" aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
                          </div>
                          <button onClick={() => setEditing({ banner: b, placement: b.placement })} className={`relative w-28 shrink-0 overflow-hidden rounded-lg bg-ink-100 sm:w-44 ${!b.isActive ? 'grayscale' : ''}`}>
                            {b.kind === 'animated' ? (
                              <AnimatedBanner banner={toPreview(b)} variant="offer" className="pointer-events-none aspect-[16/9] w-full" />
                            ) : (
                              <img src={imgUrl(b.image, 400)} alt="" onError={onImgError} className="aspect-[16/9] w-full object-cover" />
                            )}
                            {b.kind === 'animated' && <span className="absolute left-1 top-1 rounded bg-ink-900/80 px-1 text-[10px] font-bold text-white">ANIMATED</span>}
                            {b.kind !== 'animated' && isGif(b.image) && <span className="absolute left-1 top-1 rounded bg-ink-900/80 px-1 text-[10px] font-bold text-white">GIF</span>}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className="flex flex-wrap items-center gap-2">
                              <span className="truncate font-bold text-ink-900">{b.title || 'Untitled banner'}</span>
                              {stateBadge(b)}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-ink-500">{b.link ? <>Opens <span className="font-semibold text-ink-700">{b.link}</span></> : 'Not clickable'}</p>
                            <p className="text-xs text-ink-400">{formatEnd(b.endsAt)}{b.mobileImage ? ' · has phone image' : ''}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                            <Toggle size="sm" checked={b.isActive} onChange={() => toggleBanner(b)} label={b.isActive ? 'Hide banner' : 'Show banner'} />
                            <button onClick={() => setEditing({ banner: b, placement: b.placement })} className="rounded-lg p-2 text-ink-500 hover:bg-ink-100 hover:text-ink-900" aria-label="Edit banner"><Pencil className="h-4 w-4" /></button>
                            <button onClick={() => removeBanner(b)} className="rounded-lg p-2 text-ink-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete banner"><Trash2 className="h-4 w-4" /></button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              );
            })}
            <Notice icon={TicketPercent}>
              Coupons also appear in “Offers for you” ({couponCount ?? '…'} live). Manage them in <Link to="/admin/coupons" className="font-bold text-brand-700 hover:underline">Offers & coupons</Link>.
            </Notice>
          </div>
        )
      )}

      {tab !== 'banners' && !form && <LoadingBlock label="Loading…" />}

      {tab === 'content' && form && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title={<span className="flex items-center gap-2"><Megaphone className="h-4 w-4 text-ink-500" /> Announcement bar</span>} description="A thin black strip above the header on every store page.">
            <ToggleRow label="Show announcement" checked={form.announcement.enabled} onChange={(v) => set('announcement', { ...form.announcement, enabled: v })} />
            <Field label="Text" className="mt-2"><input className={inputCls} maxLength={160} value={form.announcement.text} onChange={(e) => set('announcement', { ...form.announcement, text: e.target.value })} placeholder="e.g. Free delivery on orders above ₹299 this weekend 🎉" /></Field>
            <Field label="Opens (optional)" hint="A page like /menu or a full https:// link" className="mt-4">
              <ComboInput ariaLabel="Announcement link" value={form.announcement.link} onChange={(v) => set('announcement', { ...form.announcement, link: v })} suggestions={LINK_SUGGESTIONS} placeholder="/menu" maxLength={300} />
            </Field>
            {form.announcement.enabled && form.announcement.text && (
              <div className="mt-4 rounded-lg bg-ink-900 px-3 py-2 text-center text-[13px] font-semibold text-white">{form.announcement.text}</div>
            )}
          </Panel>

          <Panel title={<span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-ink-500" /> App start screen</span>} description="Animated splash (logo, veggies, tagline) shown once per visit when the store opens.">
            <ToggleRow label="Show the splash screen" checked={form.splashEnabled} onChange={(v) => set('splashEnabled', v)} />
            <Field label="Tagline" hint="Empty = “Fresh salads in N minutes”" className="mt-2"><input className={inputCls} maxLength={80} value={form.splashTagline} onChange={(e) => set('splashTagline', e.target.value)} placeholder="Fresh salads in 35 minutes" /></Field>
          </Panel>

          <Panel title={<span className="flex items-center gap-2"><LayoutTemplate className="h-4 w-4 text-ink-500" /> Brand hero</span>} description="Shown at the top when there are no live slider banners.">
            <Field label="Headline"><input className={inputCls} maxLength={120} value={form.heroTitle} onChange={(e) => set('heroTitle', e.target.value)} placeholder="Fresh salads, delivered in 35 minutes" /></Field>
            <Field label="Sub-heading" className="mt-4"><input className={inputCls} maxLength={200} value={form.heroSubtitle} onChange={(e) => set('heroSubtitle', e.target.value)} placeholder="100% vegetarian. Prepared after you order." /></Field>
            <div className="mt-4">
              <p className="mb-1.5 text-[13px] font-semibold text-ink-700">Hero photo (optional)</p>
              <ImageUpload kind="brand" value={form.heroImage} onChange={(url) => set('heroImage', url)} aspect="aspect-square max-w-[220px]" hint="Square photo. Empty = three photos from your menu." />
            </div>
          </Panel>
        </div>
      )}

      {tab === 'layout' && form && (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <Panel title="Page order" description="Top to bottom, as customers see it. Switch a section off to hide it." flush>
            <ol className="divide-y divide-ink-100 text-sm">
              <OrderRow n={1} label="Announcement bar" note={form.announcement.enabled ? 'On' : 'Off'} muted={!form.announcement.enabled} />
              <OrderRow n={2} label={liveCount('hero') ? 'Top slider' : 'Brand hero'} note={liveCount('hero') ? `${liveCount('hero')} banner${liveCount('hero') > 1 ? 's' : ''}` : 'Text + photos'} />
              {SECTION_LABELS.map((sec, i) => {
                const on = form.homeSections[sec.key];
                const n = i + 3;
                const extra = sec.key === 'categories' && liveCount('strip') > 0 ? 'Banner / GIF #1 shows after this' : sec.key === 'plans' && liveCount('strip') > 1 ? `${liveCount('strip') - 1} more banner(s) after this` : '';
                return (
                  <li key={sec.key} className={`flex items-center gap-3 px-5 py-3 ${on ? '' : 'bg-ink-50'}`}>
                    <span className="w-5 text-right text-xs font-bold text-ink-400">{n}</span>
                    <div className="min-w-0 flex-1">
                      <p className={`font-semibold ${on ? 'text-ink-900' : 'text-ink-400 line-through'}`}>{sec.label}</p>
                      <p className="text-xs text-ink-500">{sec.hint}{extra ? ` · ${extra}` : ''}</p>
                    </div>
                    <span className="hidden text-xs font-semibold text-ink-500 sm:inline">{on ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</span>
                    <Toggle size="sm" checked={on} onChange={(v) => set('homeSections', { ...form.homeSections, [sec.key]: v })} label={`Show ${sec.label}`} />
                  </li>
                );
              })}
            </ol>
          </Panel>

          <Panel title="Category photos" description="Round photos in “What’s on your mind?”. Empty = first salad photo of that category.">
            {!categories.length ? (
              <p className="py-6 text-center text-sm text-ink-500">Add salads with categories first.</p>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                {categories.map((c) => (
                  <div key={c}>
                    <p className="mb-1.5 truncate text-[13px] font-semibold text-ink-700">{c}</p>
                    <ImageUpload kind="categories" value={categoryImage(c)} onChange={(url) => setCategoryImage(c, url)} aspect="aspect-square" />
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      )}

      {tab === 'links' && form && (
        <>
          {!isSuperAdmin && <Notice tone="warn" icon={Lock} className="mb-6">Only the owner (Super Admin) can change the footer contact details and social links.</Notice>}
          <fieldset disabled={!isSuperAdmin} className="grid gap-6 lg:grid-cols-2">
            <Panel title={<span className="flex items-center gap-2"><Phone className="h-4 w-4 text-ink-500" /> Contact details</span>} description="Shown in the footer, on the Help page and on order pages.">
              <div className="space-y-4">
                <Field label="Footer tagline"><textarea className={`${inputCls} h-20 py-2`} maxLength={300} value={form.storeDescription} onChange={(e) => set('storeDescription', e.target.value)} placeholder="Fresh, healthy salads prepared to order…" /></Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Support phone"><input className={inputCls} inputMode="tel" maxLength={20} value={form.supportPhone} onChange={(e) => set('supportPhone', e.target.value)} placeholder="+91 98765 43210" /></Field>
                  <Field label="WhatsApp number" hint="With country code, e.g. 919876543210"><input className={inputCls} inputMode="numeric" maxLength={15} value={form.whatsappNumber} onChange={(e) => set('whatsappNumber', e.target.value.replace(/\D/g, ''))} /></Field>
                </div>
                <Field label="Support email"><input type="email" className={inputCls} maxLength={120} value={form.supportEmail} onChange={(e) => set('supportEmail', e.target.value.trim())} placeholder="hello@saladkaro.com" /></Field>
                <Field label="Business address"><textarea className={`${inputCls} h-20 py-2`} maxLength={300} value={form.storeAddress} onChange={(e) => set('storeAddress', e.target.value)} /></Field>
              </div>
            </Panel>

            <Panel title={<span className="flex items-center gap-2"><Link2 className="h-4 w-4 text-ink-500" /> Social links</span>} description="Round icons under “Follow us”. Leave a field empty to hide that icon. WhatsApp uses the number on the left.">
              <div className="space-y-4">
                {SOCIALS.map((x) => (
                  <Field key={x.key} label={x.label}>
                    <input className={inputCls} value={form.socialLinks[x.key] || ''} onChange={(e) => set('socialLinks', { ...form.socialLinks, [x.key]: e.target.value.trim() })} placeholder={x.placeholder} />
                  </Field>
                ))}
              </div>
            </Panel>
          </fieldset>
        </>
      )}

      {tab !== 'banners' && dirty && (
        <div className="sticky bottom-20 z-20 -mx-4 mt-6 flex items-center justify-between gap-3 border-t border-ink-200 bg-white/95 px-4 py-3 backdrop-blur animate-fade-in sm:-mx-6 sm:px-6 lg:bottom-0 lg:-mx-8 lg:px-8">
          <p className="text-sm font-semibold text-ink-700">You have unsaved changes</p>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={saving} onClick={() => setForm(saved)}>Discard</Button>
            <Button icon={Save} loading={saving} onClick={save}>Save changes</Button>
          </div>
        </div>
      )}

      {editing && (
        <BannerModal
          banner={editing.banner}
          placement={editing.placement}
          onClose={() => setEditing(null)}
          onSaved={(b) => {
            setBanners((prev) => {
              const list = prev || [];
              return list.some((x) => x._id === b._id) ? list.map((x) => (x._id === b._id ? b : x)) : [...list, b];
            });
            setEditing(null);
            refreshStore();
          }}
        />
      )}
    </>
  );
};

const OrderRow: React.FC<{ n: number; label: string; note: string; muted?: boolean }> = ({ n, label, note, muted }) => (
  <li className={`flex items-center gap-3 px-5 py-3 ${muted ? 'bg-ink-50' : ''}`}>
    <span className="w-5 text-right text-xs font-bold text-ink-400">{n}</span>
    <p className={`min-w-0 flex-1 font-semibold ${muted ? 'text-ink-400' : 'text-ink-900'}`}>{label}</p>
    <span className="text-xs text-ink-500">{note}</span>
  </li>
);

/* ------------------------------------------------------------------ */

const BannerModal: React.FC<{ banner?: AdminBanner; placement: Placement; onClose: () => void; onSaved: (b: AdminBanner) => void }> = ({ banner, placement, onClose, onSaved }) => {
  const [f, setF] = useState(() => ({
    kind: (banner?.kind || (banner ? 'image' : 'animated')) as 'image' | 'animated',
    placement: banner?.placement || placement,
    image: banner?.image || '',
    mobileImage: banner?.mobileImage || '',
    title: banner?.title || '',
    subtitle: banner?.subtitle || '',
    ctaLabel: banner?.ctaLabel ?? (banner ? '' : 'Order now'),
    showText: banner?.showText ?? false,
    link: banner?.link ?? (banner ? '' : '/menu'),
    isActive: banner?.isActive ?? true,
    endPreset: banner?.endsAt ? 'keep' : 'none',
    theme: (banner?.theme || 'fresh') as BannerTheme,
    animation: (banner?.animation || 'float') as BannerAnimation,
    stickers: banner?.stickers?.length ? banner.stickers : ['🥗', '🥑', '🍅'],
    badge: banner?.badge || '',
    eyebrow: banner?.eyebrow || '',
    couponCode: banner?.couponCode || '',
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [customSticker, setCustomSticker] = useState('');
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const pl = PLACEMENTS.find((p) => p.key === f.placement)!;
  const animated = f.kind === 'animated';

  const toggleSticker = (s: string) => setF((p) => {
    if (p.stickers.includes(s)) return { ...p, stickers: p.stickers.filter((x) => x !== s) };
    return p.stickers.length >= 4 ? p : { ...p, stickers: [...p.stickers, s] };
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!animated && !f.image) { setError('Upload the banner image or GIF'); return; }
    if (animated && !f.title.trim()) { setError('Write a headline for the animated banner'); return; }
    if (f.link && !/^\/(?!\/)|^https:\/\//i.test(f.link)) { setError('Link must start with / (a page on your site) or https://'); return; }
    setSaving(true);
    try {
      const { endPreset, ...rest } = f;
      const body = { ...rest, endsAt: resolveEnd(endPreset, banner?.endsAt) };
      const data = banner
        ? await apiJson<{ banner: AdminBanner }>(API_ENDPOINTS.BANNER(banner._id), { method: 'PUT', body })
        : await apiJson<{ banner: AdminBanner }>(API_ENDPOINTS.BANNERS, { method: 'POST', body });
      toast.success(banner ? 'Banner saved' : 'Banner added');
      onSaved(data.banner);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save banner');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      as="form"
      onSubmit={submit}
      size="xl"
      title={banner ? 'Edit banner' : 'Add banner'}
      description={pl.where}
      onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={saving}>{banner ? 'Save banner' : 'Add banner'}</Button></>}
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Where it shows">
            <Select
              ariaLabel="Placement"
              value={f.placement}
              onChange={(v) => set('placement', v as Placement)}
              options={PLACEMENTS.map((p) => ({ value: p.key, label: p.title, hint: p.size }))}
            />
          </Field>
          <Field label="Banner type">
            <div className="grid grid-cols-2 gap-2">
              {([['animated', 'Animated', Sparkles], ['image', 'Picture / GIF', ImageIcon]] as const).map(([k, label, Icon]) => (
                <button key={k} type="button" onClick={() => set('kind', k)} aria-pressed={f.kind === k}
                  className={`flex h-10 items-center justify-center gap-2 rounded-lg border text-sm font-bold transition-colors ${f.kind === k ? 'border-brand-600 bg-brand-50 text-brand-800 ring-1 ring-brand-600' : 'border-ink-200 text-ink-600 hover:border-ink-300'}`}>
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>
          </Field>
        </div>

        {animated ? (
          <>
            {/* Live preview */}
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-ink-700">Live preview</p>
              <div className={`mx-auto overflow-hidden rounded-2xl ${PREVIEW_ASPECT[f.placement]}`}>
                <AnimatedBanner banner={toPreview({ ...f, placement: f.placement })} variant={f.placement} className="h-full w-full" />
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-ink-700">Colour theme</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                {THEMES.map((t) => (
                  <button key={t.key} type="button" onClick={() => set('theme', t.key)} aria-pressed={f.theme === t.key} title={t.label}
                    className={`ab ab-theme-${t.key} flex h-12 items-end rounded-lg p-1.5 text-left text-[10px] font-bold transition-transform ${f.theme === t.key ? 'scale-[1.04] ring-2 ring-ink-900 ring-offset-2' : 'hover:scale-[1.03]'}`}>
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Animation"><Select ariaLabel="Animation" value={f.animation} onChange={(v) => set('animation', v as BannerAnimation)} options={ANIMATIONS} /></Field>
              <Field label="Small line above the headline" hint="Optional"><input className={inputCls} maxLength={40} value={f.eyebrow} onChange={(e) => set('eyebrow', e.target.value)} placeholder="Fresh · Healthy · Fast" /></Field>
              <Field label="Headline" className="sm:col-span-2"><input className={inputCls} maxLength={80} value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Fresh salads in 35 minutes" required /></Field>
              <Field label="Sub-text" className="sm:col-span-2"><input className={inputCls} maxLength={160} value={f.subtitle} onChange={(e) => set('subtitle', e.target.value)} placeholder="Chopped and tossed only after you order" /></Field>
              <Field label="Badge" hint="Optional, e.g. NEW / 50% OFF"><input className={inputCls} maxLength={24} value={f.badge} onChange={(e) => set('badge', e.target.value.toUpperCase())} /></Field>
              <Field label="Button label"><input className={inputCls} maxLength={30} value={f.ctaLabel} onChange={(e) => set('ctaLabel', e.target.value)} placeholder="Order now" /></Field>
              <Field label="Coupon code" hint="Optional — tapping the banner applies it at checkout"><input className={inputCls} maxLength={20} value={f.couponCode} onChange={(e) => set('couponCode', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="WELCOME50" /></Field>
            </div>

            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-ink-700">Stickers <span className="font-normal text-ink-400">· pick up to 4 ({f.stickers.length}/4)</span></p>
              <div className="flex flex-wrap gap-1.5">
                {STICKER_SUGGESTIONS.map((s) => {
                  const on = f.stickers.includes(s);
                  return (
                    <button key={s} type="button" onClick={() => toggleSticker(s)} aria-pressed={on}
                      className={`flex h-10 w-10 items-center justify-center rounded-lg border text-xl transition-all ${on ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'border-ink-200 hover:border-ink-300'} ${!on && f.stickers.length >= 4 ? 'opacity-40' : ''}`}>
                      {s}
                    </button>
                  );
                })}
                <span className="flex items-center gap-1">
                  <input className={`${inputCls} w-24`} value={customSticker} onChange={(e) => setCustomSticker(e.target.value.slice(0, 8))} placeholder="Other 🙂" aria-label="Custom emoji" />
                  <Button size="sm" variant="secondary" onClick={() => { const s = customSticker.trim(); if (s) { toggleSticker(s); setCustomSticker(''); } }}>Add</Button>
                </span>
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-ink-700">Image or GIF <span className="font-normal text-ink-400">· {pl.size}</span></p>
              <ImageUpload kind="banners" value={f.image} onChange={(url) => set('image', url)} aspect={pl.aspect} />
            </div>

            {f.placement !== 'offer' && f.placement !== 'popup' && (
              <div>
                <p className="mb-1.5 text-[13px] font-semibold text-ink-700">Phone version <span className="font-normal text-ink-400">· optional, used on screens under 768 px</span></p>
                <ImageUpload kind="banners" value={f.mobileImage} onChange={(url) => set('mobileImage', url)} aspect="aspect-[16/9] max-w-[320px]" />
              </div>
            )}

            <Field label="Title" hint="Also used as the image description"><input className={inputCls} maxLength={80} value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Monsoon special — 30% off" /></Field>

            <div className="rounded-xl border border-ink-200 px-4">
              <ToggleRow label="Write text on the image" description="Turn off if the text is already part of your artwork." checked={f.showText} onChange={(v) => set('showText', v)} />
              {f.showText && (
                <div className="grid gap-4 pb-4 sm:grid-cols-2">
                  <Field label="Sub-text" className="sm:col-span-2"><input className={inputCls} maxLength={160} value={f.subtitle} onChange={(e) => set('subtitle', e.target.value)} placeholder="On all salads, today only" /></Field>
                  <Field label="Button label"><input className={inputCls} maxLength={30} value={f.ctaLabel} onChange={(e) => set('ctaLabel', e.target.value)} placeholder="Order now" /></Field>
                </div>
              )}
            </div>
          </>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Opens when tapped">
            <ComboInput ariaLabel="Banner link" value={f.link} onChange={(v) => set('link', v)} suggestions={LINK_SUGGESTIONS} placeholder="/menu?category=Diet" maxLength={300} />
          </Field>
          <Field label="Show">
            <Select ariaLabel="Show until" value={f.endPreset} onChange={(v) => set('endPreset', v)} options={endOptions(banner?.endsAt)} />
          </Field>
          <div className="self-end"><ToggleRow label="Live" checked={f.isActive} onChange={(v) => set('isActive', v)} /></div>
        </div>
      </div>
      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
    </Modal>
  );
};

export default AdminStorefront;
