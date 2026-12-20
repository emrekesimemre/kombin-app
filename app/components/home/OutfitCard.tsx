import { pieceLabel } from '@/lib/wearMode';
import { CollageButton } from '../CollageExportModal';
import { WearButton } from './WearButton';
import type { Activity } from '@/app/hooks/useActivity';
import { Heart } from 'lucide-react';
import { sortOutfitPieces } from '@/lib/categories';
import { ClothImage } from './ClothImage';
import type { ClothItem, OutfitResult } from './types';

export function OutfitCard({ mood, outfitResult, clothes, onSaveFavorite, activity, isSaving }: {
  mood: string;
  outfitResult: OutfitResult;
  clothes: ClothItem[];
  onSaveFavorite: () => void;
  activity: Activity;
  isSaving: boolean;
}) {
  const pieces = sortOutfitPieces(outfitResult.outfit.flatMap(item => clothes.find(piece => piece._id === item._id) ?? []));
  return (
    <article className="panel flow">
      <p>{outfitResult.explanation}</p>
      <div className={pieces.length === 4 ? 'pieces grid-two' : 'pieces'}>
        {pieces.map(cloth => {
          const label = pieceLabel(cloth);
          return (
            <figure key={cloth._id}>
              <ClothImage src={cloth.imageUrl} alt={label} />
              <figcaption>{label}</figcaption>
            </figure>
          );
        })}
      </div>
      <button className="secondary" disabled={isSaving} onClick={onSaveFavorite}><Heart />Kombini kaydet</button>
      <CollageButton pieces={pieces} title={mood} />
      <WearButton activity={activity} ids={outfitResult.outfit.map(item => item._id)} />
    </article>
  );
}
