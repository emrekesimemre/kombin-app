import { useReload } from './useReload';
import { useCallback, useEffect, useState } from 'react';

type Snapshot<T> = { revision: number; initialCount?: number; items: T[]; error: string | null };

export function useList<T>(active: boolean, url: string, failure: string) {
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot<T>>({ revision: -1, items: [], error: null });
  const pending = snapshot.revision !== revision;

  const reload = useReload(useCallback(async (signal: AbortSignal) => {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
        cache: 'no-store',
      });
      const body = await response.json();
      if (!response.ok || !body?.success || !Array.isArray(body.data)) throw new Error(failure);
      if (!signal.aborted) setSnapshot(current => ({
        revision, items: body.data, error: null, initialCount: current.initialCount ?? body.data.length,
      }));
    } catch {
      if (!signal.aborted) setSnapshot(current => ({ ...current, revision, error: failure }));
    }
  }, [revision, url, failure]));

  useEffect(() => {
    if (active && pending) void reload();
  }, [active, pending, reload]);

  // Renew day-bucketed CDN links in long-running or resumed PWA sessions.
  useEffect(() => {
    if (!active) return;
    let day = Math.floor(Date.now() / 86400000);
    function renew() {
      const today = Math.floor(Date.now() / 86400000);
      if (!document.hidden && today !== day) {
        day = today;
        void reload();
      }
    }
    const timer = window.setInterval(renew, 3600000);
    document.addEventListener('visibilitychange', renew);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', renew);
    };
  }, [active, reload]);

  return {
    reload,
    initial: snapshot.revision === -1,
    initialCount: snapshot.initialCount,
    items: snapshot.items,
    loading: active && pending,
    error: pending ? null : snapshot.error,
    updateItems: (update: (items: T[]) => T[]) =>
      setSnapshot(current => ({ ...current, items: update(current.items) })),
    refresh: () => setRevision(current => current + 1),
  };
}
