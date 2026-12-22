import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import ts from 'typescript';
import mongoose from 'mongoose';

function stubGeminiGuardModels(t) {
  const prevRpm = mongoose.models.RpmBucket;
  const prevLock = mongoose.models.RequestLock;
  mongoose.models.RpmBucket = {
    findOneAndUpdate: async () => ({ count: 1 }),
  };
  mongoose.models.RequestLock = {
    findOneAndUpdate: async (_filter, update) => ({ token: update.$set.token }),
    deleteOne: async () => ({ deletedCount: 1 }),
  };
  t.after(() => {
    if (prevRpm) mongoose.models.RpmBucket = prevRpm;
    else delete mongoose.models.RpmBucket;
    if (prevLock) mongoose.models.RequestLock = prevLock;
    else delete mongoose.models.RequestLock;
  });
}

const requirePackage = createRequire(import.meta.url);

function fixture(mocks = {}) {
  const modules = new Map(Object.entries(mocks));
  function load(name) {
    if (modules.has(name)) return modules.get(name);
    if (!name.startsWith('@/')) return requirePackage(name);
    const src = readFileSync(new URL('../' + name.slice(2) + '.ts', import.meta.url), 'utf8');
    const js = ts.transpile(src, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true });
    const exports = {};
    modules.set(name, exports);
    const resolve = path => load(path.startsWith('.') ? posix.join(posix.dirname(name), path) : path);
    new Function('require', 'exports', js)(resolve, exports);
    return exports;
  }
  return load;
}

Object.assign(process.env, {
  CLOUDINARY_CLOUD_NAME: 'my_cloud',
  CLOUDINARY_API_KEY: 'mock',
  CLOUDINARY_API_SECRET: 'demo',
  CLOUDINARY_AUTH_TOKEN_KEY: '',
  NEXTAUTH_SECRET: 'test-only',
  GEMINI_API_KEY: 'mock-key',
});

const email = 'test@example.invalid';
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const validAnalysis = { category: 'top', colors: ['beyaz'], moods: ['günlük'], season: ['yaz'], tags: ['tişört'] };
const post = (handler, data) =>
  handler(new Request('https://example.invalid', { method: 'POST', body: JSON.stringify(data) }));

function make503Error() {
  return Object.assign(
    new Error(JSON.stringify({
      error: {
        code: 503,
        message: 'This model is currently experiencing high demand.',
        status: 'UNAVAILABLE',
      },
    })),
    { name: 'ApiError', status: 503 },
  );
}

function makeHarness({ onGenerate }) {
  let userPhotoCount = 0;
  let globalCalls = 0;
  let savedCount = 0;

  const load = fixture({
    'next-auth': { getServerSession: async () => ({ user: { email } }) },
    '@/lib/auth': {},
    '@/lib/mongodb': { connectDB: async () => {} },
    '@/lib/cloudinary': {
      storageReady: () => true,
      storedPhoto: {},
      presentPhoto: x => x,
      destroyPhoto: async () => {},
    },
    '@/models/Cloth': { Cloth: {} },
    '@/models/Favorite': { Favorite: {} },
    '@/models/User': {
      User: {
        findOne: () => ({ select: () => ({ lean: async () => ({}) }) }),
        updateOne: async (_filter, update) => {
          if (Array.isArray(update)) {
            userPhotoCount += 1;
          } else if (update?.$inc && typeof update.$inc['usage.photo.count'] === 'number') {
            userPhotoCount = Math.max(0, userPhotoCount + update.$inc['usage.photo.count']);
          }
          return { matchedCount: 1 };
        },
      },
    },
    '@/models/GeminiUsage': {
      GeminiUsage: {
        updateOne: async () => {
          globalCalls += 1;
          return { matchedCount: 1 };
        },
      },
    },
    '@/lib/storeCloth': {
      storeCloth: async (_email, _img, analysis) => {
        savedCount += 1;
        return { _id: 'cloth-1', ...analysis, imageUrl: 'https://res.cloudinary.com/demo/w_400/cloth-1' };
      },
    },
    '@google/genai': {
      Type: { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY' },
      GoogleGenAI: class {
        models = { generateContent: onGenerate };
      },
    },
  });

  return {
    POST: load('@/app/api/clothes/route').POST,
    stats: () => ({ userPhotoCount, globalCalls, savedCount }),
  };
}

test('503 UNAVAILABLE retries with backoff+jitter and succeeds on 2nd retry with optional fallback model', async t => {
  stubGeminiGuardModels(t);
  const realSetTimeout = globalThis.setTimeout;
  const delays = [];
  t.mock.method(globalThis, 'setTimeout', (fn, ms, ...args) => {
    delays.push(ms);
    return realSetTimeout(fn, 0, ...args);
  });

  const modelsUsed = [];
  process.env.GEMINI_FALLBACK_MODEL = 'gemini-fallback-test';
  t.after(() => { delete process.env.GEMINI_FALLBACK_MODEL; });

  const { POST, stats } = makeHarness({
    onGenerate: async ({ model }) => {
      modelsUsed.push(model);
      if (modelsUsed.length < 3) throw make503Error();
      return { text: JSON.stringify(validAnalysis) };
    },
  });

  const res = await post(POST, { imageBase64: image });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.deepEqual(modelsUsed, ['gemini-3.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-fallback-test']);
  assert.equal(delays.length, 2);
  assert.ok(delays[0] >= 1000 && delays[0] < 1300);
  assert.ok(delays[1] >= 2000 && delays[1] < 2300);
  assert.deepEqual(stats(), { userPhotoCount: 1, globalCalls: 3, savedCount: 1 });
});

test('all retries failing with 503 returns 503, refunds user quota, and counts all global Gemini attempts', async t => {
  stubGeminiGuardModels(t);
  const realSetTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (fn, _ms, ...args) => realSetTimeout(fn, 0, ...args));
  t.mock.method(console, 'error', () => {});

  const modelsUsed = [];
  const { POST, stats } = makeHarness({
    onGenerate: async ({ model }) => {
      modelsUsed.push(model);
      throw make503Error();
    },
  });

  const res = await post(POST, { imageBase64: image });
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.equal(body.error, 'Yapay zekâ şu an yoğun. Kıyafet kaydedilmedi, birkaç saniye sonra tekrar dene.');
  assert.deepEqual(modelsUsed, ['gemini-3.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']);
  assert.deepEqual(stats(), { userPhotoCount: 0, globalCalls: 3, savedCount: 0 });
});

test('400 and 429 errors never retry and refund user quota', async t => {
  stubGeminiGuardModels(t);
  const realSetTimeout = globalThis.setTimeout;
  const delays = [];
  t.mock.method(globalThis, 'setTimeout', (fn, ms, ...args) => {
    delays.push(ms);
    return realSetTimeout(fn, 0, ...args);
  });
  t.mock.method(console, 'error', () => {});

  for (const status of [400, 429]) {
    let attempts = 0;
    const { POST, stats } = makeHarness({
      onGenerate: async () => {
        attempts += 1;
        throw Object.assign(new Error(JSON.stringify({ error: { code: status, message: 'rejected' } })), {
          name: 'ApiError',
          status,
        });
      },
    });
    const res = await post(POST, { imageBase64: image });
    assert.equal(res.status, status === 429 ? 429 : 502);
    assert.equal(attempts, 1);
    assert.deepEqual(stats(), { userPhotoCount: 0, globalCalls: 1, savedCount: 0 });
  }
  assert.deepEqual(delays, []);
});
