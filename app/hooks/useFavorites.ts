import { useState } from 'react';
import { toast } from 'react-toastify';
import type { FavoriteItem } from '../components/home/types';
import { useList } from './useList';

type NewFavorite = { mood: string; explanation: string; clothIds: string[] };

export function useFavorites(active: boolean, onChange: () => void) {
  const {
    reload, updateItems, items: favorites, loading: isLoadingFavorites, error: favoritesError, refresh: refreshFavorites,
  } = useList<FavoriteItem>(active, '/api/favorites', 'Favorilerin yüklenemedi.');
  const [isSaving, setIsSaving] = useState(false);

  async function saveFavorite(favorite: NewFavorite) {
    if (isSaving) return false;
    setIsSaving(true);
    try {
      const res = await fetch('/api/favorites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(favorite),
      });
      if (!res.ok) throw new Error();
      onChange();
      refreshFavorites();
      toast.success('Favori kombinlerine eklendi!');
      return true;
    } catch {
      toast.error('Kombin kaydedilemedi. Lütfen tekrar dene.');
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteFavorite(id: string) {
    const res = await fetch(`/api/favorites?id=${encodeURIComponent(id)}`, {
      method: 'DELETE', signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error('Favori kaldırılamadı. Lütfen tekrar dene.');
    onChange();
    updateItems(items => items.filter(item => item._id !== id));
    toast.success('Kombin favorilerden kaldırıldı.');
  }

  return { reload, deleteFavorite, favorites, isLoadingFavorites, favoritesError, refreshFavorites, saveFavorite, isSaving };
}
