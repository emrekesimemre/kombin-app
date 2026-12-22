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

// Load the real TS handlers with in-memory stand-ins for external services.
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
  CLOUDINARY_CLOUD_NAME: 'my_cloud', CLOUDINARY_API_KEY: 'mock', CLOUDINARY_API_SECRET: 'demo',
  CLOUDINARY_AUTH_TOKEN_KEY: '', NEXTAUTH_SECRET: 'test-only', GEMINI_API_KEY: 'mock',
});
const email = 'test@example.invalid';
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const analysis = { category: 'top', colors: ['beyaz'], moods: [], season: ['yaz'], tags: ['elbise'] };
const post = (handler, data) => handler(new Request('https://example.invalid', { method: 'POST', body: JSON.stringify(data) }));

test('both delivery modes match Cloudinary Node SDK 2.12.0 reference URLs', () => {
  const { deliveryUrl } = fixture()('@/lib/cloudinary');
  const base = 'https://res.cloudinary.com/my_cloud/image/authenticated/';
  const samples = [
    [400, 'B9qesSO7', 'a81732678b610bc7644a85ce7f7d0cbe000d5845531b0ae374c643ec5510c177'],
    [1080, 'ZXyL9MJB', 'dde31cab45e38e5e108e85eebc92dfbb0e16828eaad17b64009e4070d19be5ee'],
  ];
  for (const [width, sig, mac] of samples) {
    const path = `c_scale,f_auto,q_auto,w_${width}/v1/wardrobe/abc`;
    assert.equal(deliveryUrl('wardrobe/abc', width), base + 's--' + sig + '--/' + path);
    process.env.CLOUDINARY_AUTH_TOKEN_KEY = '00112233ff99';
    for (const now of [0, 86399999]) {
      assert.equal(deliveryUrl('wardrobe/abc', width, now), base + path + '?__cld_token__=exp=172800~hmac=' + mac);
    }
    assert.notEqual(deliveryUrl('wardrobe/abc', width, 0), deliveryUrl('wardrobe/abc', width, 86400000));
    process.env.CLOUDINARY_AUTH_TOKEN_KEY = '';
  }
  assert.throws(() => deliveryUrl('../other', 400));
});

test('upload creates authenticated derivatives, destroy invalidates, failed DB save compensates', async t => {
  const actions = [];
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const action = url.split('/').pop();
    actions.push(action);
    assert.equal(body.get('type'), 'authenticated');
    assert.match(body.get('signature'), /^[a-f0-9]{64}$/);
    const id = body.get('public_id');
    if (action === 'destroy') {
      assert.equal(body.get('invalidate'), 'true');
      return Response.json({ result: 'ok' });
    }
    assert.equal(body.get('file'), image);
    const eager = body.get('eager').split('|');
    assert.deepEqual([...new Set(eager.map(v => v.match(/w_(\d+)/)[1]))], ['400', '1080']);
    return Response.json({ public_id: id, type: 'authenticated', eager: eager.map(() => ({})) });
  });
  const load = fixture({
    mongoose: { connection: { transaction: async () => { throw Error('rollback'); } } },
    '@/models/Cloth': {}, '@/models/User': {},
  });
  const { uploadPhoto, destroyPhoto } = load('@/lib/cloudinary');
  await destroyPhoto(await uploadPhoto(image));
  await assert.rejects(load('@/lib/storeCloth').storeCloth(email, image, analysis), /rollback/);
  assert.deepEqual(actions, ['upload', 'destroy', 'upload', 'destroy']);
});

test('atomic Pacific counter enforces 450 and rolls over in winter and summer', async () => {
  const days = new Map();
  const GeminiUsage = { async updateOne(filter, update, options) {
    const count = days.get(filter._id) || 0;
    if (count >= filter.count.$lt) {
      if (options?.upsert) throw Object.assign(Error('duplicate'), { code: 11000 });
      return { matchedCount: 0 };
    }
    days.set(filter._id, count + update.$inc.count);
    return { matchedCount: 1 };
  } };
  const { reserveGeminiRequest } = fixture({ '@/models/GeminiUsage': { GeminiUsage }, '@/models/User': {} })('@/lib/usage');
  for (const stamp of ['2026-01-12T08:00:00Z', '2026-07-12T07:00:00Z']) {
    const midnight = new Date(stamp);
    const calls = await Promise.allSettled(Array.from({ length: 455 }, () => reserveGeminiRequest(new Date(+midnight - 1))));
    assert.equal(calls.filter(c => c.status === 'fulfilled').length, 450);
    for (const failed of calls.filter(c => c.status === 'rejected')) assert.equal(failed.reason.response().status, 429);
    await reserveGeminiRequest(midnight);
    assert.equal(days.get(stamp.slice(0, 10)), 1);
  }
});

