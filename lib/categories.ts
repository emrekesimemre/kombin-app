export const categories = [
  { id: 'top', label: 'Üst', aliases: ['üst', 'gömlek', 'tişört'] },
  { id: 'bottom', label: 'Alt', aliases: ['pant', 'etek', 'alt', 'şalvar'] },
  { id: 'outerwear', label: 'Dış giyim', aliases: ['outer', 'ceket', 'mont', 'dış giyim'] },
  { id: 'shoes', label: 'Ayakkabı', aliases: ['shoe', 'ayakk'] },
  { id: 'accessory', label: 'Aksesuar', aliases: ['accessor', 'aksesuar'] },
  { id: 'headscarf', label: 'Şal / Eşarp', aliases: ['headscarf', 'hijab', 'başörtü', 'basortu', 'şal', 'eşarp', 'esarp', 'yazma', 'tülbent'] },
] as const;

export type Category = (typeof categories)[number]['id'];
export type CategoryFilter = Category | 'all';

export function isCategory(value: unknown): value is Category {
  return categories.some(({ id }) => id === value);
}

export function normalizeCategory(value: string | undefined): Category | undefined {
  const key = value?.trim().toLowerCase();
  if (!key) return undefined;
  if (isCategory(key)) return key;
  return categories.find(({ aliases }) => aliases.some(alias => key.includes(alias)))?.id;
}

export function categoryName(value: string) {
  const key = normalizeCategory(value);
  return categories.find(({ id }) => id === key)?.label ?? (value || 'Kıyafet');
}

const categoryOrder: Record<Category, number> = {
  top: 1,
  headscarf: 2,
  outerwear: 3,
  bottom: 4,
  shoes: 5,
  accessory: 6,
};

export function pieceSortPriority(piece: { category: string; tags?: readonly string[]; description?: string }) {
  if (/dress|elbise|tulum/i.test(piece.category)) return 0;
  if ([...(piece.tags ?? []), piece.description ?? ''].some(text =>
    /elbise|tulum/.test(text.toLowerCase().replaceAll('i̇', 'i')))) {
    return 0;
  }
  const key = normalizeCategory(piece.category);
  return key ? categoryOrder[key] : 7;
}

export function sortOutfitPieces<T extends { category: string; tags?: readonly string[]; description?: string }>(
  pieces: readonly T[],
): T[] {
  return [...pieces].sort((a, b) => pieceSortPriority(a) - pieceSortPriority(b));
}
