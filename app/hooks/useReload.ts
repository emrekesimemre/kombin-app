import { useCallback, useEffect, useRef } from 'react';

// Initial loads and pull gestures share one request per resource.
export function useReload(load: (signal: AbortSignal) => Promise<void>) {
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), [load]);
  return useCallback(async () => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    await load(controller.signal);
  }, [load]);
}
