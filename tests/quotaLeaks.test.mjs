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

for (const plan of [undefined, null, '', 'unknown', 'free', 'pro']) {
  test(`usage enforces plan ${JSON.stringify(plan)} limits and refunds a reservation`, async () => {
    const pro = plan === 'pro';
    const limits = pro
      ? { photo: 150, outfit: 50, shoppingCheck: 30, refresh: 20 }
      : { photo: 25, outfit: 5, shoppingCheck: 3, refresh: 2 };
    const counts = new Map();
    let reads = 0;
    const User = {
      findOne: filter => {
        assert.deepEqual(filter, { email });
        return { select: fields => {
          assert.equal(fields, 'plan');
          reads++;
          return { lean: async () => plan === undefined ? {} : { plan } };
        } };
      },
      updateOne: async (filter, update, options) => {
        assert.equal(filter.email, email);
        if (Array.isArray(update)) {
          assert.deepEqual(filter.plan, pro ? 'pro' : { $ne: 'pro' });
          assert.equal(options.updatePipeline, true);
          const [path] = Object.keys(update[0].$set);
          const count = counts.get(path) ?? 0;
          const max = filter.$or[2][path + '.count'].$lt;
          if (count >= max) return { matchedCount: 0 };
          counts.set(path, count + 1);
        } else {
          assert.deepEqual(update.$inc, { 'usage.refresh.count': -1 });
          assert.equal(filter['usage.refresh.day'], dayKey());
          assert.deepEqual(filter['usage.refresh.count'], { $gt: 0 });
          counts.set('usage.refresh', counts.get('usage.refresh') - 1);
        }
        return { matchedCount: 1 };
      },
    };
    const load = fixture({ '@/models/User': { User } });
    const { dayKey } = load('@/lib/calendar');
    const { reserveUsage, releaseUsage, DailyLimitError } = load('@/lib/usage');
    for (const [kind, max] of Object.entries(limits)) {
      for (let i = 0; i < max; i++) await reserveUsage(email, kind);
      await assert.rejects(reserveUsage(email, kind), error => {
        assert.ok(error instanceof DailyLimitError);
        assert.ok(error.message.startsWith(`Günlük ${max} `));
        return true;
      });
    }
    assert.equal(reads, Object.values(limits).reduce((total, max) => total + max + 1, 0));
    await releaseUsage(email, 'refresh');
    assert.equal(counts.get('usage.refresh'), limits.refresh - 1);
    await reserveUsage(email, 'refresh');
    await assert.rejects(reserveUsage(email, 'refresh'), DailyLimitError);
  });
}

test('GET /api/user normalizes plan and PATCH cannot change it, even with a valid preference', async () => {
  let account = {};
  const load = fixture({
    ...routeMocks,
    '@/models/Favorite': { Favorite: { countDocuments: async () => 0 } },
    '@/models/Wear': { Wear: { countDocuments: async () => 0, distinct: async () => [] } },
    '@/models/User': { User: {
      findOne: () => ({ select: fields => {
        assert.equal(fields, 'includeHeadscarf coveragePreference plan');
        return { lean: async () => account };
      } }),
      findOneAndUpdate: () => assert.fail('Plan changes must be rejected before writing'),
    } },
  });
  const { GET, PATCH } = load('@/app/api/user/route');
  for (account of [{}, { plan: null }, { plan: '' }, { plan: 'other' }, { plan: 'free' }, { plan: 'pro' }]) {
    const response = await GET();
    assert.equal(response.status, 200);
    assert.equal((await response.json()).plan, account.plan === 'pro' ? 'pro' : 'free');
  }
  for (const body of [{ plan: 'pro' }, { plan: 'pro', includeHeadscarf: true }, { plan: 'free' }]) {
    const response = await PATCH(new Request('https://example.invalid/api/user', {
      method: 'PATCH', body: JSON.stringify(body),
    }));
    assert.equal(response.status, 400);
  }
});

test('daily route calls connectDB before querying User', async () => {
  const events = [];
  const load = fixture({
    'next-auth': { getServerSession: async () => ({ user: { email } }) },
    '@/lib/auth': {},
    '@/lib/mongodb': { connectDB: async () => { events.push('connectDB'); } },
    '@/models/User': {
      User: {
        findOne: () => ({
          select: async () => {
            events.push('findOne');
            return null;
          },
        }),
      },
    },
    '@/lib/outfit': { generateOutfit: async () => null },
  });

  const res = await post(load('@/app/api/daily/route').POST, { lookupOnly: true });
  assert.equal(res.status, 204);
  assert.deepEqual(events, ['connectDB', 'findOne']);
});

