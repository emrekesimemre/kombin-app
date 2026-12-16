import { useEffect, useState } from 'react';
import type { WeatherData, WeatherDay } from '../components/home/types';

type Forecast = { isLoading: boolean; data: WeatherData | null; note: string };

function validDay(value: Partial<WeatherDay> | undefined): value is WeatherDay {
  return !!value && Number.isFinite(value.temp) &&
    typeof value.condition === 'string' && typeof value.icon === 'string';
}

function locate() {
  return new Promise<GeolocationCoordinates | null>(resolve => {
    if (!navigator.geolocation) return resolve(null);
    // A pending permission prompt can outlive the geolocation timeout.
    const limit = AbortSignal.timeout(6000);
    limit.addEventListener('abort', () => resolve(null), { once: true });
    navigator.geolocation.getCurrentPosition(
      position => resolve(position.coords),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 5000, maximumAge: 300000 },
    );
  });
}

export function useWeather(day: string): Forecast {
  const [forecast, setForecast] = useState<Forecast & { day: string }>();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const coords = await locate().catch(() => null);
      if (controller.signal.aborted) return;
      // Without coordinates the API uses its Istanbul default.
      const query = coords ? `?lat=${coords.latitude}&lon=${coords.longitude}` : '';
      try {
        const response = await fetch('/api/weather' + query, {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
        });
        const data: Partial<WeatherData> = await response.json();
        if (!response.ok || !validDay(data?.today) || !validDay(data?.tomorrow)) throw new Error();
        if (controller.signal.aborted) return;
        setForecast({
          day, isLoading: false,
          data: {
            location: typeof data.location === 'string' && data.location.trim() ? data.location : 'Konum bilinmiyor',
            today: data.today, tomorrow: data.tomorrow,
          },
          note: coords ? '' : 'Konum alınamadı. İstanbul tahmini gösteriliyor.',
        });
      } catch {
        if (!controller.signal.aborted) {
          setForecast({ day, isLoading: false, data: null, note: 'Hava durumu alınamadı. Kombinini hava bilgisi olmadan oluşturabilirsin.' });
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [day]);

  return forecast?.day === day ? forecast : { isLoading: true, data: null, note: '' };
}
