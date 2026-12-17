import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import ts from 'typescript';

const requirePackage = createRequire(import.meta.url);

function loadModule(name, mocks = {}) {
  const modules = new Map(Object.entries(mocks));
  function load(target) {
    if (modules.has(target)) return modules.get(target);
    if (!target.startsWith('@/')) return requirePackage(target);
    const src = readFileSync(new URL('../' + target.slice(2) + '.ts', import.meta.url), 'utf8');
    const js = ts.transpile(src, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true });
    const exports = {};
    modules.set(target, exports);
    const resolve = path => load(path.startsWith('.') ? posix.join(posix.dirname(target), path) : path);
    new Function('require', 'exports', js)(resolve, exports);
    return exports;
  }
  return load(name);
}

const {
  MIN_SHOPPING_WARDROBE,
  getMostWornClothes,
  getOnboardingState,
  validFavoritePieces,
} = loadModule('@/lib/wardrobeInsights');

test('wearCount: handles 0, single leader, and ties of 2+ pieces worn once (max 4)', () => {
  const empty = getMostWornClothes([]);
  assert.equal(empty.items.length, 0);
  assert.equal(empty.isTie, false);

  const neverWorn = getMostWornClothes([
    { _id: '1', category: 'top', wearCount: 0 },
    { _id: '2', category: 'bottom' },
  ]);
  assert.equal(neverWorn.items.length, 0);
  assert.equal(neverWorn.isTie, false);

  const singleLeader = getMostWornClothes([
    { _id: '1', category: 'top', wearCount: 1 },
    { _id: '2', category: 'bottom', wearCount: 4 },
    { _id: '3', category: 'shoes', wearCount: 2 },
  ]);
  assert.equal(singleLeader.isTie, false);
  assert.equal(singleLeader.maxWearCount, 4);
  assert.deepEqual(singleLeader.items.map(i => i._id), ['2']);

  const tiedTwo = getMostWornClothes([
    { _id: 'a', category: 'top', wearCount: 1, lastWornAt: '2026-12-17T10:00:00Z' },
    { _id: 'b', category: 'bottom', wearCount: 0 },
    { _id: 'c', category: 'shoes', wearCount: 1, lastWornAt: '2026-12-17T10:00:00Z' },
  ]);
  assert.equal(tiedTwo.isTie, true);
  assert.equal(tiedTwo.maxWearCount, 1);
  assert.deepEqual(tiedTwo.items.map(i => i._id), ['a', 'c']);

  const tiedSix = getMostWornClothes(
    Array.from({ length: 6 }, (_, i) => ({ _id: `p${i}`, category: 'top', wearCount: 1 })),
  );
  assert.equal(tiedSix.isTie, true);
  assert.equal(tiedSix.totalLeaders, 6);
  assert.equal(tiedSix.items.length, 4);
});

