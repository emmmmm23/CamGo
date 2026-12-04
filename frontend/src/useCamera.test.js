import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { createRenderer, h, ref, nextTick } from 'vue';
import { stripDesigns } from './stripDesigns.js';
import { useCamera, filterEffects } from './useCamera.js';

const renderer = createRenderer({
  createElement: () => ({}), insert() {}, remove() {}, patchProp() {},
  setElementText() {}, parentNode() {}, nextSibling() {},
});
let camera, app, activeFilter, shotCount, track, video, context, canvas, pendingBlob, drawn, renderedEffects;

beforeEach(() => {
  track = new EventTarget();
  track.stopped = false;
  track.stop = () => { track.stopped = true; };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => stream } } });
  globalThis.window = new EventTarget();
  drawn = [];
  renderedEffects = [];
  globalThis.Image = class {
    naturalWidth = 90;
    naturalHeight = 145;
    set src(value) { queueMicrotask(() => this.onload()); }
  };
  context = { filter: 'none', translate() {}, scale() {}, save() {}, restore() {}, fillRect() {}, drawImage: (...args) => drawn.push(args) };
  canvas = { getContext: () => context, toBlob: callback => { pendingBlob = callback; } };
  let created = 0;
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible', createElement: () => {
    if (!created++) return canvas;
    const drawing = {
      filter: 'none', translate() {}, scale() {}, save() {}, restore() {}, fillRect() {}, drawImage() { renderedEffects.push(this.filter); },
      beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {},
      arc() {}, bezierCurveTo() {}, fillText() {}, strokeRect() {},
      rect() {}, clip() {}, createPattern: () => 'grain',
      createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }), putImageData() {},
      createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
    };
    return { getContext: () => drawing, toBlob: callback => { pendingBlob = callback; }, toDataURL: () => 'data:image/jpeg;base64,cHJldmlldw==' };
  } });
  video = { videoWidth: 1280, videoHeight: 960, srcObject: null, play: async () => {} };
  activeFilter = ref('vintage');
  shotCount = ref(1);
  app = renderer.createApp({ setup() { camera = useCamera(activeFilter, shotCount, undefined, undefined, undefined, { spareTakes: 0 }); return () => h('div'); } });
  app.mount({});
  camera.video.value = video;
});
afterEach(() => { app.unmount(); delete globalThis.window; delete globalThis.document; });

test('starts the camera on request and exports the selected filter at full resolution', async () => {
  assert.equal(camera.cameraReady.value, false);
  await camera.startCamera();
  assert.equal(camera.cameraReady.value, true);
  camera.capturePhoto();
  assert.equal(context.filter, 'none', 'preserve the original capture so filters remain editable');
  assert.equal(renderedEffects.at(-1), filterEffects.vintage);
  assert.equal(canvas.width, 1280);
  assert.equal(canvas.height, 960);
  pendingBlob(new Blob(['photo'], { type: 'image/jpeg' }));
  assert.equal(camera.hasPhoto.value, true);
  assert.match(camera.photoUrl.value, /^blob:/);
  camera.retakePhoto();
  assert.equal(camera.hasPhoto.value, false);
  assert.equal(camera.photoUrl.value, '');
});

test('stops a late permission response after leaving the page', async () => {
  let resolve;
  navigator.mediaDevices.getUserMedia = () => new Promise(done => { resolve = done; });
  const start = camera.startCamera();
  app.unmount();
  resolve({ getTracks: () => [track], getVideoTracks: () => [track] });
  await start;
  assert.equal(track.stopped, true);
  assert.equal(camera.cameraReady.value, false);
});

test('reports blocked access and allows a new attempt', async () => {
  const getUserMedia = navigator.mediaDevices.getUserMedia;
  navigator.mediaDevices.getUserMedia = async () => { throw { name: 'NotAllowedError' }; };
  await camera.startCamera();
  assert.match(camera.cameraStatus.value, /blocked/i);
  assert.equal(camera.isStarting.value, false);
  assert.equal(camera.cameraReady.value, false);
  navigator.mediaDevices.getUserMedia = getUserMedia;
  await camera.startCamera();
  assert.equal(camera.cameraReady.value, true);
});

test('keeps a captured photo available when the camera disconnects', async () => {
  await camera.startCamera();
  camera.capturePhoto();
  pendingBlob(new Blob(['a keeper']));
  const url = camera.photoUrl.value;
  track.dispatchEvent(new Event('ended'));
  assert.equal(camera.cameraReady.value, false);
  assert.equal(camera.hasPhoto.value, true);
  assert.equal(camera.photoUrl.value, url);
});

test('does not offer an unfiltered download when canvas filters are unsupported', async () => {
  await camera.startCamera();
  delete context.filter;
  camera.capturePhoto();
  assert.equal(camera.hasPhoto.value, false);
  assert.match(camera.cameraStatus.value, /Original/);
  activeFilter.value = 'original';
  camera.capturePhoto();
  pendingBlob(new Blob(['original']));
  assert.equal(camera.hasPhoto.value, true);
});

