import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import type { CategoryFilter } from '@/lib/categories';
import type { ClothItem, GenerateMode, OutfitResult, WeatherDay } from '../components/home/types';
import type { useFavorites } from './useFavorites';

type Options = {
  clothes: ClothItem[];
  weather?: WeatherDay;
  saveFavorite: ReturnType<typeof useFavorites>['saveFavorite'];
  onManualSaved: () => void;
};

export function useOutfit({ clothes, weather, saveFavorite, onManualSaved }: Options) {
  const [mode, setMode] = useState<GenerateMode>('ai');
  const [anchorId, setAnchorId] = useState<string>();
  const anchor = clothes.find(item => item._id === anchorId);
  const [mood, setMood] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [result, setResult] = useState<OutfitResult | null>(null);
  const [manualMood, setManualMood] = useState('');
  const [manualCategory, setManualCategory] = useState<CategoryFilter>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const selected = clothes.filter(item => selectedIds.includes(item._id));
  const outfitResult = result?.outfit.every(item => clothes.some(c => c._id === item._id)) ? result : null;

  function setAnchor(id?: string) {
    request.current?.abort();
    setIsGenerating(false);
    setResult(null);
    setAnchorId(id);
    setMode('ai');
    if (id && !mood.trim()) setMood('Günlük');
  }

  function changeMood(value: string) {
    if (value === mood) return;
    request.current?.abort();
    setIsGenerating(false);
    setResult(null);
    setMood(value);
  }

  async function generate() {
    if (!mood.trim() || !clothes.length) return;
    if (request.current && !request.current.signal.aborted) return;
    const controller = new AbortController();
    request.current = controller;
    setIsGenerating(true);
    setResult(null);
    try {
      const res = await fetch('/api/generate', {
        method: 'POST', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mood, weather, anchorClothId: anchor?._id }),
      });
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok || !Array.isArray(data?.outfit) || !data.outfit.length ||
          typeof data.explanation !== 'string') {
        toast.error(data?.error ?? 'Kombin oluşturulamadı.');
        return;
      }
      setResult(data);
    } catch {
      if (!controller.signal.aborted) toast.error('Kombin oluşturulamadı. Lütfen tekrar dene.');
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setIsGenerating(false);
    }
  }

  function saveResult() {
    if (!outfitResult) return;
    void saveFavorite({
      mood, explanation: outfitResult.explanation, clothIds: outfitResult.outfit.map(item => item._id),
    });
  }

  function toggle(id: string) {
    setSelectedIds(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]);
  }

  async function saveManual() {
    if (!selected.length) return toast.warning('En az bir parça seçmelisin.');
    if (!manualMood.trim()) return toast.info('Kombinine bir isim ver.');
    const saved = await saveFavorite({
      mood: manualMood, explanation: 'Benim seçimim, benim tarzım.', clothIds: selected.map(item => item._id),
    });
    if (saved) {
      setSelectedIds([]);
      setManualMood('');
      onManualSaved();
    }
  }

  return {
    anchor, setAnchor, mode, setMode, mood, changeMood, isGenerating, generate, outfitResult, saveResult,
    manualMood, setManualMood, manualCategory, setManualCategory, selected, toggle, saveManual,
  };
}
