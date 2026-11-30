import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitGrid } from './fitGrid.js';

const fits = ({ width, height, count, ratio, gap = 14, label = 34 }, { cols, cellWidth }) => {
  const rows = Math.ceil(count / cols);
  return cols * cellWidth + (cols - 1) * gap <= width && rows * (cellWidth / ratio + label) + (rows - 1) * gap <= height + 1;
};

test('uses more, larger columns on a wide, short stage', () => {
  const box = { width: 1672, height: 452, count: 11, ratio: 16 / 9 };
  const result = fitGrid(box);
  assert.equal(result.cols, 6);
  assert.ok(result.cellWidth >= 260, 'previews are no longer thin strips');
  assert.ok(fits(box, result));
});

test('keeps phone previews readable and scrolls vertically instead of shrinking them', () => {
  const box = { width: 307, height: 528, count: 11, ratio: 3 / 4, gap: 8, minCell: 100 };
  const result = fitGrid(box);
  assert.equal(result.cols, 2);
  assert.ok(result.cellWidth >= 100);
  assert.ok(result.cols * result.cellWidth + (result.cols - 1) * 8 <= box.width, 'never overflows sideways');
  assert.equal(result.scroll, true);
});

test('fits the whole box whenever the previews can stay large', () => {
  for (const [width, height, ratio] of [[900, 500, 4 / 3], [1200, 700, 16 / 9], [360, 300, 4 / 3]]) {
    const other = { width, height, count: 11, ratio };
    assert.ok(fits(other, fitGrid(other)), `${width}x${height}`);
  }
});
