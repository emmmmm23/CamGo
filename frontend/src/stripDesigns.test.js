import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createStripCanvas, stripDesigns, supportsLayout, stripLayouts, formatStampDate } from './stripDesigns.js';

afterEach(() => { delete globalThis.document; });

test('every design keeps each photo in place and filters photos without filtering the artwork', () => {
  const source = { width: 1370, height: 3060 };
  const artwork = Object.fromEntries(stripDesigns.filter(design => design.artwork || design.frame).map(design => [design.id, { naturalWidth: 600, naturalHeight: 600 }]));
  for (const design of stripDesigns) {
    const draws = [];
    const savedFilters = [];
    const context = {
      filter: 'none', scale() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
      closePath() {}, fill() {}, stroke() {}, bezierCurveTo() {}, fillText() {}, rect() {},
      save() { savedFilters.push(this.filter); },
      restore() { this.filter = savedFilters.pop(); },
      drawImage(...args) { draws.push({ args, filter: this.filter }); },
    };
    globalThis.document = { createElement: () => ({ getContext: () => context }) };
    const output = createStripCanvas({ canvas: source, width: 1280, height: 960, border: 45, count: 3, artwork }, design.id, 1370, 'grayscale(1)');
    assert.equal(output.width, source.width);
    assert.ok(output.height > 0);
    const photos = draws.filter(draw => draw.args[0] === source);
    assert.equal(photos.length, 3);
    assert.deepEqual(photos.map(draw => draw.args.slice(1, 5)), [
      [45, 45, 1280, 960], [45, 1050, 1280, 960], [45, 2055, 1280, 960],
    ]);
    assert.ok(photos.every(({ args }) => args[5] >= 0 && args[6] >= 0 && args[5] + args[7] <= output.width + 1 && args[6] + args[8] <= output.height + 1), 'each photo must fit inside its downloaded frame');
    if (!design.frame) assert.deepEqual(photos.map(draw => draw.args.slice(1)), [
      [45, 45, 1280, 960, 45, 45, 1280, 960],
      [45, 1050, 1280, 960, 45, 1050, 1280, 960],
      [45, 2055, 1280, 960, 45, 2055, 1280, 960],
    ]);
    assert.ok(photos.every(draw => draw.filter === 'grayscale(1)'));
    if (design.artwork) {
      const character = draws.find(draw => draw.args[0] === artwork[design.id]);
      assert.ok(character, `${design.name} must include its character`);
      assert.equal(character.filter, 'none', 'character colors must survive a black-and-white photo filter');
    }
  }
});

test('refuses to export a requested filter when the browser cannot render it', () => {
  globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
  assert.throws(() => createStripCanvas({ canvas: { width: 100, height: 300 }, count: 3 }, 'classic', 100, 'grayscale(1)'), /filters are unavailable/);
});

function recordingContext(draws) {
  const saved = [];
  return {
    filter: 'none', scale() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
    closePath() {}, fill() {}, stroke() {}, bezierCurveTo() {}, fillText() {}, rect() {},
    save() { saved.push(this.filter); }, restore() { this.filter = saved.pop(); },
    drawImage(...args) { draws.push({ args, filter: this.filter }); },
  };
}

test('arranges four photos in a 2×2 grid and three or four in a row without stretching', () => {
  const source = { width: 1370, height: 4065 };
  const artwork = { chiikawa: { naturalWidth: 90, naturalHeight: 145 } };
  const cases = [
    { layout: 'grid', count: 4, width: 2 * 1280 + 3 * 45, cells: [[45, 45], [1370, 45], [45, 1050], [1370, 1050]] },
    { layout: 'row', count: 4, width: 4 * 1280 + 5 * 45, cells: [[45, 45], [1370, 45], [2695, 45], [4020, 45]] },
    { layout: 'row', count: 3, width: 3 * 1280 + 4 * 45, cells: [[45, 45], [1370, 45], [2695, 45]] },
  ];
  for (const { layout, count, width, cells } of cases) for (const designId of ['classic', 'midnight', 'chiikawa', 'film']) {
    const draws = [];
    globalThis.document = { createElement: () => ({ getContext: () => recordingContext(draws) }) };
    const output = createStripCanvas({ canvas: source, width: 1280, height: 960, border: 45, count, layout, artwork }, designId, undefined, 'sepia(1)');
    assert.equal(output.width, width, `${layout} ${designId} uses its native width`);
    const photos = draws.filter(draw => draw.args[0] === source);
    assert.equal(photos.length, count);
    photos.forEach(({ args, filter }, shot) => {
      assert.deepEqual(args.slice(1, 5), [45, 45 + shot * 1005, 1280, 960], 'reads each original in capture order');
      assert.deepEqual(args.slice(5), [...cells[shot], 1280, 960], 'places each photo at full size, never stretched');
      assert.equal(filter, 'sepia(1)');
      assert.ok(args[6] + args[8] <= output.height);
    });
    if (designId === 'chiikawa') assert.equal(draws.find(draw => draw.args[0] === artwork.chiikawa).filter, 'none');
  }
});

