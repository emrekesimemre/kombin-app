import ImageCropModal from '../ImageCropModal';
import { selectedFile, type Crop as PhotoCrop } from '../imageCrop';
import type { useShoppingCheck } from '@/app/hooks/useShoppingCheck';
import type { ClothItem } from './types';
import { ShoppingResult } from './ShoppingResult';
import { maxPhotos, type useUploadQueue } from '@/app/hooks/useUploadQueue';
import { categories, categoryName } from '@/lib/categories';
import { useEffect, useRef, useState } from 'react';
import { ClothImage } from './ClothImage';
import { Camera, Crop, Images, LoaderCircle, RefreshCw, RotateCcw, Sparkles, Sun, X } from 'lucide-react';

function Preview({ file }: { file: File }) {
  const preview = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (preview.current) preview.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <ClothImage ref={preview} alt={file.name} />;
}

export default function AddTab({ queue, shopping, clothes }: {
  queue: ReturnType<typeof useUploadQueue>;
  shopping: ReturnType<typeof useShoppingCheck>;
  clothes: ClothItem[];
}) {
  const checking = shopping.active;
  const { items, summary, isUploading, select, upload, retryItem, retryFailed } = queue;
  const activeQueueItem = items.find(entry => entry.status === 'uploading') ?? items.find(entry => entry.status === 'idle');
  const file = checking ? shopping.file : activeQueueItem?.draft;
  const busy = checking ? shopping.busy : isUploading;
  const [editingId, setEditingId] = useState<string | 'shopping' | null>(null);
  const editing = editingId === null
    ? undefined
    : editingId === 'shopping'
      ? shopping.file
      : items.find(entry => entry.id === editingId && entry.status !== 'success' && entry.status !== 'uploading')?.draft;
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  const activeCount = summary.uploadingCount + summary.idleCount;
  const finishedInBatch = summary.total - activeCount;
  const showQueue = items.length > 1 || summary.successCount > 0 || summary.errorCount > 0 || isUploading;
  const showSummary = !isUploading && (summary.successCount > 0 || summary.errorCount > 0);

  function clearInputs() {
    if (gallery.current) gallery.current.value = '';
    if (camera.current) camera.current.value = '';
  }

  function applyCrop(crop?: PhotoCrop) {
    if (editingId === null) return;
    if (editingId === 'shopping') shopping.setCrop(crop);
    else queue.setCrop(editingId, crop);
    setEditingId(null);
  }

  function removePhoto(id?: string) {
    if (busy) return;
    clearInputs();
    if (checking) {
      if (editingId === 'shopping') setEditingId(null);
      shopping.remove();
      return;
    }
    if (!id) return;
    if (editingId === id) setEditingId(null);
    queue.remove(id);
  }

  function selectFile(event: React.ChangeEvent<HTMLInputElement>) {
    const photos = Array.from(event.target.files ?? []);
    if (checking && photos.length) shopping.select(photos[0]);
    else if (!checking) select(photos);
    event.target.value = '';
  }

  return (
    <section className="flow add-studio">
      <div className="row modes" role="group" aria-label="Stüdyo işlemi">
        <button type="button" aria-pressed={!checking} onClick={() => shopping.setActive(false)}>Dolaba Ekle</button>
        <button type="button" aria-pressed={checking} onClick={() => shopping.setActive(true)}>Satın Almalı mıyım?</button>
      </div>
      {checking && shopping.result ? <ShoppingResult shopping={shopping} clothes={clothes} /> : (
        <>
          <div>
            <p className="eyebrow">{checking ? 'Alışveriş · Günde 3 kontrol' : 'Stüdyo'}</p>
            <h1>{checking ? <>Satın almalı <em>mıyım?</em></> : <>Yeni <em>parça</em></>}</h1>
            <p className="muted">{checking ? 'Ürünü kaydetmeden dolabınla uyumunu gör.' : 'Fotoğrafını ekle, yapay zekâ parçanı tanımlasın.'}</p>
          </div>
          <input hidden ref={gallery} multiple={!checking} type="file" accept="image/*" onChange={selectFile} />
          <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={selectFile} />
          <div className="panel studio" aria-busy={busy}>
            <div className="studio-preview">
              <button type="button" className="frame" disabled={busy} onClick={() => gallery.current?.click()}
                aria-label={file ? 'Fotoğrafı değiştir' : 'Galeriden fotoğraf seç'}>
                {file ? (
                  <Preview file={selectedFile(file)} />
                ) : (
                  <>
                    <span className="sketch" aria-hidden="true" />
                    <strong>Galeriden seç</strong>
                    <span className="muted">{checking ? 'Tek ürün fotoğrafı' : `Her karede bir parça · En fazla ${maxPhotos} fotoğraf`}</span>
                  </>
                )}
                {busy && <span className="scan" />}
              </button>
              {file && !busy && (
                <>
                  <button
                    className="studio-remove"
                    type="button"
                    aria-label="Fotoğrafı kaldır"
                    onClick={() => removePhoto(activeQueueItem?.id)}
                  >
                    <X size={18} />
                  </button>
                  <button
                    className="crop-open"
                    type="button"
                    onClick={() => setEditingId(checking ? 'shopping' : (activeQueueItem?.id ?? null))}
                  >
                    <Crop size={16} />Kırp
                  </button>
                </>
              )}
              {file?.crop && <span className="crop-mark">Kırpıldı</span>}
            </div>
            {file ? (
              <div className="row">
                <button
                  type="button"
                  className="secondary studio-replace"
                  disabled={busy}
                  onClick={() => gallery.current?.click()}
                  aria-label="Fotoğrafı değiştir"
                >
                  <RefreshCw size={17} />Değiştir
                </button>
                <button type="button" className="primary" disabled={busy} onClick={checking ? shopping.submit : upload}>
                  {busy ? <LoaderCircle className="spin" /> : <Sparkles />}
                  {busy
                    ? 'Analiz ediliyor…'
                    : checking
                      ? 'Uyumu kontrol et'
                      : summary.idleCount > 1
                        ? `${summary.idleCount} parçayı ekle`
                        : 'Dolaba ekle'}
                </button>
              </div>
            ) : (
              <div className="row">
                <button type="button" className="primary" onClick={() => camera.current?.click()}><Camera />Fotoğraf çek</button>
                <button type="button" className="secondary" onClick={() => gallery.current?.click()}><Images />Galeri</button>
              </div>
            )}
          </div>
          <p className="tip"><Sun size={18} />En doğru sonuç için ürünü tek başına, iyi ışıkta ve sade bir zeminde yükle; kombin fotoğraflarında yalnızca en baskın parça (ör. mont/ceket) algılanır.</p>
          {checking && shopping.error && <p role="alert">{shopping.error}</p>}
        </>
      )}
      {!checking && <>
        {isUploading && (
          <div className="upload-status" role="status" aria-live="polite">
            <p>{Math.min(summary.total, finishedInBatch + 1)} / {summary.total} parça analiz ediliyor…</p>
            <progress value={finishedInBatch} max={summary.total} aria-label="Tamamlanan fotoğraflar" />
          </div>
        )}
        {showSummary && (
          <div className={summary.errorCount > 0 ? 'upload-summary has-error' : 'upload-summary'} role="status" aria-live="polite">
            <span>
              {summary.errorCount > 0
                ? `${summary.successCount} parça eklendi · ${summary.errorCount} parça eklenemedi`
                : `${summary.successCount} parça eklendi`}
            </span>
            {summary.retryableErrorCount > 1 && (
              <button type="button" className="secondary retry-all" onClick={retryFailed}>
                <RotateCcw size={14} />Hatalıları tekrar dene ({summary.retryableErrorCount})
              </button>
            )}
          </div>
        )}
        {showQueue && (
          <ol className="panel photo-queue" aria-label="Fotoğraf yükleme listesi">
            {items.map((entry, index) => {
              if (entry.status === 'success' && entry.item) {
                return (
                  <li className="row" key={entry.id}>
                    <ClothImage src={entry.item.imageUrl} alt={categoryName(entry.item.category)} />
                    <div className="queue-meta">
                      <strong>{categoryName(entry.item.category)}</strong>
                      {entry.item.tags?.length ? (
                        <p className="muted">{entry.item.tags.slice(0, 3).join(' · ')}</p>
                      ) : null}
                    </div>
                    <span className="queue-badge is-success">Eklendi</span>
                  </li>
                );
              }

              if (entry.status === 'error') {
                return (
                  <li className="queue-item-error" key={entry.id}>
                    <div className="queue-thumb">
                      <Preview file={selectedFile(entry.draft)} />
                      {!isUploading && (
                        <button
                          type="button"
                          className="queue-remove"
                          aria-label="Fotoğrafı kaldır"
                          onClick={() => removePhoto(entry.id)}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                    <div className="queue-error-body">
                      <div className="queue-error-head">
                        <strong>{index + 1}. fotoğraf</strong>
                        <span className="queue-badge is-error">Eklenemedi</span>
                      </div>
                      <p className="queue-error-text">{entry.errorMessage || 'Yükleme başarısız oldu.'}</p>
                      {!isUploading && (
                        <div className="queue-error-actions">
                          {entry.retryable && (
                            <button
                              type="button"
                              className="queue-action-btn primary-mini"
                              onClick={() => retryItem(entry.id)}
                            >
                              <RotateCcw size={13} />Tekrar dene
                            </button>
                          )}
                          <button
                            type="button"
                            className="queue-action-btn"
                            aria-label={`${index + 1}. fotoğrafı kırp`}
                            onClick={() => setEditingId(entry.id)}
                          >
                            <Crop size={13} />Kırp
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                );
              }

              return (
                <li className="row" key={entry.id}>
                  <div className="queue-thumb">
                    <Preview file={selectedFile(entry.draft)} />
                    {!isUploading && (
                      <button
                        type="button"
                        className="queue-remove"
                        aria-label="Fotoğrafı kaldır"
                        onClick={() => removePhoto(entry.id)}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  <div className="queue-meta">
                    <span>{index + 1}. fotoğraf</span>
                    {entry.draft.crop && <span className="muted">Kırpıldı</span>}
                  </div>
                  {!isUploading && (
                    <button
                      className="tip"
                      type="button"
                      aria-label={`${index + 1}. fotoğrafı kırp`}
                      onClick={() => setEditingId(entry.id)}
                    >
                      <Crop size={15} />Kırp
                    </button>
                  )}
                  <span className={entry.status === 'uploading' ? 'queue-badge is-uploading' : 'queue-badge is-idle'}>
                    {entry.status === 'uploading' ? 'Ekleniyor…' : 'Sırada'}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <div className="studio-categories" aria-label="Otomatik tanınan kategoriler">
          {categories.map(({ id, label }) => <span key={id}>{label}</span>)}
        </div>
      </>}
      {editing && !busy && <ImageCropModal photo={editing} onClose={() => setEditingId(null)} onApply={applyCrop} />}
    </section>
  );
}