function dailyFixture(items, replies, initialDaily, preferences = {}, guard) {
  let daily = initialDaily;
  let used = 0;
  const calls = { locks: 0, reservations: 0, rpm: 0 };
  const prompts = [];
  const load = fixture({
    'next-auth': { getServerSession: async () => ({ user: { email } }) },
    '@/lib/auth': {},
    '@/lib/mongodb': { connectDB: async () => {} },
    '@/models/Cloth': { Cloth: { find: () => ({
      select() { return this; },
      sort() { return this; },
      lean: async () => items,
    }) } },
    '@/models/User': { User: {
      findOneAndUpdate: filter => ({ select: async () => {
        if (daily && filter['daily.day']?.$ne === daily.day) return null;
        calls.locks++;
        const before = { daily };
        daily = { ...daily, lockUntil: new Date(Date.now() + 45000) };
        return before;
      } }),
      findOne: () => ({ select: field => field === 'daily' ? { daily } : { lean: async () => preferences } }),
      updateOne: async (_filter, update) => {
        if (update.$set?.daily) daily = update.$set.daily;
        if (update.$unset) delete daily.lockUntil;
        if (Array.isArray(update)) {
          calls.reservations++;
          used++;
        }
        if (update.$inc) used += update.$inc['usage.refresh.count'];
        return { matchedCount: 1 };
      },
    } },
    '@/lib/geminiGuard': guard ?? { checkGeminiRpm: async () => {
      calls.rpm++;
      return { ok: true };
    } },
    '@/lib/gemini': { generateJson: async (_key, [{ text }]) => {
      prompts.push(text);
      return { selectedIds: replies.shift(), explanation: 'Model önerisi.' };
    } },
  });
  const handler = load('@/app/api/daily/route').POST;
  return { request: data => post(handler, data), used: () => used, calls, prompts, stored: () => daily };
}

const dailyPieces = [
  { _id: 'top-a', category: 'top' }, { _id: 'top-b', category: 'top' },
  { _id: 'bottom-a', category: 'bottom' }, { _id: 'bottom-b', category: 'bottom' },
];

test('daily refresh breaks A/B/A/B even when Gemini reverses the same pieces', async () => {
  const api = dailyFixture(dailyPieces, [
    ['p1', 'p3'], ['p2', 'p4'], ['p3', 'p1'], ['p4', 'p2'],
  ]);
  const seen = new Set();
  let latest;
  for (let i = 0; i < 4; i++) {
    const response = await api.request({ refresh: i > 0 });
    assert.equal(response.status, 200);
    latest = await response.json();
    assert.deepEqual(Object.keys(latest).sort(), ['day', 'explanation', 'ids']);
    seen.add(latest.ids.join(','));
    assert.equal(seen.size, i + 1);
    assert.deepEqual(await (await api.request({ lookupOnly: true })).json(), latest);
  }
  assert.doesNotMatch(api.prompts[2], /top-a|bottom-a/);
  assert.match(api.prompts[2], /\["p1","p3"\]/);
  assert.match(api.prompts[2], /\["p2","p4"\]/);
  const exhausted = await api.request({ refresh: true });
  assert.equal(exhausted.status, 409);
  assert.match((await exhausted.json()).error, /farklı bir kombin/);
  assert.equal(api.stored().lockUntil, undefined);
  assert.deepEqual(await (await api.request({})).json(), latest);
  assert.equal(api.used(), 1);
  assert.equal(api.prompts.length, 4);
  assert.equal(api.calls.rpm, 4);
  assert.equal(api.calls.reservations, 3);
});

test('exhausted daily refresh releases its lock without quota, RPM or Gemini calls', async () => {
  const day = fixture()('@/lib/calendar').dayKey();
  const cached = { day, ids: ['bottom-a', 'top-a'], explanation: 'Son öneri.' };
  const api = dailyFixture([dailyPieces[0], dailyPieces[2]], [], cached);
  assert.equal((await api.request({ refresh: true })).status, 409);
  assert.deepEqual(api.stored(), cached);
  assert.deepEqual(api.calls, { locks: 1, reservations: 0, rpm: 0 });
  assert.equal(api.prompts.length, 0);
  assert.equal(api.used(), 0);
});

