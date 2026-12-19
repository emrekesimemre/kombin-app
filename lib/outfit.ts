import { DailyLimitError, releaseUsage, reserveUsage } from '@/lib/usage';
import { checkGeminiRpm, GeminiRpmError, type RpmCheckResult } from '@/lib/geminiGuard';
import { normalizeCategory, sortOutfitPieces } from '@/lib/categories';
import { storedPhoto } from './cloudinary';
import { Cloth } from '@/models/Cloth';
import { User } from '@/models/User';
import type { Types } from 'mongoose';
import { Type, type Schema } from '@google/genai';
import { generateJson, geminiErrorInfo, isTransientGeminiError, stringList } from '@/lib/gemini';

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

const baseExtras = ['shoes', 'outerwear', 'accessory'];
const extras = [...baseExtras, 'headscarf'];
const uniqueCategories = new Set(['top', 'bottom', 'outerwear', 'shoes', 'headscarf']);

export function compatible(items: WardrobeItem[]) {
  const seenCategories = new Set<string>();
  for (const item of items) {
    if (uniqueCategories.has(item.category)) {
      if (seenCategories.has(item.category)) return false;
      seenCategories.add(item.category);
    }
  }
  const single = items.find(isOnePiece);
  return !single || items.every(item => item === single ||
    (!isOnePiece(item) && extras.includes(item.category)));
}

