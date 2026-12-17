export const ratios = { '3:4': 3 / 4, '4:5': 4 / 5, 'Serbest': 0 };
export type Ratio = keyof typeof ratios;
export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
export type Rect = Point & Size;
export type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se';
export type Crop = { file: File; rect: Rect; ratio: Ratio };
export type PhotoDraft = { original: File; crop?: Crop };

export function selectedFile(photo: PhotoDraft) {
  return photo.crop?.file ?? photo.original;
}

const minimum = 120;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

// Store the selection in oriented source pixels, independent of viewport size and DPR.
export function sourcePoint(client: Point, bounds: Size & { left: number; top: number }, size: Size): Point {
  return {
    x: (client.x - bounds.left) * size.width / bounds.width,
    y: (client.y - bounds.top) * size.height / bounds.height,
  };
}

export function initialRect(size: Size, ratio: Ratio): Rect | null {
  const r = ratios[ratio];
  const width = r ? Math.min(size.width, size.height * r) : size.width;
  const height = r ? width / r : size.height;
  if (Math.min(width, height) < minimum) return null;
  return { x: (size.width - width) / 2, y: (size.height - height) / 2, width, height };
}

export function adjustRect(rect: Rect, size: Size, ratio: Ratio, handle: Handle, delta: Point): Rect {
  if (handle === 'move') {
    return {
      ...rect,
      x: clamp(rect.x + delta.x, 0, size.width - rect.width),
      y: clamp(rect.y + delta.y, 0, size.height - rect.height),
    };
  }

  // Anchor the opposite corner and project pointer motion onto the locked diagonal.
  const west = handle.endsWith('w');
  const north = handle.startsWith('n');
  const anchorX = west ? rect.x + rect.width : rect.x;
  const anchorY = north ? rect.y + rect.height : rect.y;
  const maxWidth = west ? anchorX : size.width - anchorX;
  const maxHeight = north ? anchorY : size.height - anchorY;
  const w = rect.width + (west ? -delta.x : delta.x);
  const h = rect.height + (north ? -delta.y : delta.y);
  const r = ratios[ratio];
  const width = r
    ? clamp((w * r + h) * r / (1 + r * r), minimum, Math.min(maxWidth, maxHeight * r))
    : clamp(w, minimum, maxWidth);
  const height = r ? width / r : clamp(h, minimum, maxHeight);
  return { x: west ? anchorX - width : anchorX, y: north ? anchorY - height : anchorY, width, height };
}

export async function cropFile(image: HTMLImageElement, rect: Rect, name: string) {
  const canvas = document.createElement('canvas');
  const { x, y, width, height } = rect;
  // Bound the intermediate bitmap for mobile cameras before normal upload compression.
  const scale = Math.min(1, 4096 / Math.max(width, height), Math.sqrt(12_000_000 / (width * height)));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  try {
    ctx.fillStyle = '#FAF9F6';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, x, y, width, height, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
    if (!blob || blob.type !== 'image/jpeg') throw new Error('JPEG unavailable');
    return new File([blob], name.replace(/\.[^.]+$/, '') + '-kirpilmis.jpg', { type: blob.type });
  } finally {
    canvas.width = canvas.height = 0;
  }
}
