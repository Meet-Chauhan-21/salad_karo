import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Pencil, Trash2, Search, UploadCloud, X, Star, Salad as SaladIcon, ArrowLeft, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { useAdminData, AdminSalad } from '@/contexts/AdminDataContext';
import {
  PageHeader, StatGroup, StatCard, Badge, EmptyState, LoadingBlock, Button, Field, Modal, Tabs, Toggle, ToggleRow,
  Pagination, usePagination, inputCls, formatINR,
} from '@/components/admin/AdminUI';
import { Select, ComboInput } from '@/components/admin/Dropdown';
import { useConfirm } from '@/components/admin/Confirm';
import { imgUrl, onImgError } from '@/lib/image';
import { uploadImage } from '@/lib/upload';

const DEFAULT_CATEGORIES = ['Classic', 'Healthy', 'Indian', 'Italian', 'Mediterranean', 'Mexican', 'Premium', 'Diet'];
const BADGES = ['Bestseller', 'Popular', 'Premium', 'Spicy', 'Healthy', 'Classic', 'Tangy', 'Protein Rich', 'New'];
const NUTRITION: [keyof AdminSalad, string][] = [
  ['calories', 'Calories (kcal)'], ['protein', 'Protein (g)'], ['carbs', 'Carbs (g)'], ['fat', 'Fat (g)'], ['fiber', 'Fiber (g)'], ['prepTimeMins', 'Prep time (min)'],
];

