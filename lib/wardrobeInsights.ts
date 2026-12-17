export const MIN_SHOPPING_WARDROBE = 3;

const assetPattern = /^wardrobe\/[a-zA-Z0-9_-]+$/;

export type ClothLike = {
  _id: string;
  publicId?: unknown;
  imageUrl?: unknown;
  wearCount?: number;
  lastWornAt?: string;
  category: string;
};

export function isActiveCloudinaryCloth(item: Partial<ClothLike> | null | undefined): boolean {
  if (!item || typeof item !== 'object') return false;
  if ('publicId' in item) {
    return typeof item.publicId === 'string' && assetPattern.test(item.publicId);
  }
  return typeof item.imageUrl === 'string' &&
    item.imageUrl.trim().length > 0 &&
    !item.imageUrl.trim().startsWith('data:');
}

export function countActiveWardrobePieces(clothes: readonly Partial<ClothLike>[]): number {
  return clothes.filter(isActiveCloudinaryCloth).length;
}

export type OnboardingState = {
  count: number;
  target: number;
  remaining: number;
  show: boolean;
  title: string;
  description: string;
};

export function getOnboardingState(clothes: readonly Partial<ClothLike>[]): OnboardingState {
  const count = countActiveWardrobePieces(clothes);
  const target = MIN_SHOPPING_WARDROBE;
  const remaining = Math.max(0, target - count);
  if (count >= target) {
    return { count, target, remaining: 0, show: false, title: '', description: '' };
  }
  if (count === 0) {
    return {
      count,
      target,
      remaining,
      show: true,
      title: 'Dolabını oluşturmaya başla',
      description: 'Kıyafetlerini ekle, sana özel kombinler ve alışveriş uyum kontrolleri hazırlayalım.',
    };
  }
  return {
    count,
    target,
    remaining,
    show: true,
    title: 'Dolabın şekilleniyor',
    description: `Alışveriş kontrolü ve daha zengin kombinler için ${remaining} parça daha ekle.`,
  };
}

export function getMostWornClothes<T extends { wearCount?: number }>(clothes: readonly T[], limit = 4): {
  items: T[];
  isTie: boolean;
  totalLeaders: number;
  maxWearCount: number;
} {
  const worn = clothes.filter(item => (item.wearCount ?? 0) > 0);
  if (!worn.length) {
    return { items: [], isTie: false, totalLeaders: 0, maxWearCount: 0 };
  }
  const maxWearCount = Math.max(...worn.map(item => item.wearCount ?? 0));
  const leaders = worn.filter(item => (item.wearCount ?? 0) === maxWearCount);
  return {
    items: leaders.slice(0, limit),
    isTie: leaders.length > 1,
    totalLeaders: leaders.length,
    maxWearCount,
  };
}

export function validFavoritePieces<T extends Partial<ClothLike>>(pieces: readonly (T | null | undefined)[] | null | undefined): T[] {
  if (!Array.isArray(pieces)) return [];
  return pieces.filter((piece): piece is T => Boolean(piece && piece._id && isActiveCloudinaryCloth(piece)));
}
