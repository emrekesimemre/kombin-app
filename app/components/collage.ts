import { dayKey } from '@/lib/calendar';
import { normalizeCategory } from '@/lib/categories';
import type { ClothItem } from './home/types';

export const formats = { 'Story 9:16': 1920, 'Gönderi 4:5': 1350 };
export const themes = {
  'Editoryal Açık': { background: '#FAF9F6', ink: '#141413', card: '#F0ECE5' },
  'Gece Antrasit': { background: '#141413', ink: '#FAF9F6', card: '#1F1F1D' },
};

export type Selection = { pieces: ClothItem[]; title: string };
export type Options = { format: keyof typeof formats; theme: keyof typeof themes; fit: 'contain' | 'cover' };

function priority({ category }: ClothItem) {
  if (/dress|elbise/i.test(category)) return 0;
  const key = normalizeCategory(category);
  return key ? { top: 1, outerwear: 2, bottom: 3, shoes: 4, accessory: 5 }[key] : 6;
}

function loadImage({ imageUrl, detailUrl }: ClothItem) {
  return new Promise<HTMLImageElement | null>(resolve => {
    const image = new Image();
    const timeout = window.setTimeout(() => finish(null), 15000);
    function finish(result: HTMLImageElement | null) {
      clearTimeout(timeout);
      image.onload = image.onerror = null;
      resolve(result);
    }
    image.crossOrigin = 'anonymous';
    image.onload = () => finish(image.naturalWidth && image.naturalHeight ? image : null);
    image.onerror = () => finish(null);
    image.src = detailUrl || imageUrl;
  });
}

// Each number is the number of cards in one row, in reading order.
function layout(count: number, story: boolean) {
  if (count === 1) return [1];
  if (count === 2) return story ? [1, 1] : [2];
  if (count === 3) return [1, 2];
  if (count === 4) return [2, 2];
  if (count === 5) return story ? [1, 2, 2] : [2, 3];
  const rows = Math.round(Math.sqrt(count * (story ? 1.5 : 1)));
  return Array.from({ length: rows }, (_, i) =>
    Math.floor(count / rows) + Number(i >= rows - count % rows));
}

// Sample a small patch at every corner. Reject transparency, shadows and color casts.
function hasWhiteBackdrop(image: HTMLImageElement) {
  const sample = document.createElement('canvas');
  sample.width = sample.height = 8;
  const ctx = sample.getContext('2d');
  if (!ctx) return false;
  const size = Math.max(1, Math.round(Math.min(image.naturalWidth, image.naturalHeight) * 0.04));
  for (const x of [0, 1]) {
    for (const y of [0, 1]) {
      ctx.drawImage(image, x * (image.naturalWidth - size), y * (image.naturalHeight - size),
        size, size, x * 4, y * 4, 4, 4);
    }
  }
  const pixels = ctx.getImageData(0, 0, 8, 8).data;
  for (let i = 0; i < pixels.length; i += 4) {
    const low = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
    const high = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
    if (pixels[i + 3] < 254 || low < 248 || high - low > 4) return false;
  }
  return true;
}

type Slot = { x: number; y: number; w: number; h: number };

