import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const src = readFileSync(new URL('../app/components/imageCrop.ts', import.meta.url), 'utf8');
const js = ts.transpile(src, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { sourcePoint, initialRect, adjustRect, cropFile, selectedFile, ratios } =
  await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const size = { width: 3024, height: 4032 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);

test('pointer coordinates use actual rendered bounds, including offsets and fractional scaling', () => {
  const bounds = { left: 24.25, top: 100.75, width: 270.5, height: 360.625 };
  assert.deepEqual(sourcePoint({ x: 24.25, y: 100.75 }, bounds, size), { x: 0, y: 0 });
  assert.deepEqual(sourcePoint({ x: 159.5, y: 281.0625 }, bounds, size), { x: 1512, y: 2016 });
  assert.deepEqual(sourcePoint({ x: 294.75, y: 461.375 }, bounds, size), { x: 3024, y: 4032 });
});

test('move clamps every edge and preserves crop dimensions', () => {
  const rect = { x: 50, y: 50, width: 300, height: 400 };
  assert.deepEqual(adjustRect(rect, size, '3:4', 'move', { x: -5000, y: 9000 }), { ...rect, x: 0, y: 3632 });
  assert.deepEqual(adjustRect(rect, size, '3:4', 'move', { x: 9000, y: -5000 }), { ...rect, x: 2724, y: 0 });
});

for (const [ratio, r] of Object.entries(ratios)) {
  test(`${ratio} clamps all corners, preserves opposite anchor and enforces 120px minimum`, () => {
    for (const dimensions of [size, { width: 1920, height: 1080 }, { width: 120, height: 160 }]) {
      const base = initialRect(dimensions, ratio);
      near(base.x * 2 + base.width, dimensions.width);
      near(base.y * 2 + base.height, dimensions.height);
      for (const handle of ['nw', 'ne', 'sw', 'se']) {
        const west = handle.endsWith('w'), north = handle.startsWith('n');
        for (const x of [-10000, -87.25, 0, 41, 10000]) {
          for (const y of [-10000, -300, 0, 12.5, 10000]) {
            const box = adjustRect(base, dimensions, ratio, handle, { x, y });
            assert.ok(box.width >= 120 && box.height >= 120);
            assert.ok(box.x >= -1e-7 && box.y >= -1e-7);
            assert.ok(box.x + box.width <= dimensions.width + 1e-7);
            assert.ok(box.y + box.height <= dimensions.height + 1e-7);
            near(box.x + (west ? box.width : 0), base.x + (west ? base.width : 0));
            near(box.y + (north ? box.height : 0), base.y + (north ? base.height : 0));
            if (r) near(box.width / box.height, r);
          }
        }
        const min = adjustRect(base, dimensions, ratio, handle, { x: west ? 9999 : -9999, y: north ? 9999 : -9999 });
        near(min.width, 120);
        near(min.height, r ? 120 / r : 120);
      }
    }
  });
}

test('free resize changes one axis only and tiny sources cannot produce an invalid selection', () => {
  const free = initialRect(size, 'Serbest');
  const resized = adjustRect(free, size, 'Serbest', 'se', { x: -100, y: 0 });
  assert.equal(resized.height, size.height);
  assert.equal(resized.width, size.width - 100);
  assert.equal(initialRect({ width: 119, height: 600 }, 'Serbest'), null);
  assert.equal(initialRect({ width: 600, height: 120 }, '3:4'), null);
  assert.ok(initialRect({ width: 600, height: 120 }, 'Serbest'));
});

test('JPEG export uses exact source pixels and restores the original file without re-encoding', async t => {
  let draw;
  const image = { naturalWidth: 3024, naturalHeight: 4032 };
  const canvas = {
    getContext: () => ({ fillRect() {}, drawImage(...args) { draw = args; } }),
    toBlob(callback, type) { callback(new Blob(['jpeg'], { type })); },
  };
  globalThis.document = { createElement: () => canvas };
  t.after(() => { delete globalThis.document; });
  const original = new File(['original'], 'ürün.png');
  const rect = { x: 125.5, y: 412.25, width: 900, height: 1200 };
  const file = await cropFile(image, rect, original.name);
  assert.deepEqual(draw, [image, 125.5, 412.25, 900, 1200, 0, 0, 900, 1200]);
  assert.equal(file.type, 'image/jpeg');
  assert.equal(canvas.width, 0);
  assert.equal(selectedFile({ original, crop: { file, rect, ratio: '3:4' } }), file);
  assert.equal(selectedFile({ original }), original);
});