test('ignores an export completed after the camera stops', async () => {
  await camera.startCamera();
  camera.capturePhoto();
  camera.stopCamera();
  pendingBlob(new Blob(['stale photo']));
  assert.equal(camera.photoUrl.value, '');
  assert.equal(camera.hasPhoto.value, false);
  assert.equal(camera.isSaving.value, false);
  assert.equal(track.stopped, true);
});

test('releases camera tracks on page exit', async () => {
  await camera.startCamera();
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(track.stopped, true);
  assert.equal(video.srcObject, null);
  assert.equal(camera.cameraReady.value, false);
});

async function advanceSeconds(t, seconds) {
  for (let second = 0; second < seconds; second++) {
    t.mock.timers.tick(1000);
    await Promise.resolve();
    await Promise.resolve();
  }
}

for (const count of [3, 4]) {
  test(`captures ${count} timed photos in one downloadable strip`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    shotCount.value = count;
    await camera.startCamera();
    const session = camera.capturePhoto();
    assert.equal(drawn.length, 0, 'wait for the first countdown before capturing');
    assert.equal(camera.countdown.value, 3);
    await advanceSeconds(t, 3);
    assert.equal(drawn.length, 1);
    assert.equal(camera.shotsTaken.value, 1);
    await advanceSeconds(t, 3 * (count - 1));
    await session;
    assert.equal(drawn.length, count);
    assert.equal(canvas.width, 1280 + 2 * Math.round(1280 * .035));
    assert.equal(canvas.height, 960 * count + (count + 1) * Math.round(1280 * .035));
    assert.equal(context.filter, 'none');
    assert.equal(renderedEffects.includes(filterEffects.vintage), true);
    pendingBlob(new Blob(['photo strip'], { type: 'image/jpeg' }));
    assert.equal(camera.hasPhoto.value, true);
    assert.equal(camera.capturedShotCount.value, count);
    assert.equal(camera.isCapturing.value, false);
    assert.equal(camera.countdown.value, 0);
  });
}

test('cancels a strip between takes without saving a partial strip', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  shotCount.value = 4;
  await camera.startCamera();
  const session = camera.capturePhoto();
  await advanceSeconds(t, 3);
  camera.cancelCapture();
  await session;
  await advanceSeconds(t, 12);
  assert.equal(drawn.length, 1);
  assert.equal(camera.hasPhoto.value, false);
  assert.equal(camera.isCapturing.value, false);
  assert.equal(camera.countdown.value, 0);
  assert.equal(camera.cameraReady.value, true);
});

test('leaving the page cancels an active countdown and stops the camera', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  shotCount.value = 3;
  await camera.startCamera();
  const session = camera.capturePhoto();
  app.unmount();
  await session;
  await advanceSeconds(t, 9);
  assert.equal(drawn.length, 0);
  assert.equal(track.stopped, true);
  assert.equal(camera.hasPhoto.value, false);
});

test('offers ready-made designs after a strip and replaces its download without another capture', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  shotCount.value = 3;
  await camera.startCamera();
  const session = camera.capturePhoto();
  await advanceSeconds(t, 9);
  await session;
  pendingBlob(new Blob(['classic strip']));
  const originalUrl = camera.photoUrl.value;
  assert.equal(camera.stripPreviews.value.length, stripDesigns.length);
  camera.selectStripDesign('rose');
  pendingBlob(new Blob(['rose strip']));
  assert.equal(camera.selectedStripDesign.value, 'rose');
  assert.notEqual(camera.photoUrl.value, originalUrl);
  assert.equal(drawn.length, 3, 'changing a design must reuse the captured photos');
  assert.equal(camera.hasPhoto.value, true);
});

test('keeps the current strip if applying a design fails', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  shotCount.value = 3;
  await camera.startCamera();
  const session = camera.capturePhoto();
  await advanceSeconds(t, 9);
  await session;
  pendingBlob(new Blob(['classic strip']));
  const originalUrl = camera.photoUrl.value;
  camera.selectStripDesign('rose');
  pendingBlob(null);
  assert.equal(camera.photoUrl.value, originalUrl);
  assert.equal(camera.selectedStripDesign.value, 'classic');
  assert.equal(camera.hasPhoto.value, true);
  assert.equal(camera.isSaving.value, false);
});

test('does not restore a styled strip after choosing to retake', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  shotCount.value = 3;
  await camera.startCamera();
  const session = camera.capturePhoto();
  await advanceSeconds(t, 9);
  await session;
  pendingBlob(new Blob(['classic strip']));
  camera.selectStripDesign('rose');
  camera.retakePhoto();
  pendingBlob(new Blob(['late design']));
  assert.equal(camera.photoUrl.value, '');
  assert.equal(camera.hasPhoto.value, false);
  assert.equal(camera.stripPreviews.value.length, 0);
});

test('changes and removes a filter after capture without stacking effects or taking another photo', async () => {
  await camera.startCamera();
  camera.capturePhoto();
  pendingBlob(new Blob(['vintage photo']));
  activeFilter.value = 'mono';
  await nextTick();
  assert.equal(renderedEffects.at(-1), filterEffects.mono);
  pendingBlob(new Blob(['mono photo']));
  activeFilter.value = 'original';
  await nextTick();
  assert.equal(renderedEffects.at(-1), 'none');
  pendingBlob(new Blob(['original photo']));
  assert.equal(drawn.length, 1);
  assert.equal(context.filter, 'none');
  assert.equal(camera.hasPhoto.value, true);
});