function drawPhoto(ctx: CanvasRenderingContext2D, image: HTMLImageElement, slot: Slot, { fit, theme }: Options) {
  const { x, y, w, h } = slot;
  const scale = (fit === 'cover' ? Math.max : Math.min)(w / image.naturalWidth, h / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const left = x + (w - width) / 2;
  const top = y + (h - height) / 2;
  // In contain mode the single rounded frame follows the visible photo.
  const frameWidth = Math.min(w, width);
  const frameHeight = Math.min(h, height);
  const blend = theme === 'Editoryal Açık' && hasWhiteBackdrop(image);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(Math.max(x, left), Math.max(y, top), frameWidth, frameHeight,
    Math.min(32, frameWidth * 0.07, frameHeight * 0.07));
  ctx.clip();
  ctx.fillStyle = themes[theme].card;
  ctx.fillRect(x, y, w, h);
  if (blend) ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(image, left, top, width, height);
  ctx.restore();
}

function drawPieces(ctx: CanvasRenderingContext2D, images: HTMLImageElement[], options: Options, title: string) {
  const height = ctx.canvas.height;
  const story = height === 1920;
  const rows = layout(images.length, story);
  const pair = images.length === 2;
  const gap = pair ? 14 : Math.min(22, 160 / rows.length);
  const inset = pair ? 44 : 64;
  const top = pair ? 144 : 156;
  const available = height - top - (title ? 330 : 208);
  const rowHeight = (available + gap) / rows.length - gap;
  let index = 0;
  rows.forEach((columns, row) => {
    const columnWidth = (ctx.canvas.width - 2 * inset + gap) / columns - gap;
    for (let col = 0; col < columns; col++) {
      const slot = { x: inset + col * (columnWidth + gap), y: top + row * (rowHeight + gap),
        w: columnWidth, h: rowHeight };
      if (pair) {
        // Stagger portraits along the longer axis without overlapping either photo.
        if (story) {
          slot.w = rowHeight * 0.84;
          slot.x += (columnWidth - slot.w) * (row === 0 ? 0.30 : 0.70);
        } else {
          slot.h = columnWidth * 1.48;
          slot.y += (rowHeight - slot.h) * (col === 0 ? 0.30 : 0.70);
        }
      }
      drawPhoto(ctx, images[index++], slot, options);
    }
  });
}

export async function renderCollage(canvas: HTMLCanvasElement, { pieces, title, ...options }: Selection & Options, signal: AbortSignal) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error();
  const date = new Date();
  const day = date.toLocaleDateString('tr-TR', {
    day: 'numeric', month: 'long', timeZone: 'Europe/Istanbul',
  }).toLocaleUpperCase('tr-TR');
  const header = `GÜNÜN SEÇKİSİ · ${day}`;
  const signature = 'DİJİTAL GARDIROBUM';
  const style = getComputedStyle(document.body);
  const serif = style.getPropertyValue('--editorial');
  const sans = style.getPropertyValue('--jakarta');
  const headerFont = `600 32px ${sans}, sans-serif`;
  const signatureFont = `600 28px ${sans}, sans-serif`;
  const titleSize = canvas.height === 1920 ? 96 : 82;
  const titleFont = `italic ${titleSize}px ${serif}`;
  const [loaded] = await Promise.all([
    Promise.all([...pieces].sort((a, b) => priority(a) - priority(b)).map(loadImage)),
    document.fonts.load(headerFont, header),
    document.fonts.load(signatureFont, signature),
    document.fonts.load(titleFont, title || signature),
  ]);
  await document.fonts.ready;
  signal.throwIfAborted();
  const images = loaded.filter(image => image !== null);
  if (!images.length) throw new Error();
  const { background, ink } = themes[options.theme];
  const { width, height } = canvas;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  drawPieces(ctx, images, options, title);
  ctx.fillStyle = '#8C6D53';
  ctx.fillRect(64, 120, 952, 3);
  ctx.fillRect(470, height - 156, 140, 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = options.theme === 'Gece Antrasit' ? '#E8E3DC' : ink;
  ctx.font = headerFont;
  ctx.letterSpacing = '2px';
  ctx.fillText(header, width / 2, 74);
  ctx.font = signatureFont;
  ctx.letterSpacing = '3px';
  ctx.fillText(signature, width / 2, height - 86);
  if (title) {
    ctx.letterSpacing = '0px';
    ctx.fillStyle = ink;
    ctx.font = titleFont;
    const size = Math.max(42, Math.min(titleSize, titleSize * 940 / ctx.measureText(title).width));
    ctx.font = `italic ${size}px ${serif}`;
    const chars = Array.from(title).slice(0, 100);
    let caption = chars.join('');
    while (ctx.measureText(caption).width > 940) {
      chars.pop();
      caption = chars.join('') + '…';
    }
    ctx.fillText(caption, width / 2, height - 244);
  }
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error();
  const file = new File([blob], `kombin-${dayKey(date)}.png`, { type: 'image/png' });
  return { file, skipped: pieces.length - images.length };
}
