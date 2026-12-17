import { DailyLimitError, reserveUsage } from '@/lib/usage';
import { normalizeCategory } from '@/lib/categories';
import { storedPhoto } from './cloudinary';
import { Cloth } from '@/models/Cloth';
import type { Types } from 'mongoose';
import { Type, type Schema } from '@google/genai';
import { generateJson, stringList } from '@/lib/gemini';

const outfitSchema: Schema = {
  type: Type.OBJECT,
  required: ['selectedIds', 'explanation'],
  properties: {
    selectedIds: stringList,
    explanation: { type: Type.STRING },
  },
};

export type WeatherInput = {
  temp?: number;
  condition?: string;
};

export type WardrobeItem = {
  _id: string;
  category: string;
  description?: string;
  colors: string[];
  season: string[];
  moods: string[];
  tags: string[];
};

const safeStringArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
};

export function isOnePiece(item: WardrobeItem) {
  return [...item.tags, item.description ?? ''].some(text =>
    /elbise|tulum/.test(text.toLowerCase().replaceAll('i̇', 'i')));
}

const extras = ['shoes', 'outerwear', 'accessory'];

export function compatible(items: WardrobeItem[]) {
  const single = items.find(isOnePiece);
  return !single || items.every(item => item === single ||
    (!isOnePiece(item) && extras.includes(item.category)));
}

function pickFallbackOutfit(items: WardrobeItem[], anchor?: WardrobeItem) {
  const picked = anchor ? [anchor] : [];
  for (const category of ['top', 'bottom', ...extras]) {
    if (picked.some(item => item.category === category)) continue;
    const next = items.find(item => item.category === category && compatible([...picked, item]));
    if (next) picked.push(next);
    if (picked.length >= 3) break;
  }
  return picked.length ? picked : items.slice(0, 1);
}

export async function loadWardrobe(userEmail: string, photoIds?: Map<string, string>): Promise<WardrobeItem[]> {
  const clothesRaw = await Cloth.find({ userEmail, ...storedPhoto })
    .select('_id category colors season moods tags description publicId')
    .sort({ createdAt: -1, _id: 1 })
    .lean<Array<Partial<Omit<WardrobeItem, '_id'>> & { _id: Types.ObjectId; publicId: string }>>();

  // Keep storage identifiers out of Gemini prompts.
  if (photoIds) for (const item of clothesRaw) photoIds.set(item._id.toString(), item.publicId);

  return clothesRaw.map((item) => ({
    _id: item._id.toString(),
    category: normalizeCategory(item.category) ?? item.category ?? 'top',
    description: typeof item.description === 'string' ? item.description : undefined,
    colors: safeStringArray(item.colors),
    season: safeStringArray(item.season),
    moods: safeStringArray(item.moods),
    tags: safeStringArray(item.tags),
  }));
}

export async function generateOutfit(
  userEmail: string, mood: string, weather?: WeatherInput,
  { previous = [], anchorClothId, usage = 'outfit' }: {
    previous?: string[];
    anchorClothId?: string;
    usage?: 'outfit' | 'refresh' | 'automatic';
  } = {},
) {
  const clothes = await loadWardrobe(userEmail);
  // Resolve the anchor only from this account's projected wardrobe.
  const anchor = clothes.find(item => item._id === anchorClothId);
  if (!clothes.length || (anchorClothId && !anchor)) return null;
  if (usage !== 'automatic') await reserveUsage(userEmail, usage);
  const candidates = anchor
    ? clothes.filter(item => item === anchor || compatible([anchor, item]))
    : clothes;

  const weatherText = weather
    ? `${weather.temp ?? '?'}°C ve ${weather.condition ?? 'bilinmiyor'}`
    : 'bilinmiyor';

  const fallback = (fixed = anchor) => {
    const choices = previous.length
      ? candidates.filter(item => !previous.includes(item._id)).concat(candidates.filter(item => previous.includes(item._id)))
      : candidates;
    const outfit = pickFallbackOutfit(choices, fixed);
    return {
      outfit,
      explanation: outfit.length === 1
        ? 'Bu parçaya uygun tamamlayıcı bulunamadı. Ayakkabı veya aksesuar ekleyebilirsin.'
        : outfit.some(isOnePiece)
          ? 'Tek parçanın silüetini koruyacak tamamlayıcılar seçtim.'
          : 'Dolabındaki parçaları kategorilerine göre bir araya getirdim.',
    };
  };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || candidates.length < 2) return fallback();

  try {
    const prompt = `
  Ruh hali: ${mood}
  Hava: ${weatherText}
  Dolap: ${JSON.stringify(candidates)}
${previous.length ? 'Mümkünse önceki seçimden farklı parçalar kullan: ' + JSON.stringify(previous) : ''}

  ${anchor ? 'Sabit parça ID ' + anchor._id + ' kesinlikle selectedIds içinde olmalı. Diğer parçaları bunun etrafında tamamla.' : ''}
  Sabit veya önerilen herhangi bir parçanın tags veya description alanında elbise ya da tulum geçiyorsa bu tek parçadır.
  Yanına kesinlikle alt giyim (bottom, pantolon, etek), üst veya ikinci tek parça ekleme.
  Yalnızca dış giyim, ayakkabı ve aksesuar ile tamamla. Bu kural diğer tercihlerden önceliklidir.
  Aksi halde mümkünse bir üst, bir alt ve bir ayakkabı seç. Renk, mevsim, ruh hali ve etiketleri dikkate al.
  selectedIds için yalnızca dolaptaki _id değerlerini kullan. En az iki farklı parça seç, ID tekrarlama.
  Seçimini explanation alanında kısa ve samimi bir Türkçe yorumla açıkla.`;
    const { selectedIds, explanation } = await generateJson(apiKey, [{ text: prompt }], outfitSchema);
    const allowedIds = new Set(candidates.map((item) => item._id));
    if (
      !Array.isArray(selectedIds) ||
      selectedIds.length < 2 ||
      (anchor && !selectedIds.includes(anchor._id)) ||
      new Set(selectedIds).size !== selectedIds.length ||
      !selectedIds.every((id) => typeof id === 'string' && allowedIds.has(id)) ||
      typeof explanation !== 'string' ||
      !explanation.trim()
    ) {
      return fallback();
    }

    const outfit = candidates.filter(item => selectedIds.includes(item._id));
    if (!compatible(outfit)) return fallback(anchor ?? outfit.find(isOnePiece));
    return {
      outfit,
      explanation: explanation.trim(),
    };
  } catch (error) {
    if (error instanceof DailyLimitError) throw error;
    return fallback();
  }
}