test('keeps the Chiikawa frame while changing a captured strip’s filter', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  shotCount.value = 3;
  await camera.startCamera();
  const session = camera.capturePhoto();
  await advanceSeconds(t, 9);
  await session;
  pendingBlob(new Blob(['classic strip']));
  camera.selectStripDesign('chiikawa');
  pendingBlob(new Blob(['chiikawa strip']));
  activeFilter.value = 'mono';
  await nextTick();
  pendingBlob(new Blob(['chiikawa mono strip']));
  assert.equal(camera.selectedStripDesign.value, 'chiikawa');
  assert.equal(drawn.length, 3);
  assert.equal(camera.stripPreviews.value.some(design => design.id === 'hachiware'), true);
  assert.equal(camera.stripPreviews.value.some(design => design.id === 'usagi'), true);
});

test('ignores an older design export that finishes after a newer choice', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  shotCount.value = 3;
  await camera.startCamera();
  const session = camera.capturePhoto();
  await advanceSeconds(t, 9);
  await session;
  pendingBlob(new Blob(['classic strip']));
  camera.selectStripDesign('rose');
  const olderExport = pendingBlob;
  camera.selectStripDesign('hachiware');
  pendingBlob(new Blob(['hachiware strip']));
  const latestUrl = camera.photoUrl.value;
  olderExport(new Blob(['late rose strip']));
  assert.equal(camera.selectedStripDesign.value, 'hachiware');
  assert.equal(camera.photoUrl.value, latestUrl);
});

test('offers web-sourced retro frames and the requested old-photo filters', () => {
  for (const id of ['retro-instant', 'retro-postage', 'retro-cinema', 'retro-victorian']) {
    assert.ok(stripDesigns.find(design => design.id === id)?.frame, `${id} must use the downloaded frame artwork`);
  }
  for (const id of ['retro77', 'matte', 'silver', 'oldphoto', 'grunge', 'disposable', 'clarendon', 'gingham', 'valencia', 'nashville']) {
    assert.ok(filterEffects[id], `${id} must be an available filter`);
  }
});

test('exports a grunge capture in an imported retro frame and can remove the filter again', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  shotCount.value = 4;
  activeFilter.value = 'grunge';
  await camera.startCamera();
  const session = camera.capturePhoto();
  await advanceSeconds(t, 12);
  await session;
  pendingBlob(new Blob(['grunge strip']));
  assert.equal(camera.hasPhoto.value, true);
  camera.selectStripDesign('retro-cinema');
  pendingBlob(new Blob(['retro cinema grunge']));
  assert.equal(camera.selectedStripDesign.value, 'retro-cinema');
  activeFilter.value = 'original';
  await nextTick();
  pendingBlob(new Blob(['retro cinema original']));
  assert.equal(camera.selectedStripDesign.value, 'retro-cinema');
  assert.equal(drawn.length, 4);
  assert.equal(camera.hasPhoto.value, true);
});

test('switches between front and rear cameras, mirroring only the front camera', async () => {
  const requests = [];
  const tracks = [];
  navigator.mediaDevices.getUserMedia = async constraints => {
    requests.push(constraints.video.facingMode);
    const next = new EventTarget(); next.stop = () => { next.stopped = true; }; tracks.push(next);
    return { getTracks: () => [next], getVideoTracks: () => [next] };
  };
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput' }, { kind: 'videoinput' }, { kind: 'audioinput' }];
  const scales = [];
  context.scale = (x, y) => scales.push([x, y]);
  await camera.startCamera();
  assert.equal(camera.canSwitchCamera.value, true);
  assert.equal(camera.facingMode.value, 'user');
  camera.capturePhoto();
  assert.deepEqual(scales, [[-1, 1]], 'front camera saves mirrored, as previewed');
  camera.retakePhoto();
  await camera.switchCamera();
  assert.deepEqual(requests, ['user', 'environment']);
  assert.equal(tracks[0].stopped, true, 'releases the previous camera');
  assert.equal(camera.cameraReady.value, true);
  scales.length = 0;
  camera.capturePhoto();
  assert.deepEqual(scales, [], 'rear camera is never mirrored');
});

test('keeps the current camera if the other one cannot start', async () => {
  const requests = [];
  navigator.mediaDevices.getUserMedia = async constraints => {
    requests.push(constraints.video.facingMode);
    if (constraints.video.facingMode === 'environment') throw Object.assign(new Error('none'), { name: 'NotFoundError' });
    return { getTracks: () => [track], getVideoTracks: () => [track] };
  };
  await camera.startCamera();
  await camera.switchCamera();
  assert.deepEqual(requests, ['user', 'environment', 'user']);
  assert.equal(camera.facingMode.value, 'user');
  assert.equal(camera.cameraReady.value, true);
});

test('does not switch cameras during a strip session', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  shotCount.value = 3;
  await camera.startCamera();
  camera.capturePhoto();
  await camera.switchCamera();
  assert.equal(camera.facingMode.value, 'user');
  assert.equal(camera.isCapturing.value, true);
  camera.cancelCapture();
});

