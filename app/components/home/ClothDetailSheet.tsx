import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { CategorySelect } from './CategorySelect';
import { categoryName, isCategory, normalizeCategory } from '@/lib/categories';
import { ActionDialog } from './ActionDialog';
import { wearLabel } from '@/lib/calendar';
import { ClothImage } from './ClothImage';
import type { ClothItem, ClothChanges } from './types';

const fields = [
  { key: 'colors', label: 'Renkler', example: 'Krem, siyah' },
  { key: 'season', label: 'Mevsim', example: 'İlkbahar, sonbahar' },
  { key: 'tags', label: 'Etiketler', example: 'Keten, uzun kollu' },
] as const;

const splitValues = (text: string) => text.split(',').map(value => value.trim()).filter(Boolean);

export function ClothDetailSheet({ item, onClose, onUpdate, onAnchor }: {
  item: ClothItem;
  onClose: () => void;
  onAnchor: (id: string) => void;
  onUpdate: (id: string, changes: ClothChanges) => Promise<void>;
}) {
  const [category, setCategory] = useState<string>(normalizeCategory(item.category) ?? '');
  const [values, setValues] = useState({
    colors: item.colors?.join(', ') ?? '',
    season: item.season?.join(', ') ?? '',
    tags: item.tags?.join(', ') ?? '',
  });

  async function save() {
    if (!isCategory(category)) throw new Error('Geçerli bir kategori seç.');
    await onUpdate(item._id, {
      category,
      colors: splitValues(values.colors),
      season: splitValues(values.season),
      tags: splitValues(values.tags),
    });
  }

  return (
    <ActionDialog sheet title="Parça detayları" action="Kaydet" onClose={onClose} onSubmit={save}>
      <ClothImage src={item.detailUrl || item.imageUrl} alt={categoryName(item.category)} />
      <p className="muted">{wearLabel(item.wearCount, item.lastWornAt)}</p>
      <button type="button" className="secondary" onClick={() => onAnchor(item._id)}>
        <Sparkles />Bu parçayla kombin oluştur
      </button>
      <CategorySelect value={category} onChange={setCategory} />
      <p className="muted" id="list-hint">Birden fazla değeri virgülle ayırabilirsin.</p>
      {fields.map(({ key, label, example }) => (
        <label key={key}>{label}
          <input value={values[key]} placeholder={example} aria-describedby="list-hint"
            onChange={event => setValues({ ...values, [key]: event.target.value })} />
        </label>
      ))}
    </ActionDialog>
  );
}
