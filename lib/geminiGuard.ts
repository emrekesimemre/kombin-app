import { randomUUID } from 'node:crypto';
import mongoose, { Model, Schema } from 'mongoose';

export type RpmCheckResult = { ok: true } | { ok: false; retryAfter: number };

export class GeminiRpmError extends Error {
  readonly status = 429;
  readonly retryAfter: number;

  constructor(retryAfter: number) {
    super('Yapay zekâ şu an çok yoğun, biraz sonra tekrar dene.');
    this.name = 'GeminiRpmError';
    this.retryAfter = retryAfter;
  }

  response() {
    return Response.json(
      { error: this.message },
      { status: 429, headers: { 'Retry-After': String(this.retryAfter) } },
    );
  }
}

interface RpmBucketDoc {
  _id: string;
  count: number;
  expiresAt: Date;
}

interface RequestLockDoc {
  _id: string;
  token: string;
  lockUntil: Date;
}

const rpmSchema = new Schema<RpmBucketDoc>(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false },
);

const lockSchema = new Schema<RequestLockDoc>(
  {
    _id: { type: String, required: true },
    token: { type: String, required: true },
    lockUntil: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false },
);

const RpmBucket =
  (mongoose.models.RpmBucket as Model<RpmBucketDoc> | undefined) ||
  mongoose.model<RpmBucketDoc>('RpmBucket', rpmSchema);

const RequestLock =
  (mongoose.models.RequestLock as Model<RequestLockDoc> | undefined) ||
  mongoose.model<RequestLockDoc>('RequestLock', lockSchema);

// Free Tier limiti 15 RPM; 3 istek güvenlik payı bırakılır.
const MAX_GEMINI_RPM = 12;

export async function checkGeminiRpm(): Promise<RpmCheckResult> {
  const now = Date.now();
  const minute = Math.floor(now / 60_000);
  const _id = `gemini:${minute}`;
  const retryAfter = Math.max(1, Math.ceil(((minute + 1) * 60_000 - now) / 1000));
  const expiresAt = new Date((minute + 3) * 60_000);

  const attempt = () =>
    RpmBucket.findOneAndUpdate(
      { _id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, returnDocument: 'after' },
    );

  let doc;
  try {
    doc = await attempt();
  } catch (error: unknown) {
    if ((error as { code?: number })?.code === 11000) doc = await attempt();
    else throw error;
  }

  return (doc?.count ?? Infinity) <= MAX_GEMINI_RPM ? { ok: true } : { ok: false, retryAfter };
}

// analyzePhoto (en fazla 30 sn) + Cloudinary/DB kaydı için 50 sn kilit
export async function acquirePhotoLock(email: string, ttlMs = 50_000): Promise<string | null> {
  return acquireRequestLock(`photo:${email}`, ttlMs);
}

export async function acquireRequestLock(_id: string, ttlMs: number): Promise<string | null> {
  const now = new Date();
  const lockUntil = new Date(now.getTime() + ttlMs);
  const token = randomUUID();

  try {
    const doc = await RequestLock.findOneAndUpdate(
      { _id, lockUntil: { $lte: now } },
      { $set: { token, lockUntil } },
      { upsert: true, returnDocument: 'after' },
    );
    return doc?.token === token ? token : null;
  } catch (error: unknown) {
    if ((error as { code?: number })?.code === 11000) return null;
    throw error;
  }
}

export async function releasePhotoLock(email: string, token: string): Promise<void> {
  return releaseRequestLock(`photo:${email}`, token);
}

export async function releaseRequestLock(_id: string, token: string): Promise<void> {
  await RequestLock.deleteOne({ _id, token });
}