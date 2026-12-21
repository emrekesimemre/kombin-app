import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import ts from 'typescript';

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

const email = 'test@example.invalid';

function makePiece(id, category, extra = {}) {
  return {
    _id: id,
    category,
    colors: ['siyah'],
    season: ['yaz', 'ilkbahar'],
    moods: ['günlük'],
    tags: [],
    publicId: `wardrobe/${id}`,
    ...extra,
  };
}

test('normalizeCategory recognizes headscarf aliases and avoids sandalet/salopet false positives', () => {
  const { normalizeCategory, isCategory, categoryName } = fixture()('@/lib/categories');

  assert.equal(isCategory('headscarf'), true);
  assert.equal(categoryName('headscarf'), 'Şal / Eşarp');

  for (const input of [
    'headscarf',
    'hijab',
    'başörtü',
    'Başörtüsü',
    'basortu',
    'şal',
    'İpek Şal',
    'eşarp',
    'esarp',
    'yazma',
    'tülbent',
  ]) {
    assert.equal(normalizeCategory(input), 'headscarf', `expected headscarf for "${input}"`);
  }

  for (const nonMatch of ['sandalet', 'salopet', 'salata']) {
    assert.equal(normalizeCategory(nonMatch), undefined, `expected no match for "${nonMatch}"`);
  }

  assert.equal(normalizeCategory('şalvar'), 'bottom');
  assert.equal(normalizeCategory('şalvar pantolon'), 'bottom');
});

test('cleanAnalysis accepts headscarf category and rejects unknown categories', () => {
  const { cleanAnalysis } = fixture()('@/lib/photo');
  const valid = cleanAnalysis({
    category: 'headscarf',
    colors: ['ekru'],
    season: ['dört mevsim'],
    moods: ['günlük'],
    tags: ['şal', 'pamuk'],
  });
  assert.deepEqual(valid, {
    category: 'headscarf',
    colors: ['ekru'],
    season: ['dört mevsim'],
    moods: ['günlük'],
    tags: ['şal', 'pamuk'],
  });
  assert.equal(cleanAnalysis({
    category: 'scarf',
    colors: ['ekru'],
    season: ['yaz'],
    moods: ['günlük'],
    tags: ['şal'],
  }), null);
});

test('compatible pairs elbise/tulum with headscarf and pickFallbackOutfit reserves separate headscarf slot', () => {
  const { compatible, pickFallbackOutfit } = fixture({
    '@/models/Cloth': { Cloth: {} },
    '@/models/User': { User: {} },
  })('@/lib/outfit');

  const top = makePiece('top-1', 'top');
  const bottom = makePiece('bottom-1', 'bottom');
  const shoes = makePiece('shoes-1', 'shoes');
  const outerwear = makePiece('outer-1', 'outerwear');
  const scarf = makePiece('scarf-1', 'headscarf', { tags: ['şal'] });
  const dress = makePiece('dress-1', 'top', { tags: ['elbise'] });

  assert.equal(compatible([dress, scarf]), true);
  assert.equal(compatible([dress, shoes, scarf]), true);
  assert.equal(compatible([scarf, dress]), true);

  // includeHeadscarf: false -> headscarf is NOT automatically added
  const withoutScarf = pickFallbackOutfit([top, bottom, shoes, outerwear, scarf], undefined, { includeHeadscarf: false });
  assert.deepEqual(withoutScarf.map(item => item._id), ['top-1', 'bottom-1', 'shoes-1']);

  // includeHeadscarf: true -> headscarf is added beyond the 3-piece base cap
  const normalWithScarf = pickFallbackOutfit([top, bottom, shoes, outerwear, scarf], undefined, { includeHeadscarf: true });
  assert.deepEqual(normalWithScarf.map(item => item._id), ['top-1', 'bottom-1', 'shoes-1', 'scarf-1']);

  const dressWithScarf = pickFallbackOutfit([dress, shoes, scarf], dress, { includeHeadscarf: true });
  assert.deepEqual(dressWithScarf.map(item => item._id), ['dress-1', 'shoes-1', 'scarf-1']);

  // Even when a dress + shoes + outerwear already reaches 3 items, headscarf is still included
  const dressFullWithScarf = pickFallbackOutfit([dress, shoes, outerwear, scarf], dress, { includeHeadscarf: true });
  assert.deepEqual(dressFullWithScarf.map(item => item._id), ['dress-1', 'shoes-1', 'outer-1', 'scarf-1']);

  // Anchoring on a headscarf still includes top, bottom, and shoes (4 pieces total)
  const anchoredScarfWithShoes = pickFallbackOutfit([top, bottom, shoes, outerwear, scarf], scarf);
  assert.deepEqual(anchoredScarfWithShoes.map(item => item._id), ['scarf-1', 'top-1', 'bottom-1', 'shoes-1']);
});

