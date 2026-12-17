'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Download, Maximize2, Share2, X } from 'lucide-react';
import { formats, renderCollage, themes, type Options, type Selection } from './collage';

export function CollageButton({ pieces, title }: Selection) {
  const [open, setOpen] = useState(false);
  if (!pieces.length) return null;
  return (
    <>
      <button type="button" className="secondary" aria-haspopup="dialog"
        onClick={() => setOpen(true)}>
        <Share2 />Paylaş / Kolaj
      </button>
      {open && <CollageExportModal pieces={pieces} title={title.trim()} onClose={() => setOpen(false)} />}
    </>
  );
}

export default function CollageExportModal({ pieces, title, onClose }: Selection & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [format, setFormat] = useState<Options['format']>('Story 9:16');
  const [fit, setFit] = useState<Options['fit']>('contain');
  const [theme, setTheme] = useState<Options['theme']>('Editoryal Açık');

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className="action-dialog collage" role="dialog" aria-modal="true" aria-labelledby={id}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="flow">
        <div className="card-heading">
          <h2 id={id}>Kombin Kolajı</h2>
          <button type="button" className="icon-action" aria-label="Kapat" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="row modes" role="group" aria-label="Format">
          {(Object.keys(formats) as Options['format'][]).map(key =>
            <button type="button" key={key} aria-pressed={format === key} onClick={() => setFormat(key)}>{key}</button>)}
        </div>
        <div className="row modes" role="group" aria-label="Şablon">
          {(Object.keys(themes) as Options['theme'][]).map(key =>
            <button type="button" key={key} aria-pressed={theme === key} onClick={() => setTheme(key)}>{key}</button>)}
        </div>
        <div className="row modes collage-fit" role="group" aria-label="Fotoğraf yerleşimi">
          <button type="button" aria-pressed={fit === 'contain'} onClick={() => setFit('contain')}>Sığdır</button>
          <button type="button" aria-pressed={fit === 'cover'} onClick={() => setFit('cover')}>Doldur</button>
        </div>
        <Preview key={format + theme + fit + title + pieces.map(piece => piece.detailUrl).join()} fit={fit} pieces={pieces} title={title} format={format} theme={theme} />
      </div>
    </dialog>
  );
}

function Preview({ pieces, title, format, theme, fit }: Selection & Options) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof renderCollage>>>();
  const [error, setError] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const file = result?.file;
  const canShare = file && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] });

  useEffect(() => {
    const controller = new AbortController();
    renderCollage(canvas.current!, { pieces, title, format, theme, fit }, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(() => { if (!controller.signal.aborted) setError('Kolaj hazırlanamadı. Görselleri kontrol edip tekrar dene.'); });
    return () => controller.abort();
  }, [pieces, title, format, theme, fit]);

  async function exportFile() {
    if (!file) return;
    setError('');
    if (canShare) {
      setSharing(true);
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (cause) {
        if (cause instanceof Error && cause.name === 'AbortError') return;
        setError('Paylaşım açılamadı. PNG cihazına indiriliyor.');
      } finally {
        setSharing(false);
      }
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  return (
    <>
      <button type="button" className="collage-preview" disabled={!file} aria-haspopup="dialog"
        aria-label={`${title || 'Kombin'} kolajını tam ekranda incele`} onClick={() => setInspecting(true)}>
        <canvas ref={canvas} width={1080} height={formats[format]} />
        <Maximize2 aria-hidden="true" size={28} />
      </button>
      {file && inspecting && <FullPreview file={file} title={title} onClose={() => setInspecting(false)} />}
      {error && <p role="alert">{error}</p>}
      <p role="status" className="muted">
        {result ? `PNG · 1080 × ${formats[format]} px` : !error && 'Kolaj hazırlanıyor…'}
        {!!result?.skipped && ` · ${result.skipped} görsel yüklenemedi.`}
      </p>
      <button type="button" className="primary" disabled={!file || sharing} onClick={exportFile}>
        {canShare ? <><Share2 />Paylaş / Kaydet</> : <><Download />PNG İndir</>}
      </button>
    </>
  );
}

function FullPreview({ file, title, onClose }: { file: File; title: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    const element = dialog.current!;
    const url = URL.createObjectURL(file);
    image.current!.src = url;
    element.showModal();
    return () => {
      element.close();
      URL.revokeObjectURL(url);
    };
  }, [file]);

  return (
    <dialog ref={dialog} className="collage-full" aria-modal="true" aria-label="Tam ekran kolaj"
      onCancel={event => { event.stopPropagation(); event.preventDefault(); onClose(); }}>
      <button type="button" className="icon-action" aria-label="Önizlemeyi kapat" onClick={onClose}>
        <X size={20} />
      </button>
      <button type="button" className="collage-zoom" aria-pressed={zoomed}
        aria-label={zoomed ? 'Ekrana sığdır' : 'Gerçek boyutta göster'} onClick={() => setZoomed(!zoomed)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- The locally generated PNG is already full resolution. */}
        <img ref={image} alt={`${title || 'Kombin'} kolajı`} />
      </button>
    </dialog>
  );
}
