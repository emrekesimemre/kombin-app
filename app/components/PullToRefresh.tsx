'use client';

import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { ArrowDown, LoaderCircle } from 'lucide-react';
import { toast } from 'react-toastify';

const threshold = 75;

function eligible() {
  return window.scrollY <= 0 && !document.querySelector('dialog[open], [aria-modal="true"]') &&
    (window.visualViewport?.scale ?? 1) === 1;
}

export default function PullToRefresh({ children, enabled, onRefresh }: {
  children: ReactNode;
  enabled: boolean;
  onRefresh: () => Promise<void>;
}) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const busy = useRef(false);
  const [distance, setDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  function cancel() {
    start.current = null;
    setDistance(0);
  }

  function begin(event: TouchEvent<HTMLDivElement>) {
    cancel();
    if (!enabled || busy.current || event.touches.length !== 1 || !eligible()) return;
    const ios = navigator as Navigator & { standalone?: boolean };
    if (!ios.standalone && !window.matchMedia('(display-mode: standalone)').matches) return;
    if ((event.target as Element).closest('input, textarea, select, [contenteditable], .picker')) return;
    const touch = event.touches[0];
    start.current = { x: touch.clientX, y: touch.clientY, id: touch.identifier };
  }

  useEffect(() => {
    // Only claim a downward overscroll. All other gestures stay native.
    function move(event: globalThis.TouchEvent) {
      const origin = start.current;
      if (!origin) return;
      const touch = event.touches[0];
      if (!enabled || event.touches.length !== 1 || touch.identifier !== origin.id || !eligible()) return cancel();
      const dy = touch.clientY - origin.y;
      const dx = Math.abs(touch.clientX - origin.x);
      if (Math.max(dx, Math.abs(dy)) < 6) return setDistance(0);
      if (dy <= dx * 1.4) return cancel();
      if (event.cancelable) event.preventDefault();
      setDistance(Math.min(dy, threshold));
    }
    window.addEventListener('touchmove', move, { passive: false });
    return () => window.removeEventListener('touchmove', move);
  }, [enabled]);

  async function end(event: TouchEvent<HTMLDivElement>) {
    const origin = start.current;
    cancel();
    if (!origin || !enabled || busy.current || !eligible() || event.touches.length) return;
    const touch = event.changedTouches[0];
    const dy = touch.clientY - origin.y;
    if (origin.id !== touch.identifier || dy < threshold || dy <= Math.abs(touch.clientX - origin.x) * 1.4) return;
    busy.current = true;
    setRefreshing(true);
    try {
      await onRefresh();
    } catch {
      toast.error('Bazı bilgiler yenilenemedi. Lütfen tekrar dene.');
    } finally {
      busy.current = false;
      setRefreshing(false);
    }
  }

  return (
    <div onTouchStart={begin} onTouchEnd={end} onTouchCancel={cancel}>
      {enabled && (refreshing || distance > 0) && (
        <div className="pull-status" role="status">
          {refreshing ? <><LoaderCircle className="spin" />Yenileniyor…</> : <>
            <ArrowDown style={{ transform: `rotate(${180 * distance / threshold}deg)` }} />
            {distance >= threshold ? 'Yenilemek için bırak' : 'Yenilemek için çek'}
          </>}
        </div>
      )}
      {children}
    </div>
  );
}
