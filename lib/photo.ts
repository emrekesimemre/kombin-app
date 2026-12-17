import { Type, type Schema } from '@google/genai';
import { generateJson, stringList } from '@/lib/gemini';
import { categories, isCategory } from '@/lib/categories';

const listFields = ['colors', 'season', 'moods', 'tags'] as const;
const analysisSchema: Schema = {
  type: Type.OBJECT,
  required: ['category', ...listFields],
  properties: {
    category: { type: Type.STRING, enum: categories.map(({ id }) => id) },
    colors: stringList,
    season: stringList,
    moods: stringList,
    tags: stringList,
  },
};

export async function analyzePhoto(apiKey: string, image: RegExpExecArray) {
  const analysis = await generateJson(apiKey, [
    { text: 'Kıyafeti analiz et. Kategoriyi şemadan seç. Renkleri, mevsimleri, uygun ruh hallerini ve kısa stil etiketlerini Türkçe yaz. Elbise veya tulumu top olarak sınıflandır ve tags dizisine mutlaka elbise veya tulum etiketini ekle.' },
    { inlineData: { mimeType: image[1].toLowerCase(), data: image[2] } },
  ], analysisSchema);

  const clean = cleanAnalysis(analysis);
  if (!clean) throw new Error('Geçersiz analiz alanları');
  return clean;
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
    lists[key] = [...new Set(values.map((value: string) => value.trim()))];
  }
  return { category: data.category, ...lists };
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
