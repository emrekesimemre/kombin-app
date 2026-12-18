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
    const base = '../' + target.slice(2);
    const src = readFileSync(new URL(base + '.ts', import.meta.url), 'utf8');
    const js = ts.transpile(src, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true });
    const exports = {};
    modules.set(target, exports);
    const resolve = path => {
      if (!path.startsWith('.')) return load(path);
      const joined = posix.normalize(posix.join(posix.dirname(target), path));
      if (joined.startsWith('@/')) return load(joined);
      const filePath = new URL('../' + joined.replace(/^(\.\.\/)+/, '') + '.ts', import.meta.url);
      const depSrc = readFileSync(filePath, 'utf8');
      const depJs = ts.transpile(depSrc, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true });
      const depExports = {};
      modules.set(joined, depExports);
      new Function('require', 'exports', depJs)(p => load(p), depExports);
      return depExports;
    };
    new Function('require', 'exports', js)(resolve, exports);
    return exports;
  }
  return load(name);
}

const {
  classifyUploadFailure,
  createQueueItems,
  getQueueSummary,
  removeQueueEntry,
  runUploadBatch,
  sanitizeUploadError,
  setDraftCrop,
} = loadModule('@/lib/uploadQueue');

function makeFile(name) {
  return new File([name], name, { type: 'image/jpeg' });
}

function makeCloth(id, category = 'top') {
  return { _id: id, imageUrl: `https://res.cloudinary.com/demo/image/authenticated/w_400/${id}`, category, tags: ['pamuk'] };
}

test('3-photo upload with 2 successes + 1 failure preserves failed draft and retryFailed only retries failed item', async () => {
  let seq = 0;
  let items = createQueueItems(
    [makeFile('a.jpg'), makeFile('b.jpg'), makeFile('c.jpg')],
    () => `id-${++seq}`,
  );
  const statusesSeen = [];
  const addedItems = [];
  const uploadedNames = [];
  const waitCalls = [];

  await runUploadBatch({
    initialItems: items,
    targetIds: items.map(i => i.id),
    signal: new AbortController().signal,
    wait: async ms => { waitCalls.push(ms); },
    onUpdate: updater => {
      items = updater(items);
      statusesSeen.push(items.map(i => i.status));
    },
    onAdded: item => addedItems.push(item._id),
    uploadOne: async file => {
      uploadedNames.push(file.name);
      if (file.name === 'b.jpg') {
        return { ok: false, errorMessage: 'Fotoğraf analiz edilemedi.', retryable: true };
      }
      return { ok: true, item: makeCloth(`cloth-${file.name}`) };
    },
  });

  assert.deepEqual(uploadedNames, ['a.jpg', 'b.jpg', 'c.jpg']);
  assert.equal(waitCalls.length, 2);
  assert.ok(waitCalls.every(ms => ms >= 500 && ms <= 800));
  assert.deepEqual(addedItems, ['cloth-a.jpg', 'cloth-c.jpg']);
  assert.ok(statusesSeen.some(row => row[0] === 'uploading' && row[1] === 'idle' && row[2] === 'idle'));
  assert.deepEqual(items.map(i => i.status), ['success', 'error', 'success']);
  assert.equal(items[1].retryable, true);
  assert.equal(items[1].draft.original.name, 'b.jpg');
  assert.equal(items[1].errorMessage, 'Fotoğraf analiz edilemedi.');

  const summary = getQueueSummary(items);
  assert.deepEqual(summary, {
    total: 3,
    idleCount: 0,
    uploadingCount: 0,
    successCount: 2,
    errorCount: 1,
    retryableErrorCount: 1,
  });

  // Crop the failed item while keeping original intact, then retryFailed.
  const croppedFile = makeFile('b-kirpilmis.jpg');
  items = setDraftCrop(items, items[1].id, { file: croppedFile, rect: { x: 0, y: 0, width: 200, height: 200 }, ratio: '3:4' });
  assert.equal(items[1].draft.original.name, 'b.jpg');
  assert.equal(items[1].draft.crop.file.name, 'b-kirpilmis.jpg');

  // Even if caller passes all IDs (including success IDs), successful items must never be re-sent.
  const retryCalls = [];
  const retryWaitCalls = [];
  await runUploadBatch({
    initialItems: items,
    targetIds: items.map(i => i.id),
    signal: new AbortController().signal,
    wait: async ms => { retryWaitCalls.push(ms); },
    onUpdate: updater => { items = updater(items); },
    onAdded: item => addedItems.push(item._id),
    uploadOne: async file => {
      retryCalls.push(file.name);
      return { ok: true, item: makeCloth('cloth-b-retried') };
    },
  });

  assert.deepEqual(retryCalls, ['b-kirpilmis.jpg']);
  assert.deepEqual(retryWaitCalls, []);
  assert.deepEqual(addedItems, ['cloth-a.jpg', 'cloth-c.jpg', 'cloth-b-retried']);
  assert.deepEqual(items.map(i => i.status), ['success', 'success', 'success']);
  assert.equal(getQueueSummary(items).errorCount, 0);
});

