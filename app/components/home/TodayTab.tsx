import { CollageButton } from '../CollageExportModal';
import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Activity } from '@/app/hooks/useActivity';
import type { useWardrobe } from '@/app/hooks/useWardrobe';
import type { useWeather } from '@/app/hooks/useWeather';
import { categoryName, sortOutfitPieces } from '@/lib/categories';
import { countActiveWardrobePieces, MIN_SHOPPING_WARDROBE } from '@/lib/wardrobeInsights';
import { OutfitSkeleton, Skeleton } from '../Skeleton';
import { ClothImage } from './ClothImage';
import { LoadError } from './LoadError';
import { OnboardingCard } from './OnboardingCard';
import { WeatherCard } from './WeatherCard';
import { WearButton } from './WearButton';
import type { ClothItem } from './types';

type TodayProps = {
  name?: string | null;
  activity: Activity;
  wardrobe: ReturnType<typeof useWardrobe>;
  weather: ReturnType<typeof useWeather>;
  refreshTick?: number;
  onAdd: () => void;
};

type Daily = { ids: string[]; explanation: string; day: string };

function DailyLook({ activity, clothes, weather }: Pick<TodayProps, 'activity' | 'weather'> & { clothes: ClothItem[] }) {
  const [look, setLook] = useState<Daily>();
  const [error, setError] = useState('');
  const [request, setRequest] = useState({ refresh: false });
  const [pending, setPending] = useState(true);
  const forecast = weather.data?.today;

  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(50000)]);
    let poll: ReturnType<typeof setTimeout>;
    async function load(refresh: boolean) {
      try {
        const response = await fetch('/api/daily', {
          method: 'POST', cache: 'no-store', signal, headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ weather: forecast, refresh, lookupOnly: weather.isLoading && !refresh }),
        });
        if (controller.signal.aborted || response.status === 204) return;
        if (response.status === 202) {
          // Another device is preparing today's outfit. Poll the cache without forcing regeneration.
          poll = setTimeout(() => load(false), 1500);
          return;
        }
        if (response.status === 429 || response.status === 409) {
          const body = await response.json();
          if (controller.signal.aborted) return;
          setError(body.error || (response.status === 429
            ? 'Günlük yenileme sınırına ulaştın.'
            : 'Kombin yenilenemedi. Son seçimin korunuyor.'));
          setPending(false);
          return;
        }
        if (!response.ok) throw new Error();
        const data: Daily = await response.json();
        if (controller.signal.aborted) return;
        setLook(data);
        setPending(false);
      } catch {
        if (!controller.signal.aborted) {
          setError('Kombin yenilenemedi. Son seçimin korunuyor.');
          setPending(false);
        }
      }
    }
    void load(request.refresh);
    return () => { controller.abort(); clearTimeout(poll); };
  }, [request, pending, forecast, weather.isLoading]);

  function reload(refresh: boolean) {
    setRequest({ refresh });
    setError('');
    setPending(true);
  }

  if (pending) return <OutfitSkeleton />;
  if (!look) return <LoadError message={error || "Günün kombini alınamadı."} retry={() => reload(false)} />;
  const pieces = sortOutfitPieces(clothes.filter(item => look.ids.includes(item._id)));
  return (
    <article className="panel flow daily">
      <div className="card-heading">
        <h2>Günün Kombini</h2>
        <button className="renew" onClick={() => reload(true)}><RefreshCw size={15} />Yenile</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {pieces.length !== look.ids.length ? (
        <p className="muted">Bu kombindeki bir parça artık dolabında yok. Yeni bir öneri için Yenile’ye dokun.</p>
      ) : (
        <>
          <div className={pieces.length <= 3 ? 'lookbook-preview' : pieces.length === 4 ? 'pieces grid-two' : 'pieces'}>
            {pieces.map(item => <ClothImage key={item._id} src={item.imageUrl} alt={categoryName(item.category)} />)}
          </div>
          <p>{look.explanation}</p>
          <CollageButton pieces={pieces} title="Günün Kombini" />
          <WearButton ids={look.ids} activity={activity} />
        </>
      )}
    </article>
  );
}

export default function TodayTab({ name, activity, wardrobe, weather, refreshTick = 0, onAdd }: TodayProps) {
  const { clothes, isLoadingWardrobe, wardrobeError, refreshWardrobe } = wardrobe;
  const { now, stats, day } = activity;
  const timeZone = 'Europe/Istanbul';
  const hour = Number(now.toLocaleTimeString('tr-TR', { timeZone, hour: '2-digit' }));
  const greeting = hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
  const first = name?.trim().split(/\s+/)[0];
  const activeCount = countActiveWardrobePieces(clothes);

  return (
    <section className="flow">
      <div>
        <p className="eyebrow">{now.toLocaleDateString('tr-TR', { timeZone, weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1>{greeting}{first && <>, <em>{first}</em></>}</h1>
      </div>
      <WeatherCard {...weather} />
      {isLoadingWardrobe ? <OutfitSkeleton /> : wardrobeError ? (
        <LoadError message={wardrobeError} retry={refreshWardrobe} />
      ) : (
        <>
          {activeCount < MIN_SHOPPING_WARDROBE && <OnboardingCard clothes={clothes} onAdd={onAdd} />}
          {clothes.length > 0 && <DailyLook key={`${day}-${refreshTick}`} clothes={clothes} activity={activity} weather={weather} />}
        </>
      )}
      {activity.error ? <LoadError message="Giyim özeti alınamadı." retry={activity.retry} /> :
        !stats || isLoadingWardrobe ? <Skeleton className="skeleton-copy" /> : !wardrobeError &&
        <p className="muted daily-summary">Dolabında {clothes.length} parça var · Bu ay {stats.month} kombin giydin</p>}
    </section>
  );
}
