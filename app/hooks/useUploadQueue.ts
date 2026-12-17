import { type Crop } from '../components/imageCrop';
import { useEffect, useRef, useState } from 'react';
import imageCompression from 'browser-image-compression';
import { toast } from 'react-toastify';
import {
  classifyUploadFailure,
  createQueueItems,
  getQueueSummary,
  maxPhotos,
  removeQueueEntry,
  runUploadBatch,
  setDraftCrop,
  type UploadOutcome,
  type UploadQueueItem,
} from '@/lib/uploadQueue';
import type { ClothItem } from '../components/home/types';

export { maxPhotos };

export async function compressPhoto(file: File, signal: AbortSignal) {
  const compressed = await imageCompression(file, {
    maxSizeMB: 0.8, maxWidthOrHeight: 1024, useWebWorker: true, signal,
  });
  return imageCompression.getDataUrlFromFile(compressed);
}

async function uploadPhoto(file: File, signal: AbortSignal): Promise<UploadOutcome> {
  const imageBase64 = await compressPhoto(file, signal);
  const send = () => fetch('/api/clothes', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64 }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(40000)]),
  });
  let response = await send();
  if (response.status === 429 && !response.headers.has('Retry-After')) {
    const body = await response.json().catch(() => null);
    return { ok: false, ...classifyUploadFailure(response.status, body) };
  }
  // Retry only an explicit rejection, never an ambiguous POST timeout.
  if (response.status === 429) {
    const seconds = Number(response.headers.get('Retry-After') ?? 10);
    if (seconds > 0 && seconds <= 60) {
      await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, seconds * 1000);
        signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
      });
      signal.throwIfAborted();
      response = await send();
    }
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.success || !body.data?._id) {
    return { ok: false, ...classifyUploadFailure(response.status, body) };
  }
  return { ok: true, item: body.data };
}

export function useUploadQueue(onAdded: (item: ClothItem) => void) {
  const [items, setItems] = useState<UploadQueueItem[]>([]);
  const itemsRef = useRef<UploadQueueItem[]>([]);
  const [isUploading, setUploading] = useState(false);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  function updateItems(updater: (current: UploadQueueItem[]) => UploadQueueItem[]) {
    const next = updater(itemsRef.current);
    itemsRef.current = next;
    setItems(next);
  }

  function select(selection: File[]) {
    if (!selection.length || running.current) return;
    if (selection.length > maxPhotos) {
      toast.warning(`En fazla ${maxPhotos} fotoğraf seçebilirsin. İlk ${maxPhotos} fotoğraf alındı.`);
    }
    updateItems(() => createQueueItems(selection));
  }

  function setCrop(id: string, crop?: Crop) {
    if (running.current) return;
    updateItems(current => setDraftCrop(current, id, crop));
  }

  function remove(id: string) {
    if (running.current) return;
    updateItems(current => removeQueueEntry(current, id));
  }

  async function executeBatch(targetIds: string[]) {
    if (!targetIds.length || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    setUploading(true);
    try {
      const { succeeded } = await runUploadBatch({
        initialItems: itemsRef.current,
        targetIds,
        uploadOne: uploadPhoto,
        signal: controller.signal,
        onUpdate: updateItems,
        onAdded,
      });
      if (controller.signal.aborted) return;
      const finalSummary = getQueueSummary(itemsRef.current);
      if (finalSummary.errorCount === 0 && finalSummary.idleCount === 0 && finalSummary.successCount > 0) {
        toast.success(`${finalSummary.successCount} parça dolabına eklendi.`);
      } else if (succeeded > 0 && finalSummary.errorCount > 0) {
        // Keep failed items and persistent summary visible in AddTab without auto-dismissing.
      }
    } finally {
      running.current = null;
      if (!controller.signal.aborted) setUploading(false);
    }
  }

  async function upload() {
    const targetIds = itemsRef.current.filter(entry => entry.status === 'idle').map(entry => entry.id);
    await executeBatch(targetIds);
  }

  async function retryItem(id: string) {
    const entry = itemsRef.current.find(item => item.id === id);
    if (!entry || entry.status !== 'error' || !entry.retryable) return;
    await executeBatch([id]);
  }

  async function retryFailed() {
    const targetIds = itemsRef.current
      .filter(entry => entry.status === 'error' && entry.retryable)
      .map(entry => entry.id);
    await executeBatch(targetIds);
  }

  const summary = getQueueSummary(items);

  return {
    items,
    summary,
    isUploading,
    select,
    setCrop,
    remove,
    upload,
    retryItem,
    retryFailed,
  };
}