test('shares the finished image as a file and ignores a dismissed share sheet', async () => {
  const shared = [];
  navigator.canShare = data => data.files?.length === 1;
  navigator.share = async data => { shared.push(data); };
  await camera.startCamera();
  camera.capturePhoto();
  pendingBlob(new Blob(['photo'], { type: 'image/jpeg' }));
  assert.equal(camera.canShare(), true);
  await camera.sharePhoto();
  assert.equal(shared[0].files[0].name, 'capturo-moment.jpg');
  assert.equal(shared[0].files[0].type, 'image/jpeg');
  navigator.share = async () => { throw Object.assign(new Error('closed'), { name: 'AbortError' }); };
  const status = camera.cameraStatus.value;
  await camera.sharePhoto();
  assert.equal(camera.cameraStatus.value, status);
  navigator.share = async () => { throw new Error('blocked'); };
  await camera.sharePhoto();
  assert.match(camera.cameraStatus.value, /couldn’t share/);
  assert.equal(camera.hasPhoto.value, true, 'a failed share keeps the photo');
});

test('resumes the preview when returning to the page after iOS pauses it', async () => {
  let plays = 0;
  video.play = async () => { plays++; };
  await camera.startCamera();
  plays = 0;
  video.paused = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(plays, 1);
  track.readyState = 'ended';
  track.dispatchEvent(new Event('ended'));
  assert.equal(camera.cameraReady.value, false);
  document.dispatchEvent(new Event('visibilitychange'));
  await new Promise(setImmediate);
  assert.equal(camera.cameraReady.value, true, 'an ended track is restarted on return');
});

test('captures a 2×2 grid when chosen before the shoot and keeps artwork frames to strips', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  app.unmount();
  const layout = ref('grid');
  shotCount.value = 4;
  app = renderer.createApp({ setup() { camera = useCamera(activeFilter, shotCount, layout, undefined, undefined, { spareTakes: 0 }); return () => h('div'); } });
  app.mount({});
  camera.video.value = video;
  await camera.startCamera();
  camera.capturePhoto();
  await advanceSeconds(t, 12);
  for (let i = 0; i < 5; i++) await Promise.resolve();
  await new Promise(resolve => setImmediate(resolve));
  pendingBlob(new Blob(['grid'], { type: 'image/jpeg' }));
  assert.equal(camera.capturedLayout.value, 'grid');
  assert.equal(camera.downloadName(), 'capturo-classic-grid.jpg');
  const cinema = camera.stripPreviews.value.find(design => design.id === 'retro-cinema');
  assert.equal(cinema.unavailable, true);
  assert.ok(camera.stripPreviews.value.find(design => design.id === 'midnight').url);
  layout.value = 'row';
  assert.equal(camera.capturedLayout.value, 'grid', 'changing the picker later does not reshape a finished capture');
});

test('asks for the camera’s best mode, keeps a 4K single at full size and fits a 4K strip into one canvas', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const requests = [];
  const getUserMedia = navigator.mediaDevices.getUserMedia;
  navigator.mediaDevices.getUserMedia = async constraints => { requests.push(constraints.video); return getUserMedia(constraints); };
  Object.assign(video, { videoWidth: 4096, videoHeight: 3072 });
  for (const count of [1, 4]) {
    app.unmount();
    shotCount.value = count;
    app = renderer.createApp({ setup() { camera = useCamera(activeFilter, shotCount); return () => h('div'); } });
    app.mount({});
    camera.video.value = video;
    await camera.startCamera();
    // The first canvas a capture creates is the one holding every take.
    const created = [];
    const createCanvas = document.createElement;
    document.createElement = (...args) => { const element = createCanvas(...args); created.push(element); return element; };
    const session = camera.capturePhoto();
    await advanceSeconds(t, count === 1 ? 0 : 18);
    await session;
    document.createElement = createCanvas;
    const { width, height } = created[0];
    if (count === 1) assert.deepEqual([width, height], [4096, 3072], 'a single photo keeps every pixel');
    else {
      assert.ok(width * height <= 16_777_216 && height <= 16_384, `a 6-take 4K strip fits a phone canvas (${width}×${height})`);
      assert.ok(width > 1280, 'and still beats the old 1280px capture');
    }
  }
  assert.ok(requests.every(video => video.width.ideal === 4096 && video.height.ideal === 3072 && video.aspectRatio.ideal === 4 / 3));
});

test('a single photo stays one shot even when strips get spare takes', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  app.unmount();
  shotCount.value = 1;
  app = renderer.createApp({ setup() { camera = useCamera(activeFilter, shotCount); return () => h('div'); } });
  app.mount({});
  camera.video.value = video;
  await camera.startCamera();
  await camera.capturePhoto();
  pendingBlob(new Blob(['single'], { type: 'image/jpeg' }));
  assert.equal(drawn.length, 1);
  assert.equal(canvas.height, 960);
  assert.equal(camera.reorderShots([0]), false, 'nothing to swap');
});

