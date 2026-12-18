import { Columns2, Footprints, Gem, Layers, LayoutGrid, Ribbon, Shirt } from 'lucide-react';
import { categories, type CategoryFilter } from '@/lib/categories';

const icons = {
  all: LayoutGrid,
  top: Shirt,
  bottom: Columns2,
  outerwear: Layers,
  shoes: Footprints,
  accessory: Gem,
  headscarf: Ribbon,
};
const filters = [{ id: 'all', label: 'Tümü' }, ...categories] as const;

export function Categories({ value, onChange }: {
  value: CategoryFilter;
  onChange: (id: CategoryFilter) => void;
}) {
  return (
    <div className="choices" role="group" aria-label="Kategoriler">
      {filters.map(({ id, label }) => {
        const Icon = icons[id];
        return (
          <button key={id} aria-pressed={value === id} onClick={() => onChange(id)}>
            <Icon size={15} />{label}
          </button>
        );
      })}
    </div>
  );
}