test('daily refresh at request 13 refunds the reservation and unlocks the cached look', async t => {
  stubGeminiGuardModels(t);
  let count = 11;
  mongoose.models.RpmBucket.findOneAndUpdate = async () => ({ count: ++count });
  const guard = fixture()('@/lib/geminiGuard');
  const api = dailyFixture(dailyPieces, [['p1', 'p3']], undefined, {}, guard);
  const first = await api.request({});
  assert.equal(first.status, 200);
  const cached = await first.json();
  const response = await api.request({ refresh: true });
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get('Retry-After')) > 0);
  assert.equal(count, 13);
  assert.equal(api.calls.reservations, 1);
  assert.equal(api.used(), 0);
  assert.equal(api.prompts.length, 1);
  assert.equal(api.stored().lockUntil, undefined);
  assert.deepEqual(await (await api.request({})).json(), cached);
});

test('first refresh across Istanbul midnight is automatic and clears yesterday’s history', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-21T20:59:59Z') });
  const api = dailyFixture(dailyPieces, [['p1', 'p3'], ['p2', 'p4'], ['p1', 'p3'], ['p2', 'p4']]);
  await api.request({});
  await api.request({ refresh: true });
  assert.equal(api.stored().day, '2026-12-21');
  assert.equal(api.calls.reservations, 1);
  t.mock.timers.tick(1000);
  const response = await api.request({ refresh: true });
  assert.equal(response.status, 200);
  assert.equal(api.stored().day, '2026-12-22');
  assert.deepEqual(api.stored().history, []);
  assert.equal(api.calls.reservations, 1);
  assert.equal(api.calls.rpm, 3);
  assert.equal((await api.request({ refresh: true })).status, 200);
  assert.equal(api.calls.reservations, 2);
});

test('daily rejects invalid weather before locking and trims valid conditions', async () => {
  const api = dailyFixture(dailyPieces, [['p1', 'p3']]);
  for (const weather of [null, [], {}, { temp: '16' }, { temp: -101 }, { temp: 71 },
    { condition: {} }, { condition: '  ' }, { condition: 'x'.repeat(101) }]) {
    const response = await api.request({ refresh: true, weather });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'Geçersiz hava durumu.' });
  }
  assert.deepEqual(api.calls, { locks: 0, reservations: 0, rpm: 0 });
  assert.equal(api.prompts.length, 0);
  const response = await api.request({ weather: { temp: 16, condition: ' açık ', icon: 'ignored-icon' } });
  assert.equal(response.status, 200);
  assert.match(api.prompts[0], /Hava: 16°C ve açık\n/);
  assert.doesNotMatch(api.prompts[0], /ignored-icon/);
});

test('daily prompt includes the last 20 looks but still rejects older repeats and refunds once', async t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const day = fixture()('@/lib/calendar').dayKey();
  const tops = Array.from({ length: 22 }, (_, i) => ({ _id: 'shirt-' + i, category: 'top' }));
  const history = tops.slice(0, 20).map(top => [top._id, 'pants']);
  const api = dailyFixture([...tops, { _id: 'pants', category: 'bottom' }], [['p23', 'p1']], {
    day, history, ids: ['shirt-20', 'pants'],
  });
  const response = await api.request({ refresh: true });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).ids, ['shirt-21', 'pants']);
  const promptHistory = api.prompts[0].split('\n').find(line => line.startsWith('Bugün gösterilen'));
  assert.deepEqual(JSON.parse(promptHistory.slice(promptHistory.indexOf('['))),
    Array.from({ length: 20 }, (_, i) => ['p' + (i + 2), 'p23']));
  assert.deepEqual(warn.mock.calls.map(call => call.arguments), [
    ['outfit fallback: already_shown', { shownCount: 21, usage: 'refresh' }],
  ]);
  assert.equal(api.calls.reservations, 1);
  assert.equal(api.used(), 0);
});

test('modest daily refresh considers short and regular tops with suitable outerwear', async () => {
  const day = fixture()('@/lib/calendar').dayKey();
  const api = dailyFixture([
    { _id: 'tunic', category: 'top', topLength: 'long' },
    { _id: 'shirt', category: 'top', topLength: 'short' },
    { _id: 'blouse', category: 'top', topLength: 'regular' },
    { _id: 'pants', category: 'bottom' },
    { _id: 'coat', category: 'outerwear' },
  ], [['p2', 'p4', 'p5'], ['p3', 'p4', 'p5']], {
    day, ids: ['tunic', 'coat', 'pants'],
  }, { coveragePreference: 'modest' });
  for (const top of ['shirt', 'blouse']) {
    const response = await api.request({ refresh: true });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).ids, [top, 'coat', 'pants']);
  }
  assert.equal((await api.request({ refresh: true })).status, 409);
  assert.equal(api.prompts.length, 2);
  assert.equal(api.used(), 2);
});