export function pickFallbackOutfit(
  items: WardrobeItem[],
  anchor?: WardrobeItem,
  { includeHeadscarf = false }: { includeHeadscarf?: boolean } = {},
) {
  const picked = anchor ? [anchor] : [];
  for (const category of ['top', 'bottom', ...baseExtras]) {
    if (picked.filter(item => item.category !== 'headscarf').length >= 3) break;
    if (picked.some(item => item.category === category)) continue;
    const next = items.find(item => item.category === category && compatible([...picked, item]));
    if (next) picked.push(next);
  }
  if ((includeHeadscarf || anchor?.category === 'headscarf') && !picked.some(item => item.category === 'headscarf')) {
    const scarf = items.find(item => item.category === 'headscarf' && compatible([...picked, item]));
    if (scarf) picked.push(scarf);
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

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export async function generateOutfit(
  userEmail: string, mood: string, weather?: WeatherInput,
  {
    previous = [],
    anchorClothId,
    usage = 'outfit',
    maxTotalMs = 26_000,
    retryDelayMs = 600,
    wait = sleep,
    now = Date.now,
    checkRpm = checkGeminiRpm,
  }: {
    previous?: string[];
    anchorClothId?: string;
    usage?: 'outfit' | 'refresh' | 'automatic';
    maxTotalMs?: number;
    retryDelayMs?: number;
    wait?: (ms: number) => Promise<void>;
    now?: () => number;
    checkRpm?: () => Promise<RpmCheckResult>;
  } = {},
) {
  const clothes = await loadWardrobe(userEmail);
  // Resolve the anchor only from this account's projected wardrobe.
  const anchor = clothes.find(item => item._id === anchorClothId);
  if (!clothes.length || (anchorClothId && !anchor)) return null;

  const user = typeof User?.findOne === 'function'
    ? await User.findOne({ email: userEmail }).select('includeHeadscarf').lean<{ includeHeadscarf?: boolean } | null>()
    : null;
  const anchorIsHeadscarf = anchor?.category === 'headscarf';
  const allowHeadscarf = Boolean(user?.includeHeadscarf) || anchorIsHeadscarf;

  const candidates = clothes.filter(item => {
    if (!allowHeadscarf && item.category === 'headscarf') return false;
    return !anchor || item === anchor || compatible([anchor, item]);
  });
  if (!candidates.length) return null;

  const weatherText = weather
    ? `${weather.temp ?? '?'}°C ve ${weather.condition ?? 'bilinmiyor'}`
    : 'bilinmiyor';
  const allSameCategory = candidates.length > 1 && new Set(candidates.map(item => item.category)).size === 1;

  const fallback = (fixed = anchor) => {
    const choices = previous.length
      ? candidates.filter(item => !previous.includes(item._id)).concat(candidates.filter(item => previous.includes(item._id)))
      : candidates;
    const outfit = sortOutfitPieces(pickFallbackOutfit(choices, fixed, { includeHeadscarf: allowHeadscarf }));
    return {
      outfit,
      explanation: outfit.length === 1
        ? allSameCategory
          ? 'Aynı kategoride birden fazla parça var. Kombin oluşturabilmek için üst, alt veya ayakkabı gibi farklı kategorilerden en az bir parça daha ekle.'
          : 'Bu parçaya uygun tamamlayıcı bulunamadı. Ayakkabı veya aksesuar ekleyebilirsin.'
        : outfit.some(isOnePiece)
          ? 'Tek parçanın silüetini koruyacak tamamlayıcılar seçtim.'
          : 'Dolabındaki parçaları kategorilerine göre bir araya getirdim.',
    };
  };

  const hasCompatiblePair = anchor
    ? candidates.some(item => item !== anchor && compatible([anchor, item]))
    : candidates.some((first, i) => candidates.some((second, j) => j > i && compatible([first, second])));

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !hasCompatiblePair) return fallback();

  const reservedDay = usage === 'automatic' ? undefined : await reserveUsage(userEmail, usage);

  const promptIdToItem = new Map<string, WardrobeItem>();
  const itemIdToPromptId = new Map<string, string>();
  const promptCandidates = candidates.map((item, index) => {
    const id = `p${index + 1}`;
    promptIdToItem.set(id, item);
    itemIdToPromptId.set(item._id, id);
    return {
      id,
      category: item.category,
      ...(item.description ? { description: item.description } : {}),
      colors: item.colors,
      season: item.season,
      moods: item.moods,
      tags: item.tags,
    };
  });
  const promptPrevious = [...new Set(
    previous
      .map(id => itemIdToPromptId.get(id))
      .filter((id): id is string => Boolean(id)),
  )];
  const anchorPromptId = anchor ? itemIdToPromptId.get(anchor._id) : undefined;

  const hasHeadscarf = !anchorIsHeadscarf && allowHeadscarf && candidates.some(item => item.category === 'headscarf');
  const hasNonOnePieceTop = candidates.some(item => item.category === 'top' && !isOnePiece(item));
  const hasBottom = candidates.some(item => item.category === 'bottom');

  const prompt = `
  Ruh hali: ${mood}
  Hava: ${weatherText}
  Dolap: ${JSON.stringify(promptCandidates)}
${promptPrevious.length ? `Mümkünse önceki seçimden farklı parçalar kullan (en az 2 parça kuralı önceliklidir): ${JSON.stringify(promptPrevious)}` : ''}

  ${anchorPromptId ? 'Sabit parça ID ' + anchorPromptId + ' kesinlikle selectedIds içinde olmalı. Diğer parçaları bunun etrafında tamamla.' : ''}
  Sabit veya önerilen herhangi bir parçanın tags veya description alanında elbise ya da tulum geçiyorsa bu tek parçadır.
  Yanına kesinlikle alt giyim (bottom, pantolon, etek), üst veya ikinci tek parça ekleme.
  Yalnızca dış giyim, ayakkabı, aksesuar ve şal/eşarp ile tamamla. Bu kural diğer tercihlerden önceliklidir.
  Aksi halde (tek parça seçilmediyse) dolapta varsa mutlaka 1 adet elbise/tulum olmayan top ve mutlaka 1 adet bottom seç; hava durumu veya ruh hali tam uymasa bile mevcut en uygun üst ve alt parçayı seç, bu iki slotu boş bırakma; ayrıca mümkünse shoes ekle. Renk, mevsim, ruh hali ve etiketleri dikkate al.
  ${anchorIsHeadscarf
    ? 'Sabit parça zaten bir headscarf (şal/eşarp) olduğu için başörtüsü seçilidir; başka bir headscarf ekleme.'
    : hasHeadscarf
      ? 'Dolapta headscarf kategorisinde şal veya eşarp var. Mümkünse renk, mevsim ve ruh haliyle uyumlu 1 adet headscarf parçası da seç; headscarf ayrı bir başörtüsü slotudur, accessory (çanta, takı, kemer vb.) slotuyla çakışmaz ve onun yerine geçmez. En fazla 1 headscarf seç.'
      : ''}
  selectedIds için yalnızca dolaptaki id değerlerini kullan. En az iki farklı parça seç, ID tekrarlama.
  Seçimini explanation alanında kısa ve samimi bir Türkçe yorumla açıkla.`;

  const attemptTimeoutMs = 22_000;
  const retryMinRemainingMs = 8_000;
  const deadline = now() + maxTotalMs;
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    let rpm: RpmCheckResult;
    try {
      rpm = await checkRpm();
    } catch (error) {
      if (usage !== 'automatic' && reservedDay) {
        await releaseUsage(userEmail, usage, reservedDay);
      }
      throw error;
    }
    if (!rpm.ok) {
      if (usage !== 'automatic' && reservedDay) {
        await releaseUsage(userEmail, usage, reservedDay);
      }
      throw new GeminiRpmError(rpm.retryAfter);
    }

    const remainingMs = deadline - now();
    const timeoutMs = Math.max(1_000, Math.min(attemptTimeoutMs, remainingMs));
    try {
      const { selectedIds, explanation } = await generateJson(apiKey, [{ text: prompt }], outfitSchema, { timeoutMs });
      const returnedCount = Array.isArray(selectedIds) ? selectedIds.length : 0;
      const logInvalid = (reason: 'not_array' | 'too_few' | 'missing_anchor' | 'unknown_id' | 'empty_explanation') => {
        console.warn('outfit fallback: invalid_response', {
          reason,
          candidateCount: candidates.length,
          returnedCount,
          hasAnchor: Boolean(anchor),
          usage,
        });
        return fallback();
      };

      if (!Array.isArray(selectedIds)) return logInvalid('not_array');

      const normalizedIds: string[] = [];
      const seenIds = new Set<string>();
      for (const rawId of selectedIds) {
        if (typeof rawId !== 'string') return logInvalid('unknown_id');
        const id = rawId.trim();
        if (!promptIdToItem.has(id)) return logInvalid('unknown_id');
        if (!seenIds.has(id)) {
          seenIds.add(id);
          normalizedIds.push(id);
        }
      }

      if (normalizedIds.length < 2) return logInvalid('too_few');
      if (anchorPromptId && !seenIds.has(anchorPromptId)) return logInvalid('missing_anchor');
      if (typeof explanation !== 'string' || !explanation.trim()) return logInvalid('empty_explanation');

      const outfit = normalizedIds.map(id => promptIdToItem.get(id)!);
      if (!compatible(outfit)) {
        console.warn('outfit fallback:', 'incompatible');
        return fallback(anchor ?? outfit.find(isOnePiece));
      }
      if (
        !outfit.some(isOnePiece) &&
        ((hasNonOnePieceTop && !outfit.some(item => item.category === 'top' && !isOnePiece(item))) ||
          (hasBottom && !outfit.some(item => item.category === 'bottom')))
      ) {
        console.warn('outfit fallback:', 'missing_base');
        return fallback(anchor);
      }
      return {
        outfit: sortOutfitPieces(outfit),
        explanation: explanation.trim(),
      };
    } catch (error) {
      if (error instanceof DailyLimitError || error instanceof GeminiRpmError) {
        if (usage !== 'automatic' && reservedDay) {
          await releaseUsage(userEmail, usage, reservedDay);
        }
        throw error;
      }
      lastError = error;
      const canRetry =
        attempt === 0 &&
        geminiErrorInfo(error, apiKey, '').status !== 429 &&
        isTransientGeminiError(error, apiKey, '') &&
        deadline - now() - retryDelayMs >= retryMinRemainingMs;
      if (canRetry) {
        await wait(retryDelayMs);
        continue;
      }
      break;
    }
  }

  if (usage !== 'automatic' && reservedDay) {
    await releaseUsage(userEmail, usage, reservedDay);
  }
  const info = geminiErrorInfo(lastError, apiKey, '');
  const code = lastError && typeof lastError === 'object' && 'code' in lastError && typeof lastError.code === 'string'
    ? lastError.code
    : info.googleError?.status ?? null;
  console.warn('outfit fallback: gemini_error', {
    name: info.name,
    status: info.status,
    code,
    message: info.message.replace(/\s+/g, ' ').trim().slice(0, 180),
  });
  return fallback();
}