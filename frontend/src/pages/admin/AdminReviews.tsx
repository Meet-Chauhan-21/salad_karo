import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, MessageSquareReply, MessageSquareText, RefreshCw, Search, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  PageHeader, Button, Badge, EmptyState, Modal, Segmented, Pagination, usePagination, inputCls, formatDate, shortId,
} from '@/components/admin/AdminUI';
import { Select } from '@/components/admin/Dropdown';
import { ActionMenu } from '@/components/admin/Dropdown';
import { useConfirm } from '@/components/admin/Confirm';
import { useAdminData } from '@/contexts/AdminDataContext';
import { useAuth } from '@/contexts/AuthContext';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { imgUrl, onImgError } from '@/lib/image';

interface AdminReview {
  _id: string;
  salad: { _id: string; name: string; image: string };
  customer: { _id: string; name: string; email: string; phone: string };
  userName: string;
  order?: string;
  stars: number;
  comment: string;
  status: 'published' | 'hidden';
  source: 'customer' | 'order';
  reply?: { text: string; at: string; by?: string };
  createdAt: string;
  editedAt?: string;
}

interface ReviewsResponse {
  reviews: AdminReview[];
  counts: { all: number; published: number; hidden: number; withText: number; low: number };
  average: number;
}

type StatusFilter = 'all' | 'published' | 'hidden';

const CARD = 'min-w-0 rounded-[20px] bg-white';