test('generateOutfit respects includeHeadscarf preference and allows headscarf anchor', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'mock-key';
  try {
    let includeHeadscarf = false;
    const prompts = [];
    const wardrobe = [
      makePiece('top-1', 'top'),
      makePiece('bottom-1', 'bottom'),
      makePiece('shoes-1', 'shoes'),
      makePiece('scarf-1', 'headscarf', { tags: ['şal'] }),
    ];

    let modelReply = { selectedIds: ['p1', 'p2', 'p3'], explanation: 'Şık bir seçim.' };

    const load = fixture({
      '@/models/Cloth': {
        Cloth: {
          find: () => ({
            select() { return this; },
            sort() { return this; },
            lean: async () => wardrobe,
          }),
        },
      },
      '@/models/User': {
        User: {
          findOne: () => ({
            select: () => ({
              lean: async () => ({ includeHeadscarf }),
            }),
          }),
          updateOne: async () => ({ matchedCount: 1 }),
        },
      },
      '@/models/GeminiUsage': { GeminiUsage: { updateOne: async () => ({ matchedCount: 1 }) } },
      '@google/genai': {
        Type: { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY' },
        GoogleGenAI: class {
          models = {
            generateContent: async ({ contents }) => {
              prompts.push(contents[0].text);
              return { text: JSON.stringify(modelReply) };
            },
          };
        },
      },
    });

    const { generateOutfit } = load('@/lib/outfit');

    // 1) includeHeadscarf=false: headscarf excluded from Gemini prompt candidates
    await generateOutfit(email, 'Günlük', undefined, { usage: 'automatic', checkRpm: async () => ({ ok: true }) });
    assert.doesNotMatch(prompts[0], /scarf-1/);
    assert.doesNotMatch(prompts[0], /top-1|bottom-1|shoes-1/);

    // 2) includeHeadscarf=false with headscarf anchorClothId: headscarf allowed as anchor, sorted consistently
    modelReply = { selectedIds: ['p4', 'p1', 'p2'], explanation: 'Şal odaklı kombin.' };
    const anchored = await generateOutfit(email, 'Günlük', undefined, {
      usage: 'automatic',
      anchorClothId: 'scarf-1',
      checkRpm: async () => ({ ok: true }),
    });
    assert.match(prompts[1], /Sabit parça ID p4/);
    assert.doesNotMatch(prompts[1], /scarf-1/);
    assert.deepEqual(anchored.outfit.map(i => i._id), ['top-1', 'scarf-1', 'bottom-1']);

    // 3) includeHeadscarf=true: prompt includes headscarf guidance and output accepts 1 headscarf, sorted
    includeHeadscarf = true;
    modelReply = { selectedIds: ['p1', 'p2', 'p3', 'p4'], explanation: 'Uyumlu şal eklendi.' };
    const withScarf = await generateOutfit(email, 'Günlük', undefined, {
      usage: 'automatic',
      checkRpm: async () => ({ ok: true }),
    });
    assert.match(prompts[2], /headscarf/);
    assert.match(prompts[2], /accessory/);
    assert.deepEqual(withScarf.outfit.map(i => i._id), ['top-1', 'scarf-1', 'bottom-1', 'shoes-1']);
  } finally {
    process.env.GEMINI_API_KEY = prevKey;
  }
});

