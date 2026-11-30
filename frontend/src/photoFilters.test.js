import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { drawPhotoFinish, filterEffects, makeGrainPixels } from './photoFilters.js';

afterEach(() => { delete globalThis.document; });

test('film grain stays stable across preview and export, and varies between takes', () => {
  assert.deepEqual(makeGrainPixels(2), makeGrainPixels(2));
  assert.notDeepEqual(makeGrainPixels(1), makeGrainPixels(2));
  const pixels = makeGrainPixels(1);
  assert.ok(pixels.some(value => value === 255));
  assert.ok(pixels.some(value => value > 0 && value < 190));
});

test('grunge adds grain, vignette and scratches inside the photo region', () => {
  const operations = [];
  const context = {
    filter: 'sepia(1)', save() { operations.push('save'); }, restore() { operations.push('restore'); },
    beginPath() {}, rect(...args) { operations.push(args); }, clip() { operations.push('clip'); },
    fillRect(...args) { operations.push({ fill: args }); },
    createPattern: () => 'grain', createRadialGradient: () => ({ addColorStop() {} }),
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }), putImageData() {},
    moveTo() {}, lineTo() {}, stroke() { operations.push('scratch'); },
  };
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  drawPhotoFinish(context, 45, 100, 1280, 960, filterEffects.grunge);
  assert.deepEqual(operations.slice(0, 3), ['save', [45, 100, 1280, 960], 'clip']);
  assert.equal(operations.filter(operation => operation === 'scratch').length, 9);
  assert.equal(operations.at(-1), 'restore');
  assert.ok(operations.some(operation => operation?.fill?.[2] === 1280));
});
