import type { CoveragePreference } from '@/lib/wearMode';
import type { Plan } from '@/lib/usage';
import { useReload } from './useReload';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { dayKey, outfitKey } from '@/lib/calendar';
import type { useWardrobe } from './useWardrobe';

type Stats = {
  day: string;
  plan?: Plan;
  favorites: number;
  month: number;
  worn: string[];
  includeHeadscarf?: boolean;
  coveragePreference?: CoveragePreference;
};

export function useActivity(applyWear: ReturnType<typeof useWardrobe>['applyWear'], profile: boolean) {
  const [now, setNow] = useState(() => new Date());
  const day = dayKey(now);
  const [stats, setStats] = useState<Stats>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savingPreference, setSavingPreference] = useState(false);
  const lastLoadedAtRef = useRef<number | null>(null);
  const pendingRef = useRef<AbortSignal | null>(null);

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
    pendingRef.current = signal;
    setNow(new Date());
    try {
      const response = await fetch('/api/user', {
        cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!signal.aborted) {
        if (pendingRef.current === signal) lastLoadedAtRef.current = Date.now();
        setStats(data);
        setError(false);
      }
    } catch {
      if (!signal.aborted) setError(true);
    } finally {
      if (pendingRef.current === signal) pendingRef.current = null;
    }
  }, []));

  useEffect(() => {
    void reload();
  }, [day, revision, reload]);

  const wasProfile = useRef(profile);
  useEffect(() => {
    const entered = profile && !wasProfile.current;
    wasProfile.current = profile;
    const lastLoaded = lastLoadedAtRef.current;
    if (entered && !pendingRef.current && (lastLoaded === null || Date.now() - lastLoaded > 60_000)) {
      void reload();
    }
  }, [profile, reload]);

  function markStale() {
    lastLoadedAtRef.current = null;
    // A request started before the favorite changed cannot make the count fresh.
    pendingRef.current = null;
    if (wasProfile.current) void reload();
  }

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

  async function updatePreference(change: { includeHeadscarf: boolean } | { coveragePreference: CoveragePreference }) {
    if (savingPreference) return;
    const previousValue = { includeHeadscarf: stats?.includeHeadscarf, coveragePreference: stats?.coveragePreference };
    setSavingPreference(true);
    setStats(previous => (previous ? { ...previous, ...change } : previous));
    try {
      const response = await fetch('/api/user', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(change),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setStats(previous => (previous ? { ...previous, includeHeadscarf: Boolean(data.includeHeadscarf), coveragePreference: data.coveragePreference } : previous));
    } catch {
      setStats(previous => (previous ? { ...previous, ...previousValue } : previous));
      toast.error('Tercih kaydedilemedi. Lütfen tekrar dene.');
    } finally {
      setSavingPreference(false);
    }
  }

  return {
    reload,
    markStale,
    now,
    day,
    stats: stats?.day === day ? stats : undefined,
    error,
    retry,
    saving,
    savingPreference,
    wear,
    updatePreference,
  };
}

export type Activity = ReturnType<typeof useActivity>;
