import { useEffect, useState } from 'react';

type Snapshot<T> = { revision: number; initialCount?: number; items: T[]; error: string | null };

export function useList<T>(active: boolean, url: string, failure: string) {
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot<T>>({ revision: -1, items: [], error: null });
  const pending = snapshot.revision !== revision;

  useEffect(() => {
    if (!active || !pending) return;
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
          cache: 'no-store',
        });
        const body = await response.json();
        if (!response.ok || !body?.success || !Array.isArray(body.data)) throw new Error(failure);
        if (!controller.signal.aborted) setSnapshot(current => ({
          revision, items: body.data, error: null, initialCount: current.initialCount ?? body.data.length,
        }));
      } catch {
        if (!controller.signal.aborted) setSnapshot(current => ({ ...current, revision, error: failure }));
      }
    }

    void load();
    return () => controller.abort();
  }, [active, pending, revision, url, failure]);

  return {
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
