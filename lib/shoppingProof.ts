import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Analysis } from './photo';

function signature(email: string, image: string, analysis: Analysis, expires: number) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('Missing session secret');
  const key = createHmac('sha256', secret).update('shopping-check:v1').digest();
  const digest = createHash('sha256').update(image).digest('hex');
  const { category, colors, season, moods, tags } = analysis;
  const fields = [email, digest, category, colors, season, moods, tags, expires];
  if (analysis.wearMode) fields.push(analysis.wearMode);
  if (analysis.topLength) fields.push(analysis.topLength);
  return createHmac('sha256', key).update(JSON.stringify(fields)).digest();
}

export function signAnalysis(email: string, image: string, analysis: Analysis) {
  const expires = Date.now() + 24 * 3600_000;
  return `${expires}.${signature(email, image, analysis, expires).toString('hex')}`;
}

export function verifyAnalysis(email: string, image: string, analysis: Analysis, proof: unknown) {
  if (typeof proof !== 'string' || !/^\d{13}\.[a-f0-9]{64}$/.test(proof)) return false;
  const [expires, mac] = proof.split('.');
  return Number(expires) > Date.now() &&
    timingSafeEqual(Buffer.from(mac, 'hex'), signature(email, image, analysis, Number(expires)));
}