test('favorites: handles 0, 1+, deleted/missing pieces and skips legacy Base64 safely', async () => {
  assert.deepEqual(validFavoritePieces([]), []);
  assert.deepEqual(validFavoritePieces(null), []);

  const mixed = validFavoritePieces([
    null,
    undefined,
    { _id: 'legacy-b64', category: 'top', imageUrl: 'data:image/jpeg;base64,abc' },
    { _id: 'missing-url', category: 'bottom', imageUrl: '' },
    { _id: 'missing-pid', category: 'shoes', publicId: undefined, imageUrl: 'https://res.cloudinary.com/demo/image/authenticated/v1/wardrobe/a' },
    { _id: 'valid-1', category: 'top', imageUrl: 'https://res.cloudinary.com/my_cloud/image/authenticated/s--sig--/c_scale,f_auto,q_auto,w_400/v1/wardrobe/abc' },
    { _id: 'valid-2', category: 'bottom', publicId: 'wardrobe/xyz', imageUrl: 'https://res.cloudinary.com/my_cloud/image/authenticated/s--sig--/c_scale,f_auto,q_auto,w_400/v1/wardrobe/xyz' },
  ]);
  assert.deepEqual(mixed.map(item => item._id), ['valid-1', 'valid-2']);

  Object.assign(process.env, {
    CLOUDINARY_CLOUD_NAME: 'my_cloud',
    CLOUDINARY_API_KEY: 'mock',
    CLOUDINARY_API_SECRET: 'demo',
    CLOUDINARY_AUTH_TOKEN_KEY: '',
  });

  let rows = [];
  const { GET } = loadModule('@/app/api/favorites/route', {
    'next-auth': { getServerSession: async () => ({ user: { email: 'user@example.invalid' } }) },
    '@/lib/auth': {},
    '@/lib/mongodb': { connectDB: async () => {} },
    '@/models/Cloth': { Cloth: {} },
    '@/models/Favorite': {
      Favorite: {
        find: () => ({
          populate() { return this; },
          sort() { return this; },
          lean: async () => rows,
        }),
      },
    },
  });

  // 0 favorites
  let res = await GET();
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data, []);

  // 1+ favorites including deleted/null and legacy non-Cloudinary entries
  rows = [
    {
      _id: 'fav-1',
      mood: 'Günlük',
      explanation: 'Rahat seçim',
      clothIds: [
        null,
        { _id: 'old', category: 'top', publicId: '' },
        { _id: 'ok', category: 'bottom', publicId: 'wardrobe/abc' },
      ],
    },
    {
      _id: 'fav-2',
      mood: 'Akşam',
      explanation: 'Benim seçimim',
      clothIds: [],
    },
  ];
  res = await GET();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.length, 2);
  assert.equal(body.data[0].clothIds.length, 1);
  assert.match(body.data[0].clothIds[0].imageUrl, /w_400/);
  assert.equal(body.data[1].clothIds.length, 0);
});

test('onboarding card: 0, 1, 2, 3 active publicId pieces and hidden legacy Base64 records', () => {
  assert.equal(MIN_SHOPPING_WARDROBE, 3);

  const legacyBase64 = [
    { _id: 'b1', category: 'top', imageUrl: 'data:image/jpeg;base64,AAA' },
    { _id: 'b2', category: 'bottom', publicId: '', imageUrl: 'https://res.cloudinary.com/x' },
    { _id: 'b3', category: 'shoes', publicId: null },
  ];

  // 0 active (+ hidden Base64)
  const zero = getOnboardingState(legacyBase64);
  assert.equal(zero.show, true);
  assert.equal(zero.count, 0);
  assert.equal(zero.remaining, 3);
  assert.equal(zero.title, 'Dolabını oluşturmaya başla');

  // 1 active (+ hidden Base64)
  const one = getOnboardingState([
    ...legacyBase64,
    { _id: 'c1', category: 'top', publicId: 'wardrobe/p1' },
  ]);
  assert.equal(one.show, true);
  assert.equal(one.count, 1);
  assert.equal(one.remaining, 2);
  assert.equal(one.title, 'Dolabın şekilleniyor');
  assert.match(one.description, /2 parça daha ekle/);

  // 2 active (+ hidden Base64)
  const two = getOnboardingState([
    ...legacyBase64,
    { _id: 'c1', category: 'top', publicId: 'wardrobe/p1' },
    { _id: 'c2', category: 'bottom', publicId: 'wardrobe/p2' },
  ]);
  assert.equal(two.show, true);
  assert.equal(two.count, 2);
  assert.equal(two.remaining, 1);
  assert.match(two.description, /1 parça daha ekle/);

  // 3 active -> completely hidden
  const three = getOnboardingState([
    ...legacyBase64,
    { _id: 'c1', category: 'top', publicId: 'wardrobe/p1' },
    { _id: 'c2', category: 'bottom', publicId: 'wardrobe/p2' },
    { _id: 'c3', category: 'shoes', publicId: 'wardrobe/p3' },
  ]);
  assert.equal(three.show, false);
  assert.equal(three.count, 3);
  assert.equal(three.remaining, 0);
});