test('daily fallback remembers legacy cached ids and resets history on the next day', async t => {
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';
  t.after(() => { process.env.GEMINI_API_KEY = key; });
  const day = fixture()('@/lib/calendar').dayKey();
  const api = dailyFixture(dailyPieces, [], { day, ids: ['top-a', 'bottom-a'] });
  const seen = new Set(['top-a,bottom-a']);
  for (let i = 0; i < 3; i++) {
    const response = await api.request({ refresh: true });
    assert.equal(response.status, 200);
    seen.add((await response.json()).ids.join(','));
    assert.equal(seen.size, i + 2);
  }
  assert.equal((await api.request({ refresh: true })).status, 409);
  api.stored().day = '2000-01-01';
  assert.equal((await api.request({})).status, 200);
  assert.equal(api.used(), 0);
});

test('daily alternatives preserve coverage and headscarf preferences when the base repeats', async () => {
  const api = dailyFixture([
    { _id: 'tunic', category: 'top', topLength: 'long' },
    { _id: 'shirt', category: 'top', topLength: 'short' },
    { _id: 'jeans', category: 'bottom' },
    { _id: 'scarf-a', category: 'headscarf' },
    { _id: 'scarf-b', category: 'headscarf' },
  ], Array(3).fill(['p1', 'p3', 'p4']), undefined, { coveragePreference: 'modest', includeHeadscarf: true });
  assert.deepEqual((await (await api.request({})).json()).ids, ['tunic', 'scarf-a', 'jeans']);
  const next = await api.request({ refresh: true });
  assert.deepEqual((await next.json()).ids, ['tunic', 'scarf-b', 'jeans']);
  assert.equal((await api.request({ refresh: true })).status, 409);
  assert.equal(api.used(), 0);
});

