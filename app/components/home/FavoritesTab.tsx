import { CollageButton } from '../CollageExportModal';
import { useState } from 'react';
import { FavoritesSkeleton } from '../Skeleton';
import { DeleteDialog } from './ActionDialog';
import { LoadError } from './LoadError';
import { ClothImage } from './ClothImage';
import { WearButton } from './WearButton';
import { Hand, Heart, Sparkles, Trash2 } from 'lucide-react';
import type { Activity } from '@/app/hooks/useActivity';
import { categoryName } from '@/lib/categories';
import { validFavoritePieces } from '@/lib/wardrobeInsights';
import type { FavoriteItem } from './types';

export default function FavoritesTab({
  isLoadingFavorites,
  favoritesError,
  onRetry,
  onDelete,
  favorites,
  activity,
  onGenerate,
}: {
  isLoadingFavorites: boolean;
  favoritesError: string | null;
  onRetry: () => void;
  onDelete: (id: string) => Promise<void>;
  favorites: FavoriteItem[];
  activity: Activity;
  onGenerate: () => void;
}) {
  const [deleting, setDeleting] = useState<string | null>(null);
  return (
    <section className="flow">
      {favoritesError ? <LoadError message={favoritesError} retry={onRetry} /> :
        isLoadingFavorites ? <FavoritesSkeleton /> : favorites.length === 0 ? (
        <div className="panel state-card">
          <Heart size={32} />
          <h2>Henüz favori kombinin yok.</h2>
          <p className="muted">Beğendiğin kombinleri kaydettiğinde burada görebilirsin.</p>
          <button type="button" className="primary" onClick={onGenerate}><Sparkles />Kombin oluştur</button>
        </div>
      ) : favorites.map(favorite => {
        const manual = favorite.explanation?.includes('Benim seçimim');
        const pieces = validFavoritePieces(favorite.clothIds);
        const title = favorite.mood?.trim() || 'Favori kombin';
        return (
          <article key={favorite._id} className="panel flow">
            <div className="card-heading">
              <h2>{manual ? <Hand /> : <Sparkles />}{title}</h2>
              <button className="icon-action" aria-label="Favorilerden kaldır" aria-haspopup="dialog"
                onClick={() => setDeleting(favorite._id)}><Trash2 size={17} /></button>
            </div>
            {pieces.length > 0 ? (
              <div className="pieces small">
                {pieces.map(item => (
                  <figure key={item._id}>
                    <ClothImage src={item.imageUrl} alt={categoryName(item.category)} />
                    <figcaption>{categoryName(item.category)}</figcaption>
                  </figure>
                ))}
              </div>
            ) : <p className="muted">Bu parçalar artık dolabında yok.</p>}
            <CollageButton pieces={pieces} title={title} />
            {pieces.length > 0 && <WearButton ids={pieces.map(item => item._id)} activity={activity} />}
            <p className="muted">{manual ? 'Kendi seçimim' : favorite.explanation}</p>
          </article>
        );
      })}
      {deleting && <DeleteDialog kind="favorite" onClose={() => setDeleting(null)} onConfirm={() => onDelete(deleting)} />}
    </section>
  );
}
