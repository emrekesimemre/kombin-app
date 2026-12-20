import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { CategorySelect } from './CategorySelect';
import { categoryName, isCategory, normalizeCategory } from '@/lib/categories';
import { ActionDialog } from './ActionDialog';
import { wearLabel } from '@/lib/calendar';
import { ClothImage } from './ClothImage';
import type { ClothItem, ClothChanges } from './types';

const lengthLabels = [['short', 'Kısa'], ['regular', 'Normal'], ['long', 'Uzun']] as const;

const modeLabels = [
  ['top', 'Alt gerekir (Tunik)'],
  ['one_piece', 'Tek parça elbise'],
  ['layerable', 'İkisi de olur'],
] as const;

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
  const [mode, setMode] = useState(item.wearMode);
  const [length, setLength] = useState(item.topLength);
  const [values, setValues] = useState({
    colors: item.colors?.join(', ') ?? '',
    season: item.season?.join(', ') ?? '',
    tags: item.tags?.join(', ') ?? '',
  });

  async function save() {
    if (!isCategory(category)) throw new Error('Geçerli bir kategori seç.');
    await onUpdate(item._id, {
      category,
      ...(category === 'top' ? { wearMode: mode ?? null, topLength: length ?? null } : {}),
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
      {category === 'top' && <>
        <div className="detail-options" role="group" aria-label="Boy">
          <strong>Boy</strong>
          <div className="choices">
            {lengthLabels.map(([value, label]) => (
              <button type="button" key={value} aria-pressed={length === value}
                onClick={() => setLength(length === value ? undefined : value)}>{label}</button>
            ))}
          </div>
        </div>
        <div className="detail-options" role="group" aria-label="Kullanım biçimi">
          <strong>Kullanım biçimi</strong>
          <div className="choices">
            {modeLabels.map(([value, label]) => (
              <button type="button" key={value} aria-pressed={mode === value}
                onClick={() => setMode(mode === value ? undefined : value)}>{label}</button>
            ))}
          </div>
          <p className="muted">Elbise veya tunik değilse boş bırakabilirsin.</p>
        </div>
      </>}
      <div className="detail-lists">
        {fields.map(({ key, label, example }) => {
          const control = {
            value: values[key],
            placeholder: example,
            'aria-describedby': 'list-hint',
            onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              setValues({ ...values, [key]: event.target.value }),
          };
          return (
            <label key={key}>{label}
              {key === 'tags' ? <textarea rows={3} {...control} /> : <input {...control} />}
            </label>
          );
        })}
        <p className="muted" id="list-hint">Birden fazla değeri virgülle ayırabilirsin.</p>
      </div>
    </ActionDialog>
  );
}
