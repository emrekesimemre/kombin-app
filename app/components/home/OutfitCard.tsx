import { WearButton } from './WearButton';
import type { Activity } from '@/app/hooks/useActivity';
import { Heart } from 'lucide-react';
import { categoryName } from '@/lib/categories';
import { ClothImage } from './ClothImage';
import type { ClothItem, OutfitResult } from './types';

export function OutfitCard({ outfitResult, clothes, onSaveFavorite, activity, isSaving }: {
  outfitResult: OutfitResult;
  clothes: ClothItem[];
  onSaveFavorite: () => void;
  activity: Activity;
  isSaving: boolean;
}) {
  return (
    <article className="panel flow">
      <p>{outfitResult.explanation}</p>
      <div className="pieces">
        {outfitResult.outfit.map(item => {
          const cloth = clothes.find(piece => piece._id === item._id);
          if (!cloth) return null;
          const label = categoryName(cloth.category);
          return (
            <figure key={item._id}>
              <ClothImage src={cloth.imageUrl} alt={label} />
              <figcaption>{label}</figcaption>
            </figure>
          );
        })}
      </div>
      <button className="secondary" disabled={isSaving} onClick={onSaveFavorite}><Heart />Kombini kaydet</button>
      <WearButton activity={activity} ids={outfitResult.outfit.map(item => item._id)} />
    </article>
  );
}
