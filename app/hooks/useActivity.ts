import { useReload } from './useReload';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { dayKey, outfitKey } from '@/lib/calendar';
import type { useWardrobe } from './useWardrobe';

type Stats = {
  day: string;
  favorites: number;
  month: number;
  worn: string[];
  includeHeadscarf?: boolean;
};

export function useActivity(applyWear: ReturnType<typeof useWardrobe>['applyWear'], profile: boolean) {
  const [now, setNow] = useState(() => new Date());
  const day = dayKey(now);
  const [stats, setStats] = useState<Stats>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savingHeadscarf, setSavingHeadscarf] = useState(false);

  useEffect(() => {
    const tick = () => setNow(new Date());
    const clock = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(clock);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const reload = useReload(useCallback(async (signal: AbortSignal) => {
    setNow(new Date());
    try {
      const response = await fetch('/api/user', {
        cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!signal.aborted) {
        setStats(data);
        setError(false);
      }
    } catch {
      if (!signal.aborted) setError(true);
    }
  }, []));

  useEffect(() => {
    void reload();
  }, [day, revision, reload]);

  const wasProfile = useRef(profile);
  useEffect(() => {
    const entered = profile && !wasProfile.current;
    wasProfile.current = profile;
    if (entered) void reload();
  }, [profile, reload]);

  function retry() {
    setError(false);
    setRevision(value => value + 1);
  }

  async function wear(clothIds: string[]) {
    if (saving) return;
    setSaving(true);
    try {
      const response = await fetch('/api/clothes/wear', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clothIds }), signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      applyWear(data.items);
      const key = outfitKey(clothIds);
      setStats(previous => previous && previous.day === data.day && !previous.worn.includes(key)
        ? { ...previous, month: previous.month + 1, worn: [...previous.worn, key] }
        : previous);
      retry();
      toast.success('Bugünkü kombinin kaydedildi.');
    } catch {
      toast.error('Giyim kaydı oluşturulamadı. Lütfen tekrar dene.');
    } finally {
      setSaving(false);
    }
  }

  async function updateIncludeHeadscarf(includeHeadscarf: boolean) {
    if (savingHeadscarf) return;
    const previousValue = stats?.includeHeadscarf;
    setSavingHeadscarf(true);
    setStats(previous => (previous ? { ...previous, includeHeadscarf } : previous));
    try {
      const response = await fetch('/api/user', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ includeHeadscarf }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setStats(previous => (previous ? { ...previous, includeHeadscarf: Boolean(data.includeHeadscarf) } : previous));
    } catch {
      setStats(previous => (previous ? { ...previous, includeHeadscarf: previousValue } : previous));
      toast.error('Tercih kaydedilemedi. Lütfen tekrar dene.');
    } finally {
      setSavingHeadscarf(false);
    }
  }

  return {
    reload,
    now,
    day,
    stats: stats?.day === day ? stats : undefined,
    error,
    retry,
    saving,
    savingHeadscarf,
    wear,
    updateIncludeHeadscarf,
  };
}

export type Activity = ReturnType<typeof useActivity>;
