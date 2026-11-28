import React, { useState } from 'react';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { BadgeCheck, Loader2, MessageSquareText, Star } from 'lucide-react';
import { API_ENDPOINTS, apiJson } from '@/lib/api';

export interface PublicReview {
  _id: string;
  userName: string;
  stars: number;
  comment: string;
  reply?: { text: string; at: string };
  createdAt: string;
  edited?: boolean;
}

export interface RatingSummary {
  average: number;
  count: number;
  withText: number;
  distribution: Record<string, number>;
}

interface ReviewsPage {
  summary: RatingSummary;
  reviews: PublicReview[];
  page: number;
  hasMore: boolean;
}

type Sort = 'recent' | 'high' | 'low';
const SORTS: { value: Sort; label: string }[] = [
  { value: 'recent', label: 'Most recent' },
  { value: 'high', label: 'Highest rated' },
  { value: 'low', label: 'Lowest rated' },
];

const dateLabel = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Row of five stars, filled to the rating. */
export const StarRow: React.FC<{ value: number; size?: string; className?: string }> = ({ value, size = 'h-4 w-4', className = '' }) => (
  <span className={`inline-flex items-center gap-0.5 ${className}`} role="img" aria-label={`${value} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((n) => (
      <Star key={n} className={`${size} ${n <= Math.round(value) ? 'fill-[#F5A623] text-[#F5A623]' : 'fill-ink-200 text-ink-200'}`} strokeWidth={0} />
    ))}
  </span>
);

/** Small green pill with the review's own stars (same look as the menu rating pill). */
const StarsPill: React.FC<{ stars: number }> = ({ stars }) => (
  <span className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-bold text-white ${stars >= 3 ? 'bg-rating' : stars === 2 ? 'bg-[#E8800B]' : 'bg-red-600'}`}>
    {stars}
    <Star className="h-2.5 w-2.5 fill-white" strokeWidth={0} />
  </span>
);

const ReviewItem: React.FC<{ review: PublicReview }> = ({ review }) => (
  <li className="py-5 first:pt-2">
    <div className="flex items-center gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-100 text-sm font-extrabold text-ink-700" aria-hidden>
        {review.userName.charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-ink-900">{review.userName}</p>
        <p className="flex items-center gap-1 text-xs text-ink-500">
          <BadgeCheck className="h-3.5 w-3.5 text-brand-600" /> Ordered this salad · {dateLabel(review.createdAt)}{review.edited ? ' · edited' : ''}
        </p>
      </div>
      <StarsPill stars={review.stars} />
    </div>
    <p className="mt-2.5 whitespace-pre-line text-[15px] leading-relaxed text-ink-700">{review.comment}</p>
    {review.reply && (
      <div className="mt-3 rounded-xl bg-ink-50 px-3.5 py-3">
        <p className="text-xs font-bold text-ink-800">Reply from Salad Karo</p>
        <p className="mt-1 whitespace-pre-line text-sm text-ink-600">{review.reply.text}</p>
      </div>
    )}
  </li>
);

/** "Ratings & reviews" block on the salad page: summary, star breakdown and the written reviews. */
const SaladReviews: React.FC<{ saladId: string; className?: string }> = ({ saladId, className = '' }) => {
  const [sort, setSort] = useState<Sort>('recent');
  const query = useInfiniteQuery({
    queryKey: ['salad-reviews', saladId, sort],
    queryFn: ({ pageParam }) => apiJson<ReviewsPage>(`${API_ENDPOINTS.SALAD_REVIEWS(saladId)}?sort=${sort}&page=${pageParam}&limit=6`),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    staleTime: 60 * 1000,
    enabled: !!saladId,
    // Changing the sort keeps the summary on screen instead of flashing a skeleton
    placeholderData: keepPreviousData,
  });

  const summary = query.data?.pages[0]?.summary;
  const reviews = query.data?.pages.flatMap((p) => p.reviews) || [];
  const count = summary?.count || 0;

  return (
    <section id="reviews" className={`scroll-mt-24 ${className}`} aria-labelledby="reviews-title">
      <h2 id="reviews-title" className="section-title">Ratings &amp; reviews</h2>

      {query.isLoading ? (
        <div className="mt-5 h-32 animate-pulse rounded-2xl bg-ink-50" />
      ) : query.isError ? (
        <p className="mt-4 text-sm text-ink-500">Reviews could not be loaded right now.</p>
      ) : !count ? (
        <div className="mt-4 flex items-start gap-3 rounded-2xl bg-ink-50 p-4">
          <MessageSquareText className="mt-0.5 h-5 w-5 shrink-0 text-ink-400" />
          <div className="text-sm">
            <p className="font-bold text-ink-900">No ratings yet</p>
            <p className="text-ink-500">Order this salad and be the first to rate it — you can review it from your order page after delivery.</p>
          </div>
        </div>
      ) : (
        <div className="mt-5 md:grid md:grid-cols-[280px_1fr] md:gap-10 lg:grid-cols-[320px_1fr]">
          {/* Summary */}
          <div className="md:sticky md:top-24 md:self-start">
            <div className="flex items-center gap-4">
              <p className="text-5xl font-extrabold leading-none tracking-tight text-ink-900">{summary!.average.toFixed(1)}</p>
              <div>
                <StarRow value={summary!.average} size="h-5 w-5" />
                <p className="mt-1 text-sm text-ink-500">
                  {count.toLocaleString('en-IN')} rating{count !== 1 ? 's' : ''} · {summary!.withText.toLocaleString('en-IN')} review{summary!.withText !== 1 ? 's' : ''}
                </p>
              </div>
            </div>
            <ul className="mt-4 space-y-1.5" aria-label="Ratings by stars">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = summary!.distribution[n] || 0;
                return (
                  <li key={n} className="flex items-center gap-2.5 text-sm">
                    <span className="flex w-7 items-center gap-0.5 text-ink-600">{n}<Star className="h-3 w-3 fill-ink-400 text-ink-400" strokeWidth={0} /></span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-ink-100">
                      <span className="block h-full rounded-full bg-rating" style={{ width: `${count ? (c / count) * 100 : 0}%` }} />
                    </span>
                    <span className="w-8 text-right tabular-nums text-ink-500">{c}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-4 text-xs text-ink-500">Only customers who ordered this salad can rate it.</p>
          </div>

          {/* Written reviews */}
          <div className="mt-6 min-w-0 md:mt-0">
            {summary!.withText > 1 && (
              <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="group" aria-label="Sort reviews">
                {SORTS.map((s) => (
                  <button key={s.value} type="button" onClick={() => setSort(s.value)} aria-pressed={sort === s.value} className={`chip ${sort === s.value ? 'chip-active' : ''}`}>
                    {s.label}
                  </button>
                ))}
              </div>
            )}
            {!reviews.length ? (
              <p className="mt-2 rounded-2xl bg-ink-50 p-4 text-sm text-ink-500">No written reviews yet — customers have only left star ratings so far.</p>
            ) : (
              <ul className="mt-2 divide-y divide-ink-100">
                {reviews.map((r) => <ReviewItem key={r._id} review={r} />)}
              </ul>
            )}
            {query.hasNextPage && (
              <button type="button" onClick={() => query.fetchNextPage()} disabled={query.isFetchingNextPage} className="btn btn-md btn-secondary mt-2 w-full sm:w-auto">
                {query.isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin" />} Show more reviews
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

export default SaladReviews;
