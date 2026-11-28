import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Star } from 'lucide-react';
import { toast } from 'sonner';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import { imgUrl, onImgError } from '@/lib/image';
import type { PublicReview } from './SaladReviews';

interface OwnReview extends PublicReview {
  status: 'published' | 'hidden';
}

interface OrderReviewItem {
  saladId: string;
  name: string;
  image: string;
  review: OwnReview | null;
}

interface OrderReviews {
  canReview: boolean;
  items: OrderReviewItem[];
}

const STAR_LABELS = ['', 'Terrible', 'Bad', 'Okay', 'Good', 'Loved it!'];
const MAX_LEN = 500;

const StarPicker: React.FC<{ value: number; onChange: (n: number) => void; label: string }> = ({ value, onChange, label }) => {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="flex items-center gap-0.5" onMouseLeave={() => setHover(0)} role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(n)}
          className="rounded-md p-0.5 transition-transform hover:scale-110"
        >
          <Star className={`h-7 w-7 ${n <= shown ? 'fill-[#F5A623] text-[#F5A623]' : 'text-ink-300'}`} strokeWidth={1.5} />
        </button>
      ))}
      {shown > 0 && <span className="ml-1.5 text-sm font-bold text-ink-800">{STAR_LABELS[shown]}</span>}
    </div>
  );
};

const SaladRow: React.FC<{ orderId: string; item: OrderReviewItem; onSaved: (review: OwnReview) => void }> = ({ orderId, item, onSaved }) => {
  const review = item.review;
  const [editing, setEditing] = useState(!review);
  const [stars, setStars] = useState(review?.stars || 0);
  const [comment, setComment] = useState(review?.comment || '');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!stars) return;
    setSaving(true);
    try {
      const data = await apiJson<{ review: OwnReview; message: string }>(API_ENDPOINTS.REVIEWS, {
        method: 'POST',
        body: { saladId: item.saladId, orderId, stars, comment: comment.trim() },
      });
      onSaved(data.review);
      setEditing(false);
      toast.success(data.message || 'Thanks for your review!');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Could not save your review');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = () => {
    setStars(review?.stars || 0);
    setComment(review?.comment || '');
    setEditing(true);
  };

  return (
    <li className="py-4 first:pt-1 last:pb-0">
      <div className="flex items-center gap-3">
        <img src={imgUrl(item.image, 120)} alt="" onError={onImgError} className="h-12 w-12 shrink-0 rounded-xl bg-ink-100 object-cover" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-ink-900">{item.name}</p>
          {review && !editing && (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-500">
              <span className="inline-flex gap-0.5" aria-label={`${review.stars} out of 5 stars`}>
                {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`h-3.5 w-3.5 ${n <= review.stars ? 'fill-[#F5A623] text-[#F5A623]' : 'fill-ink-200 text-ink-200'}`} strokeWidth={0} />)}
              </span>
              {review.status === 'hidden' ? 'Hidden by the store' : review.comment ? 'Your review' : 'Your rating'}
            </p>
          )}
        </div>
        {review && !editing && (
          <button type="button" onClick={startEdit} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-[13px] font-bold text-brand-700 hover:bg-brand-50">
            <Pencil className="h-3.5 w-3.5" /> {review.comment ? 'Edit' : 'Write a review'}
          </button>
        )}
      </div>

      {review && !editing && review.comment && (
        <p className="mt-2 whitespace-pre-line rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-700">{review.comment}</p>
      )}

      {editing && (
        <div className="mt-3">
          <StarPicker value={stars} onChange={setStars} label={`Rate ${item.name}`} />
          {stars > 0 && (
            <div className="mt-2 animate-fade-in">
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value.slice(0, MAX_LEN))}
                rows={3}
                placeholder="What did you like? Taste, freshness, portion… (optional)"
                aria-label={`Review of ${item.name}`}
                className="w-full resize-none rounded-xl border border-ink-200 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <button type="button" onClick={save} disabled={saving} className="btn btn-md btn-primary">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />} {review ? 'Update review' : 'Submit review'}
                </button>
                {review && <button type="button" onClick={() => setEditing(false)} className="btn btn-md btn-secondary">Cancel</button>}
                <span className="ml-auto text-xs text-ink-400">{comment.length}/{MAX_LEN}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  );
};

/** "Rate the salads" card on a delivered order: one row per salad, each with its own review. */
const RateSalads: React.FC<{ orderId: string; refreshKey?: string }> = ({ orderId, refreshKey = '' }) => {
  const qc = useQueryClient();
  const key = ['order-reviews', orderId, refreshKey];
  const { data } = useQuery({
    queryKey: key,
    queryFn: () => apiJson<OrderReviews>(API_ENDPOINTS.ORDER_REVIEWS(orderId)),
    staleTime: 60 * 1000,
  });

  if (!data?.canReview || !data.items.length) return null;

  const onSaved = (saladId: string) => (review: OwnReview) => {
    qc.setQueryData<OrderReviews>(key, (old) => old && ({ ...old, items: old.items.map((i) => (i.saladId === saladId ? { ...i, review } : i)) }));
    qc.invalidateQueries({ queryKey: ['salad-reviews', saladId] });
    qc.invalidateQueries({ queryKey: ['salads'] });
  };

  const done = data.items.filter((i) => i.review?.comment).length;
  return (
    <section className="mt-4 rounded-2xl bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-ink-900">Rate the salads</h2>
          <p className="text-sm text-ink-500">Your review shows on the salad’s page and helps others choose.</p>
        </div>
        {data.items.length > 1 && <span className="shrink-0 rounded-full bg-ink-100 px-2 py-0.5 text-xs font-bold text-ink-600">{done}/{data.items.length}</span>}
      </div>
      <ul className="mt-3 divide-y divide-ink-100">
        {data.items.map((i) => (
          <SaladRow key={`${i.saladId}-${i.review?._id || 'new'}`} orderId={orderId} item={i} onSaved={onSaved(i.saladId)} />
        ))}
      </ul>
    </section>
  );
};

export default RateSalads;