test('punches film sprocket holes only in the margins along the film’s long edges', () => {
  for (const [layout, count] of [['strip', 3], ['grid', 4], ['row', 4]]) {
    const holes = [];
    const context = { ...recordingContext([]), rect(...box) { holes.push(box); } };
    globalThis.document = { createElement: () => ({ getContext: () => context }) };
    const output = createStripCanvas({ canvas: { width: 1370, height: 4065 }, width: 1280, height: 960, border: 45, count, layout }, 'film', undefined);
    assert.ok(holes.length > 10, `${layout} has sprocket holes`);
    // A row's photo band is 960 tall plus a 45 margin above and below; captions sit underneath it.
    const inMargin = ([x, y, w, h]) => layout === 'row'
      ? y >= 0 && (y + h <= 45 || (y >= 1005 && y + h <= 1050))
      : x >= 0 && (x + w <= 45 || (x >= output.width - 45 && x + w <= output.width));
    for (const hole of holes) assert.ok(inMargin(hole), `${layout} hole at ${hole} stays in the margin`);
  }
});

test('keeps artwork frames to vertical strips and rejects a grid of three', () => {
  globalThis.document = { createElement: () => ({ getContext: () => recordingContext([]) }) };
  const capture = { canvas: { width: 1370, height: 4065 }, width: 1280, height: 960, border: 45, count: 4, layout: 'grid', artwork: { 'retro-cinema': { naturalWidth: 591, naturalHeight: 1773 } } };
  assert.throws(() => createStripCanvas(capture, 'retro-cinema'), /vertical strips only/);
  assert.equal(supportsLayout(stripDesigns.find(design => design.id === 'retro-cinema'), 'grid'), false);
  assert.equal(supportsLayout(stripDesigns.find(design => design.id === 'midnight'), 'row'), true);
  assert.throws(() => createStripCanvas({ ...capture, count: 3 }, 'classic'), /four photos/);
});

test('formats the booth date stamp from the capture date', () => {
  assert.equal(formatStampDate(new Date(2026, 10, 30, 23, 59)), 'NOV 30 · 2026');
  assert.equal(formatStampDate(new Date(2027, 0, 5)), 'JAN 5 · 2027');
});

test('prints the date under the caption on every strip design without moving the photos', () => {
  const source = { width: 1370, height: 3060 };
  const artwork = Object.fromEntries(stripDesigns.filter(design => design.artwork || design.frame).map(design => [design.id, { naturalWidth: 600, naturalHeight: 600 }]));
  const capture = { canvas: source, width: 1280, height: 960, border: 45, count: 3, artwork };
  for (const design of stripDesigns) for (const layout of design.frame ? ['strip'] : ['strip', 'grid', 'row']) {
    if (layout === 'grid') continue;
    const render = date => {
      const draws = [], texts = [];
      const context = { ...recordingContext(draws), fillText(text, x, y) { texts.push({ text, y, fill: this.fillStyle }); } };
      globalThis.document = { createElement: () => ({ getContext: () => context }) };
      const output = createStripCanvas({ ...capture, layout }, design.id, undefined, 'none', { date });
      return { output, texts, photos: draws.filter(draw => draw.args[0] === source).map(draw => draw.args.slice(5)) };
    };
    const plain = render(null), stamped = render(new Date(2026, 10, 30));
    assert.equal(plain.texts.some(item => item.text.includes('2026')), false);
    const stamp = stamped.texts.find(item => item.text === 'NOV 30 · 2026');
    const caption = stamped.texts.find(item => item.text === design.caption);
    assert.ok(stamp, `${design.name} ${layout} prints the date`);
    assert.ok(stamp.y > caption.y, 'date sits under the caption');
    assert.equal(stamp.fill, design.ink);
    assert.ok(stamp.y < stamped.output.height, 'date stays on the print');
    assert.ok(stamped.output.height > plain.output.height, 'the footer grows instead of crowding the caption');
    assert.deepEqual(stamped.photos, plain.photos, 'photos never move');
  }
});

test('a caption too wide for the print shrinks its font instead of being squashed', () => {
  const source = { width: 1370, height: 3060 };
  const fonts = [];
  const context = {
    ...recordingContext([]),
    // 1px of width per character per pixel of font size.
    measureText(text) { return { width: text.length * Number(/(\d+)px/.exec(this.font)[1]) }; },
    fillText(text, x, y, maxWidth) { fonts.push({ text, size: Number(/(\d+)px/.exec(this.font)[1]), maxWidth }); },
  };
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  const capture = { canvas: source, width: 1280, height: 960, border: 45, count: 3, layout: 'strip' };
  createStripCanvas(capture, 'classic', undefined, 'none', { caption: 'short' });
  createStripCanvas(capture, 'classic', undefined, 'none', { caption: 'W'.repeat(60) });
  const [short, long] = fonts;
  assert.equal(short.size, Math.round(1370 * .036), 'short captions keep the design size');
  assert.ok(long.size < short.size, 'long captions get a smaller font');
  assert.ok(long.text.length * long.size <= long.maxWidth, 'and then fit without squashing');
});