test('shopping-check refunds user shoppingCheck quota on photo error, global limit, and signAnalysis error without touching GeminiUsage', async t => {
  stubGeminiGuardModels(t);
  for (const mode of ['analyzeError', 'adviceDailyLimit', 'signError']) {
    let userCount = 0;
    let releaseCalls = 0;
    let globalReserveCount = 0;
    let globalCalls = 0;

    const load = fixture({
      'next-auth': { getServerSession: async () => ({ user: { email } }) },
      '@/lib/auth': {},
      '@/lib/mongodb': { connectDB: async () => {} },
      '@/models/User': {
        User: {
          findOne: () => ({ select: () => ({ lean: async () => ({}) }) }),
          updateOne: async (_filter, update) => {
            if (Array.isArray(update)) {
              userCount += 1;
            } else if (update?.$inc && typeof update.$inc['usage.shoppingCheck.count'] === 'number') {
              releaseCalls += 1;
              userCount = Math.max(0, userCount + update.$inc['usage.shoppingCheck.count']);
            }
            return { matchedCount: 1 };
          },
        },
      },
      '@/models/GeminiUsage': {
        GeminiUsage: {
          updateOne: async (_filter, _update, opts) => {
            if (mode === 'adviceDailyLimit' && globalReserveCount >= 1) {
              if (opts?.upsert) throw Object.assign(Error('duplicate'), { code: 11000 });
              return { matchedCount: 0 };
            }
            globalReserveCount += 1;
            return { matchedCount: 1 };
          },
        },
      },
      '@/models/Cloth': {
        Cloth: {
          find: () => ({
            select() { return this; },
            sort() { return this; },
            lean: async () => ['shoes', 'accessory', 'outerwear'].map(category => ({
              ...validAnalysis, _id: category, category, tags: [], publicId: 'wardrobe/' + category,
            })),
          }),
        },
      },
      '@/lib/shoppingProof': {
        signAnalysis: () => {
          if (mode === 'signError') throw new Error('sign failed');
          return 'proof-ok';
        },
      },
      '@google/genai': {
        Type: { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY' },
        GoogleGenAI: class {
          models = {
            generateContent: async () => {
              globalCalls += 1;
              if (mode === 'analyzeError') {
                throw Object.assign(new Error(JSON.stringify({ error: { code: 400, message: 'bad image' } })), {
                  name: 'ApiError',
                  status: 400,
                });
              }
              return { text: JSON.stringify(globalCalls === 1 ? validAnalysis : {}) };
            },
          };
        },
      },
    });

    const res = await post(load('@/app/api/shopping-check/route').POST, { imageBase64: image });
    assert.equal(res.status, mode === 'adviceDailyLimit' ? 429 : 502);
    assert.equal(releaseCalls, 1);
    assert.equal(userCount, 0);
    assert.equal(globalReserveCount, mode === 'signError' ? 2 : 1);
  }
});

test('generateOutfit skips reserveUsage when no compatible pair exists or apiKey missing', async () => {
  for (const scenario of ['singleItem', 'twoOuterwear', 'onePieceAnchor', 'missingKey']) {
    let reserveCalls = 0;
    let geminiCalls = 0;
    const prevKey = process.env.GEMINI_API_KEY;
    if (scenario === 'missingKey') process.env.GEMINI_API_KEY = '';

    try {
      const items = scenario === 'singleItem'
        ? [{ _id: '1', category: 'top', colors: ['siyah'], season: ['yaz'], moods: [], tags: [], publicId: 'w/1' }]
        : scenario === 'twoOuterwear'
          ? [
              { _id: '1', category: 'outerwear', colors: ['siyah'], season: ['kış'], moods: [], tags: [], publicId: 'w/1' },
              { _id: '2', category: 'outerwear', colors: ['bej'], season: ['kış'], moods: [], tags: [], publicId: 'w/2' },
            ]
          : scenario === 'onePieceAnchor'
            ? [
                { _id: '1', category: 'top', colors: ['siyah'], season: ['yaz'], moods: [], tags: ['elbise'], publicId: 'w/1' },
                { _id: '2', category: 'bottom', colors: ['beyaz'], season: ['yaz'], moods: [], tags: [], publicId: 'w/2' },
              ]
            : [
                { _id: '1', category: 'top', colors: ['siyah'], season: ['yaz'], moods: [], tags: [], publicId: 'w/1' },
                { _id: '2', category: 'bottom', colors: ['beyaz'], season: ['yaz'], moods: [], tags: [], publicId: 'w/2' },
              ];

      const load = fixture({
        '@/models/Cloth': {
          Cloth: {
            find: () => ({
              select() { return this; },
              sort() { return this; },
              lean: async () => items,
            }),
          },
        },
        '@/models/User': {
          User: {
            updateOne: async () => {
              reserveCalls += 1;
              return { matchedCount: 1 };
            },
          },
        },
        '@/models/GeminiUsage': { GeminiUsage: { updateOne: async () => ({ matchedCount: 1 }) } },
        '@google/genai': {
          Type: { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY' },
          GoogleGenAI: class {
            models = { generateContent: async () => { geminiCalls += 1; return {}; } };
          },
        },
      });

      const result = await load('@/lib/outfit').generateOutfit(
        email,
        'Günlük',
        undefined,
        scenario === 'onePieceAnchor' ? { usage: 'outfit', anchorClothId: '1' } : { usage: 'outfit' },
      );
      assert.ok(result);
      assert.equal(reserveCalls, 0);
      assert.equal(geminiCalls, 0);
      if (scenario === 'twoOuterwear') {
        assert.equal(result.outfit.length, 1);
        assert.match(result.explanation, /Aynı kategoride birden fazla parça var/);
      }
    } finally {
      process.env.GEMINI_API_KEY = prevKey;
    }
  }
});

test('generateOutfit refunds outfit and refresh usage when global 450 DailyLimitError is thrown', async () => {
  for (const usageKind of ['outfit', 'refresh']) {
    let count = 0;
    let releaseCalls = 0;
    const field = `usage.${usageKind}.count`;

    const load = fixture({
      '@/models/Cloth': {
        Cloth: {
          find: () => ({
            select() { return this; },
            sort() { return this; },
            lean: async () => [
              { _id: '1', category: 'top', colors: ['siyah'], season: ['yaz'], moods: [], tags: [], publicId: 'w/1' },
              { _id: '2', category: 'bottom', colors: ['beyaz'], season: ['yaz'], moods: [], tags: [], publicId: 'w/2' },
            ],
          }),
        },
      },
      '@/models/User': {
        User: {
          findOne: () => ({ select: () => ({ lean: async () => ({}) }) }),
          updateOne: async (_filter, update) => {
            if (Array.isArray(update)) {
              count += 1;
            } else if (update?.$inc && typeof update.$inc[field] === 'number') {
              releaseCalls += 1;
              count = Math.max(0, count + update.$inc[field]);
            }
            return { matchedCount: 1 };
          },
        },
      },
      '@/models/GeminiUsage': {
        GeminiUsage: {
          updateOne: async (_f, _u, opts) => {
            if (opts?.upsert) throw Object.assign(Error('duplicate'), { code: 11000 });
            return { matchedCount: 0 };
          },
        },
      },
      '@google/genai': {
        Type: { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY' },
        GoogleGenAI: class { models = { generateContent: async () => { throw new Error('should not reach'); } }; },
      },
    });

    const { generateOutfit } = load('@/lib/outfit');
    const { DailyLimitError } = load('@/lib/usage');
    await assert.rejects(
      generateOutfit(email, 'Günlük', undefined, { usage: usageKind, checkRpm: async () => ({ ok: true }) }),
      err => err instanceof DailyLimitError,
    );
    assert.equal(releaseCalls, 1);
    assert.equal(count, 0);
  }
});

test('generateOutfit returns fallback, logs sanitized error info, and refunds usage on transient gemini_error', async t => {
  let count = 0;
  let releaseCalls = 0;
  const warns = [];
  t.mock.method(console, 'warn', (...args) => { warns.push(args); });

  const load = fixture({
    '@/models/Cloth': {
      Cloth: {
        find: () => ({
          select() { return this; },
          sort() { return this; },
          lean: async () => [
            { _id: '1', category: 'top', colors: ['siyah'], season: ['yaz'], moods: [], tags: [], publicId: 'w/1' },
            { _id: '2', category: 'bottom', colors: ['beyaz'], season: ['yaz'], moods: [], tags: [], publicId: 'w/2' },
            { _id: '3', category: 'shoes', colors: ['siyah'], season: ['yaz'], moods: [], tags: [], publicId: 'w/3' },
          ],
        }),
      },
    },
    '@/models/User': {
      User: {
        findOne: () => ({ select: () => ({ lean: async () => ({ includeHeadscarf: false }) }) }),
        updateOne: async (_filter, update) => {
          if (Array.isArray(update)) {
            count += 1;
          } else if (update?.$inc && typeof update.$inc['usage.outfit.count'] === 'number') {
            releaseCalls += 1;
            count = Math.max(0, count + update.$inc['usage.outfit.count']);
          }
          return { matchedCount: 1 };
        },
      },
    },
    '@/models/GeminiUsage': { GeminiUsage: { updateOne: async () => ({ matchedCount: 1 }) } },
    '@google/genai': {
      Type: { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY' },
      GoogleGenAI: class {
        models = {
          generateContent: async () => {
            throw Object.assign(
              new Error(JSON.stringify({
                error: { code: 503, status: 'UNAVAILABLE', message: 'overloaded for key mock-key' },
              })),
              { name: 'ApiError', status: 503 },
            );
          },
        };
      },
    },
  });

  const { generateOutfit } = load('@/lib/outfit');
  const result = await generateOutfit(email, 'Günlük', undefined, {
    usage: 'outfit',
    checkRpm: async () => ({ ok: true }),
  });

  assert.ok(result);
  assert.deepEqual(result.outfit.map(i => i._id), ['1', '2', '3']);
  assert.equal(releaseCalls, 1);
  assert.equal(count, 0);
  assert.equal(warns.length, 1);
  assert.equal(warns[0][0], 'outfit fallback: gemini_error');
  assert.equal(warns[0][1].name, 'ApiError');
  assert.equal(warns[0][1].status, 503);
  assert.equal(warns[0][1].code, 'UNAVAILABLE');
  assert.doesNotMatch(warns[0][1].message, /mock-key/);
  assert.doesNotMatch(JSON.stringify(warns[0][1]), new RegExp(email));
});

test('generateOutfit retries once on fast 503 and returns Gemini response without releasing usage', async () => {
  let count = 0;
  let releaseCalls = 0;
  let attempts = 0;
  let clock = 10_000;
  const timeouts = [];
  const waits = [];

  const load = fixture({
    '@/models/Cloth': {
      Cloth: {
        find: () => ({
          select() { return this; },
          sort() { return this; },
          lean: async () => [
            { _id: '1', category: 'top', colors: ['siyah'], season: ['yaz'], moods: [], tags: [], publicId: 'w/1' },
            { _id: '2', category: 'bottom', colors: ['beyaz'], season: ['yaz'], moods: [], tags: [], publicId: 'w/2' },
            { _id: '3', category: 'shoes', colors: ['siyah'], season: ['yaz'], moods: [], tags: [], publicId: 'w/3' },
          ],
        }),
      },
    },
    '@/models/User': {
      User: {
        findOne: () => ({ select: () => ({ lean: async () => ({ includeHeadscarf: false }) }) }),
        updateOne: async (_filter, update) => {
          if (Array.isArray(update)) {
            count += 1;
          } else if (update?.$inc && typeof update.$inc['usage.outfit.count'] === 'number') {
            releaseCalls += 1;
            count = Math.max(0, count + update.$inc['usage.outfit.count']);
          }
          return { matchedCount: 1 };
        },
      },
    },
    '@/models/GeminiUsage': { GeminiUsage: { updateOne: async () => ({ matchedCount: 1 }) } },
    '@google/genai': {
      Type: { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY' },
      GoogleGenAI: class {
        models = {
          generateContent: async ({ config }) => {
            attempts += 1;
            timeouts.push(config.httpOptions.timeout);
            if (attempts === 1) {
              clock += 1_300;
              throw Object.assign(
                new Error(JSON.stringify({ error: { code: 503, status: 'UNAVAILABLE', message: 'busy' } })),
                { name: 'ApiError', status: 503 },
              );
            }
            return { text: JSON.stringify({ selectedIds: ['p1', 'p2', 'p3'], explanation: 'İkinci denemede hazır.' }) };
          },
        };
      },
    },
  });

  const { generateOutfit } = load('@/lib/outfit');
  const result = await generateOutfit(email, 'Günlük', undefined, {
    usage: 'outfit',
    checkRpm: async () => ({ ok: true }),
    now: () => clock,
    wait: async ms => {
      waits.push(ms);
      clock += ms;
    },
  });

  assert.equal(attempts, 2);
  assert.deepEqual(waits, [600]);
  assert.deepEqual(timeouts, [22_000, 22_000]);
  assert.equal(result.explanation, 'İkinci denemede hazır.');
  assert.deepEqual(result.outfit.map(i => i._id), ['1', '2', '3']);
  assert.equal(releaseCalls, 0);
  assert.equal(count, 1);
});

test('generateOutfit skips retry and refunds usage when budget < 8000ms or error is non-transient', async t => {
  t.mock.method(console, 'warn', () => {});

  for (const mode of ['lowBudgetTransient', 'permanent400']) {
    let count = 0;
    let releaseCalls = 0;
    let attempts = 0;
    let clock = 50_000;
    const waits = [];

    const load = fixture({
      '@/models/Cloth': {
        Cloth: {
          find: () => ({
            select() { return this; },
            sort() { return this; },
            lean: async () => [
              { _id: '1', category: 'top', colors: ['siyah'], season: ['yaz'], moods: [], tags: [], publicId: 'w/1' },
              { _id: '2', category: 'bottom', colors: ['beyaz'], season: ['yaz'], moods: [], tags: [], publicId: 'w/2' },
              { _id: '3', category: 'shoes', colors: ['siyah'], season: ['yaz'], moods: [], tags: [], publicId: 'w/3' },
            ],
          }),
        },
      },
      '@/models/User': {
        User: {
          findOne: () => ({ select: () => ({ lean: async () => ({ includeHeadscarf: false }) }) }),
          updateOne: async (_filter, update) => {
            if (Array.isArray(update)) {
              count += 1;
            } else if (update?.$inc && typeof update.$inc['usage.outfit.count'] === 'number') {
              releaseCalls += 1;
              count = Math.max(0, count + update.$inc['usage.outfit.count']);
            }
            return { matchedCount: 1 };
          },
        },
      },
      '@/models/GeminiUsage': { GeminiUsage: { updateOne: async () => ({ matchedCount: 1 }) } },
      '@google/genai': {
        Type: { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY' },
        GoogleGenAI: class {
          models = {
            generateContent: async () => {
              attempts += 1;
              if (mode === 'lowBudgetTransient') {
                clock += 18_500;
                throw Object.assign(new Error('Request timed out'), { name: 'TimeoutError' });
              }
              throw Object.assign(
                new Error(JSON.stringify({ error: { code: 400, message: 'invalid request' } })),
                { name: 'ApiError', status: 400 },
              );
            },
          };
        },
      },
    });

    const { generateOutfit } = load('@/lib/outfit');
    const result = await generateOutfit(email, 'Günlük', undefined, {
      usage: 'outfit',
      checkRpm: async () => ({ ok: true }),
      now: () => clock,
      wait: async ms => { waits.push(ms); },
    });

    assert.ok(result);
    assert.deepEqual(result.outfit.map(i => i._id), ['1', '2', '3']);
    assert.equal(attempts, 1);
    assert.deepEqual(waits, []);
    assert.equal(releaseCalls, 1);
    assert.equal(count, 0);
  }
});

const routeMocks = {
  'next-auth': { getServerSession: async () => ({ user: { email } }) },
  '@/lib/auth': {},
  '@/lib/mongodb': { connectDB: async () => {} },
};

test('parallel generate returns 409, validates inputs and releases only its own token', async t => {
  stubGeminiGuardModels(t);
  const entered = Promise.withResolvers();
  const finish = Promise.withResolvers();
  let owner;
  mongoose.models.RequestLock.findOneAndUpdate = async ({ _id }, update) => {
    assert.equal(_id, 'generate:' + email);
    if (owner) throw Object.assign(new Error(), { code: 11000 });
    owner = { _id, token: update.$set.token };
    return owner;
  };
  mongoose.models.RequestLock.deleteOne = async filter => {
    assert.deepEqual(filter, owner);
    owner = undefined;
  };
  const load = fixture({
    ...routeMocks,
    '@/lib/outfit': { generateOutfit: async (...args) => {
      entered.resolve(args);
      return finish.promise;
    } },
  });
  const { POST } = load('@/app/api/generate/route');
  for (const weather of [null, [], { temp: '16' }, { condition: {} }, { temp: 500 }]) {
    assert.equal((await post(POST, { mood: 'Davet', weather })).status, 400);
  }
  assert.equal((await post(POST, { mood: 'a'.repeat(161) })).status, 400);
  const body = { mood: ' Davet ', weather: { temp: 16, condition: ' açık ', icon: 'x' } };
  const first = post(POST, body);
  assert.deepEqual((await entered.promise).slice(0, 3), [email, 'Davet', { temp: 16, condition: 'açık' }]);
  assert.equal((await post(POST, body)).status, 409);
  assert.ok(owner);
  finish.resolve({ outfit: [] });
  assert.equal((await first).status, 200);
  assert.equal(owner, undefined);
});

test('RPM denial stops photo analysis, shopping returns local advice and busy photo returns 409', async t => {
  stubGeminiGuardModels(t);
  mongoose.models.RpmBucket.findOneAndUpdate = async () => ({ count: 13 });
  let busy = false;
  mongoose.models.RequestLock.findOneAndUpdate = async ({ _id }, update) => {
    assert.equal(_id, 'photo:' + email);
    return busy ? null : update.$set;
  };
  const load = fixture({
    ...routeMocks,
    '@/models/User': { User: {
      findOne: () => ({ select: () => ({ lean: async () => ({}) }) }),
      updateOne: async () => ({ matchedCount: 1 }),
    } },
  });
  const { GeminiRpmError, checkGeminiRpm } = load('@/lib/geminiGuard');
  const { analyzePhoto, parsePhoto } = load('@/lib/photo');
  const checkRpm = async () => ({ ok: false, retryAfter: 7 });
  await assert.rejects(analyzePhoto('key', parsePhoto(image), { checkRpm }), GeminiRpmError);
  assert.equal((await checkGeminiRpm()).ok, false);
  const advice = await load('@/lib/shopping').shoppingAdvice('key', validAnalysis, [], new Map(), { checkRpm });
  assert.ok(advice.summary);
  assert.equal(advice.alternativeTip, '');
  const { POST } = load('@/app/api/clothes/route');
  const denied = await post(POST, { imageBase64: image });
  assert.equal(denied.status, 429);
  assert.ok(Number(denied.headers.get('retry-after')) > 0);
  busy = true;
  assert.equal((await post(POST, { imageBase64: image })).status, 409);
});

test('generate returns 429 at request 13 and refunds reserved user quota', async t => {
  stubGeminiGuardModels(t);
  let count = 11;
  mongoose.models.RpmBucket.findOneAndUpdate = async () => ({ count: ++count });
  const changes = [];
  const load = fixture({
    ...routeMocks,
    '@/models/Cloth': { Cloth: { find: () => ({
      select() { return this; }, sort() { return this; },
      lean: async () => [validAnalysis, { ...validAnalysis, category: 'bottom' }]
        .map((item, i) => ({ ...item, _id: String(i) })),
    }) } },
    '@/models/User': { User: {
      findOne: () => ({ select: () => ({ lean: async () => ({}) }) }),
      updateOne: async (_, update) => {
        changes.push(Array.isArray(update) ? 1 : update.$inc['usage.outfit.count']);
        return { matchedCount: 1 };
      },
    } },
  });
  assert.deepEqual(await load('@/lib/geminiGuard').checkGeminiRpm(), { ok: true });
  const res = await post(load('@/app/api/generate/route').POST, { mood: 'Şık' });
  assert.equal(res.status, 429);
  assert.ok(Number(res.headers.get('Retry-After')) > 0);
  assert.deepEqual(changes, [1, -1]);
  assert.equal(count, 13);
});
