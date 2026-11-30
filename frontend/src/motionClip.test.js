import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clipExtension, clipSupported, pickClipFormat } from './motionClip.js';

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