for (const [count, takes] of [[3, 5], [4, 6]]) {
  test(`a ${count}-photo session shoots ${takes} takes, prints the first ${count}, and can swap a spare in`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    app.unmount();
    shotCount.value = count;
    app = renderer.createApp({ setup() { camera = useCamera(activeFilter, shotCount); return () => h('div'); } });
    app.mount({});
    camera.video.value = video;
    await camera.startCamera();
    const session = camera.capturePhoto();
    await advanceSeconds(t, 3 * takes);
    await session;
    pendingBlob(new Blob(['print'], { type: 'image/jpeg' }));
    assert.equal(drawn.length, takes, 'every take is a fresh frame from the camera');
    assert.equal(canvas.height, 960 * takes + 45 * (takes + 1), 'spare takes are stacked under the printed rows');
    assert.equal(camera.capturedShotCount.value, count);
    const slots = new Map();
    context.getImageData = (x, y) => ({ photo: slots.has(y) ? slots.get(y) : y });
    context.putImageData = (image, x, y) => slots.set(y, image.photo);
    const swapped = [takes - 1, ...Array.from({ length: takes - 2 }, (_, slot) => slot + 1), 0];
    assert.equal(camera.reorderShots(swapped), true, 'a spare can swap into the print');
    const top = shot => 45 + shot * 1005;
    assert.equal(slots.get(top(0)), top(takes - 1), 'the last spare now fills the first printed slot');
    assert.equal(slots.get(top(takes - 1)), top(0), 'the replaced photo becomes a spare');
    pendingBlob(new Blob(['swapped'], { type: 'image/jpeg' }));
    assert.equal(drawn.length, takes, 'swapping never reshoots');
  });
}

async function captureStrip(t, count) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  shotCount.value = count;
  await camera.startCamera();
  const session = camera.capturePhoto();
  await advanceSeconds(t, 3 * count);
  await session;
  pendingBlob(new Blob(['strip'], { type: 'image/jpeg' }));
}

test('keeps caption edits on the finished print and clears them for the next capture', async t => {
  const texts = [];
  const createCanvas = document.createElement;
  document.createElement = (...args) => {
    const element = createCanvas(...args);
    element.getContext().fillText = text => texts.push(text);
    return element;
  };
  await captureStrip(t, 4);
  const finishRender = () => pendingBlob(new Blob(['print'], { type: 'image/jpeg' }));
  const caption = 'Kasama ka ♡';
  for (const design of ['retro-postage', 'chiikawa', 'midnight']) {
    texts.length = 0;
    camera.selectStripDesign(design, { caption });
    finishRender();
    assert.ok(texts.length > 1, 'includes thumbnails and the full-size print');
    assert.ok(texts.every(text => text === caption));
  }
  activeFilter.value = 'sepia';
  await nextTick();
  finishRender();
  assert.equal(texts.at(-1), caption, 'filter changes preserve the caption');
  assert.equal(renderedEffects.at(-1), filterEffects.sepia);
  camera.changeLayout('grid');
  finishRender();
  assert.equal(texts.at(-1), caption);
  const before = camera.renderComparison();
  finishRender();
  assert.equal(texts.at(-1), caption);
  camera.selectStripDesign('midnight', { caption: '' });
  finishRender();
  const after = camera.renderComparison();
  finishRender();
  assert.notEqual(await before, await after, 'editing invalidates the comparison');
  assert.equal(texts.at(-1), '');
  camera.selectStripDesign('midnight', { caption: 'unsaved edit' });
  pendingBlob(null);
  assert.equal(camera.customCaption.value, '', 'a failed edit preserves the committed caption');
  camera.selectStripDesign('midnight', { caption: null });
  finishRender();
  assert.equal(texts.at(-1), stripDesigns.find(design => design.id === 'midnight').caption);
  camera.selectStripDesign('midnight', { caption });
  finishRender();
  camera.retakePhoto();
  assert.equal(camera.customCaption.value, null);
});

test('rearranges a finished strip from its originals and falls back from strip-only frames', async t => {
  await captureStrip(t, 4);
  const drawsBefore = drawn.length;
  camera.selectStripDesign('retro-cinema');
  pendingBlob(new Blob(['cinema'], { type: 'image/jpeg' }));
  assert.equal(camera.selectedStripDesign.value, 'retro-cinema');
  camera.changeLayout('grid');
  assert.equal(camera.capturedLayout.value, 'grid');
  pendingBlob(new Blob(['grid'], { type: 'image/jpeg' }));
  assert.equal(camera.selectedStripDesign.value, 'classic', 'artwork frames only fit vertical strips');
  assert.equal(camera.downloadName(), 'capturo-classic-grid.jpg');
  assert.equal(drawn.length, drawsBefore, 'no new photos were taken');
  camera.changeLayout('nope');
  assert.equal(camera.capturedLayout.value, 'grid');
});

