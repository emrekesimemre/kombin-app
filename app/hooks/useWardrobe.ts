import { useShoppingCheck } from './useShoppingCheck';
import { useState } from 'react';
import { useUploadQueue } from './useUploadQueue';
import { toast } from 'react-toastify';
import type { CategoryFilter } from '@/lib/categories';
import type { ClothItem, ClothChanges } from '../components/home/types';
import { useList } from './useList';

export function useWardrobe(active: boolean, refreshFavorites: () => void) {
  const {
    reload, initial, initialCount, updateItems, items: clothes, loading: isLoadingWardrobe, error: wardrobeError, refresh: refreshWardrobe,
  } = useList<ClothItem>(active, '/api/clothes', 'Dolabın yüklenemedi.');
  function onAdded(item: ClothItem) {
    updateItems(items => [item, ...items.filter(piece => piece._id !== item._id)]);
    if (wardrobeError) refreshWardrobe();
  }
  const queue = useUploadQueue(onAdded);
  const shopping = useShoppingCheck(onAdded);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('all');

  async function deleteCloth(id: string) {
    const res = await fetch(`/api/clothes?id=${encodeURIComponent(id)}`, {
      method: 'DELETE', signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error((await res.json()).error || 'Kıyafet silinemedi. Lütfen tekrar dene.');
    updateItems(items => items.filter(item => item._id !== id));
    refreshFavorites();
    toast.success('Kıyafet silindi.');
  }

  async function updateCloth(id: string, changes: ClothChanges) {
    const res = await fetch('/api/clothes', {
      method: 'PATCH', signal: AbortSignal.timeout(20_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...changes }),
    });
    const body = await res.json();
    if (!res.ok || !body.success || body.data?._id !== id) {
      throw new Error(body.error ?? 'Kıyafet güncellenemedi.');
    }
    updateItems(items => items.map(item => item._id === id ? { ...item, wearMode: undefined, topLength: undefined, ...body.data } : item));
    refreshFavorites();
    toast.success('Parça detayları güncellendi.');
  }

  function applyWear(updates: Pick<ClothItem, '_id' | 'wearCount' | 'lastWornAt'>[]) {
    const byId = new Map(updates.map(item => [item._id, item]));
    updateItems(items => items.map(item => byId.has(item._id) ? { ...item, ...byId.get(item._id) } : item));
  }

  return {
    reload, initial, initialCount, applyWear, clothes, isLoadingWardrobe, wardrobeError, refreshWardrobe,
    queue, shopping, deleteCloth, updateCloth,
    searchQuery, setSearchQuery, selectedCategory, setSelectedCategory,
  };
}