test('shopping evaluateShopping treats headscarf independently from accessory', () => {
  const { evaluateShopping } = fixture({
    '@/models/Cloth': { Cloth: {} },
    '@/models/User': { User: {} },
  })('@/lib/shopping');

  const candidateScarf = { category: 'headscarf', colors: ['siyah'], season: ['yaz'], moods: ['günlük'], tags: ['şal'] };
  const wardrobe = [
    makePiece('acc-1', 'accessory', { colors: ['siyah'], tags: ['çanta'] }),
    makePiece('dress-1', 'top', { colors: ['beyaz'], tags: ['elbise'] }),
  ];

  const evaluation = evaluateShopping(candidateScarf, wardrobe);
  assert.equal(evaluation.similar.length, 0);
  assert.deepEqual(evaluation.matched.map(item => item._id), ['acc-1', 'dress-1']);
});

test('GET and PATCH /api/user read and validate includeHeadscarf preference', async () => {
  const savedPref = { includeHeadscarf: false };
  const load = fixture({
    'next-auth': { getServerSession: async () => ({ user: { email } }) },
    '@/lib/auth': {},
    '@/lib/mongodb': { connectDB: async () => {} },
    '@/models/Favorite': { Favorite: { countDocuments: async () => 2 } },
    '@/models/Wear': { Wear: { countDocuments: async () => 3, distinct: async () => ['a'] } },
    '@/models/Cloth': { Cloth: {} },
    '@/models/User': {
      User: {
        findOne: () => ({
          select: () => ({
            lean: async () => ({ ...savedPref }),
          }),
        }),
        findOneAndUpdate: (_filter, update) => ({
          select: () => ({
            lean: async () => {
              return Object.assign(savedPref, update.$set);
            },
          }),
        }),
      },
    },
  });

  const { GET, PATCH } = load('@/app/api/user/route');
  const patch = body => PATCH(new Request('https://example.invalid', { method: 'PATCH', body: JSON.stringify(body) }));

  const initial = await (await GET()).json();
  assert.equal(initial.includeHeadscarf, false);
  assert.equal(initial.coveragePreference, 'standard');
  for (const coveragePreference of [true, null, 'long', ['modest']]) {
    assert.equal((await patch({ coveragePreference })).status, 400);
  }
  assert.deepEqual(await (await patch({ coveragePreference: 'modest' })).json(),
    { includeHeadscarf: false, coveragePreference: 'modest' });

  for (const invalid of [{}, { includeHeadscarf: 'true' }, { includeHeadscarf: true, extra: 1 }, ['a']]) {
    assert.equal((await patch(invalid)).status, 400);
  }

  const okRes = await patch({ includeHeadscarf: true });
  assert.equal(okRes.status, 200);
  assert.deepEqual(await okRes.json(), { includeHeadscarf: true, coveragePreference: 'modest' });
  assert.equal((await (await GET()).json()).coveragePreference, 'modest');
  assert.equal((await patch({ coveragePreference: 'standard' })).status, 200);

  const after = await (await GET()).json();
  assert.equal(after.includeHeadscarf, true);
  assert.equal(after.coveragePreference, 'standard');
});

