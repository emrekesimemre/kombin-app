import { createHash, createHmac, randomUUID } from 'node:crypto';

const widths = [400, 1080] as const;
const assetPattern = /^wardrobe\/[a-zA-Z0-9_-]+$/;
export const storedPhoto = { publicId: { $regex: assetPattern } };
export const isStoredPhotoId = (publicId: unknown): publicId is string =>
  typeof publicId === 'string' && assetPattern.test(publicId);

function credentials() {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const key = process.env.CLOUDINARY_API_KEY?.trim();
  const secret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloud || !/^[\w-]+$/.test(cloud) || !key || !secret) throw new Error('Cloudinary configuration missing');
  return { cloud, key, secret };
}

function tokenKey() {
  const hex = process.env.CLOUDINARY_AUTH_TOKEN_KEY?.trim();
  if (!hex) return null;
  if (!/^(?:[a-f\d]{2})+$/i.test(hex)) throw new Error('Cloudinary CDN authentication missing');
  return Buffer.from(hex, 'hex');
}

export function storageReady() {
  try {
    credentials();
    tokenKey();
    return true;
  } catch {
    return false;
  }
}

function transform(width: typeof widths[number], format = 'f_auto') {
  return `c_scale,${format},q_auto,w_${width}`;
}

// Authenticated delivery needs pre-generated derivatives, including the formats
// negotiated by f_auto. A trailing slash requests an extensionless URL.
const eager = widths.flatMap(width => ['f_auto', 'f_webp,fl_awebp', 'f_avif']
  .map(format => transform(width, format) + '/')).join('|');

export function deliveryUrl(publicId: string, width: typeof widths[number], now = Date.now()) {
  if (!assetPattern.test(publicId)) throw new Error('Invalid photo ID');
  const { cloud, secret } = credentials();
  const token = tokenKey();
  const prefix = `/${cloud}/image/authenticated`;
  const transformation = transform(width);
  if (!token) {
    // Match Cloudinary's default sign_url format. The CDN rejects long
    // signatures on this account. The v1 routing segment is not signed.
    const signature = createHash('sha1').update(`${transformation}/${publicId}${secret}`)
      .digest('base64url').slice(0, 8);
    return `https://res.cloudinary.com${prefix}/s--${signature}--/${transformation}/v1/${publicId}`;
  }
  const path = `${prefix}/${transformation}/v1/${publicId}`;
  // Keep one URL per UTC day, with at least 24 hours left at issue time.
  const expires = (Math.floor(now / 86400000) + 2) * 86400;
  const fields = `exp=${expires}`;
  // All variable path components are restricted to URL-safe identifiers.
  const hmac = createHmac('sha256', token)
    .update(`${fields}~url=${path.replaceAll('/', '%2f')}`).digest('hex');
  return `https://res.cloudinary.com${path}?__cld_token__=${fields}~hmac=${hmac}`;
}

export function presentPhoto<T extends { publicId: string }>(item: T) {
  const { publicId, ...metadata } = item;
  return { ...metadata, imageUrl: deliveryUrl(publicId, 400), detailUrl: deliveryUrl(publicId, 1080) };
}

async function request(action: 'upload' | 'destroy', params: Record<string, string>, image?: string) {
  const { cloud, key, secret } = credentials();
  params.timestamp = String(Math.floor(Date.now() / 1000));
  const canonical = Object.keys(params).sort().map(field => `${field}=${params[field]}`).join('&');
  const body = new FormData();
  for (const [name, value] of Object.entries(params)) body.set(name, value);
  body.set('signature', createHash('sha256').update(canonical + secret).digest('hex'));
  body.set('api_key', key);
  if (image) body.set('file', image);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/${action}`, {
    method: 'POST', body, signal: AbortSignal.timeout(image ? 20000 : 8000),
  });
  if (!response.ok) throw new Error(`Cloudinary ${action} HTTP ${response.status}`);
  return response.json();
}

export async function destroyPhoto(publicId: string) {
  try {
    if (!assetPattern.test(publicId)) throw new Error('Invalid photo ID');
    const data = await request('destroy', { public_id: publicId, type: 'authenticated', invalidate: 'true' });
    if (data.result !== 'ok' && data.result !== 'not found') throw new Error('Cloudinary deletion failed');
  } catch (error) {
    console.error('Cloudinary deletion failed', publicId, error instanceof Error ? error.name : 'Error');
    throw error;
  }
}

export async function uploadPhoto(image: string) {
  const timed = tokenKey();
  const publicId = 'wardrobe/' + randomUUID();
  try {
    const data = await request('upload', {
      public_id: publicId, type: 'authenticated', overwrite: 'false', eager,
      ...(timed ? { access_control: JSON.stringify([{ access_type: 'token' }]) } : {}),
    }, image);
    if (data.public_id !== publicId || data.type !== 'authenticated' ||
        !Array.isArray(data.eager) || data.eager.length !== eager.split('|').length ||
        data.eager.some((entry: { error?: unknown }) => entry.error)) {
      throw new Error('Incomplete Cloudinary upload');
    }
    return publicId;
  } catch (error) {
    // The upload may have succeeded even if the response timed out.
    await destroyPhoto(publicId).catch(() => undefined);
    throw error;
  }
}
