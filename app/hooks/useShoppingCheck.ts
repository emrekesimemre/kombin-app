import { selectedFile, type Crop, type PhotoDraft } from '../components/imageCrop';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import type { ShoppingResult } from '@/lib/shopping';
import type { ClothItem } from '../components/home/types';
import { compressPhoto } from './useUploadQueue';

type Checked = ShoppingResult & { imageUrl: string; proof: string };

export function useShoppingCheck(onAdded: (item: ClothItem) => void) {
  const [active, setActive] = useState(false);
  const [file, setFile] = useState<PhotoDraft>();
  const [result, setResult] = useState<Checked>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  function select(photo?: File) {
    if (running.current) return;
    setError('');
    setFile(photo ? { original: photo } : undefined);
    setResult(undefined);
  }

  function setCrop(crop?: Crop) {
    if (running.current || !file || result) return;
    setFile({ ...file, crop });
    setError('');
  }

  function remove() {
    if (running.current) return;
    setError('');
    setFile(undefined);
    setResult(undefined);
  }

  async function submit() {
    if (!file || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setError('');
    try {
      const imageUrl = result?.imageUrl ?? await compressPhoto(selectedFile(file), controller.signal);
      const response = await fetch(result ? '/api/clothes/save-analyzed' : '/api/shopping-check', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(50000)]),
        body: JSON.stringify(result ? { imageUrl, analysis: result.analysis, proof: result.proof } : { imageBase64: imageUrl }),
      });
      const body = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || !body.success) {
        setError(body.error || 'İşlem tamamlanamadı.');
      } else if (result) {
        onAdded(body.data);
        setResult(undefined);
        setFile(undefined);
        toast.success('Yeni parçan dolabına eklendi.');
      } else {
        setResult({ ...body.data, imageUrl });
      }
    } catch {
      if (!controller.signal.aborted) setError(result
        ? 'Kayıt doğrulanamadı. Tekrar denemeden önce dolabını kontrol et.'
        : 'Fotoğraf işlenemedi veya bağlantı kesildi.');
    } finally {
      running.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return { active, setActive, file, select, setCrop, remove, result, busy, error, submit };
}
