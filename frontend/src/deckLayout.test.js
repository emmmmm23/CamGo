import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deckPose, deckDragPosition, deckSnapTarget } from './deckLayout.js';

test('front card is upright, on top, and centred; neighbours fan out and tuck behind', () => {
  const front = deckPose(0, 120);
  assert.deepEqual([front.x, front.y, front.rotate, front.scale, front.opacity], [0, 0, 0, 1, 1]);
  const right = deckPose(1, 120), left = deckPose(-1, 120), far = deckPose(3, 120);
  assert.ok(right.x > 0 && left.x < 0 && right.rotate > 0 && left.rotate < 0, 'fans to both sides');
  assert.ok(right.y > 0 && far.y > right.y, 'cards drop away along an arc');
  assert.ok(front.z > right.z && right.z > far.z, 'closer cards sit on top');
  assert.ok(far.scale < right.scale && right.scale < 1);
  assert.equal(deckPose(5.5, 120).opacity, 0, 'cards far off the fan are hidden');
  assert.ok(Math.abs(deckPose(10, 120).rotate) <= 30, 'rotation is capped');
});

test('spread 0 stacks every card in the middle for the deal-in animation', () => {
  const stacked = deckPose(3, 120, 0);
  assert.deepEqual([stacked.x, stacked.y, stacked.rotate], [0, 0, 0]);
});

test('dragging follows the pointer and resists past either end', () => {
  assert.equal(deckDragPosition(2, -240, 120, 10), 4, 'dragging left by two cards moves forward two');
  assert.ok(deckDragPosition(0, 240, 120, 10) > -1 && deckDragPosition(0, 240, 120, 10) < 0, 'rubber band before the first card');
  assert.ok(deckDragPosition(9, -240, 120, 10) < 10, 'rubber band after the last card');
});

test('release snaps to the nearest card, a flick carries further, and it stays in range', () => {
  assert.equal(deckSnapTarget(3.4, 0, 120, 10), 3);
  assert.equal(deckSnapTarget(3.4, -1.2, 120, 10), 5, 'quick left flick advances');
  assert.equal(deckSnapTarget(0.2, 3, 120, 10), 0);
  assert.equal(deckSnapTarget(8.8, -9, 120, 10), 9);
});
