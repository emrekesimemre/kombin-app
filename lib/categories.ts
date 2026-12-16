export const categories = [
  { id: 'top', label: 'Üst', aliases: ['üst', 'gömlek', 'tişört'] },
  { id: 'bottom', label: 'Alt', aliases: ['pant', 'etek', 'alt'] },
  { id: 'outerwear', label: 'Dış giyim', aliases: ['outer', 'ceket', 'mont', 'dış giyim'] },
  { id: 'shoes', label: 'Ayakkabı', aliases: ['shoe', 'ayakk'] },
  { id: 'accessory', label: 'Aksesuar', aliases: ['accessor', 'aksesuar'] },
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
