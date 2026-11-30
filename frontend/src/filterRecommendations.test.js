import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoFilters } from './photoFilters.js';
import { stripDesigns } from './stripDesigns.js';
import { recommendFilters, scoreFilter, designTraits, filterTraits, criteriaWeights, minimumScore } from './filterRecommendations.js';

test('every strip design and filter has decision traits', () => {
  assert.deepEqual(Object.keys(designTraits).sort(), stripDesigns.map(design => design.id).sort());
  assert.deepEqual(Object.keys(filterTraits).sort(), photoFilters.map(filter => filter.id).sort());
  assert.equal(Object.values(criteriaWeights).reduce((a, b) => a + b, 0), 1);
});

test('recommends up to three distinct, explained filters for every design', () => {
  for (const design of stripDesigns) {
    const picks = recommendFilters(design.id);
    assert.ok(picks.length >= 2 && picks.length <= 3, design.id);
    assert.equal(new Set(picks.map(pick => pick.id)).size, picks.length);
    for (const pick of picks) {
      assert.ok(pick.score >= minimumScore && pick.score <= 1);
      assert.match(pick.reason, /\w.+\.$/);
    }
    assert.deepEqual(picks.map(pick => pick.score), [...picks.map(pick => pick.score)].sort((a, b) => b - a), 'ranked best first');
  }
});

test('pairs frames with fitting looks', () => {
  const top = id => recommendFilters(id).map(pick => pick.id);
  assert.equal(top('retro-cinema')[0], 'silver');
  assert.equal(top('midnight')[0], 'silver');
  assert.ok(top('retro-postage').includes('sepia'));
  assert.equal(top('rose')[0], 'retro77');
  assert.equal(top('meadow')[0], 'faded');
  for (const id of ['chiikawa', 'hachiware', 'usagi']) assert.ok(!top(id).includes('grunge'), 'character art stays clean');
});

test('is deterministic and rejects unknown input', () => {
  assert.deepEqual(recommendFilters('classic'), recommendFilters('classic'));
  assert.deepEqual(recommendFilters('nope'), []);
  assert.throws(() => scoreFilter('classic', 'nope'));
});