test('generateOutfit enforces top/bottom base pieces, allows missing bottom or one-piece, excludes other headscarves on headscarf anchor, and sorts pieces', async t => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'mock-key';
  const warns = [];
  t.mock.method(console, 'warn', (...args) => { warns.push(args); });

  try {
    let wardrobe = [];
    let modelReply = { selectedIds: [], explanation: 'Açıklama.' };
    const prompts = [];

    const load = fixture({
      '@/models/Cloth': {
        Cloth: {
          find: () => ({
            select() { return this; },
            sort() { return this; },
            lean: async () => wardrobe,
          }),
        },
      },
      '@/models/User': {
        User: {
          findOne: () => ({
            select: () => ({
              lean: async () => ({ includeHeadscarf: true }),
            }),
          }),
          updateOne: async () => ({ matchedCount: 1 }),
        },
      },
      '@/models/GeminiUsage': { GeminiUsage: { updateOne: async () => ({ matchedCount: 1 }) } },
      '@google/genai': {
        Type: { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY' },
        GoogleGenAI: class {
          models = {
            generateContent: async ({ contents }) => {
              prompts.push(contents[0].text);
              return { text: JSON.stringify(modelReply) };
            },
          };
        },
      },
    });

    const { generateOutfit } = load('@/lib/outfit');
    const { sortOutfitPieces } = load('@/lib/categories');

    // 1) Missing top/bottom when both exist in candidates -> falls back with missing_base warning
    wardrobe = [
      makePiece('shoes-1', 'shoes'),
      makePiece('outer-1', 'outerwear'),
      makePiece('bottom-1', 'bottom'),
      makePiece('top-1', 'top'),
      makePiece('acc-1', 'accessory'),
      makePiece('scarf-1', 'headscarf'),
    ];
    modelReply = { selectedIds: ['p2', 'p1'], explanation: 'Eksik seçim.' };
    const fallbackResult = await generateOutfit(email, 'Günlük', undefined, {
      usage: 'automatic',
      checkRpm: async () => ({ ok: true }),
    });
    assert.deepEqual(warns.at(-1), ['outfit fallback:', 'missing_base']);
    assert.deepEqual(fallbackResult.outfit.map(i => i._id), ['top-1', 'scarf-1', 'bottom-1', 'shoes-1']);

    // 2) Missing bottom in wardrobe: [top, shoes] is accepted without fallback
    wardrobe = [
      makePiece('top-1', 'top'),
      makePiece('shoes-1', 'shoes'),
    ];
    modelReply = { selectedIds: ['p2', 'p1'], explanation: 'Alt olmadan üst ve ayakkabı.' };
    const noBottomResult = await generateOutfit(email, 'Günlük', undefined, {
      usage: 'automatic',
      checkRpm: async () => ({ ok: true }),
    });
    assert.equal(noBottomResult.explanation, 'Alt olmadan üst ve ayakkabı.');
    assert.deepEqual(noBottomResult.outfit.map(i => i._id), ['top-1', 'shoes-1']);

    // 3) One-piece (elbise) selected even when top & bottom exist -> accepted without fallback
    wardrobe = [
      makePiece('dress-1', 'top', { tags: ['elbise'] }),
      makePiece('top-1', 'top'),
      makePiece('bottom-1', 'bottom'),
      makePiece('shoes-1', 'shoes'),
    ];
    modelReply = { selectedIds: ['p4', 'p1'], explanation: 'Elbise kombini.' };
    const onePieceResult = await generateOutfit(email, 'Günlük', undefined, {
      usage: 'automatic',
      checkRpm: async () => ({ ok: true }),
    });
    assert.equal(onePieceResult.explanation, 'Elbise kombini.');
    assert.deepEqual(onePieceResult.outfit.map(i => i._id), ['dress-1', 'shoes-1']);

    // 4) Headscarf anchor excludes other headscarves from candidates and prompt
    wardrobe = [
      makePiece('scarf-1', 'headscarf', { tags: ['şal'] }),
      makePiece('scarf-2', 'headscarf', { tags: ['eşarp'] }),
      makePiece('top-1', 'top'),
      makePiece('bottom-1', 'bottom'),
      makePiece('shoes-1', 'shoes'),
    ];
    modelReply = { selectedIds: ['p1', 'p2', 'p3', 'p4'], explanation: 'Sabit şal kombini.' };
    const anchoredScarf = await generateOutfit(email, 'Günlük', undefined, {
      usage: 'automatic',
      anchorClothId: 'scarf-1',
      checkRpm: async () => ({ ok: true }),
    });
    assert.doesNotMatch(prompts.at(-1), /scarf-2/);
    assert.match(prompts.at(-1), /başka bir headscarf ekleme/);
    assert.deepEqual(anchoredScarf.outfit.map(i => i._id), ['top-1', 'scarf-1', 'bottom-1', 'shoes-1']);

    // 5) Shared sort priority matches [dress, top, headscarf, outerwear, bottom, shoes, accessory]
    const sorted = sortOutfitPieces([
      makePiece('acc', 'accessory'),
      makePiece('shoes', 'shoes'),
      makePiece('bottom', 'bottom'),
      makePiece('outer', 'outerwear'),
      makePiece('scarf', 'headscarf'),
      makePiece('top', 'top'),
      makePiece('dress', 'top', { tags: ['elbise'] }),
    ]);
    assert.deepEqual(sorted.map(i => i._id), ['dress', 'top', 'scarf', 'outer', 'bottom', 'shoes', 'acc']);
  } finally {
    process.env.GEMINI_API_KEY = prevKey;
  }
});

