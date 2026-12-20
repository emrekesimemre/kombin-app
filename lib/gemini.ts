import { reserveGeminiRequest } from './usage';
import { GoogleGenAI, Type, type Part, type Schema } from '@google/genai';

export const stringList: Schema = { type: Type.ARRAY, items: { type: Type.STRING } };

const transientStatuses = new Set([500, 502, 503, 504]);
const nonRetryableStatuses = new Set([400, 401, 403, 404, 429]);
const transientNetworkCodes = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_SOCKET',
]);

export function geminiErrorInfo(error: unknown, apiKey: string, imageData: string) {
  const raw = error instanceof Error ? error.message : String(error);
  let message = raw;
  if (apiKey) message = message.replaceAll(apiKey, '[REDACTED]');
  if (imageData) message = message.replaceAll(imageData, '[IMAGE]');
  const status = error && typeof error === 'object' && 'status' in error &&
    typeof error.status === 'number' ? error.status : null;
  const code = error && typeof error === 'object' && 'code' in error &&
    typeof error.code === 'number' ? error.code : null;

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
    status: status ?? googleError?.code ?? code ?? null,
    googleError,
  };
}

export function isTransientGeminiError(error: unknown, apiKey = '', imageData = ''): boolean {
  if (!error || typeof error !== 'object') return false;
  if ('name' in error && (error.name === 'DailyLimitError' || error.name === 'GeminiRpmError')) return false;

  const info = geminiErrorInfo(error, apiKey, imageData);
  if (typeof info.status === 'number') {
    if (nonRetryableStatuses.has(info.status)) return false;
    if (transientStatuses.has(info.status)) return true;
  }

  const googleStatus = info.googleError?.status;
  if (googleStatus === 'UNAVAILABLE' || googleStatus === 'INTERNAL' || googleStatus === 'DEADLINE_EXCEEDED') {
    return true;
  }

  const rawCode = 'code' in error ? error.code : undefined;
  if (typeof rawCode === 'string' && transientNetworkCodes.has(rawCode)) return true;

  const cause = 'cause' in error && error.cause && typeof error.cause === 'object' ? error.cause : null;
  const causeCode = cause && 'code' in cause ? cause.code : undefined;
  if (typeof causeCode === 'string' && transientNetworkCodes.has(causeCode)) return true;

  const name = error instanceof Error ? error.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') return true;
  if (error instanceof TypeError && /fetch|network|socket|timeout/i.test(error.message)) return true;

  return false;
}

export type GenerateJsonOptions = {
  model?: string;
  timeoutMs?: number;
};

export async function generateJson(
  apiKey: string,
  contents: Part[],
  responseSchema: Schema,
  options?: GenerateJsonOptions,
) {
  const timeoutMs = options?.timeoutMs ?? 15_000;
  const model = options?.model?.trim() || 'gemini-3.5-flash-lite';
  // AI Studio AQ. keys use the Gemini API, even if the host defaults to Vertex AI.
  const client = new GoogleGenAI({ apiKey, enterprise: apiKey.startsWith('AQ.') ? false : undefined });
  await reserveGeminiRequest();
  const result = await client.models.generateContent({
    model,
    contents,
    config: {
      responseMimeType: 'application/json',
      responseSchema,
      httpOptions: { timeout: timeoutMs, retryOptions: { attempts: 1 } },
      abortSignal: AbortSignal.timeout(timeoutMs),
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
