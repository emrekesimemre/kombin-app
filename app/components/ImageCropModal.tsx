'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import {
  adjustRect, cropFile, initialRect, ratios, sourcePoint,
  type Crop, type Handle, type PhotoDraft, type Point, type Ratio, type Rect, type Size,
} from './imageCrop';

const handles = { move: 'Çerçeveyi taşı', nw: 'Sol üst', ne: 'Sağ üst', sw: 'Sol alt', se: 'Sağ alt' };
const arrows: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
};

type Drag = { id: number; handle: Handle; start: Point; rect: Rect };

export default function ImageCropModal({ photo, onApply, onClose }: {
  photo: PhotoDraft;
  onApply: (crop?: Crop) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<Drag | null>(null);
  const id = useId();
  const [size, setSize] = useState<Size>();
  const [ratio, setRatio] = useState<Ratio>(photo.crop?.ratio ?? '3:4');
  const [rect, setRect] = useState<Rect | null>(photo.crop?.rect ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const modal = dialog.current!;
    const url = URL.createObjectURL(photo.original);
    image.current!.src = url;
    modal.showModal();
    return () => {
      modal.close();
      URL.revokeObjectURL(url);
    };
  }, [photo.original]);

  function loaded() {
    const { naturalWidth: width, naturalHeight: height } = image.current!;
    const dimensions = { width, height };
    setSize(dimensions);
    const initial = initialRect(dimensions, ratio);
    if (!initial) setRatio('Serbest');
    const crop = photo.crop?.rect ?? initial ?? initialRect(dimensions, 'Serbest');
    setRect(crop);
    if (!crop) setError('Kırpmak için fotoğrafın her iki kenarı da en az 120 piksel olmalı.');
  }

  function changeRatio(next: Ratio) {
    if (!size || next === ratio) return;
    drag.current = null;
    setRatio(next);
    if (next !== 'Serbest') setRect(initialRect(size, next));
  }

  function point(event: PointerEvent, dimensions: Size) {
    return sourcePoint({ x: event.clientX, y: event.clientY }, image.current!.getBoundingClientRect(), dimensions);
  }

  function start(event: PointerEvent<HTMLButtonElement>, handle: Handle) {
    if (!rect || !size || busy || drag.current || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, start: point(event, size), handle, rect };
  }

  function move(event: PointerEvent) {
    const action = drag.current;
    if (!action || event.pointerId !== action.id || !size || busy) return;
    const current = point(event, size);
    setRect(adjustRect(action.rect, size, ratio, action.handle, {
      x: current.x - action.start.x, y: current.y - action.start.y,
    }));
  }

  function stop(event: PointerEvent) {
    if (drag.current?.id === event.pointerId) drag.current = null;
  }

  function keyboard(event: KeyboardEvent, handle: Handle) {
    const arrow = arrows[event.key];
    if (!arrow || !rect || !size || busy) return;
    event.preventDefault();
    const step = event.shiftKey ? 1 : Math.max(5, Math.round(Math.min(size.width, size.height) / 50));
    setRect(adjustRect(rect, size, ratio, handle, { x: arrow.x * step, y: arrow.y * step }));
  }

  async function apply() {
    if (!rect || !image.current || busy) return;
    setBusy(true);
    setError('');
    try {
      const file = await cropFile(image.current, rect, photo.original.name);
      if (dialog.current?.open) onApply({ file, rect, ratio });
    } catch {
      setError('Fotoğraf kırpılamadı. Tekrar deneyebilir veya orijinali kullanabilirsin.');
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="action-dialog crop-dialog" role="dialog" aria-modal="true" aria-labelledby={id}
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className="crop-editor">
        <div className="card-heading">
          <h2 id={id}>Fotoğrafı kırp</h2>
          <button className="icon-action" type="button" aria-label="Kapat" disabled={busy} onClick={onClose}><X size={18} /></button>
        </div>
        <div className="row modes" role="group" aria-label="En-boy oranı">
          {(Object.keys(ratios) as Ratio[]).map(key => (
            <button key={key} type="button" aria-pressed={key === ratio} disabled={busy || !size || !initialRect(size, key)}
              onClick={() => changeRatio(key)}>{key}</button>
          ))}
        </div>
        <div className="crop-stage">
          <div className="crop-photo" style={size ? { aspectRatio: size.width / size.height,
            width: `min(100%, ${100 * size.width / size.height}cqh)` } : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element -- The local file supplies the oriented canvas source. */}
            <img ref={image} draggable={false} alt="Kırpılacak fotoğraf" onLoad={loaded}
              onError={() => setError('Bu fotoğraf açılamadı. Başka bir fotoğraf deneyebilirsin.')} />
            {size && rect && (
              <div className="crop-selection" style={{
                left: `${100 * rect.x / size.width}%`, top: `${100 * rect.y / size.height}%`,
                width: `${100 * rect.width / size.width}%`, height: `${100 * rect.height / size.height}%`,
              }} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
                {(Object.keys(handles) as Handle[]).map(handle => (
                  <button key={handle} type="button" data-handle={handle} disabled={busy} aria-label={handles[handle]}
                    aria-describedby={id + '-help'} onPointerDown={event => start(event, handle)}
                    onKeyDown={event => keyboard(event, handle)} />
                ))}
              </div>
            )}
          </div>
        </div>
        <p className="muted" id={id + '-help'}>Çerçeveyi veya köşeleri sürükle. Klavyede ok tuşlarını kullan.</p>
        {error && <p role="alert">{error}</p>}
        <div className="row crop-actions">
          <button className="secondary" type="button" disabled={busy} onClick={() => onApply()}><RotateCcw />Orijinale Dön</button>
          <button className="primary" type="button" disabled={busy || !size || !rect} onClick={apply}>
            <Check />{busy ? 'Kırpılıyor…' : 'Uygula'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