test('generateOutfit uses short prompt IDs, filters previous, normalizes selectedIds, rejects same-category pairs, and logs invalid_response reasons', async t => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'mock-key';
  const warns = [];
  t.mock.method(console, 'warn', (...args) => { warns.push(args); });

  try {
    let wardrobe = [
      makePiece('65f000000000000000000001', 'outerwear'),
      makePiece('65f000000000000000000002', 'outerwear'),
      makePiece('65f000000000000000000003', 'top'),
      makePiece('65f000000000000000000004', 'bottom'),
    ];
    let modelReply = { selectedIds: ['p1', 'p2'], explanation: 'İki dış giyim.' };
    const prompts = [];

    const load = fixture({
      '@/models/Cloth': {
        Cloth: {
          find: () => ({
            select() { return this; },
            sort() { return this; },
            lean: async () => wardrobe,
          }),
        },
      },
      '@/models/User': {
        User: {
          findOne: () => ({
            select: () => ({
              lean: async () => ({ includeHeadscarf: false }),
            }),
          }),
          updateOne: async () => ({ matchedCount: 1 }),
        },
      },
      '@/models/GeminiUsage': { GeminiUsage: { updateOne: async () => ({ matchedCount: 1 }) } },
      '@google/genai': {
        Type: { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY' },
        GoogleGenAI: class {
          models = {
            generateContent: async ({ contents }) => {
              prompts.push(contents[0].text);
              return { text: JSON.stringify(modelReply) };
            },
          };
        },
      },
    });

    const { compatible, generateOutfit } = load('@/lib/outfit');

    // compatible() rejects duplicate non-accessory categories and allows multiple accessories
    assert.equal(compatible([wardrobe[0], wardrobe[1]]), false);
    assert.equal(compatible([makePiece('a1', 'accessory'), makePiece('a2', 'accessory')]), true);

    // 1) Gemini returns two outerwear pieces -> caught as incompatible
    await generateOutfit(email, 'Günlük', undefined, {
      usage: 'automatic',
      checkRpm: async () => ({ ok: true }),
    });
    assert.deepEqual(warns.at(-1), ['outfit fallback:', 'incompatible']);

    // 2) Prompt contains no raw MongoDB _id in Dolap, anchor, or previous; deleted/non-candidate previous IDs are filtered out
    modelReply = { selectedIds: [' p1 ', 'p2', 'p3', 'p3'], explanation: 'Tekrarlı ve boşluklu ID.' };
    const normalized = await generateOutfit(email, 'Günlük', undefined, {
      usage: 'automatic',
      anchorClothId: '65f000000000000000000001',
      previous: ['deleted-999', '65f000000000000000000002', '65f000000000000000000003'],
      checkRpm: async () => ({ ok: true }),
    });
    const promptText = prompts.at(-1);
    assert.doesNotMatch(promptText, /65f00000000000000000000|deleted-999/);
    assert.match(promptText, /Sabit parça ID p1/);
    assert.match(promptText, /en az 2 parça kuralı önceliklidir/);
    assert.match(promptText, /\["p2"\]/);
    // Normalized deduplicated selection succeeds
    assert.equal(normalized.explanation, 'Tekrarlı ve boşluklu ID.');
    assert.deepEqual(
      normalized.outfit.map(i => i._id),
      ['65f000000000000000000003', '65f000000000000000000001', '65f000000000000000000004'],
    );

    // 3) Unknown ID and empty explanation log structured invalid_response without PII or raw IDs
    modelReply = { selectedIds: ['p1', 'p99'], explanation: 'Bilinmeyen ID.' };
    await generateOutfit(email, 'Günlük', undefined, {
      usage: 'automatic',
      checkRpm: async () => ({ ok: true }),
    });
    assert.equal(warns.at(-1)[0], 'outfit fallback: invalid_response');
    assert.deepEqual(warns.at(-1)[1], {
      reason: 'unknown_id',
      candidateCount: 4,
      returnedCount: 2,
      hasAnchor: false,
      usage: 'automatic',
    });
    assert.doesNotMatch(JSON.stringify(warns.at(-1)), new RegExp(`${email}|65f00000000000000000000`));

    modelReply = { selectedIds: ['p3', 'p4'], explanation: '   ' };
    await generateOutfit(email, 'Günlük', undefined, {
      usage: 'automatic',
      checkRpm: async () => ({ ok: true }),
    });
    assert.equal(warns.at(-1)[0], 'outfit fallback: invalid_response');
    assert.deepEqual(warns.at(-1)[1], {
      reason: 'empty_explanation',
      candidateCount: 4,
      returnedCount: 2,
      hasAnchor: false,
      usage: 'automatic',
    });
  } finally {
    process.env.GEMINI_API_KEY = prevKey;
  }
});