test('reorders strip photos in place and swaps them back if the reprint fails', async t => {
  await captureStrip(t, 3);
  // Each slot of the strip canvas holds a photo, keyed by its top edge.
  const slots = new Map();
  context.getImageData = (x, y) => ({ photo: slots.has(y) ? slots.get(y) : y });
  context.putImageData = (image, x, y) => slots.set(y, image.photo);
  const top = shot => 45 + shot * 1005;
  const order = () => [0, 1, 2].map(shot => slots.has(top(shot)) ? slots.get(top(shot)) : top(shot));
  const drawsBefore = drawn.length;
  assert.equal(camera.reorderShots([0, 1]), false, 'every photo needs a slot');
  assert.equal(camera.reorderShots([0, 0, 1]), false, 'a photo cannot fill two slots');
  assert.equal(camera.reorderShots([0, 1, 3]), false, 'no slot past the last');
  assert.equal(camera.reorderShots([0, 1, 2]), false, 'the same order does nothing');
  assert.equal(camera.reorderShots([1, 2, 0]), true);
  pendingBlob(new Blob(['moved'], { type: 'image/jpeg' }));
  assert.deepEqual(order(), [top(1), top(2), top(0)], 'each slot takes the photo it was given');
  camera.reorderShots([2, 0, 1]);
  pendingBlob(null);
  assert.deepEqual(order(), [top(1), top(2), top(0)], 'a failed reprint restores the previous order');
  assert.equal(drawn.length, drawsBefore, 'no new photos were taken');
});

test('ignores a grid for three photos and restores the layout if a rearrangement fails', async t => {
  await captureStrip(t, 3);
  camera.changeLayout('grid');
  assert.equal(camera.capturedLayout.value, 'strip');
  camera.changeLayout('row');
  pendingBlob(null);
  assert.equal(camera.capturedLayout.value, 'strip');
  assert.match(camera.cameraStatus.value, /could not be saved/);
});

test('renders an unfiltered comparison without changing the finished photo', async t => {
  await captureStrip(t, 3);
  const url = camera.photoUrl.value;
  const effectsBefore = renderedEffects.length;
  const comparison = camera.renderComparison();
  pendingBlob(new Blob(['original'], { type: 'image/jpeg' }));
  assert.match(await comparison, /^blob:/);
  assert.equal(renderedEffects.slice(effectsBefore).every(effect => effect === 'none'), true);
  assert.equal(camera.photoUrl.value, url);
  assert.equal(activeFilter.value, 'vintage');
});

test('stamps the capture date on a strip and can remove it without retaking', async t => {
  app.unmount();
  const stamp = ref(true);
  shotCount.value = 3;
  app = renderer.createApp({ setup() { camera = useCamera(activeFilter, shotCount, ref('strip'), stamp, undefined, { spareTakes: 0 }); return () => h('div'); } });
  app.mount({});
  camera.video.value = video;
  const texts = [];
  const create = document.createElement;
  document.createElement = (...args) => {
    const element = create(...args);
    const getContext = element.getContext;
    element.getContext = () => { const drawing = getContext(); drawing.fillText = text => texts.push(text); return drawing; };
    return element;
  };
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: new Date(2026, 10, 30, 15, 0) });
  await camera.startCamera();
  const session = camera.capturePhoto();
  await advanceSeconds(t, 9);
  await session;
  pendingBlob(new Blob(['strip'], { type: 'image/jpeg' }));
  assert.ok(texts.includes('NOV 30 · 2026'));
  camera.selectStripDesign('classic', { caption: 'Our little moment' });
  pendingBlob(new Blob(['caption and date'], { type: 'image/jpeg' }));
  const drawsBefore = drawn.length;
  t.mock.timers.setTime(new Date(2026, 11, 25).getTime());
  texts.length = 0;
  stamp.value = false;
  await nextTick();
  pendingBlob(new Blob(['no stamp'], { type: 'image/jpeg' }));
  assert.equal(texts.some(text => text.includes('2026')), false);
  assert.ok(texts.includes('Our little moment'), 'date changes preserve the caption');
  stamp.value = true;
  await nextTick();
  assert.ok(texts.includes('NOV 30 · 2026'), 'keeps the original capture date, not today');
  assert.equal(drawn.length, drawsBefore, 'no new photos were taken');
});

async function flush() { for (let i = 0; i < 8; i++) await Promise.resolve(); }
function fakeRecorder({ startFails = false, emptyClip = false, type = 'video/mp4' } = {}) {
  const log = { started: 0, stopped: 0, cancelled: 0, args: null };
  const startClip = async args => {
    log.started++;
    log.args = args;
    if (startFails) throw new Error('MediaRecorder failed to start');
    return {
      stop: async () => { log.stopped++; return new Blob(emptyClip ? [] : ['clip'], { type }); },
      cancel() { log.cancelled++; },
    };
  };
  return { log, startClip };
}
function mountWithClip(startClip, { clipOn = true, shots = 1, layout = 'strip', timelapse = async blob => blob, stripClipMaker } = {}) {
  app.unmount();
  const motionClip = ref(clipOn);
  shotCount.value = shots;
  app = renderer.createApp({ setup() { camera = useCamera(activeFilter, shotCount, ref(layout), ref(false), motionClip, { startClip, timelapse, stripClipMaker, spareTakes: 0 }); return () => h('div'); } });
  app.mount({});
  camera.video.value = video;
  return motionClip;
}

