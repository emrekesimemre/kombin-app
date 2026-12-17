import { useState } from 'react';
import { WardrobeSkeleton } from '../Skeleton';
import { ClothDetailSheet } from './ClothDetailSheet';
import { DeleteDialog } from './ActionDialog';
import { ClothImage } from './ClothImage';
import { Trash2 } from 'lucide-react';
import { Categories } from './Categories';
import { LoadError } from './LoadError';
import { OnboardingCard } from './OnboardingCard';
import { categoryName, normalizeCategory, type CategoryFilter } from '@/lib/categories';
import type { ClothChanges, ClothItem } from './types';

type WardrobeTabProps = {
  isLoadingWardrobe: boolean;
  wardrobeError: string | null;
  onRetry: () => void;
  clothes: ClothItem[];
  searchQuery: string;
  selectedCategory: CategoryFilter;
  onSearchChange: (value: string) => void;
  onCategoryChange: (value: CategoryFilter) => void;
  onDelete: (id: string) => Promise<void>;
  onAnchor: (id: string) => void;
  onUpdate: (id: string, changes: ClothChanges) => Promise<void>;
  onAdd: () => void;
};

export default function WardrobeTab({
  isLoadingWardrobe, wardrobeError, onRetry,
  clothes,
  searchQuery,
  selectedCategory,
  onSearchChange,
  onCategoryChange,
  onDelete, onUpdate, onAnchor, onAdd,
}: Readonly<WardrobeTabProps>) {
  const [detail, setDetail] = useState<ClothItem | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const searchLower = searchQuery.trim().toLocaleLowerCase('tr');
  const filtered = clothes.filter((item) => {
    const matchCategory = selectedCategory === 'all' || normalizeCategory(item.category) === selectedCategory;
    const matchSearch =
      item.tags?.some((tag) => tag.toLocaleLowerCase('tr').includes(searchLower)) ||
      item.colors?.some((color) => color.toLocaleLowerCase('tr').includes(searchLower)) ||
      item.category?.toLowerCase().includes(searchLower) ||
      categoryName(item.category).toLocaleLowerCase('tr').includes(searchLower);

    return matchCategory && (!searchLower || Boolean(matchSearch));
  });

  return (
    <section className="flow">
      <input type="search" aria-label="Kıyafet ara" value={searchQuery}
        onChange={event => onSearchChange(event.target.value)} placeholder="Renk, etiket veya kategori ara" />
      <Categories value={selectedCategory} onChange={onCategoryChange} />
      {wardrobeError ? <LoadError message={wardrobeError} retry={onRetry} /> :
        isLoadingWardrobe ? <WardrobeSkeleton /> : clothes.length === 0 ? (
        <OnboardingCard clothes={clothes} onAdd={onAdd} />
      ) : filtered.length === 0 ? (
        <p className="muted">Eşleşen parça yok.</p>
      ) : (
        <div className="pieces">
          {filtered.map(item => (
            <figure key={item._id}>
              <button className="cloth-open" aria-haspopup="dialog" onClick={() => setDetail(item)}>
                <ClothImage src={item.imageUrl} alt={categoryName(item.category)} />
                <span>{categoryName(item.category)}</span>
              </button>
              <button className="corner" aria-label="Kıyafeti sil" aria-haspopup="dialog" onClick={() => setDeleting(item._id)}>
                <Trash2 size={16} />
              </button>
            </figure>
          ))}
        </div>
      )}
      {detail && <ClothDetailSheet item={detail} onAnchor={onAnchor} onClose={() => setDetail(null)} onUpdate={onUpdate} />}
      {deleting && <DeleteDialog kind="cloth" onClose={() => setDeleting(null)} onConfirm={() => onDelete(deleting)} />}
    </section>
  );
}