test('shopping counts two requests, no upload before purchase, proof binds owner, metadata and image', async t => {
  stubGeminiGuardModels(t);
  const analysis = { category: 'top', colors: ['beyaz'], moods: [], season: ['yaz'], tags: ['gömlek'], topLength: 'regular' };
  let owner = email, requests = 0, reservations = 0, saves = 0;
  const load = fixture({
    'next-auth': { getServerSession: async () => ({ user: { email: owner } }) },
    '@/lib/auth': {}, '@/lib/mongodb': { connectDB: async () => {} },
    '@/models/GeminiUsage': { GeminiUsage: { updateOne: async () => { reservations++; } } },
    '@/models/User': { User: {
      findOne: () => ({ select: () => ({ lean: async () => ({}) }) }),
      updateOne: async () => ({ matchedCount: 1 }),
    } },
    '@/models/Cloth': { Cloth: { find: filter => {
      assert.equal(filter.userEmail, email);
      return { select() { return this; }, sort() { return this; }, lean: async () =>
        ['shoes', 'accessory', 'outerwear'].map(category => ({
          ...analysis, _id: category, category, tags: [], publicId: 'wardrobe/' + category,
        })) };
    } } },
    '@google/genai': { Type: {}, GoogleGenAI: class {
      models = { generateContent: async ({ config }) => {
        assert.equal(config.httpOptions.retryOptions.attempts, 1);
        requests++;
        return { text: JSON.stringify(requests === 1 ? analysis : {}) };
      } };
    } },
    '@/lib/storeCloth': { storeCloth: async () => { saves++; return { _id: 'saved' }; } },
  });
  const response = await post(load('@/app/api/shopping-check/route').POST, { imageBase64: image });
  const { data } = await response.json();
  assert.equal(response.status, 200);
  assert.equal(reservations, 2);
  assert.equal(requests, 2);
  assert.equal(saves, 0);
  assert.match(data.sampleOutfits[0][0].imageUrl, /^https:\/\/res.cloudinary.com/);
  const save = load('@/app/api/clothes/save-analyzed/route').POST;
  const payload = { imageUrl: image, analysis, proof: data.proof };
  assert.equal(data.analysis.topLength, 'regular');
  for (const changes of [
    { proof: '' },
    { analysis: { ...analysis, wearMode: 'top' } },
    { analysis: { ...analysis, topLength: 'long' } },
    { analysis: { ...analysis, topLength: undefined } },
    { analysis: { ...analysis, tags: [] } },
    { imageUrl: image.replace('AAAANS', 'AAAAAS') },
  ]) {
    assert.equal((await post(save, { ...payload, ...changes })).status, 403);
  }
  owner = 'other@example.invalid';
  assert.equal((await post(save, payload)).status, 403);
  owner = email;
  assert.equal((await post(save, payload)).status, 200);
  assert.equal(saves, 1);
  assert.equal(requests, 2);
  assert.equal(reservations, 2);
});