test('daily limit failure marks retryable=false, halts remaining idle items, and distinguishes transient errors', async () => {
  const limitFailure = classifyUploadFailure(429, {
    code: 'DAILY_LIMIT',
    error: 'Günlük 25 fotoğraf analizi hakkını kullandın.',
  });
  assert.equal(limitFailure.limit, true);
  assert.equal(limitFailure.retryable, false);

  const transientFailure = classifyUploadFailure(502, { error: 'Fotoğraf analiz edilemedi.' });
  assert.equal(transientFailure.limit, false);
  assert.equal(transientFailure.retryable, true);

  const busy503 = classifyUploadFailure(503, {
    error: 'Yapay zekâ şu an yoğun. Kıyafet kaydedilmedi, birkaç saniye sonra tekrar dene.',
  });
  assert.equal(busy503.limit, false);
  assert.equal(busy503.retryable, true);
  assert.match(busy503.errorMessage, /yoğun/);

  assert.equal(
    sanitizeUploadError('<html><body>502 Bad Gateway</body></html>', 'Sunucu yanıt vermedi.'),
    'Sunucu yanıt vermedi.',
  );

  let seq = 0;
  let items = createQueueItems(
    [makeFile('1.jpg'), makeFile('2.jpg'), makeFile('3.jpg')],
    () => `q-${++seq}`,
  );
  const calls = [];
  const limitWaitCalls = [];

  await runUploadBatch({
    initialItems: items,
    targetIds: items.map(i => i.id),
    signal: new AbortController().signal,
    wait: async ms => { limitWaitCalls.push(ms); },
    onUpdate: updater => { items = updater(items); },
    onAdded: () => {},
    uploadOne: async file => {
      calls.push(file.name);
      if (file.name === '1.jpg') return { ok: true, item: makeCloth('c1') };
      return { ok: false, ...limitFailure };
    },
  });

  assert.deepEqual(calls, ['1.jpg', '2.jpg']);
  assert.equal(limitWaitCalls.length, 1);
  assert.deepEqual(items.map(i => i.status), ['success', 'error', 'error']);
  assert.equal(items[1].retryable, false);
  assert.equal(items[2].retryable, false);
  assert.equal(items[2].errorMessage, 'Günlük limit nedeniyle gönderilmedi.');
  assert.equal(getQueueSummary(items).retryableErrorCount, 0);

  // Attempting retryFailed on non-retryable quota errors performs zero uploads.
  const retryCalls = [];
  await runUploadBatch({
    initialItems: items,
    targetIds: items.filter(i => i.status === 'error' && i.retryable).map(i => i.id),
    signal: new AbortController().signal,
    onUpdate: updater => { items = updater(items); },
    onAdded: () => {},
    uploadOne: async file => {
      retryCalls.push(file.name);
      return { ok: true, item: makeCloth('unexpected') };
    },
  });
  assert.deepEqual(retryCalls, []);

  // Removing a failed item removes only that item.
  items = removeQueueEntry(items, 'q-2');
  assert.deepEqual(items.map(i => i.id), ['q-1', 'q-3']);
});

test('upstream 429 marks retryable=true, halts remaining idle items with short message, and allows retry', async () => {
  const upstream429 = classifyUploadFailure(429, {
    error: 'Analiz kotası şu an dolu, biraz sonra tekrar dene.',
  });
  assert.equal(upstream429.limit, true);
  assert.equal(upstream429.retryable, true);
  assert.equal(upstream429.errorMessage, 'Analiz kotası şu an dolu, biraz sonra tekrar dene.');

  const fallback429 = classifyUploadFailure(429, null);
  assert.equal(fallback429.limit, true);
  assert.equal(fallback429.retryable, true);
  assert.equal(fallback429.errorMessage, 'Analiz kotası şu an dolu, biraz sonra tekrar dene.');

  let seq = 0;
  let items = createQueueItems(
    [makeFile('1.jpg'), makeFile('2.jpg'), makeFile('3.jpg')],
    () => `u-${++seq}`,
  );
  const calls = [];

  const firstRun = await runUploadBatch({
    initialItems: items,
    targetIds: items.map(i => i.id),
    signal: new AbortController().signal,
    wait: async () => {},
    onUpdate: updater => { items = updater(items); },
    onAdded: () => {},
    uploadOne: async file => {
      calls.push(file.name);
      if (file.name === '1.jpg') return { ok: true, item: makeCloth('c1') };
      return { ok: false, ...upstream429 };
    },
  });

  assert.equal(firstRun.limitHit, true);
  assert.deepEqual(calls, ['1.jpg', '2.jpg']);
  assert.deepEqual(items.map(i => i.status), ['success', 'error', 'error']);
  assert.equal(items[1].retryable, true);
  assert.equal(items[1].errorMessage, 'Analiz kotası şu an dolu, biraz sonra tekrar dene.');
  assert.equal(items[2].retryable, true);
  assert.equal(items[2].errorMessage, 'Analiz kotası dolu olduğu için gönderilmedi.');
  assert.equal(getQueueSummary(items).retryableErrorCount, 2);

  // Retrying later re-sends both the 429-failed item and the halted remaining item.
  const retryCalls = [];
  await runUploadBatch({
    initialItems: items,
    targetIds: items.filter(i => i.status === 'error' && i.retryable).map(i => i.id),
    signal: new AbortController().signal,
    wait: async () => {},
    onUpdate: updater => { items = updater(items); },
    onAdded: () => {},
    uploadOne: async file => {
      retryCalls.push(file.name);
      return { ok: true, item: makeCloth(`retried-${file.name}`) };
    },
  });

  assert.deepEqual(retryCalls, ['2.jpg', '3.jpg']);
  assert.deepEqual(items.map(i => i.status), ['success', 'success', 'success']);
});
