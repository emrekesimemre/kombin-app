"use client";

import { MIN_SHOPPING_WARDROBE } from '@/lib/wardrobeInsights';
import { signOut, useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import AppSplash from './components/AppSplash';
import PullToRefresh from './components/PullToRefresh';
import AddTab from './components/home/AddTab';
import BottomNav from './components/home/BottomNav';
import FavoritesTab from './components/home/FavoritesTab';
import GenerateTab from './components/home/GenerateTab';
import HomeShell from './components/home/HomeShell';
import ProfileTab from './components/home/ProfileTab';
import TodayTab from './components/home/TodayTab';
import WardrobeTab from './components/home/WardrobeTab';
import type { Tab } from './components/home/types';
import { useActivity } from './hooks/useActivity';
import { useFavorites } from './hooks/useFavorites';
import { useOutfit } from './hooks/useOutfit';
import { useWardrobe } from './hooks/useWardrobe';
import { useWeather } from './hooks/useWeather';

export default function Home() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/login');
  }, [status, router]);

  if (status !== 'authenticated') return <AppSplash />;

  return <Workspace key={session.user?.email} email={session.user?.email} userName={session.user?.name} />;
}

function Workspace({ userName, email }: { userName?: string | null; email?: string | null }) {
  const [selected, setTab] = useState<Tab | null>(null);
  const [showFavorites, setShowFavorites] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const favorites = useFavorites(selected === 'wardrobe' && showFavorites, onFavoritesChanged);
  const wardrobe = useWardrobe(true, favorites.refreshFavorites);
  const tab = selected ?? (wardrobe.initialCount === undefined ? 'wardrobe' :
    wardrobe.initialCount >= MIN_SHOPPING_WARDROBE ? 'today' : 'add');
  const activity = useActivity(wardrobe.applyWear, tab === 'profile');
  const weather = useWeather(activity.day);
  const outfit = useOutfit({
    clothes: wardrobe.clothes,
    weather: weather.data?.today,
    saveFavorite: favorites.saveFavorite,
    onManualSaved: () => {
      setShowFavorites(true);
      setTab(current => current === 'generate' ? 'wardrobe' : current);
    },
  });

  function onFavoritesChanged() {
    activity.markStale();
  }

  function openAddInWardrobeMode() {
    wardrobe.shopping.setActive(false);
    setTab('add');
  }

  function openAnchorOutfit(id: string) {
    outfit.setAnchor(id);
    setTab('generate');
  }

  async function refreshAll() {
    setRefreshTick(tick => tick + 1);
    await Promise.all([
      wardrobe.reload(),
      weather.reload(),
      activity.reload(),
      ...(tab === 'wardrobe' && showFavorites ? [favorites.reload()] : []),
    ]);
  }

  if (wardrobe.initial) return <AppSplash initial />;

  return (
    <>
      <AppSplash />
      <PullToRefresh enabled={tab !== 'add'} onRefresh={refreshAll}>
        <HomeShell userName={userName} onSignOut={() => signOut()}>
          {tab === 'today' && <TodayTab name={userName} wardrobe={wardrobe} weather={weather}
            activity={activity} refreshTick={refreshTick} onAdd={openAddInWardrobeMode} />}
          {tab === 'profile' && (
            <ProfileTab
              name={userName}
              email={email}
              wardrobe={wardrobe}
              activity={activity}
              onOpenWardrobe={() => {
                setShowFavorites(false);
                setTab('wardrobe');
              }}
              onOpenFavorites={() => {
                setShowFavorites(true);
                setTab('wardrobe');
              }}
              onAnchor={openAnchorOutfit}
            />
          )}
          {tab === 'add' && (
            <AddTab queue={wardrobe.queue} shopping={wardrobe.shopping} clothes={wardrobe.clothes} />
          )}
          {tab === 'generate' && (
            <GenerateTab activity={activity} wardrobe={wardrobe} outfit={outfit} weather={weather}
              isSaving={favorites.isSaving} onAdd={openAddInWardrobeMode} />
          )}
          {tab === 'wardrobe' && (
            <section className="flow">
              <div><p className="eyebrow">Koleksiyon</p><h1>Dolabım</h1></div>
              <div className="modes row" role="group" aria-label="Koleksiyon görünümü">
                <button aria-pressed={!showFavorites} onClick={() => setShowFavorites(false)}>Kıyafetler</button>
                <button aria-pressed={showFavorites} onClick={() => setShowFavorites(true)}>Favoriler</button>
              </div>
              {showFavorites ? (
                <FavoritesTab
                  onDelete={favorites.deleteFavorite}
                  favorites={favorites.favorites}
                  isLoadingFavorites={favorites.isLoadingFavorites}
                  favoritesError={favorites.favoritesError}
                  onRetry={favorites.refreshFavorites}
                  activity={activity}
                  onGenerate={() => setTab('generate')}
                />
              ) : (
                <WardrobeTab
                  clothes={wardrobe.clothes}
                  isLoadingWardrobe={wardrobe.isLoadingWardrobe}
                  wardrobeError={wardrobe.wardrobeError}
                  onRetry={wardrobe.refreshWardrobe}
                  searchQuery={wardrobe.searchQuery}
                  selectedCategory={wardrobe.selectedCategory}
                  onSearchChange={wardrobe.setSearchQuery}
                  onCategoryChange={wardrobe.setSelectedCategory}
                  onDelete={wardrobe.deleteCloth}
                  onUpdate={wardrobe.updateCloth}
                  onAnchor={openAnchorOutfit}
                  onAdd={openAddInWardrobeMode}
                />
              )}
            </section>
          )}
        </HomeShell>
      </PullToRefresh>
      <BottomNav activeTab={tab} onChange={setTab} />
    </>
  );
}
