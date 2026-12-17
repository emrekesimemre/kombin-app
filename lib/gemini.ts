import { reserveGeminiRequest } from './usage';
import { GoogleGenAI, Type, type Part, type Schema } from '@google/genai';

export const stringList: Schema = { type: Type.ARRAY, items: { type: Type.STRING } };

export function geminiErrorInfo(error: unknown, apiKey: string, imageData: string) {
  const raw = error instanceof Error ? error.message : String(error);
  const message = raw.replaceAll(apiKey, '[REDACTED]').replaceAll(imageData, '[IMAGE]');
  const status = error && typeof error === 'object' && 'status' in error &&
    typeof error.status === 'number' ? error.status : null;

  // @google/genai serializes the Google HTTP error body into ApiError.message.
  let googleError;
  try {
    googleError = JSON.parse(message)?.error;
  } catch {
    // Local validation, network and timeout errors normally have plain-text messages.
  }
  return {
    name: error instanceof Error ? error.name : 'Error',
    message,
    status: status ?? googleError?.code ?? null,
    googleError,
  };
}

export async function generateJson(apiKey: string, contents: Part[], responseSchema: Schema) {
  // AI Studio AQ. keys use the Gemini API, even if the host defaults to Vertex AI.
  const client = new GoogleGenAI({ apiKey, enterprise: apiKey.startsWith('AQ.') ? false : undefined });
  await reserveGeminiRequest();
  const result = await client.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents,
    config: {
      responseMimeType: 'application/json',
      responseSchema,
      httpOptions: { timeout: 15_000, retryOptions: { attempts: 1 } },
      abortSignal: AbortSignal.timeout(15_000),
    },
  });
  const text = result.text;
  if (!text?.trim()) {
    const reason = result.promptFeedback?.blockReason ?? result.candidates?.[0]?.finishReason;
    throw new Error(`Gemini boş yanıt döndürdü (${reason ?? 'neden belirtilmedi'}).`);
  }
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Geçersiz analiz yanıtı');
  }
  return value as Record<string, unknown>;
}
