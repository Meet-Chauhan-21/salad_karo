import React from 'react';
import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import SaladCard, { SaladCardSkeleton } from '@/components/store/SaladCard';
import { useLikes } from '@/contexts/LikesContext';
import { useAuth } from '@/contexts/AuthContext';
import { useSalads } from '@/hooks/useSalads';
import { useStoreSettings } from '@/hooks/useStoreSettings';
import { useAskConfirm } from '@/components/common/ConfirmDialog';

const Likes: React.FC = () => {
  const { likedProductIds, clearAllLikes } = useLikes();
  const { isLoggedIn } = useAuth();
  const { products, loading } = useSalads();
  const { settings } = useStoreSettings();
  const liked = products.filter((p) => likedProductIds.has(p.id));
  const { ask, dialog } = useAskConfirm();

  return (
    <div className="min-h-screen bg-white">
      <Header />
      <main className="container-page py-6 md:py-10">
        <div className="mb-2 flex items-end justify-between gap-4">
          <div>
            <h1 className="section-title">Favourites</h1>
            {liked.length > 0 && <p className="section-sub">{liked.length} saved salad{liked.length !== 1 ? 's' : ''}</p>}
          </div>
          {liked.length > 0 && (
            <button onClick={async () => (await ask({ title: 'Remove all favourites?', confirmLabel: 'Remove all', tone: 'danger' })) && clearAllLikes()} className="btn-link !text-ink-500">Clear all</button>
          )}
        </div>

        {!isLoggedIn ? (
          <div className="py-16 text-center">
            <Heart className="mx-auto h-12 w-12 text-ink-300" strokeWidth={1.5} />
            <p className="mt-3 text-lg font-bold text-ink-900">Login to see your favourites</p>
            <Link to="/login" state={{ from: '/likes' }} className="btn btn-md btn-primary mt-5">Login</Link>
          </div>
        ) : loading ? (
          <div className="md:grid md:grid-cols-3 md:gap-6">{[0, 1, 2].map((i) => <SaladCardSkeleton key={i} />)}</div>
        ) : liked.length === 0 ? (
          <div className="py-16 text-center">
            <Heart className="mx-auto h-12 w-12 text-ink-300" strokeWidth={1.5} />
            <p className="mt-3 text-lg font-bold text-ink-900">No favourites yet</p>
            <p className="mt-1 text-sm text-ink-500">Tap the heart on any salad to save it here.</p>
            <Link to="/menu" className="btn btn-md btn-primary mt-5">Browse menu</Link>
          </div>
        ) : (
          <>
            <div className="md:hidden">{liked.map((p) => <SaladCard key={p.id} product={p} variant="list" storeOpen={settings.isStoreOpen} />)}</div>
            <div className="hidden gap-x-6 gap-y-10 pt-4 md:grid md:grid-cols-3 lg:grid-cols-4">
              {liked.map((p) => <SaladCard key={p.id} product={p} variant="grid" storeOpen={settings.isStoreOpen} />)}
            </div>
          </>
        )}
      </main>
      <Footer />
      {dialog}
    </div>
  );
};

export default Likes;
