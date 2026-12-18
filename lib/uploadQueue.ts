import { selectedFile, type Crop, type PhotoDraft } from '../app/components/imageCrop';
import type { ClothItem } from '../app/components/home/types';

export const maxPhotos = 8;
export const defaultInterItemDelayMs = 650;

function waitWithSignal(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return Promise.resolve();
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export type UploadItemStatus = 'idle' | 'uploading' | 'success' | 'error';

export type UploadQueueItem = {
  id: string;
  draft: PhotoDraft;
  status: UploadItemStatus;
  errorMessage?: string;
  retryable: boolean;
  item?: ClothItem;
};

export type UploadOutcome =
  | { ok: true; item: ClothItem }
  | { ok: false; errorMessage: string; retryable: boolean; limit?: boolean };

export type UploadBatchSummary = {
  total: number;
  idleCount: number;
  uploadingCount: number;
  successCount: number;
  errorCount: number;
  retryableErrorCount: number;
};

const technicalPattern = /<\s*(?:!doctype|html|body|pre)|(?:TypeError|ReferenceError|SyntaxError|Error:|at\s+\S+\s*\()/i;

export function sanitizeUploadError(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (!normalized || technicalPattern.test(normalized)) return fallback;
  return normalized.length > 140 ? normalized.slice(0, 137) + '…' : normalized;
}

export function classifyUploadFailure(
  status: number,
  body: { code?: unknown; error?: unknown } | null | undefined,
): { errorMessage: string; retryable: boolean; limit: boolean } {
  if (body?.code === 'DAILY_LIMIT') {
    return {
      errorMessage: sanitizeUploadError(
        body?.error,
        'Günlük fotoğraf analizi sınırına ulaştın. Daha sonra tekrar deneyebilirsin.',
      ),
      retryable: false,
      limit: true,
    };
  }
  if (status === 429) {
    return {
      errorMessage: sanitizeUploadError(
        body?.error,
        'Analiz kotası şu an dolu, biraz sonra tekrar dene.',
      ),
      retryable: true,
      limit: true,
    };
  }
  if (status === 401) {
    return {
      errorMessage: 'Oturumun sona ermiş görünüyor. Tekrar giriş yap.',
      retryable: false,
      limit: false,
    };
  }
  if (status === 400) {
    return {
      errorMessage: sanitizeUploadError(body?.error, 'Geçerli bir kıyafet fotoğrafı seçmelisin.'),
      retryable: false,
      limit: false,
    };
  }
  return {
    errorMessage: sanitizeUploadError(body?.error, 'Sunucu yanıt vermedi. Tekrar deneyebilirsin.'),
    retryable: true,
    limit: false,
  };
}

let sequence = 0;
function defaultId() {
  sequence += 1;
  return `photo-${Date.now()}-${sequence}`;
}

export function createQueueItems(
  files: readonly File[],
  makeId: () => string = defaultId,
): UploadQueueItem[] {
  return files.slice(0, maxPhotos).map(original => ({
    id: makeId(),
    draft: { original },
    status: 'idle',
    retryable: false,
  }));
}

export function getQueueSummary(items: readonly UploadQueueItem[]): UploadBatchSummary {
  let idleCount = 0;
  let uploadingCount = 0;
  let successCount = 0;
  let errorCount = 0;
  let retryableErrorCount = 0;

  for (const entry of items) {
    if (entry.status === 'idle') idleCount += 1;
    else if (entry.status === 'uploading') uploadingCount += 1;
    else if (entry.status === 'success') successCount += 1;
    else {
      errorCount += 1;
      if (entry.retryable) retryableErrorCount += 1;
    }
  }

  return {
    total: items.length,
    idleCount,
    uploadingCount,
    successCount,
    errorCount,
    retryableErrorCount,
  };
}

export function setDraftCrop(
  items: readonly UploadQueueItem[],
  id: string,
  crop?: Crop,
): UploadQueueItem[] {
  return items.map(entry =>
    entry.id === id && entry.status !== 'success' && entry.status !== 'uploading'
      ? { ...entry, draft: { ...entry.draft, crop } }
      : entry,
  );
}

export function removeQueueEntry(items: readonly UploadQueueItem[], id: string): UploadQueueItem[] {
  return items.filter(entry => entry.id !== id);
}

export async function runUploadBatch({
  initialItems,
  targetIds,
  uploadOne,
  signal,
  onUpdate,
  onAdded,
  interItemDelayMs = defaultInterItemDelayMs,
  wait = waitWithSignal,
}: {
  initialItems: readonly UploadQueueItem[];
  targetIds: readonly string[];
  uploadOne: (file: File, signal: AbortSignal) => Promise<UploadOutcome>;
  signal: AbortSignal;
  onUpdate: (updater: (current: UploadQueueItem[]) => UploadQueueItem[]) => void;
  onAdded: (item: ClothItem) => void;
  interItemDelayMs?: number;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}): Promise<{ succeeded: number; failed: number; limitHit: boolean }> {
  const targetSet = new Set(targetIds);
  const eligibleIds = initialItems
    .filter(entry => targetSet.has(entry.id) && (entry.status === 'idle' || (entry.status === 'error' && entry.retryable)))
    .map(entry => entry.id);

  if (!eligibleIds.length) {
    return { succeeded: 0, failed: 0, limitHit: false };
  }

  const eligibleSet = new Set(eligibleIds);
  let snapshot = initialItems.map(entry =>
    eligibleSet.has(entry.id)
      ? { ...entry, status: 'idle' as const, errorMessage: undefined, retryable: false }
      : entry,
  );

  onUpdate(() => snapshot);

  let succeeded = 0;
  let failed = 0;
  let limitHit = false;

  const commit = (updater: (current: UploadQueueItem[]) => UploadQueueItem[]) => {
    snapshot = updater(snapshot);
    onUpdate(updater);
  };

  for (const [index, id] of eligibleIds.entries()) {
    if (signal.aborted) break;
    const currentItem = snapshot.find(entry => entry.id === id);
    if (!currentItem || currentItem.status !== 'idle') continue;

    commit(list =>
      list.map(entry => (entry.id === id ? { ...entry, status: 'uploading', errorMessage: undefined } : entry)),
    );

    const outcome = await uploadOne(selectedFile(currentItem.draft), signal).catch((): UploadOutcome => ({
      ok: false,
      errorMessage: 'Fotoğraf işlenemedi veya bağlantı kesildi.',
      retryable: true,
    }));

    if (signal.aborted) break;

    if (outcome.ok) {
      succeeded += 1;
      onAdded(outcome.item);
      commit(list =>
        list.map(entry =>
          entry.id === id
            ? { ...entry, status: 'success', item: outcome.item, errorMessage: undefined, retryable: false }
            : entry,
        ),
      );
    } else {
      failed += 1;
      commit(list =>
        list.map(entry =>
          entry.id === id
            ? { ...entry, status: 'error', errorMessage: outcome.errorMessage, retryable: outcome.retryable }
            : entry,
        ),
      );

      if (outcome.limit) {
        limitHit = true;
        const remainingSet = new Set(eligibleIds.slice(index + 1));
        if (remainingSet.size > 0) {
          failed += remainingSet.size;
          const remainingMessage = outcome.retryable
            ? 'Analiz kotası dolu olduğu için gönderilmedi.'
            : 'Günlük limit nedeniyle gönderilmedi.';
          commit(list =>
            list.map(entry =>
              remainingSet.has(entry.id) && entry.status === 'idle'
                ? {
                    ...entry,
                    status: 'error',
                    errorMessage: remainingMessage,
                    retryable: outcome.retryable,
                  }
                : entry,
            ),
          );
        }
        break;
      }
    }

    if (index < eligibleIds.length - 1 && !signal.aborted) {
      await wait(interItemDelayMs, signal);
    }
  }

  return { succeeded, failed, limitHit };
}
