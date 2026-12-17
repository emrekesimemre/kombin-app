import { CollageButton } from '../CollageExportModal';
import { useState } from 'react';
import { FavoritesSkeleton } from '../Skeleton';
import { DeleteDialog } from './ActionDialog';
import { LoadError } from './LoadError';
import { ClothImage } from './ClothImage';
import { Hand, Heart, Sparkles, Trash2 } from 'lucide-react';
import { categoryName } from '@/lib/categories';
import type { FavoriteItem } from './types';

export default function FavoritesTab({ isLoadingFavorites, favoritesError, onRetry, onDelete, favorites }: {
  isLoadingFavorites: boolean;
  favoritesError: string | null;
  onRetry: () => void;
  onDelete: (id: string) => Promise<void>;
  favorites: FavoriteItem[];
}) {
  const [deleting, setDeleting] = useState<string | null>(null);
  return (
    <section className="flow">
      {favoritesError ? <LoadError message={favoritesError} retry={onRetry} /> :
        isLoadingFavorites ? <FavoritesSkeleton /> : favorites.length === 0 ? (
        <p className="tip"><Heart size={20} />Henüz favori kombinin yok.</p>
      ) : favorites.map(favorite => {
        const manual = favorite.explanation?.includes('Benim seçimim');
        return (
          <article key={favorite._id} className="panel flow">
            <div className="card-heading">
              <h2>{manual ? <Hand /> : <Sparkles />}{favorite.mood}</h2>
              <button className="icon-action" aria-label="Favorilerden kaldır" aria-haspopup="dialog"
                onClick={() => setDeleting(favorite._id)}><Trash2 size={17} /></button>
            </div>
            <div className="pieces small">
              {favorite.clothIds.map(item => (
                <figure key={item._id}>
                  <ClothImage src={item.imageUrl} alt={categoryName(item.category)} />
                  <figcaption>{categoryName(item.category)}</figcaption>
                </figure>
              ))}
            </div>
            {!favorite.clothIds.length && <p>Bu parçalar artık dolabında yok.</p>}
            <CollageButton pieces={favorite.clothIds} title={favorite.mood} />
            <p className="muted">{manual ? 'Kendi seçimim' : favorite.explanation}</p>
          </article>
        );
      })}
      {deleting && <DeleteDialog kind="favorite" onClose={() => setDeleting(null)} onConfirm={() => onDelete(deleting)} />}
    </section>
  );
}
