import { WeatherSkeleton } from '../Skeleton';
import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Info, Moon, Sun } from 'lucide-react';
import type { useWeather } from '@/app/hooks/useWeather';

function WeatherIcon({ code }: { code: string }) {
  const icons: Record<string, typeof Sun> = {
    '01': code.endsWith('n') ? Moon : Sun,
    '02': CloudSun, '03': Cloud, '04': Cloud, '09': CloudRain, '10': CloudRain,
    '11': CloudLightning, '13': CloudSnow, '50': CloudFog,
  };
  const Icon = icons[code.slice(0, 2)] ?? Cloud;
  return <Icon size={19} />;
}

export function WeatherCard({ data, note, isLoading }: ReturnType<typeof useWeather>) {

  return (
    <div className="forecast">
      {isLoading ? <WeatherSkeleton /> : data && (
        <div className="weather panel">
          <strong>{data.location}</strong>
          {[data.today, data.tomorrow].map((day, index) => (
            <span key={index} title={day.condition}>
              {index ? 'Yarın' : 'Bugün'} <WeatherIcon code={day.icon} />{day.temp}°
            </span>
          ))}
        </div>
      )}
      {note && <p className="tip" role="status"><Info size={16} />{note}</p>}
    </div>
  );
}
