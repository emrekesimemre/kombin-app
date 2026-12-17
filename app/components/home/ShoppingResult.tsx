import { Check, LoaderCircle } from 'lucide-react';
import { categoryName } from '@/lib/categories';
import type { useShoppingCheck } from '@/app/hooks/useShoppingCheck';
import { ClothImage } from './ClothImage';
import type { ClothItem } from './types';

export function ShoppingResult({ shopping, clothes }: {
  shopping: ReturnType<typeof useShoppingCheck>;
  clothes: ClothItem[];
}) {
  const { result, busy, submit, select, error } = shopping;
  if (!result) return null;
  const { analysis, imageUrl, verdict, score, matchedCount, similarItems, summary, alternativeTip, sampleOutfits } = result;
  const missing = result.missingCategory === 'bottom' ? 'alt' : 'üst';
  const badge = verdict === 'al' ? 'Alınabilir' : verdict === 'alma' && similarItems.length ? 'Benzeri Var' : 'Düşün';
  const photos = new Map(clothes.map(item => [item._id, item.imageUrl]));
  const candidate = categoryName(analysis.category);
  return (
    <article className="flow shopping-result">
      <div className="panel flow">
        <div className="shopping-score" role="status">
          <ClothImage src={imageUrl} alt={`Aday ürün · ${candidate}`} />
          <div>
            <span>{badge}</span>
            <h2>%{score} Uyumlu</h2>
            <p className="muted">{matchedCount} parçanla uyumlu</p>
          </div>
        </div>
        <p>{summary}</p>
        {result.wardrobeNote && <p className="muted">{result.wardrobeNote}</p>}
        {alternativeTip && <p className="muted">{alternativeTip}</p>}
      </div>
      {similarItems.length > 0 && (
        <section>
          <h2>Dolabındaki benzerler</h2>
          <div className="similar-strip">
            {similarItems.map(item => (
              <div className="similar-card" key={item._id}>
                <ClothImage src={photos.get(item._id) || item.imageUrl} alt={categoryName(item.category)} />
              </div>
            ))}
          </div>
        </section>
      )}
      {sampleOutfits.length > 0 && (
        <section className="flow">
          <h2>Nasıl giyebilirsin?</h2>
          {sampleOutfits.map((look, index) => (
            <figure key={index} aria-label={`Örnek kombin ${index + 1}`}>
              <div className="shopping-look">
                <ClothImage src={imageUrl} alt={`Aday ürün · ${candidate}`} />
                {look.map(item => (
                  <ClothImage key={item._id} src={photos.get(item._id) || item.imageUrl} alt={categoryName(item.category)} />
                ))}
              </div>
              {result.missingCategory && (
                <figcaption className="muted">
                  Dolabında eşleşecek {missing} giyim bulunmadığı için kısmi kombin gösteriliyor.
                </figcaption>
              )}
            </figure>
          ))}
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy} onClick={submit}>
        {busy ? <LoaderCircle className="spin" /> : <Check />}Aldım, Dolabıma Ekle
      </button>
      <button className="secondary" disabled={busy} onClick={() => select()}>Başka ürün dene</button>
    </article>
  );
}