const STAR_OPTIONS = [
  { value: '', label: 'All ratings' },
  ...[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} star${n > 1 ? 's' : ''}` })),
];

const StarsPill: React.FC<{ stars: number }> = ({ stars }) => (
  <span className={`inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-bold text-white ${stars >= 3 ? 'bg-rating' : stars === 2 ? 'bg-[#E8800B]' : 'bg-red-600'}`}>
    {stars}
    <Star className="h-2.5 w-2.5 fill-white" strokeWidth={0} />
  </span>
);

const Stat: React.FC<{ label: string; value: React.ReactNode; hint?: string }> = ({ label, value, hint }) => (
  <div className="min-w-0 sm:border-l sm:border-ink-100 sm:px-5 sm:first:border-l-0 sm:first:pl-0">
    <p className="truncate text-xs font-semibold text-ink-500">{label}</p>
    <p className="mt-1 text-2xl font-extrabold tabular-nums text-ink-900">{value}</p>
    {hint && <p className="mt-0.5 text-xs text-ink-500">{hint}</p>}
  </div>
);

const AdminReviews: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const confirm = useConfirm();
  const { salads, fetchSalads } = useAdminData();

  const [status, setStatus] = useState<StatusFilter>('all');
  const [stars, setStars] = useState('');
  const [saladId, setSaladId] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [data, setData] = useState<ReviewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [replyFor, setReplyFor] = useState<AdminReview | null>(null);
  const [replyText, setReplyText] = useState('');
  const [savingReply, setSavingReply] = useState(false);

  // Search as you type, without a request per key press
  useEffect(() => { const t = setTimeout(() => setQ(search.trim()), 350); return () => clearTimeout(t); }, [search]);
  useEffect(() => { fetchSalads().catch(() => { /* the salad filter just stays empty */ }); }, [fetchSalads]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status !== 'all') params.set('status', status);
      if (stars) params.set('stars', stars);
      if (saladId) params.set('saladId', saladId);
      if (q) params.set('q', q);
      setData(await apiJson<ReviewsResponse>(`${API_ENDPOINTS.ADMIN_REVIEWS}?${params}`));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not load reviews');
    } finally {
      setLoading(false);
    }
  }, [status, stars, saladId, q]);

  useEffect(() => { load(); }, [load]);

  const reviews = useMemo(() => data?.reviews || [], [data]);
  const pager = usePagination(reviews, { pageSize: 20, resetKey: `${status}|${stars}|${saladId}|${q}` });
  const counts = data?.counts;

  const saladOptions = useMemo(
    () => [{ value: '', label: 'All salads' }, ...[...salads].sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ value: s._id, label: s.name }))],
    [salads],
  );

  const patch = async (review: AdminReview, body: { status?: AdminReview['status']; reply?: string }) => {
    const res = await apiJson<{ review: AdminReview; message: string }>(API_ENDPOINTS.ADMIN_REVIEW(review._id), { method: 'PATCH', body });
    toast.success(res.message);
    return res.review;
  };

  const toggleHidden = async (review: AdminReview) => {
    const next = review.status === 'hidden' ? 'published' : 'hidden';
    if (next === 'hidden' && !(await confirm({
      title: 'Hide this review?',
      description: 'It will disappear from the salad page and stop counting in the salad’s rating. You can show it again any time.',
      confirmLabel: 'Hide review',
    }))) return;
    setBusyId(review._id);
    try {
      await patch(review, { status: next });
      await load(); // counts and the salad's average change too
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not update the review');
    } finally {
      setBusyId('');
    }
  };

  const remove = async (review: AdminReview) => {
    if (!(await confirm({
      title: 'Delete this review permanently?',
      description: 'This cannot be undone. To take it off the store but keep it, use “Hide” instead.',
      confirmLabel: 'Delete',
      tone: 'danger',
    }))) return;
    setBusyId(review._id);
    try {
      const res = await apiJson<{ message: string }>(API_ENDPOINTS.ADMIN_REVIEW(review._id), { method: 'DELETE' });
      toast.success(res.message);
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not delete the review');
    } finally {
      setBusyId('');
    }
  };

  const openReply = (review: AdminReview) => { setReplyFor(review); setReplyText(review.reply?.text || ''); };

  const saveReply = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!replyFor) return;
    setSavingReply(true);
    try {
      const updated = await patch(replyFor, { reply: replyText.trim() });
      setData((d) => d && ({ ...d, reviews: d.reviews.map((r) => (r._id === updated._id ? updated : r)) }));
      setReplyFor(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save the reply');
    } finally {
      setSavingReply(false);
    }
  };

  const filtered = status !== 'all' || !!stars || !!saladId || !!q;

  return (
    <>
      <PageHeader
        title="Reviews"
        description="What customers say about your salads. Hidden reviews don’t show on the store or count in ratings."
        actions={<Button variant="secondary" icon={RefreshCw} onClick={load} loading={loading}>Refresh</Button>}
      />

      {/* Summary */}
      <section className={`${CARD} grid grid-cols-2 gap-y-5 p-5 sm:grid-cols-4 sm:p-6`}>
        <Stat
          label="Average rating"
          value={counts?.published ? <span className="inline-flex items-center gap-1.5">{(data?.average || 0).toFixed(1)} <Star className="h-5 w-5 fill-[#F5A623] text-[#F5A623]" /></span> : '—'}
          hint="Across all salads"
        />
        <Stat label="Ratings" value={(counts?.published || 0).toLocaleString('en-IN')} hint="Shown on the store" />
        <Stat label="Written reviews" value={(counts?.withText || 0).toLocaleString('en-IN')} hint={`${counts?.low || 0} with 1–2 stars`} />
        <Stat label="Hidden" value={(counts?.hidden || 0).toLocaleString('en-IN')} hint="Not visible to customers" />
      </section>

      {/* Filters */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Segmented
          value={status}
          onChange={(v) => setStatus(v as StatusFilter)}
          items={[
            { value: 'all', label: `All${counts ? ` · ${counts.all}` : ''}` },
            { value: 'published', label: `Visible${counts ? ` · ${counts.published}` : ''}` },
            { value: 'hidden', label: `Hidden${counts ? ` · ${counts.hidden}` : ''}` },
          ]}
        />
        <div className="w-40"><Select ariaLabel="Filter by stars" value={stars} onChange={setStars} options={STAR_OPTIONS} /></div>
        <div className="w-52"><Select ariaLabel="Filter by salad" value={saladId} onChange={setSaladId} options={saladOptions} /></div>
        <label className="relative min-w-[200px] flex-1">
          <span className="sr-only">Search reviews</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search review text or customer" className={`${inputCls} pl-9`} />
        </label>
      </div>

      {/* List */}
      <section className={`${CARD} mt-4 overflow-hidden`}>
        {loading && !data ? (
          <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-ink-50" />)}</div>
        ) : !reviews.length ? (
          <EmptyState
            icon={MessageSquareText}
            title={filtered ? 'No reviews match these filters' : 'No reviews yet'}
            description={filtered ? 'Try another rating, salad or search.' : 'Customers can rate and review salads from their order page after delivery.'}
          />
        ) : (
          <>
            <ul className="divide-y divide-ink-100">
              {pager.pageItems.map((r) => {
                const contact = r.customer.phone ? `+91 ${r.customer.phone}` : r.customer.email;
                return (
                  <li key={r._id} className={`flex gap-4 px-5 py-4 ${r.status === 'hidden' ? 'bg-ink-50/60' : ''}`}>
                    <img src={imgUrl(r.salad.image, 120)} alt="" onError={onImgError} className={`h-12 w-12 shrink-0 rounded-xl bg-ink-100 object-cover ${r.status === 'hidden' ? 'opacity-60' : ''}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StarsPill stars={r.stars} />
                        <span className="truncate text-sm font-bold text-ink-900">{r.salad.name}</span>
                        {r.status === 'hidden' && <Badge color="slate"><EyeOff className="h-3 w-3" /> Hidden</Badge>}
                        {r.source === 'order' && <Badge color="blue">From order rating</Badge>}
                      </div>
                      {r.comment
                        ? <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink-800">{r.comment}</p>
                        : <p className="mt-1.5 text-sm italic text-ink-400">Stars only — no written review</p>}
                      <p className="mt-1.5 text-xs text-ink-500">
                        <Link to={`/admin/users/${r.customer._id}`} className="font-semibold text-ink-700 hover:text-brand-700">{r.customer.name || r.userName}</Link>
                        {contact && <> · {contact}</>} · {formatDate(r.createdAt)}{r.editedAt ? ' · edited' : ''}{r.order ? ` · Order ${shortId(r.order)}` : ''}
                      </p>
                      {r.reply && (
                        <div className="mt-2.5 rounded-xl bg-ink-50 px-3.5 py-2.5">
                          <p className="text-xs font-bold text-ink-700">Your reply{r.reply.by ? ` · ${r.reply.by}` : ''}</p>
                          <p className="mt-0.5 whitespace-pre-line text-sm text-ink-600">{r.reply.text}</p>
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-start gap-1">
                      {r.comment && (
                        <Button variant="secondary" size="xs" icon={MessageSquareReply} onClick={() => openReply(r)} className="hidden sm:inline-flex">
                          {r.reply ? 'Edit reply' : 'Reply'}
                        </Button>
                      )}
                      <ActionMenu
                        ariaLabel={`Actions for review by ${r.userName}`}
                        disabled={busyId === r._id}
                        items={[
                          { label: r.reply ? 'Edit reply' : 'Reply', icon: MessageSquareReply, onClick: () => openReply(r), hidden: !r.comment },
                          { label: r.status === 'hidden' ? 'Show on store' : 'Hide from store', icon: r.status === 'hidden' ? Eye : EyeOff, onClick: () => toggleHidden(r) },
                          { label: 'Delete permanently', icon: Trash2, onClick: () => remove(r), danger: true, hidden: !isSuperAdmin },
                        ]}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
            {pager.pages > 1 && (
              <Pagination page={pager.page} pages={pager.pages} total={pager.total} pageSize={pager.pageSize} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize} label="reviews" />
            )}
          </>
        )}
      </section>
      {reviews.length >= 300 && <p className="mt-2 text-xs text-ink-500">Showing the newest 300 — use the filters to find older reviews.</p>}

      {replyFor && (
        <Modal
          as="form"
          onSubmit={saveReply}
          title={replyFor.reply ? 'Edit your reply' : 'Reply to review'}
          description="Your reply is shown under the review on the salad page."
          onClose={() => setReplyFor(null)}
          footer={(
            <>
              {replyFor.reply && <Button variant="ghost" onClick={() => setReplyText('')} className="sm:mr-auto">Clear reply</Button>}
              <Button variant="secondary" onClick={() => setReplyFor(null)}>Cancel</Button>
              <Button type="submit" loading={savingReply}>{replyText.trim() ? 'Save reply' : 'Remove reply'}</Button>
            </>
          )}
        >
          <div className="rounded-xl bg-ink-50 px-3.5 py-3">
            <div className="flex items-center gap-2"><StarsPill stars={replyFor.stars} /><span className="text-sm font-bold text-ink-900">{replyFor.userName}</span><span className="text-xs text-ink-500">on {replyFor.salad.name}</span></div>
            <p className="mt-1.5 whitespace-pre-line text-sm text-ink-700">{replyFor.comment}</p>
          </div>
          <label className="mt-4 block">
            <span className="field-label">Your reply</span>
            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value.slice(0, 500))}
              rows={4}
              autoFocus
              placeholder="Thank the customer, or explain what you’ll improve…"
              className="field min-h-[110px] resize-y py-2"
            />
            <span className="mt-1 block text-right text-xs text-ink-400">{replyText.length}/500</span>
          </label>
        </Modal>
      )}
    </>
  );
};

export default AdminReviews;
