import { isTopLength, topLengths, isWearMode, normalizeTag, wearModes } from './wearMode';
import { categories, isCategory } from '@/lib/categories';
import { geminiErrorInfo, generateJson, isTransientGeminiError, stringList } from '@/lib/gemini';
import { checkGeminiRpm, GeminiRpmError, type RpmCheckResult } from '@/lib/geminiGuard';
import { DailyLimitError } from '@/lib/usage';
import { Type, type Schema } from '@google/genai';

const listFields = ['colors', 'season', 'moods', 'tags'] as const;
const analysisSchema: Schema = {
  type: Type.OBJECT,
  required: ['category', ...listFields],
  properties: {
    category: { type: Type.STRING, enum: categories.map(({ id }) => id) },
    topLength: { type: Type.STRING, enum: [...topLengths] },
    wearMode: { type: Type.STRING, enum: [...wearModes] },
    colors: stringList,
    season: stringList,
    moods: stringList,
    tags: stringList,
  },
};

const retryBaseDelaysMs = [1000, 2000] as const;
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export type AnalyzePhotoOptions = {
  wait?: (ms: number) => Promise<void>;
  jitterMs?: () => number;
  maxTotalMs?: number;
  checkRpm?: () => Promise<RpmCheckResult>;
};

export async function analyzePhoto(apiKey: string, image: RegExpExecArray, options?: AnalyzePhotoOptions) {
  const wait = options?.wait ?? sleep;
  const jitterMs = options?.jitterMs ?? (() => Math.floor(Math.random() * 250));
  const checkRpm = options?.checkRpm ?? checkGeminiRpm;
  const deadline = Date.now() + (options?.maxTotalMs ?? 30_000);
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL?.trim();

  for (let attempt = 0; attempt <= retryBaseDelaysMs.length; attempt++) {
    const rpm = await checkRpm();
    if (!rpm.ok) {
      throw new GeminiRpmError(rpm.retryAfter);
    }

    const remaining = deadline - Date.now();
    const timeoutMs = Math.max(4_000, Math.min(12_000, remaining));
    const useFallback = attempt === retryBaseDelaysMs.length && Boolean(fallbackModel);
    try {
      const analysis = await generateJson(
        apiKey,
        [
          { text: `Kıyafeti analiz et.
Kategoriyi şemadan seç.
Renkleri, mevsimleri, uygun ruh hallerini ve kısa stil etiketlerini Türkçe yaz.
Elbise veya tulumu top olarak sınıflandır ve tags dizisine mutlaka elbise veya tulum etiketini ekle.
Önü açık çekilmiş veya içinde tişört görünen denim gömlekleri "ceket" yerine "denim gömlek" veya "kot gömlek" olarak tanımla.
Tunikleri ve kavisli etek uçlu veya yan yırtmaçlı uzun gömlekleri gömlek elbise olarak değil, tunik veya uzun gömlek olarak etiketle.
Tunik için wearMode top, uzun veya abiye elbise ve tulum için one_piece, kısa kot elbise ve iki türlü giyilebilen gömlek elbise için layerable yaz.
Normal üstlerde (gömlek, bluz, kazak, tişört) wearMode alanını boş bırak ve topLength tahmin et (short, regular, long).
Etek ucunu kol manşetleriyle karşılaştır. Manşet hizasında biten gömlek short veya regular, kalçanın belirgin şekilde altına inen üst long olur.
Kısa veya normal üstü uzun ya da tunik olarak etiketleme. top dışındaki kategorilerde topLength ve wearMode verme.
Elbise, etek, tunik ve gömlek elbiselerde görünen boy ve kesimi ayrı tags değerlerine yaz (mini, kısa, diz üstü, midi, uzun, tunik, gömlek elbise).
Şal, eşarp, başörtüsü, yazma ve tülbent gibi başörtülerini (düz zeminde açık serili çekilmiş olsa bile) accessory veya top yerine headscarf olarak sınıflandır ve tags dizisine uygun türü (şal, eşarp, yazma vb.) ekle.
Kalın kışlık boyun atkılarını ise accessory olarak bırak.` },
          { inlineData: { mimeType: image[1].toLowerCase(), data: image[2] } },
        ],
        analysisSchema,
        {
          timeoutMs,
          ...(useFallback ? { model: fallbackModel } : {}),
        },
      );

      const clean = cleanAnalysis(analysis);
      if (!clean) throw new Error('Geçersiz analiz alanları');
      return clean;
    } catch (error) {
      if (error instanceof DailyLimitError || error instanceof GeminiRpmError) throw error;
      const hasMoreAttempts = attempt < retryBaseDelaysMs.length;
      const is429 = geminiErrorInfo(error, apiKey, image[2]).status === 429;
      if (!hasMoreAttempts || is429 || !isTransientGeminiError(error, apiKey, image[2])) {
        throw error;
      }
      const delay = retryBaseDelaysMs[attempt] + jitterMs();
      if (Date.now() + delay + 2_000 >= deadline) {
        throw error;
      }
      await wait(delay);
    }
  }

  throw new Error('Fotoğraf analiz edilemedi.');
}

export function cleanAnalysis(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const data = input as Record<string, unknown>;
  if (!isCategory(data.category)) return null;
  const lists = {} as Record<typeof listFields[number], string[]>;
  for (const key of listFields) {
    const values = data[key];
    if (!Array.isArray(values) || values.length > 30 ||
        !values.every(value => typeof value === 'string' && value.trim() && value.length <= 80)) return null;
    lists[key] = [...new Set(values.map((value: string) => key === 'tags' ? normalizeTag(value) : value.trim()))];
  }
  const mode = data.category === 'top' && isWearMode(data.wearMode) ? { wearMode: data.wearMode } : {};
  if (data.topLength !== undefined && (data.category !== 'top' || !isTopLength(data.topLength))) return null;
  return { category: data.category, ...mode, ...(data.topLength ? { topLength: data.topLength } : {}), ...lists };
}

export type Analysis = NonNullable<ReturnType<typeof cleanAnalysis>>;

export function parsePhoto(value: unknown, maxBytes = 1024 * 1024) {
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes / 3) * 4 + 40) return null;
  const match = /^data:(image\/(?:jpeg|png|webp|heic|heif));base64,([a-zA-Z0-9+/]+={0,2})$/i.exec(value);
  if (!match || match[2].length % 4) return null;
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > maxBytes || bytes.length < 12) return null;
  const signature = bytes.toString('hex', 0, 8);
  const format = bytes.toString('latin1', 0, 12);
  switch (match[1].toLowerCase()) {
    case 'image/jpeg': return signature.startsWith('ffd8ff') ? match : null;
    case 'image/png': return signature === '89504e470d0a1a0a' ? match : null;
    case 'image/webp': return format.startsWith('RIFF') && format.endsWith('WEBP') ? match : null;
    default: return /^ftyp(heic|heix|hevc|hevx|mif1|msf1)$/.test(format.slice(4)) ? match : null;
  }
}