test('motion clip records from the shutter through a 3-second countdown, takes the still at zero, and stops two seconds later for a ~5-second clip', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { log, startClip } = fakeRecorder();
  mountWithClip(startClip);
  await camera.startCamera();
  const session = camera.capturePhoto();
  await flush();
  assert.equal(log.started, 1, 'recording starts on the shutter press');
  assert.deepEqual([log.args.effect, log.args.mirror], [filterEffects.vintage, true], 'clip uses the still’s filter and mirroring');
  assert.equal(camera.clip.value.status, 'recording');
  assert.equal(camera.countdown.value, 3);
  assert.equal(drawn.length, 0, 'no still before zero');
  await advanceSeconds(t, 3);
  await session;
  assert.equal(drawn.length, 1, 'still captured at zero');
  pendingBlob(new Blob(['photo'], { type: 'image/jpeg' }));
  assert.equal(camera.hasPhoto.value, true, 'the photo is ready while the clip finishes');
  assert.equal(log.stopped, 0);
  t.mock.timers.tick(1999);
  assert.equal(log.stopped, 0, 'keeps recording for the reaction');
  t.mock.timers.tick(1);
  await flush();
  assert.equal(log.stopped, 1);
  assert.equal(camera.clip.value.status, 'ready');
  assert.match(camera.clip.value.url, /^blob:/);
  assert.equal(camera.clipName(), 'capturo-moment.mp4');
});

test('clip download name follows the recorded format', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { startClip } = fakeRecorder({ type: 'video/webm;codecs=vp9' });
  mountWithClip(startClip);
  await camera.startCamera();
  const session = camera.capturePhoto();
  await flush();
  await advanceSeconds(t, 5);
  await session;
  pendingBlob(new Blob(['photo'], { type: 'image/jpeg' }));
  await flush();
  assert.equal(camera.clipName(), 'capturo-moment.webm');
});

test('with Motion Clip off, single photos keep their instant timing and never record', async () => {
  const { log, startClip } = fakeRecorder();
  mountWithClip(startClip, { clipOn: false });
  await camera.startCamera();
  await camera.capturePhoto();
  assert.equal(drawn.length, 1, 'still taken immediately');
  assert.equal(camera.countdown.value, 0);
  assert.equal(log.started, 0);
  assert.equal(camera.clip.value, null);
});

test('a 3-photo strip records one clip across every countdown and stops a second after the last photo', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { log, startClip } = fakeRecorder();
  mountWithClip(startClip, { shots: 3 });
  await camera.startCamera();
  const session = camera.capturePhoto();
  await flush();
  assert.equal(log.started, 1, 'one recording for the whole session');
  assert.equal(camera.clip.value.status, 'recording');
  await advanceSeconds(t, 6);
  assert.equal(drawn.length, 2, 'still recording between shots');
  assert.equal(log.stopped, 0);
  await advanceSeconds(t, 3);
  await session;
  assert.equal(drawn.length, 3);
  pendingBlob(new Blob(['strip'], { type: 'image/jpeg' }));
  assert.equal(camera.hasPhoto.value, true);
  t.mock.timers.tick(999);
  assert.equal(log.stopped, 0, 'keeps rolling after the last photo');
  t.mock.timers.tick(1);
  await flush();
  assert.equal(log.stopped, 1);
  assert.equal(camera.clip.value.status, 'ready');
  assert.equal(camera.clipName(), 'capturo-classic-strip.mp4');
});

test('the video strip plays each printed slot from 2 s before its shutter, following the photo order and design', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { startClip } = fakeRecorder();
  const calls = [];
  const stripClipMaker = async (blob, starts, compose) => {
    const frame = compose([0, 1, 2].map(() => ({ videoWidth: 640, videoHeight: 480 })));
    calls.push({ blob, starts, frame });
    return new Blob(['strip video'], { type: 'video/webm' });
  };
  mountWithClip(startClip, { shots: 3, stripClipMaker });
  await camera.startCamera();
  const session = camera.capturePhoto();
  await flush();
  await advanceSeconds(t, 9);
  await session;
  pendingBlob(new Blob(['strip'], { type: 'image/jpeg' }));
  t.mock.timers.tick(1000);
  await flush();
  assert.equal(camera.clip.value.status, 'ready');
  await camera.makeVideoStrip();
  assert.deepEqual(calls[0].starts, [1, 4, 7], 'shots at 3, 6 and 9 seconds');
  assert.ok(calls[0].frame.getContext, 'composes a strip canvas');
  assert.equal(camera.stripClip.value.status, 'ready');
  assert.equal(camera.stripClipName(), 'capturo-classic-strip-video.webm');
  context.getImageData = () => ({});
  context.putImageData = () => {};
  camera.reorderShots([2, 0, 1]);
  pendingBlob(new Blob(['reordered'], { type: 'image/jpeg' }));
  assert.equal(camera.stripClip.value, null, 'a new order makes the old video strip stale');
  await camera.makeVideoStrip();
  assert.deepEqual(calls[1].starts, [7, 1, 4]);
});

test('cancelling a strip session mid-way discards its clip', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { log, startClip } = fakeRecorder();
  mountWithClip(startClip, { shots: 4 });
  await camera.startCamera();
  camera.capturePhoto();
  await flush();
  await advanceSeconds(t, 4);
  camera.cancelCapture();
  assert.equal(log.cancelled, 1);
  assert.equal(camera.clip.value, null);
  t.mock.timers.tick(20000);
  await flush();
  assert.equal(log.stopped, 0);
});

test('repeated shutter presses start only one recording', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { log, startClip } = fakeRecorder();
  mountWithClip(startClip);
  await camera.startCamera();
  camera.capturePhoto();
  camera.capturePhoto();
  await flush();
  camera.capturePhoto();
  await flush();
  assert.equal(log.started, 1);
  camera.cancelCapture();
});

