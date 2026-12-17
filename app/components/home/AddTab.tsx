import ImageCropModal from '../ImageCropModal';
import { selectedFile, type Crop as PhotoCrop } from '../imageCrop';
import type { useShoppingCheck } from '@/app/hooks/useShoppingCheck';
import type { ClothItem } from './types';
import { ShoppingResult } from './ShoppingResult';
import { maxPhotos, type useUploadQueue } from '@/app/hooks/useUploadQueue';
import { categories, categoryName } from '@/lib/categories';
import { useEffect, useRef, useState } from 'react';
import { ClothImage } from './ClothImage';
import { Camera, Crop, Images, LoaderCircle, RefreshCw, Sparkles, Sun, X } from 'lucide-react';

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
  const { files, select, results, isUploading, upload } = queue;
  const file = checking ? shopping.file : files[results.length];
  const busy = checking ? shopping.busy : isUploading;
  const added = results.filter(result => 'item' in result).length;
  const [cropIndex, setCropIndex] = useState<number | null>(null);
  const editing = cropIndex === null ? undefined : checking ? shopping.file : files[cropIndex];
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  function clearInputs() {
    if (gallery.current) gallery.current.value = '';
    if (camera.current) camera.current.value = '';
  }

  function applyCrop(crop?: PhotoCrop) {
    if (cropIndex === null) return;
    if (checking) shopping.setCrop(crop);
    else queue.setCrop(cropIndex, crop);
    setCropIndex(null);
  }

  function removePhoto(index: number) {
    if (busy) return;
    clearInputs();
    if (cropIndex !== null) {
      if (cropIndex === index) setCropIndex(null);
      else if (cropIndex > index) setCropIndex(cropIndex - 1);
    }
    if (checking) shopping.remove();
    else queue.remove(index);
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
                    onClick={() => removePhoto(results.length)}
                  >
                    <X size={18} />
                  </button>
                  <button className="crop-open" type="button" onClick={() => setCropIndex(results.length)}>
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
                  {busy ? 'Analiz ediliyor…' : checking ? 'Uyumu kontrol et' : files.length > 1 ? `${files.length} parçayı ekle` : 'Dolaba ekle'}
                </button>
              </div>
            ) : (
              <div className="row">
                <button type="button" className="primary" onClick={() => camera.current?.click()}><Camera />Fotoğraf çek</button>
                <button type="button" className="secondary" onClick={() => gallery.current?.click()}><Images />Galeri</button>
              </div>
            )}
          </div>
          <p className="tip"><Sun size={18} />En doğru sonuç için ürünü tek başına ve sade bir ışık/zeminde çek.</p>
          {checking && shopping.error && <p role="alert">{shopping.error}</p>}
        </>
      )}
      {!checking && <>
        <div className="upload-status" role="status" aria-live="polite">
          {isUploading ? (
            <>
              <p>{results.length + 1} / {files.length} parça analiz ediliyor…</p>
              <progress value={results.length} max={files.length} aria-label="Tamamlanan fotoğraflar" />
            </>
          ) : results.length > 0 && <p>{added} parça eklendi · {results.length - added} başarısız</p>}
        </div>
        {(results.length > 0 || files.length > 1) && (
          <ol className="panel photo-queue" aria-label="Fotoğraf yükleme listesi">
            {results.map((result, i) => (
              <li className="row" key={`done-${i}`}>
                {'item' in result ? (
                  <>
                    <ClothImage src={result.item.imageUrl} alt={categoryName(result.item.category)} />
                    <div>
                      <strong>{categoryName(result.item.category)}</strong>
                      <p className="muted">{result.item.tags?.slice(0, 3).join(' · ')}</p>
                    </div>
                    <span className="tip">Eklendi</span>
                  </>
                ) : <p className="muted">{i + 1}. fotoğraf · {result.error}</p>}
              </li>
            ))}
            {files.slice(results.length).map((photo, i) => {
              const photoIndex = results.length + i;
              return (
                <li className="row" key={`pending-${photoIndex}`}>
                  <div className="queue-thumb">
                    <Preview file={selectedFile(photo)} />
                    {!isUploading && (
                      <button
                        type="button"
                        className="queue-remove"
                        aria-label="Fotoğrafı kaldır"
                        onClick={() => removePhoto(photoIndex)}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  <span>{photoIndex + 1}. fotoğraf</span>
                  {isUploading ? <span className="tip">{i === 0 ? 'Analiz ediliyor' : 'Bekliyor'}</span> : (
                    <button className="tip" type="button" aria-label={`${photoIndex + 1}. fotoğrafı kırp`} onClick={() => setCropIndex(photoIndex)}>
                      {photo.crop && <span>Kırpıldı</span>}<Crop size={15} />Kırp
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        <div className="studio-categories" aria-label="Otomatik tanınan kategoriler">
          {categories.map(({ id, label }) => <span key={id}>{label}</span>)}
        </div>
      </>}
      {editing && !busy && <ImageCropModal photo={editing} onClose={() => setCropIndex(null)} onApply={applyCrop} />}
    </section>
  );
}