test('legacy cuts, explicit overrides and Turkish tags', () => {
  const load = fixture();
  const { resolveWearMode, pieceLabel } = load('@/lib/wearMode');
  const shirt = makePiece('1', 'top', { tags: ['elbise'], description: 'Kavisli etek uçlu uzun gömlek' });
  assert.equal(pieceLabel(shirt), 'Tunik');
  assert.equal(resolveWearMode({ ...shirt, wearMode: 'one_piece' }), 'one_piece');
  assert.equal(pieceLabel({ ...shirt, description: 'kısa kot elbise' }), 'Tunik / Elbise');
  const clean = load('@/lib/photo').cleanAnalysis({ ...shirt, tags: ['tunika', 'tunik'], wearMode: 'top' });
  assert.deepEqual(clean.tags, ['tunik']);
  assert.equal(clean.wearMode, 'top');
});

test('wearMode, optional shoes, Istanbul seasons and refunds for unusable selections', async t => {
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'mock';
  t.after(() => {
    if (key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = key;
  });
  const top = makePiece('1', 'top', { tags: ['elbise'] });
  const items = [top, makePiece('2', 'headscarf'), makePiece('3', 'bottom')];
  const prefs = { includeHeadscarf: true };
  let prompt, refunds = 0;
  const answer = { selectedIds: ['p1', 'p2'], explanation: 'İpek eşarp görünümü tamamlıyor.' };
  const load = fixture({
    '@/models/User': { User: {
      findOne: () => ({ select: () => ({ lean: async () => prefs }) }),
      updateOne: async (_, update) => {
        if (update.$inc) refunds++;
        return { matchedCount: 1 };
      },
    } },
    '@/models/Cloth': { Cloth: { find: () => ({
      select() { return this; }, sort() { return this; }, lean: async () => items,
    }) } },
    '@/lib/gemini': { generateJson: async (_, parts) => { prompt = parts[0].text; return answer; } },
  });
  const { generateOutfit } = load('@/lib/outfit');
  const run = (month = 11) => generateOutfit(email, 'Davet', { temp: 16, condition: 'açık' }, {
    now: () => Date.UTC(2026, month, 5), checkRpm: async () => ({ ok: true }),
  });
  for (const coveragePreference of ['standard', 'modest']) {
    prefs.coveragePreference = coveragePreference;
    for (const wearMode of ['top', 'one_piece', 'layerable']) {
      top.wearMode = wearMode;
      const required = wearMode === 'top' || (wearMode === 'layerable' && coveragePreference === 'modest');
      const result = await run();
      assert.equal(result.outfit.some(item => item.category === 'bottom'), required);
      if (!required) assert.equal(result.explanation, answer.explanation);
      assert.doesNotMatch(prompt, /shoes|ayakkabı/i);
      assert.match(prompt, /Aralık 2026.*kış/);
    }
  }
  assert.equal(refunds, 3);
  items.push(makePiece('long', 'top', { topLength: 'long' }));
  for (const details of [{ tags: ['tulum'] }, { tags: ['abiye elbise'] }, { wearMode: 'one_piece' }]) {
    items[0] = makePiece('single', 'top', details);
    const result = await run();
    assert.equal(result.outfit[0]._id, 'single');
    assert.equal(result.explanation, answer.explanation);
  }
  assert.equal(refunds, 3);
  items[0] = top;
  items.pop();
  items.pop();
  assert.match((await run()).explanation, /uygun bir alt/);
  items.push(makePiece('4', 'shoes'));
  top.wearMode = 'one_piece';
  await run(6);
  assert.match(prompt, /Temmuz 2026.*yaz/);
  assert.match(prompt, /Tek parça dahil.*shoes/);
  items.push(makePiece('5', 'bottom'));
  answer.selectedIds = ['p1', 'p4'];
  assert.equal((await run()).outfit.some(item => item.category === 'bottom'), false);
  answer.selectedIds = ['unknown'];
  await run();
  answer.selectedIds = ['p1', 'p2'];
  answer.explanation = 'Sistem kuralları gereği';
  assert.doesNotMatch((await run()).explanation, /Sistem/);
  assert.equal(refunds, 6);
});

test('Turkish casing, tunic cuts and long shirt dresses', () => {
  const { resolveWearMode, pieceLabel } = fixture()('@/lib/wearMode');
  const piece = description => ({ category: 'top', description });
  for (const length of ['KISA', 'MİNİ', 'MINI']) {
    assert.equal(resolveWearMode(piece(length + ' ELBİSE')), 'layerable');
  }
  for (const cut of ['kavisli yaka', 'küçük yırtmaç']) {
    assert.equal(pieceLabel({ ...piece(cut + ' bluz'), wearMode: 'top' }), 'Üst');
  }
  assert.equal(pieceLabel(piece('YAN YIRTMAÇLI UZUN GÖMLEK')), 'Tunik');
  const { isLongTop } = fixture()('@/lib/wearMode');
  assert.equal(isLongTop({ ...piece(''), tags: ['elbise', 'uzun'] }), true);
  assert.equal(isLongTop({ ...piece('uzun kollu bluz') }), false);
  assert.equal(isLongTop({ ...piece('tunik'), category: 'üst' }), true);
  const dress = piece('YAN YIRTMAÇLI UZUN GÖMLEK ELBİSE');
  assert.equal(resolveWearMode(dress), 'one_piece');
  assert.equal(resolveWearMode({ ...dress, wearMode: 'layerable' }), 'layerable');
  assert.equal(resolveWearMode({ ...dress, tags: ['tunik'] }), 'top');
});

test('topLength validation, clearing and category changes in photo and PATCH', async () => {
  const id = '123456789012345678901234';
  const writes = [];
  const load = fixture({
    'next-auth': { getServerSession: async () => ({ user: { email } }) },
    '@/lib/auth': {}, '@/lib/mongodb': { connectDB: async () => {} },
    '@/models/Cloth': { Cloth: { findOneAndUpdate: (filter, update) => {
      writes.push({ filter, update });
      return { select: async () => ({ _id: id, ...update.$set }) };
    } } },
  });
  const { cleanAnalysis } = load('@/lib/photo');
  const { PATCH } = load('@/app/api/clothes/route');
  const patch = body => PATCH(new Request('https://example.invalid', {
    method: 'PATCH', body: JSON.stringify({ id, ...body }),
  }));
  const top = makePiece(id, 'top');
  assert.equal(cleanAnalysis(top).topLength, undefined);
  for (const topLength of ['short', 'regular', 'long']) {
    assert.equal(cleanAnalysis({ ...top, topLength }).topLength, topLength);
    assert.equal((await patch({ topLength })).status, 200);
    assert.equal(writes.at(-1).update.$set.topLength, topLength);
    assert.deepEqual(writes.at(-1).filter, { _id: id, userEmail: email, category: 'top' });
  }
  for (const invalid of [{ topLength: 'tall' }, { topLength: 1 }, { category: 'bottom', topLength: 'long' }]) {
    assert.equal(cleanAnalysis({ ...top, ...invalid }), null);
    assert.equal((await patch(invalid)).status, 400);
  }
  assert.equal(writes.length, 3);
  const tagsResponse = await patch({ tags: ['tunika', 'tunik'] });
  assert.deepEqual((await tagsResponse.json()).data.tags, ['tunik']);
  assert.deepEqual(writes.at(-1).update, { $set: { tags: ['tunik'] } });
  assert.equal((await patch({ topLength: null })).status, 200);
  assert.deepEqual(writes.at(-1).update, { $unset: { topLength: 1 } });
  assert.equal(writes.at(-1).filter.category, 'top');
  for (const body of [{ category: 'top', wearMode: null, topLength: null }, { category: 'bottom' }]) {
    assert.equal((await patch(body)).status, 200);
    assert.deepEqual(writes.at(-1).update.$unset, { wearMode: 1, topLength: 1 });
  }
});

test('modest prioritizes length on special days, preserves anchored tops and only adds suitable layers in fallback', async t => {
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'mock';
  t.after(() => {
    if (key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = key;
  });
  const items = [
    makePiece('short', 'top', { topLength: 'short' }),
    makePiece('pants', 'bottom'),
    makePiece('coat', 'outerwear', { season: ['KIŞ'] }),
    makePiece('long', 'top', { topLength: 'long' }),
  ];
  let prompt;
  const prefs = { coveragePreference: 'modest' };
  let explanation = 'Gömleği pantolonla tamamlayabilirsin.';
  const load = fixture({
    '@/models/User': { User: { findOne: () => ({ select: () => ({ lean: async () => prefs }) }) } },
    '@/models/Cloth': { Cloth: { find: () => ({
      select() { return this; }, sort() { return this; }, lean: async () => items,
    }) } },
    '@/lib/gemini': { generateJson: async (_, parts) => {
      prompt = parts[0].text;
      return { selectedIds: ['p1', 'p2'], explanation };
    } },
  });
  const run = anchorClothId => load('@/lib/outfit').generateOutfit(email, 'Doğum Günü', { temp: 12 }, {
    now: () => Date.UTC(2026, 11, 15),
    usage: 'automatic', anchorClothId, checkRpm: async () => ({ ok: true }),
  });
  assert.equal((await run()).outfit[0]._id, 'long');
  assert.match(prompt, /Türkçe karakterleri.*ç, ğ, ı, İ, ö, ş, ü.*ASCII/);
  assert.match(prompt, /"topLength":"long"/);
  assert.match(prompt, /özel günlerde de önceliklidir/);
  for (const length of ['short', 'regular']) {
    items[0].topLength = length;
    const anchored = await run('short');
    assert.deepEqual(anchored.outfit.map(item => item._id), ['short', 'pants']);
    assert.ok(anchored.explanation.startsWith(explanation));
    assert.match(anchored.explanation, /uyumlu uzun bir katman/);
  }
  items.pop();
  for (const length of ['short', 'regular', undefined]) {
    items[0].topLength = length;
    assert.deepEqual((await run()).outfit.map(item => item._id), ['short', 'pants']);
  }
  delete process.env.GEMINI_API_KEY;
  assert.deepEqual((await run()).outfit.map(item => item._id), ['short', 'coat', 'pants']);
  for (const details of [
    { season: ['ilkbahar', 'sonbahar'], tags: ['kolsuz', 'blazer', 'yelek'] },
    { season: ['sonbahar'] },
    { season: ['kış'], description: 'Kolsuz blazer' },
    { season: [], tags: ['yelek'] },
  ]) {
    items[2] = makePiece('vest', 'outerwear', details);
    const fallback = await run();
    assert.deepEqual(fallback.outfit.map(item => item._id), ['short', 'pants']);
    process.env.GEMINI_API_KEY = 'mock';
    const generated = await run();
    assert.match(prompt, /Mevsim: kış.*12°C/);
    assert.deepEqual(generated.outfit.map(item => item._id), ['short', 'pants']);
    assert.ok(generated.explanation.startsWith(explanation));
    assert.match(generated.explanation, /dış giyim parçası bulamadım/);
    delete process.env.GEMINI_API_KEY;
  }
  process.env.GEMINI_API_KEY = 'mock';
  items.pop();
  assert.match((await run()).explanation, /dış giyim parçası bulamadım/);
  prefs.coveragePreference = 'standard';
  assert.doesNotMatch((await run()).explanation, /dış giyim/);
  items[0].topLength = 'short';
  for (explanation of ['Tunik olmadığı için pantolonla giy.', 'Uzun gömlek yerine bu üstü seçtim.', 'Bu bir tunik değil.']) {
    assert.equal((await run()).explanation, explanation);
  }
  explanation = 'Uzun gömleği pantolonla tamamlayabilirsin.';
  assert.doesNotMatch((await run()).explanation, /Uzun gömleği/);
});