test('retaking during the reaction second discards the clip and ignores its late result', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { log, startClip } = fakeRecorder();
  mountWithClip(startClip);
  await camera.startCamera();
  const session = camera.capturePhoto();
  await flush();
  await advanceSeconds(t, 3);
  await session;
  pendingBlob(new Blob(['photo'], { type: 'image/jpeg' }));
  camera.retakePhoto();
  assert.equal(log.cancelled, 1, 'recorder released');
  assert.equal(camera.clip.value, null);
  t.mock.timers.tick(1000);
  await flush();
  assert.equal(log.stopped, 0, 'the cancelled take never finishes');
  assert.equal(camera.clip.value, null);
});

test('leaving mid-countdown cancels the recording and takes no photo', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { log, startClip } = fakeRecorder();
  mountWithClip(startClip);
  await camera.startCamera();
  camera.capturePhoto();
  await flush();
  await advanceSeconds(t, 1);
  app.unmount();
  assert.equal(log.cancelled, 1);
  assert.equal(track.stopped, true);
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(drawn.length, 0);
  app = renderer.createApp({ setup: () => () => h('div') });
  app.mount({});
});

test('a recorder that cannot start still delivers the photo and explains the missing video', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { startClip } = fakeRecorder({ startFails: true });
  mountWithClip(startClip);
  await camera.startCamera();
  const session = camera.capturePhoto();
  await flush();
  await advanceSeconds(t, 3);
  await session;
  pendingBlob(new Blob(['photo'], { type: 'image/jpeg' }));
  assert.equal(camera.hasPhoto.value, true);
  assert.equal(camera.isCapturing.value, false, 'not stuck recording');
  assert.equal(camera.clip.value.status, 'unavailable');
  assert.match(camera.cameraStatus.value, /video/i);
  assert.match(camera.cameraStatus.value, /your photo is saved/, 'singular for a single photo');
});

test('an empty recording is reported as unavailable and the photo stays', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { startClip } = fakeRecorder({ emptyClip: true });
  mountWithClip(startClip);
  await camera.startCamera();
  const session = camera.capturePhoto();
  await flush();
  await advanceSeconds(t, 3);
  await session;
  pendingBlob(new Blob(['photo'], { type: 'image/jpeg' }));
  t.mock.timers.tick(2000);
  await flush();
  assert.equal(camera.clip.value.status, 'unavailable');
  assert.equal(camera.hasPhoto.value, true);
  assert.match(camera.photoUrl.value, /^blob:/);
});

test('grid and row clips are named after their layout', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const layout of ['grid', 'row']) {
    const { startClip } = fakeRecorder();
    mountWithClip(startClip, { shots: 4, layout });
    await camera.startCamera();
    const session = camera.capturePhoto();
    await flush();
    await advanceSeconds(t, 12);
    await session;
    await flush();
    await new Promise(resolve => setImmediate(resolve));
    pendingBlob(new Blob(['print'], { type: 'image/jpeg' }));
    t.mock.timers.tick(1000);
    await flush();
    assert.equal(camera.clipName(), `capturo-classic-${layout}.mp4`);
  }
});

async function shootClip(t, { shots = 1, timelapse }) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { startClip } = fakeRecorder();
  mountWithClip(startClip, { shots, timelapse });
  await camera.startCamera();
  const session = camera.capturePhoto();
  await flush();
  await advanceSeconds(t, shots * 3);
  await session;
  await flush();
  await new Promise(resolve => setImmediate(resolve));
  pendingBlob(new Blob(['print'], { type: 'image/jpeg' }));
  t.mock.timers.tick(2000);
  await flush();
}

test('the saved clip is the sped-up timelapse of the recording', async t => {
  const seen = [];
  let finishSpeedUp;
  const timelapse = blob => { seen.push(blob); return new Promise(resolve => { finishSpeedUp = () => resolve(new Blob(['fast'], { type: 'video/mp4' })); }); };
  await shootClip(t, { shots: 4, timelapse });
  assert.equal(seen.length, 1, 'speed-up runs once on the recorded clip');
  assert.equal(await seen[0].text(), 'clip');
  assert.equal(camera.clip.value.status, 'processing', 'still saving while it speeds up');
  finishSpeedUp();
  await flush();
  assert.equal(camera.clip.value.status, 'ready');
  assert.equal(await resolveObjectURL(camera.clip.value.url).text(), 'fast');
});

test('if the speed-up fails, the real-time clip is still offered', async t => {
  await shootClip(t, { timelapse: async () => { throw new Error('decode failed'); } });
  assert.equal(camera.clip.value.status, 'ready');
  assert.equal(await resolveObjectURL(camera.clip.value.url).text(), 'clip');
});

test('retaking while the timelapse renders discards its late result', async t => {
  let finishSpeedUp;
  const timelapse = () => new Promise(resolve => { finishSpeedUp = () => resolve(new Blob(['fast'], { type: 'video/mp4' })); });
  await shootClip(t, { timelapse });
  camera.retakePhoto();
  finishSpeedUp();
  await flush();
  assert.equal(camera.clip.value, null);
});
