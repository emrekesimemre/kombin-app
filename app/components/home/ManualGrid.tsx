import { WearButton } from './WearButton';
import type { Activity } from '@/app/hooks/useActivity';
import { Check, Heart, X } from 'lucide-react';
import { categoryName, normalizeCategory } from '@/lib/categories';
import type { useOutfit } from '@/app/hooks/useOutfit';
import { ClothImage } from './ClothImage';
import { Categories } from './Categories';
import type { ClothItem } from './types';

export function ManualGrid({ clothes, outfit, activity, isSaving }: {
  clothes: ClothItem[];
  outfit: ReturnType<typeof useOutfit>;
  activity: Activity;
  isSaving: boolean;
}) {
  const { manualCategory, manualMood, selected, setManualMood, toggle, setManualCategory, saveManual } = outfit;
  const filtered = clothes.filter(item => manualCategory === 'all' || normalizeCategory(item.category) === manualCategory);
  return (
    <fieldset className="flow" disabled={isSaving}>
      <label>Kombin ismi
        <input value={manualMood} onChange={event => setManualMood(event.target.value)}
          placeholder="Örn. Cuma akşamı" />
      </label>
      <div className="panel flow">
        <strong>Seçtiğin parçalar ({selected.length})</strong>
        {selected.length === 0 ? <p className="muted">Henüz bir parça seçmedin.</p> : (
          <div className="pieces small">
            {selected.map(item => (
              <button key={item._id} aria-label="Seçimden çıkar" onClick={() => toggle(item._id)}>
                <ClothImage src={item.imageUrl} alt={categoryName(item.category)} />
                <span className="corner"><X size={14} /></span>
              </button>
            ))}
          </div>
        )}
      </div>
      {selected.length > 0 && <WearButton activity={activity} ids={selected.map(item => item._id)} />}
      <Categories value={manualCategory} onChange={setManualCategory} />
      {!filtered.length && <p className="muted">Bu kategoride henüz parça yok.</p>}
      <div className="pieces small picker">
        {filtered.map(item => {
          const isSelected = selected.some(piece => piece._id === item._id);
          return (
            <button key={item._id} aria-pressed={isSelected} onClick={() => toggle(item._id)}>
              <ClothImage src={item.imageUrl} alt={categoryName(item.category)} />
              {isSelected && <span className="corner"><Check size={16} /></span>}
            </button>
          );
        })}
      </div>
      <button className="primary" onClick={saveManual}><Heart />Kombinimi kaydet</button>
    </fieldset>
  );
}
