import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

function coordinate(values: string[], limit: number) {
  if (values.length !== 1) return null;
  const raw = values[0].trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Giriş yapmalısın' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const useDefault = !searchParams.has('lat') && !searchParams.has('lon');
    const lat = useDefault ? 41.0082 : coordinate(searchParams.getAll('lat'), 90);
    const lon = useDefault ? 28.9784 : coordinate(searchParams.getAll('lon'), 180);
    if (lat === null || lon === null) {
      return NextResponse.json({ error: 'Geçersiz koordinatlar' }, { status: 400 });
    }

    const apiKey = process.env.OPENWEATHER_API_KEY;
    const res = await fetch(
      `https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&appid=${apiKey}&units=metric&lang=tr`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) throw new Error('Hava durumu alınamadı');
    const data = await res.json();

    // Bugün (ilk veri) ve Yarın (yaklaşık 24 saat sonraki veri)
    const today = data.list[0];
    const tomorrow = data.list[8] ?? data.list[1] ?? data.list[0]; // Kısa listede fallback
    const location = data?.city?.name || 'İstanbul';
    return NextResponse.json({
      location,
      today: {
        temp: Math.round(today.main.temp),
        condition: today.weather[0].description,
        icon: today.weather[0].icon,
      },
      tomorrow: {
        temp: Math.round(tomorrow.main.temp),
        condition: tomorrow.weather[0].description,
        icon: tomorrow.weather[0].icon,
      }
    });
  } catch (error) {
    const timeout = error instanceof Error && error.name === 'TimeoutError';
    return NextResponse.json(
      { error: timeout ? 'Hava durumu isteği zaman aşımına uğradı' : 'Hava durumu alınamadı' },
      { status: timeout ? 504 : 502 }
    );
  }
}