test('collage loads 1080 CDN image anonymously and exports PNG in both formats', async () => {
  const load = fixture();
  const { renderCollage, formats } = load('@/app/components/collage');
  const piece = load('@/lib/cloudinary').presentPhoto({ publicId: 'wardrobe/abc', category: 'top' });
  let drawn = 0;
  globalThis.window = globalThis;
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => 'Test' });
  globalThis.document = { fonts: { load: async () => {}, ready: Promise.resolve() }, createElement: () => ({ getContext: () => null }) };
  globalThis.Image = class {
    naturalWidth = 1080;
    naturalHeight = 1440;
    set src(url) {
      assert.equal(this.crossOrigin, 'anonymous');
      assert.equal(url, piece.detailUrl);
      assert.match(url, /w_1080/);
      queueMicrotask(() => this.onload());
    }
  };
  for (const [format, height] of Object.entries(formats)) {
    const canvas = { width: 1080, height, toBlob: (cb, type) => cb(new Blob(['png'], { type })),
      getContext: () => new Proxy({ canvas, drawImage: () => drawn++ }, { get: (o, k) => o[k] ?? (() => {}) }) };
    const result = await renderCollage(canvas, { pieces: [piece], title: '', format, fit: 'contain', theme: 'Editoryal Açık' }, new AbortController().signal);
    assert.equal(result.file.type, 'image/png');
  }
  assert.equal(drawn, 2);
});

test('account deletion preserves retry data after a remote failure and accepts already deleted files', async t => {
  let committed = false;
  const removed = new Set();
  const records = { deleteMany: async () => { committed = true; } };
  const load = fixture({
    'next-auth': { getServerSession: async () => ({ user: { email } }) },
    '@/lib/auth': {}, '@/lib/mongodb': { connectDB: async () => {} },
    mongoose: { connection: { transaction: async fn => fn({}) } },
    '@/models/User': { User: { deleteOne: async () => {} } },
    '@/models/Wear': { Wear: records }, '@/models/Favorite': { Favorite: records },
    '@/models/Cloth': { Cloth: { ...records, exists: () => ({ session: async () => null }),
      distinct: async (field, filter) => {
        assert.equal(field, 'publicId');
        assert.deepEqual(filter, { userEmail: email });
        return ['wardrobe/a', 'wardrobe/b'];
      } } },
  });
  const logged = t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const id = body.get('public_id');
    if (removed.has(id)) return Response.json({ result: 'not found' });
    if (id === 'wardrobe/b' && !logged.mock.callCount()) return Response.json({}, { status: 503 });
    removed.add(id);
    return Response.json({ result: 'ok' });
  });
  const { DELETE } = load('@/app/api/user/route');
  assert.equal((await DELETE()).status, 502);
  assert.equal(logged.mock.callCount(), 1);
  assert.equal(committed, false);
  assert.equal((await DELETE()).status, 200);
  assert.equal(removed.size, 2);
  assert.equal(committed, true);
});

test('daily cap blocks Gemini and propagates through photo, shopping and outfit fallbacks', async t => {
  stubGeminiGuardModels(t);
  let calls = 0;
  const load = fixture({
    'next-auth': { getServerSession: async () => ({ user: { email } }) },
    '@/lib/auth': {}, '@/lib/mongodb': { connectDB: async () => {} },
    '@/models/GeminiUsage': { GeminiUsage: { updateOne: async (filter, update, options) => {
      if (options?.upsert) throw Object.assign(Error('duplicate'), { code: 11000 });
      return { matchedCount: 0 };
    } } },
    '@/models/User': { User: {
      findOne: () => ({ select: () => ({ lean: async () => ({ plan: 'pro' }) }) }),
      updateOne: async () => ({ matchedCount: 1 }),
    } },
    '@/models/Cloth': { Cloth: { find: () => ({ select() { return this; }, sort() { return this; },
      lean: async () => ['shoes', 'accessory', 'outerwear'].map(category => ({
        ...analysis, _id: category, category, tags: [], publicId: 'wardrobe/' + category,
      })) }) } },
    '@/models/Favorite': {},
    '@google/genai': { Type: {}, GoogleGenAI: class { models = { generateContent: () => calls++ }; } },
  });
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw Error('unexpected upload'); });
  for (const route of ['clothes', 'shopping-check', 'generate']) {
    const response = await post(load('@/app/api/' + route + '/route').POST, { imageBase64: image, mood: 'test' });
    assert.equal(response.status, 429);
    assert.match((await response.json()).error, /yoğunluk/);
  }
  await assert.rejects(load('@/lib/shopping').shoppingAdvice('mock', analysis, [], new Map()), /yoğunluk/);
  assert.equal(calls, 0);
  assert.equal(fetch.mock.callCount(), 0);
});
