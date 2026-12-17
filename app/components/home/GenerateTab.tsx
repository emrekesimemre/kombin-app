import { ClothImage } from './ClothImage';
import { categoryName } from '@/lib/categories';
import type { Activity } from '@/app/hooks/useActivity';
import { OutfitSkeleton, WardrobeSkeleton } from '../Skeleton';
import { LoaderCircle, Lock, Unlock, Plus, Shirt, Sparkles } from 'lucide-react';
import type { useOutfit } from '@/app/hooks/useOutfit';
import type { useWardrobe } from '@/app/hooks/useWardrobe';
import type { useWeather } from '@/app/hooks/useWeather';
import { LoadError } from './LoadError';
import { ManualGrid } from './ManualGrid';
import { OutfitCard } from './OutfitCard';
import { ModeSelector, MoodSelector } from './OutfitControls';
import { WeatherCard } from './WeatherCard';

type GenerateTabProps = {
  wardrobe: ReturnType<typeof useWardrobe>;
  outfit: ReturnType<typeof useOutfit>;
  weather: ReturnType<typeof useWeather>;
  activity: Activity;
  isSaving: boolean;
  onAdd: () => void;
};

export default function GenerateTab({ wardrobe, outfit, weather, activity, isSaving, onAdd }: GenerateTabProps) {
  const { clothes, wardrobeError, isLoadingWardrobe, refreshWardrobe } = wardrobe;
  const { anchor, setAnchor, mode, setMode, mood, changeMood, isGenerating, generate, outfitResult, saveResult } = outfit;
  const ready = !isLoadingWardrobe && !wardrobeError && clothes.length > 0;

  return (
    <section className="flow">
      <div><p className="eyebrow">Stil seçkisi</p><h1>Kombin <em>oluştur</em></h1></div>
      <ModeSelector generateMode={mode} onModeChange={setMode} />
      {mode === 'ai' && <WeatherCard {...weather} />}
      {isLoadingWardrobe ? <WardrobeSkeleton /> : wardrobeError ? (
        <LoadError message={wardrobeError} retry={refreshWardrobe} />
      ) : !clothes.length && (
        <div className="panel state-card">
          <Shirt size={32} />
          <h2>Dolabın henüz boş</h2>
          <p className="muted">{mode === 'ai'
            ? 'İlk kombin önerin için dolabına bir parça ekle.'
            : 'Kendi kombinini hazırlamak için önce dolabına parça ekle.'}</p>
          <button className="primary" onClick={onAdd}><Plus />Kıyafet ekle</button>
        </div>
      )}
      {mode === 'ai' ? (
        <>
          {ready && anchor && (
            <div className="panel row fixed-piece">
              <ClothImage src={anchor.imageUrl} alt={categoryName(anchor.category)} />
              <div>
                <strong><Lock size={14} />Sabit Parça</strong>
                <p className="muted">{anchor.tags?.[0] || categoryName(anchor.category)}</p>
              </div>
              <button className="secondary" onClick={() => setAnchor()}><Unlock />Kilidi kaldır</button>
            </div>
          )}
          {ready && <MoodSelector mood={mood} onMoodChange={changeMood} />}
          <button className="primary" aria-busy={isGenerating} disabled={!ready || !mood.trim() || isGenerating} onClick={generate}>
            {isGenerating ? <><LoaderCircle className="spin" />Hazırlanıyor…</> : <><Sparkles />Kombin oluştur</>}
          </button>
          {isGenerating && <OutfitSkeleton />}
          {ready && outfitResult && (
            <OutfitCard mood={mood} outfitResult={outfitResult} clothes={clothes} activity={activity} isSaving={isSaving} onSaveFavorite={saveResult} />
          )}
        </>
      ) : ready && <ManualGrid clothes={clothes} outfit={outfit} activity={activity} isSaving={isSaving} />}
    </section>
  );
}
