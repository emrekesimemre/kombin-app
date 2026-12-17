import { selectedFile, type Crop, type PhotoDraft } from '../components/imageCrop';
import { useEffect, useRef, useState } from 'react';
import imageCompression from 'browser-image-compression';
import { toast } from 'react-toastify';
import type { ClothItem } from '../components/home/types';

export const maxPhotos = 8;
type Result = { item: ClothItem } | { error: string; limit?: boolean };

export async function compressPhoto(file: File, signal: AbortSignal) {
  const compressed = await imageCompression(file, {
    maxSizeMB: 0.8, maxWidthOrHeight: 1024, useWebWorker: true, signal,
  });
  return imageCompression.getDataUrlFromFile(compressed);
}

async function uploadPhoto(file: File, signal: AbortSignal): Promise<Result> {
  const imageBase64 = await compressPhoto(file, signal);
  const send = () => fetch('/api/clothes', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64 }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(40000)]),
  });
  let response = await send();
  if (response.status === 429 && !response.headers.has('Retry-After')) {
    const body = await response.json();
    return { error: body.error, limit: body.code === 'DAILY_LIMIT' };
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
  const body = await response.json();
  if (!response.ok || !body?.success || !body.data?._id) {
    return { error: body?.error || 'Yükleme başarısız oldu.', limit: body?.code === 'DAILY_LIMIT' };
  }
  return { item: body.data };
}

export function useUploadQueue(onAdded: (item: ClothItem) => void) {
  const [files, setFiles] = useState<PhotoDraft[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [isUploading, setUploading] = useState(false);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  function select(selection: File[]) {
    if (!selection.length || running.current) return;
    if (selection.length > maxPhotos) {
      toast.warning(`En fazla ${maxPhotos} fotoğraf seçebilirsin. İlk ${maxPhotos} fotoğraf alındı.`);
    }
    setFiles(selection.slice(0, maxPhotos).map(original => ({ original })));
    setResults([]);
  }

  function setCrop(index: number, crop?: Crop) {
    if (running.current) return;
    setFiles(current => current.map((photo, i) => i === index ? { ...photo, crop } : photo));
  }

  function remove(index: number) {
    if (running.current) return;
    setFiles(current => {
      const next = current.filter((_, i) => i !== index);
      if (next.length === 0) setResults([]);
      return next;
    });
  }

  async function upload() {
    if (!files.length || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    setUploading(true);
    let added = 0;
    try {
      for (const [index, file] of files.entries()) {
        const result: Result = await uploadPhoto(selectedFile(file), controller.signal).catch(() => ({
          error: 'Fotoğraf işlenemedi veya bağlantı kesildi.',
        }));
        if (controller.signal.aborted) return;
        if ('item' in result) {
          added++;
          onAdded(result.item);
        }
        if ('error' in result && result.limit) {
          const skipped = files.length - index - 1;
          setResults(previous => [...previous, result, ...Array.from({ length: skipped },
            () => ({ error: 'Günlük limit nedeniyle gönderilmedi.' }))]);
          break;
        }
        setResults(previous => [...previous, result]);
      }
      setFiles([]);
      if (added === files.length) toast.success(`${added} parça dolabına eklendi.`);
      else toast.warning(`${added} parça eklendi, ${files.length - added} yükleme başarısız.`);
    } finally {
      running.current = null;
      if (!controller.signal.aborted) setUploading(false);
    }
  }

  return { files, select, setCrop, remove, results, isUploading, upload };
}
