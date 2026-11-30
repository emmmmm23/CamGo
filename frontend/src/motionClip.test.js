import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clipExtension, clipSupported, pickClipFormat, timelapseRate } from './motionClip.js';

test('prefers MP4, falls back to WebM, and returns nothing when no format records', () => {
  assert.match(pickClipFormat(() => true), /^video\/mp4/);
  assert.match(pickClipFormat(type => type.startsWith('video/webm')), /^video\/webm/);
  assert.equal(pickClipFormat(type => type === 'video/webm'), 'video/webm');
  assert.equal(pickClipFormat(() => false), '');
  assert.equal(pickClipFormat(() => { throw new Error('old browser'); }), '', 'a throwing probe counts as unsupported');
});

test('download extension follows the recorder’s actual MIME type', () => {
  assert.equal(clipExtension('video/mp4;codecs=avc1'), 'mp4');
  assert.equal(clipExtension('video/webm;codecs=vp9'), 'webm');
  assert.equal(clipExtension(''), 'webm');
});

test('reports no support where MediaRecorder or canvas capture is missing', () => {
  assert.equal(clipSupported(), false);
});

test('timelapse speed fits any session into about 5.5 seconds', () => {
  assert.equal(timelapseRate(13), 13 / 5.5, '4-photo session');
  assert.equal(timelapseRate(10), 10 / 5.5, '3-photo session');
  assert.equal(timelapseRate(4), 1, 'a single photo is already short enough');
  assert.equal(timelapseRate(5.7), 1, 'within 5% of the target stays real time');
  assert.equal(timelapseRate(120), 16, 'capped at the browser playback limit');
  assert.equal(timelapseRate(Infinity), 1);
  assert.equal(timelapseRate(NaN), 1);
});