/** Menu management: add, edit, hide or remove salads. */
const AdminSalads: React.FC = () => {
  const { salads, saladsLoading: loading, fetchSalads, addSalad, updateSalad, deleteSalad, toggleSaladStatus } = useAdminData();
  const confirm = useConfirm();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [visibility, setVisibility] = useState('all');
  const [editing, setEditing] = useState<{ salad?: AdminSalad } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => { fetchSalads(true).catch((e) => toast.error(e?.message || 'Could not load menu')); }, [fetchSalads]);

  const categories = useMemo(() => Array.from(new Set([...DEFAULT_CATEGORIES, ...salads.map((s) => s.category).filter(Boolean)])).sort(), [salads]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return salads.filter((s) => {
      if (category !== 'all' && s.category !== category) return false;
      if (visibility === 'live' && !s.isActive) return false;
      if (visibility === 'hidden' && s.isActive) return false;
      return !q || [s.name, s.description, s.category, s.badge].some((v) => (v || '').toLowerCase().includes(q));
    });
  }, [salads, search, category, visibility]);

  const pager = usePagination(filtered, { pageSize: 10, resetKey: [search, category, visibility].join('|') });
  const live = salads.filter((s) => s.isActive).length;
  const avgPrice = salads.length ? Math.round(salads.reduce((sum, s) => sum + s.price, 0) / salads.length) : 0;

  const toggle = async (s: AdminSalad) => {
    setBusyId(s._id);
    try {
      await toggleSaladStatus(s._id);
      toast.success(s.isActive ? `${s.name} hidden from the menu` : `${s.name} is live on the menu`);
    } catch (e: any) { toast.error(e?.message || 'Could not update'); } finally { setBusyId(null); }
  };

  const remove = async (s: AdminSalad) => {
    if (!(await confirm({
      title: `Delete ${s.name}?`,
      description: 'It will be removed from the menu permanently. Tip: switch it to Hidden instead if you may bring it back.',
      confirmLabel: 'Delete salad',
      tone: 'danger',
    }))) return;
    setBusyId(s._id);
    try {
      await deleteSalad(s._id);
      toast.success('Salad deleted');
    } catch (e: any) { toast.error(e?.message || 'Could not delete'); } finally { setBusyId(null); }
  };

  return (
    <>
      <PageHeader
        title="Menu & salads"
        description="Add, edit or hide salads. Hidden salads disappear from the customer menu instantly."
        actions={<Button icon={Plus} onClick={() => setEditing({})}>Add salad</Button>}
      />

      <StatGroup cols={4} className="mb-6">
        <StatCard label="Salads" value={salads.length} loading={loading && !salads.length} />
        <StatCard label="Live on menu" value={live} emphasis="brand" loading={loading && !salads.length} />
        <StatCard label="Hidden" value={salads.length - live} loading={loading && !salads.length} />
        <StatCard label="Average price" value={formatINR(avgPrice)} loading={loading && !salads.length} />
      </StatGroup>

      <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <Tabs
          className="md:border-0"
          value={visibility}
          onChange={setVisibility}
          items={[{ value: 'all', label: 'All', count: salads.length }, { value: 'live', label: 'Live', count: live }, { value: 'hidden', label: 'Hidden', count: salads.length - live }]}
        />
        <div className="flex gap-2">
          <div className="relative flex-1 md:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input className={`${inputCls} pl-9`} placeholder="Search salads…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="w-44 shrink-0">
            <Select
              ariaLabel="Category"
              value={category}
              onChange={setCategory}
              options={[{ value: 'all', label: 'All categories' }, ...categories.map((c) => ({ value: c, label: c, hint: `${salads.filter((x) => x.category === c).length} salads` }))]}
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-ink-200 bg-white">
        {loading && !salads.length ? (
          <LoadingBlock label="Loading menu…" />
        ) : !filtered.length ? (
          <EmptyState icon={SaladIcon} title={salads.length ? 'No salads match' : 'Your menu is empty'} description={salads.length ? 'Try a different search or filter.' : 'Add your first salad to start selling.'}
            action={!salads.length ? <Button icon={Plus} onClick={() => setEditing({})}>Add salad</Button> : undefined} />
        ) : (
          <ul className="divide-y divide-ink-100">
            {pager.pageItems.map((s) => {
              const off = s.originalPrice && s.originalPrice > s.price ? Math.round(((s.originalPrice - s.price) / s.originalPrice) * 100) : 0;
              return (
                <li key={s._id} className={`flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-ink-50 ${!s.isActive ? 'bg-ink-50/60' : ''}`}>
                  <button onClick={() => setEditing({ salad: s })} className="flex min-w-0 flex-1 items-center gap-4 text-left">
                    <img src={imgUrl(s.image, 160)} alt="" onError={onImgError}
                      className={`h-16 w-16 shrink-0 rounded-xl bg-ink-100 object-cover ${!s.isActive ? 'grayscale' : ''}`} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-bold text-ink-900">{s.name}</span>
                        {s.badge && <Badge color={/best/i.test(s.badge) ? 'amber' : 'slate'}>{s.badge}</Badge>}
                        {!s.isActive && <Badge color="slate">Hidden</Badge>}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[13px] text-ink-500">{s.description}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-500">
                        <span className="font-semibold text-ink-700">{s.category || 'Classic'}</span>
                        {s.reviews ? <span className="flex items-center gap-0.5"><Star className="h-3 w-3 fill-rating text-rating" /> {Number(s.rating).toFixed(1)} ({s.reviews})</span> : <span>No ratings</span>}
                        {s.calories ? <span>{s.calories} kcal</span> : null}
                      </p>
                    </div>
                  </button>
                  <div className="hidden w-28 shrink-0 text-right sm:block">
                    <p className="font-extrabold tabular-nums text-ink-900">{formatINR(s.price)}</p>
                    {off > 0 && <p className="text-xs text-ink-400"><span className="line-through">{formatINR(s.originalPrice!)}</span> <span className="font-bold text-brand-600">{off}% off</span></p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1 sm:gap-3">
                    <div className="flex flex-col items-center gap-0.5">
                      <Toggle checked={s.isActive} disabled={busyId === s._id} onChange={() => toggle(s)} label={s.isActive ? `Hide ${s.name}` : `Show ${s.name}`} size="sm" />
                      <span className="text-[10px] font-semibold text-ink-400">{s.isActive ? 'Live' : 'Hidden'}</span>
                    </div>
                    <button onClick={() => setEditing({ salad: s })} className="rounded-lg p-2 text-ink-500 hover:bg-ink-100 hover:text-ink-900" aria-label={`Edit ${s.name}`}><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => remove(s)} disabled={busyId === s._id} className="hidden rounded-lg p-2 text-ink-400 hover:bg-red-50 hover:text-red-600 sm:block" aria-label={`Delete ${s.name}`}><Trash2 className="h-4 w-4" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Pagination label="salads" page={pager.page} pages={pager.pages} total={pager.total} pageSize={pager.pageSize} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize} />
      </div>

      {editing && (
        <SaladModal
          salad={editing.salad}
          categories={categories}
          onClose={() => setEditing(null)}
          onDelete={editing.salad ? () => { const s = editing.salad!; setEditing(null); remove(s); } : undefined}
          onSave={async (data) => {
            if (editing.salad) await updateSalad(editing.salad._id, data);
            else await addSalad(data);
            toast.success(editing.salad ? 'Salad updated' : 'Salad added to the menu');
            setEditing(null);
          }}
        />
      )}
    </>
  );
};

/* ------------------------------------------------------------------ */

const SaladModal: React.FC<{
  salad?: AdminSalad;
  categories: string[];
  onClose: () => void;
  onSave: (data: Partial<AdminSalad>) => Promise<void>;
  onDelete?: () => void;
}> = ({ salad, categories, onClose, onSave, onDelete }) => {
  const [f, setF] = useState<Partial<AdminSalad>>(() => salad
    ? { ...salad, ingredients: Array.isArray(salad.ingredients) ? salad.ingredients.join(', ') : salad.ingredients || '', images: salad.images?.length ? salad.images : salad.image ? [salad.image] : [] }
    : { name: '', description: '', price: undefined, originalPrice: undefined, image: '', images: [], rating: 0, reviews: 0, badge: '', category: 'Classic', isActive: true, ingredients: '' });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [error, setError] = useState('');
  const set = <K extends keyof AdminSalad>(k: K, v: AdminSalad[K] | undefined) => setF((p) => ({ ...p, [k]: v }));
  const images = f.images || [];

  const addImage = (url: string) => setF((p) => {
    const list = p.images || [];
    return { ...p, images: list.includes(url) ? list : [...list, url], image: p.image || url };
  });
  const removeImage = (url: string) => setF((p) => {
    const list = (p.images || []).filter((u) => u !== url);
    return { ...p, images: list, image: p.image === url ? list[0] || '' : p.image };
  });
  const moveImage = (url: string, dir: -1 | 1) => setF((p) => {
    const list = [...(p.images || [])];
    const i = list.indexOf(url);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return p;
    [list[i], list[j]] = [list[j], list[i]];
    return { ...p, images: list };
  });

  /** Photos go straight to Cloudinary: saladkaro/salads/<salad name>/ */
  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 10 - images.length);
    e.target.value = '';
    if (!files.length) return;
    let done = 0;
    for (const file of files) {
      setUploading(files.length > 1 ? `${done + 1}/${files.length} · 0%` : '0%');
      try {
        const url = await uploadImage(file, 'salads', {
          name: f.name || 'salad',
          onProgress: (pct) => setUploading(files.length > 1 ? `${done + 1}/${files.length} · ${pct}%` : `${pct}%`),
        });
        addImage(url);
        done += 1;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Upload failed');
        break;
      }
    }
    setUploading(null);
    if (done) toast.success(done > 1 ? `${done} photos uploaded` : 'Photo uploaded');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!f.price || f.price <= 0) { setError('Enter a selling price'); return; }
    if (f.originalPrice && f.originalPrice < f.price) { setError('MRP should be higher than the selling price (or leave it empty)'); return; }
    if (!images.length) { setError('Upload at least one photo of the salad'); return; }
    const primary = f.image && images.includes(f.image) ? f.image : images[0];
    const gallery = [primary, ...images.filter((u) => u !== primary)];
    setSaving(true);
    try {
      await onSave({
        ...f,
        originalPrice: f.originalPrice || undefined,
        ingredients: String(f.ingredients || '').split(',').map((i) => i.trim()).filter(Boolean),
        image: primary,
        images: gallery,
      });
    } catch (err: any) {
      setError(err?.message || 'Could not save salad');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      as="form"
      onSubmit={submit}
      size="xl"
      title={salad ? `Edit ${salad.name}` : 'Add salad'}
      onClose={onClose}
      footer={
        <>
          {onDelete && <Button variant="ghost" className="mr-auto text-red-600 hover:bg-red-50" icon={Trash2} onClick={onDelete}>Delete</Button>}
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>{salad ? 'Save changes' : 'Add to menu'}</Button>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          <Field label="Name"><input className={inputCls} value={f.name || ''} onChange={(e) => set('name', e.target.value)} required maxLength={80} placeholder="e.g. Chaat Salad" /></Field>
          <Field label="Description"><textarea className={`${inputCls} h-24 py-2`} value={f.description || ''} onChange={(e) => set('description', e.target.value)} required maxLength={600} placeholder="What’s in it and why people love it" /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Category">
              <ComboInput ariaLabel="Category" value={f.category || ''} onChange={(v) => set('category', v)} suggestions={categories} required maxLength={40} />
            </Field>
            <Field label="Badge" hint="“Bestseller” shows the star tag">
              <ComboInput ariaLabel="Badge" value={f.badge || ''} onChange={(v) => set('badge', v)} suggestions={BADGES} placeholder="None" maxLength={30} />
            </Field>
            <Field label="Selling price (₹)"><input type="number" min={1} className={inputCls} value={f.price ?? ''} onChange={(e) => set('price', e.target.value === '' ? undefined : Number(e.target.value))} required /></Field>
            <Field label="MRP (₹)" hint="Optional — shows a discount"><input type="number" min={0} className={inputCls} value={f.originalPrice || ''} onChange={(e) => set('originalPrice', e.target.value === '' ? undefined : Number(e.target.value))} /></Field>
          </div>
          <p className="flex items-center gap-1.5 rounded-lg bg-ink-50 px-3 py-2 text-xs text-ink-600">
            <Star className="h-3.5 w-3.5 shrink-0 fill-rating text-rating" />
            {f.reviews ? <>Rated <b className="text-ink-900">{Number(f.rating || 0).toFixed(1)}</b> from {f.reviews} customer rating{f.reviews > 1 ? 's' : ''}.</> : 'No ratings yet.'}
            {' '}The rating comes only from customer reviews — see <Link to="/admin/reviews" className="font-semibold text-brand-700 hover:underline">Reviews</Link>.
          </p>

          <div className="border-t border-ink-200 pt-4">
            <p className="text-[13px] font-semibold text-ink-700">Ingredients & nutrition <span className="font-normal text-ink-400">— optional, shown on the salad page</span></p>
            <Field label="Ingredients (comma separated)" className="mt-3">
              <input className={inputCls} value={String(f.ingredients || '')} onChange={(e) => set('ingredients', e.target.value)} placeholder="Lettuce, Cherry tomato, Cucumber, Feta, Olive oil" />
            </Field>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {NUTRITION.map(([key, label]) => (
                <Field key={key} label={label}>
                  <input type="number" min={0} className={inputCls} value={(f as any)[key] ?? ''} onChange={(e) => setF((p) => ({ ...p, [key]: e.target.value === '' ? null : Number(e.target.value) }))} />
                </Field>
              ))}
              <Field label="Serving size" className="col-span-2 sm:col-span-3"><input className={inputCls} value={f.servingSize || ''} onChange={(e) => set('servingSize', e.target.value)} placeholder="e.g. 350 g bowl" /></Field>
            </div>
          </div>
        </div>

        {/* Images */}
        <div className="space-y-4 lg:border-l lg:border-ink-200 lg:pl-6">
          <div>
            <p className="mb-2 text-[13px] font-semibold text-ink-700">Photos</p>
            <div className="overflow-hidden rounded-xl bg-ink-100">
              <img src={imgUrl(f.image || images[0], 700)} alt="" className="aspect-square w-full object-cover" onError={onImgError} />
            </div>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {images.map((url, i) => (
                <div key={url} className={`group relative aspect-square overflow-hidden rounded-lg border-2 ${f.image === url ? 'border-brand-600' : 'border-transparent'}`}>
                  <button type="button" onClick={() => set('image', url)} className="h-full w-full" title="Set as main photo">
                    <img src={imgUrl(url, 200)} alt="" onError={onImgError} className="h-full w-full object-cover" />
                  </button>
                  <button type="button" onClick={() => removeImage(url)} className="absolute right-0.5 top-0.5 rounded-full bg-ink-900/80 p-0.5 text-white sm:hidden sm:group-hover:block" aria-label="Remove photo"><X className="h-3 w-3" /></button>
                  <div className="absolute inset-x-0 bottom-0 hidden justify-between bg-ink-900/60 p-0.5 group-hover:flex">
                    <button type="button" disabled={i === 0} onClick={() => moveImage(url, -1)} className="rounded p-0.5 text-white disabled:opacity-30" aria-label="Move left"><ArrowLeft className="h-3 w-3" /></button>
                    <button type="button" disabled={i === images.length - 1} onClick={() => moveImage(url, 1)} className="rounded p-0.5 text-white disabled:opacity-30" aria-label="Move right"><ArrowRight className="h-3 w-3" /></button>
                  </div>
                </div>
              ))}
              {images.length < 10 && (
                <label className={`flex aspect-square cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-ink-300 text-ink-500 hover:border-brand-600 hover:text-brand-600 ${uploading ? 'pointer-events-none opacity-70' : ''}`}>
                  {uploading ? <span className="px-1 text-center text-[10px] font-semibold leading-tight">Uploading<br />{uploading}</span> : <><UploadCloud className="h-5 w-5" /><span className="mt-0.5 text-[10px] font-bold">Upload</span></>}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" multiple className="sr-only" onChange={upload} disabled={!!uploading} />
                </label>
              )}
            </div>
            <p className="mt-1.5 text-xs text-ink-500">Tap a photo to make it the main one. Photos are stored on Cloudinary in <b>salads/{(f.name || 'salad').toLowerCase().replace(/[^a-z0-9]+/g, '_')}</b>. Square photos look best.</p>
          </div>

          <Field label="Or paste an image link (https)">
            <input className={inputCls} placeholder="https://res.cloudinary.com/…" onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              const el = e.target as HTMLInputElement;
              const v = el.value.trim();
              if (!/^https:\/\//i.test(v)) { toast.error('Paste a full https:// image link'); return; }
              addImage(v);
              el.value = '';
            }} />
          </Field>

          <div className="border-t border-ink-200">
            <ToggleRow label="Live on menu" description="Customers can see and order it" checked={f.isActive !== false} onChange={(v) => set('isActive', v)} />
          </div>
        </div>
      </div>
      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
    </Modal>
  );
};

export default AdminSalads;
