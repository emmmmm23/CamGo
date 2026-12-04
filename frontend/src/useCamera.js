import { ref, computed, onBeforeUnmount, watch } from 'vue';
import { createStripCanvas, loadStripArtwork, stripDesigns, stripLayouts, supportsLayout } from './stripDesigns.js';
import { filterEffects } from './photoFilters.js';
import { clipExtension, makeStripClip, makeTimelapse, startClipRecording } from './motionClip.js';
export { filterEffects } from './photoFilters.js';

// Largest canvas phone browsers will create (iOS Safari caps area at 16.7 MP and each side at 16,384 px).
const MAX_CANVAS_AREA = 16_777_216, MAX_CANVAS_SIDE = 16_384;

export function useCamera(activeFilter, shotCount = ref(1), stripLayout = ref('strip'), dateStamp = ref(false), motionClip = ref(false), { startClip = startClipRecording, timelapse = makeTimelapse, stripClipMaker = makeStripClip, spareTakes = 2 } = {}) {
  const video = ref(null);
  const cameraStatus = ref('Choose your look, then enable your camera when you’re ready.');
  const cameraReady = ref(false);
  const isStarting = ref(false);
  const hasPhoto = ref(false);
  const photoUrl = ref('');
  const isSaving = ref(false);
  const isCapturing = ref(false);
  const countdown = ref(0);
  const shotsTaken = ref(0);
  const capturedShotCount = ref(1);
  const capturedLayout = ref('strip');
  const capturedAt = ref(null);
  const selectedStripDesign = ref('classic');
  const customCaption = ref(null);
  const stripPreviews = ref([]);
  const facingMode = ref('user');
  const canSwitchCamera = ref(false);
  // Motion clip of the current single-photo take: { status: 'recording' | 'processing' | 'ready' | 'unavailable', url?, extension? }.
  const clip = ref(null);
  // Video version of the printed strip, each slot playing its own take: { status: 'making' | 'ready' | 'failed', url?, extension? }.
  const stripClip = ref(null);
  const cameraFilter = computed(() => filterEffects[activeFilter.value] || 'none');
  let stream;
  let requestId = 0;
  let captureId = 0;
  let countdownTimer;
  let finishCountdown;
  let capturedStrip;
  let designRevision = 0;
  let renderedFilter;
  let comparison;
  let activeClip;
  // Kept beside photoUrl so Share can hand iOS a file without awaiting first (Safari drops the tap otherwise).
  let photoBlob;
  let clipTimer;
  // Real-time session clip and the second each take was shot, kept for the video strip.
  let clipSource, clipMoments, stripClipRun = 0;

  const printOptions = (capture, caption = customCaption.value) => ({
    date: dateStamp.value ? capture.takenAt : null,
    caption,
  });
  watch(dateStamp, () => { if (hasPhoto.value && capturedStrip?.count > 1) selectStripDesign(selectedStripDesign.value); });
  watch(activeFilter, () => {
    if (hasPhoto.value && activeFilter.value !== renderedFilter) selectStripDesign(selectedStripDesign.value);
  });

  function makePreviews(capture, effect, options) {
    return stripDesigns.filter(design => !(design.artwork || design.frame) || capture.artwork?.[design.id]).map(design => supportsLayout(design, capture.layout)
      ? { ...design, url: createStripCanvas(capture, design.id, 160, effect, options).toDataURL('image/jpeg', .8) }
      : { ...design, url: '', unavailable: true }).sort((a, b) => !!a.unavailable - !!b.unavailable);
  }

  function clearPhoto() {
    designRevision++;
    if (photoUrl.value) URL.revokeObjectURL(photoUrl.value);
    photoUrl.value = ''; hasPhoto.value = false; photoBlob = undefined;
    capturedStrip = undefined;
    comparison?.url.then(url => url && URL.revokeObjectURL(url));
    comparison = undefined;
    discardStripClip();
    stripPreviews.value = [];
    customCaption.value = null;
    selectedStripDesign.value = 'classic';
  }
  function stopCamera() {
    requestId++;
    cancelCapture();
    stream?.getTracks().forEach(track => track.stop());
    stream = undefined;
    if (video.value) video.value.srcObject = null;
    cameraReady.value = false;
    isStarting.value = false;
    isSaving.value = false;
    clearPhoto();
  }
  async function startCamera() {
    if (isStarting.value || cameraReady.value) return;
    clearPhoto(); cameraReady.value = false; isSaving.value = false;
    isStarting.value = true;
    cameraStatus.value = 'Allow camera access in your browser to get started.';
    const id = ++requestId;
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraStatus.value = 'Camera access is unavailable. Use HTTPS or localhost in a browser with camera support.';
      isStarting.value = false;
      return;
    }
    try {
      const incoming = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facingMode.value, width: { ideal: 4096 }, height: { ideal: 3072 }, aspectRatio: { ideal: 4 / 3 } }, audio: false });
      if (id !== requestId) { incoming.getTracks().forEach(track => track.stop()); return; }
      stream = incoming;
      incoming.getVideoTracks()[0].addEventListener('ended', () => {
        if (id !== requestId) return;
        if (isCapturing.value) cancelCapture();
        cameraReady.value = false;
        cameraStatus.value = 'Camera disconnected. Reconnect your camera, then enable it again.';
      }, { once: true });
      video.value.srcObject = incoming;
      await video.value.play();
      if (id !== requestId) return;
      cameraReady.value = true;
      cameraStatus.value = 'All set. Your selected filter is applied to this snap.';
      const devices = await navigator.mediaDevices.enumerateDevices?.().catch(() => []) || [];
      if (id === requestId) canSwitchCamera.value = devices.filter(device => device.kind === 'videoinput').length > 1;
    } catch (error) {
      if (id !== requestId) return;
      stream?.getTracks().forEach(track => track.stop()); stream = undefined;
      const messages = {
        NotAllowedError: 'Camera access was blocked. Allow it in your browser’s site settings, then try again.',
        NotFoundError: 'No camera was found. Connect a camera, then try again.',
        NotReadableError: 'Your camera may be in use by another app. Close that app and try again.',
      };
      cameraStatus.value = messages[error.name] || 'The camera could not start. Check your camera connection and try again.';
    } finally {
      if (id === requestId) isStarting.value = false;
    }
  }
  // Owned by one capture: cancelled with it, released with it, and its URL revoked when the take is discarded.
  function discardStripClip() {
    stripClipRun++;
    if (stripClip.value?.url) URL.revokeObjectURL(stripClip.value.url);
    stripClip.value = null;
  }
  function discardClip() {
    clearTimeout(clipTimer);
    clipSource = clipMoments = undefined;
    discardStripClip();
    activeClip?.cancel();
    activeClip = undefined;
    if (clip.value?.url) URL.revokeObjectURL(clip.value.url);
    clip.value = null;
  }
  async function finishClip(id, recording, moments) {
    if (id !== captureId || recording !== activeClip) return;
    clip.value = { status: 'processing' };
    let blob;
    try { blob = await recording.stop(); } catch { /* reported below as unavailable */ }
    if (id !== captureId || recording !== activeClip) return;
    if (blob?.size && moments.length > 1) { clipSource = blob; clipMoments = moments; }
    // Saved as a ~5.5-second timelapse; if that pass fails, the real-time clip is still worth keeping.
    if (blob?.size) blob = await timelapse(blob).catch(() => blob);
    if (id !== captureId || recording !== activeClip) return;
    activeClip = undefined;
    if (blob?.size) {
      clip.value = { status: 'ready', url: URL.createObjectURL(blob), extension: clipExtension(blob.type) };
    } else {
      clip.value = { status: 'unavailable' };
      if (hasPhoto.value) cameraStatus.value = 'Your photo is saved. The video clip couldn’t be made this time.';
    }
  }
  function cancelCapture() {
    captureId++;
    discardClip();
    clearTimeout(countdownTimer);
    finishCountdown?.();
    finishCountdown = undefined;
    countdown.value = 0;
    shotsTaken.value = 0;
    isCapturing.value = false;
    isSaving.value = false;
    cameraStatus.value = 'Session cancelled. Ready when you are.';
  }
  async function runCountdown(id) {
    for (let second = 3; second > 0; second--) {
      countdown.value = second;
      await new Promise(resolve => {
        finishCountdown = resolve;
        countdownTimer = setTimeout(resolve, 1000);
      });
      if (id !== captureId) return false;
    }
    finishCountdown = undefined;
    countdown.value = 0;
    return true;
  }
  async function capturePhoto() {
    if (!video.value?.videoWidth || !stream || !cameraReady.value || hasPhoto.value || isSaving.value || isCapturing.value) return;
    const count = [3, 4].includes(shotCount.value) ? shotCount.value : 1;
    // Spare takes are stacked under the printed rows, so people can swap a better one in afterwards.
    const takes = count === 1 ? 1 : count + spareTakes; // a single photo is one shot; only strips get spares
    // Shoot at the camera's full resolution, scaled down only as far as the stacked takes (borders included) must be to fit one canvas.
    const borderRatio = count > 1 ? .035 : 0;
    const spanWidth = video.value.videoWidth * (1 + 2 * borderRatio);
    const spanHeight = video.value.videoHeight * takes + video.value.videoWidth * borderRatio * (takes + 1);
    const fit = Math.min(1, Math.sqrt(.98 * MAX_CANVAS_AREA / (spanWidth * spanHeight)), .98 * MAX_CANVAS_SIDE / spanHeight, .98 * MAX_CANVAS_SIDE / spanWidth);
    const width = Math.round(video.value.videoWidth * fit);
    const height = Math.round(video.value.videoHeight * fit);
    const border = Math.round(width * borderRatio);
    const canvas = document.createElement('canvas');
    canvas.width = width + border * 2;
    canvas.height = height * takes + border * (takes + 1);
    const context = canvas.getContext('2d');
    if (!context) { cameraStatus.value = 'Photo capture is unavailable in this browser. Try another browser.'; return; }
    if (!('filter' in context) && cameraFilter.value !== 'none') {
      cameraStatus.value = 'Your browser cannot save these filters. Choose Original or use a browser with Canvas filter support.';
      return;
    }
    const id = ++captureId;
    const effect = cameraFilter.value;
    const mirror = facingMode.value === 'user';
    // One clip covers the whole session: every countdown, every still, and a second after the last one.
    const withClip = motionClip.value;
    const moments = [];
    let clipStart;
    isCapturing.value = true;
    shotsTaken.value = 0;
    try {
      if (withClip) {
        clip.value = { status: 'recording' };
        try {
          const recording = await startClip({ stream, effect, mirror });
          if (id !== captureId) { recording.cancel(); return; }
          activeClip = recording;
          clipStart = Date.now();
        } catch {
          if (id !== captureId) return;
          clip.value = { status: 'unavailable' };
        }
      }
      if (border) {
        context.fillStyle = '#fffdf4';
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      for (let shot = 0; shot < takes; shot++) {
        if (takes > 1 || withClip) {
          cameraStatus.value = takes > 1 ? `Get ready for take ${shot + 1} of ${takes}.` : 'Recording your motion clip. Smile at zero!';
          if (!await runCountdown(id)) return;
        }
        context.save();
        // The front camera saves mirrored, exactly as previewed; the rear camera never is.
        if (mirror) { context.translate(border + width, border + shot * (height + border)); context.scale(-1, 1); }
        else context.translate(border, border + shot * (height + border));
        context.drawImage(video.value, 0, 0, width, height);
        context.restore();
        if (activeClip) moments.push((Date.now() - clipStart) / 1000);
        shotsTaken.value = shot + 1;
      }
      // Keep rolling for the reaction (2 s brings a single photo's clip to ~5 s); the photo doesn't wait for it.
      if (activeClip) { const recording = activeClip; clipTimer = setTimeout(() => finishClip(id, recording, moments), count === 1 ? 2000 : 1000); }
      isCapturing.value = false;
      isSaving.value = true;
      cameraStatus.value = count > 1 ? 'Printing your strip…' : 'Printing your photo…';
      const layout = count > 1 && stripLayouts.some(item => item.id === stripLayout.value && item.counts.includes(count)) ? stripLayout.value : 'strip';
      const strip = { canvas, width, height, count, takes, takeOrder: Array.from({ length: takes }, (_, take) => take), border, layout, takenAt: new Date(), artwork: count > 1 ? await loadStripArtwork() : {} };
      if (id !== captureId) return;
      const options = printOptions(strip);
      const previews = count > 1 ? makePreviews(strip, effect, options) : [];
      const output = createStripCanvas(strip, 'classic', undefined, effect, options);
      output.toBlob(blob => {
        if (id !== captureId) return;
        isSaving.value = false;
        if (!blob) { cameraStatus.value = 'We couldn’t save that moment. Please try again.'; return; }
        clearPhoto(); photoUrl.value = URL.createObjectURL(blob); photoBlob = blob; hasPhoto.value = true;
        capturedShotCount.value = count;
        capturedLayout.value = layout;
        capturedAt.value = strip.takenAt;
        capturedStrip = strip;
        renderedFilter = activeFilter.value;
        stripPreviews.value = previews;
        cameraStatus.value = clip.value?.status === 'unavailable' ? `Your ${count > 1 ? 'prints are' : 'print is'} ready. The video clip isn’t available in this browser, but your ${count > 1 ? 'photos are' : 'photo is'} saved.`
          : count > 1 ? 'Your prints are ready. Pick a frame, then download your keepsake.'
          : 'Your print is ready. Download it or take another.';
      }, 'image/jpeg', .94);
    } catch {
      if (id !== captureId) return;
      discardClip();
      isCapturing.value = false;
      isSaving.value = false;
      countdown.value = 0;
      cameraStatus.value = 'We couldn’t capture that moment. Check your camera and try again.';
    }
  }
  function selectStripDesign(designId, { caption = customCaption.value, onSaved, onFail } = {}) {
    const design = stripDesigns.find(item => item.id === designId);
    if (!capturedStrip || !hasPhoto.value || !design || !supportsLayout(design, capturedStrip.layout)) return;
    const revision = ++designRevision;
    isSaving.value = true;
    cameraStatus.value = 'Applying your strip design…';
    const effect = cameraFilter.value;
    const filter = activeFilter.value;
    const failed = () => { onFail?.(); isSaving.value = false; activeFilter.value = renderedFilter; cameraStatus.value = 'That edit could not be saved. Your previous photo is still available. Try again.'; };
    try {
      const options = printOptions(capturedStrip, caption);
      const previews = capturedStrip.count > 1 ? makePreviews(capturedStrip, effect, options) : [];
      createStripCanvas(capturedStrip, designId, undefined, effect, options).toBlob(blob => {
        if (revision !== designRevision) return;
        if (!blob) { failed(); return; }
        const nextUrl = URL.createObjectURL(blob);
        URL.revokeObjectURL(photoUrl.value);
        photoUrl.value = nextUrl;
        photoBlob = blob;
        selectedStripDesign.value = designId;
        customCaption.value = caption;
        renderedFilter = filter;
        stripPreviews.value = previews;
        discardStripClip();
        isSaving.value = false;
        cameraStatus.value = capturedStrip.count > 1 ? `Your ${capturedStrip.layout} is ready. Download it or try another design or filter.` : 'Your photo is ready. Download it or try another filter.';
        onSaved?.();
      }, 'image/jpeg', .94);
    } catch { if (revision === designRevision) failed(); }
  }
  function changeLayout(layout) {
    const option = stripLayouts.find(item => item.id === layout);
    if (!capturedStrip || !hasPhoto.value || capturedStrip.count === 1 || !option?.counts.includes(capturedStrip.count) || layout === capturedStrip.layout) return;
    const previous = capturedStrip.layout;
    const restore = () => { capturedStrip.layout = previous; capturedLayout.value = previous; };
    capturedStrip.layout = capturedLayout.value = layout;
    const current = stripDesigns.find(design => design.id === selectedStripDesign.value);
    selectStripDesign(supportsLayout(current, layout) ? current.id : 'classic', { onFail: restore });
  }
  // Rearranges the takes in the original capture: order[slot] is the slot whose take goes there. The first `count` slots are printed;
  // the rest are spares. Reprints, and restores the old order if that fails.
  function reorderShots(order, { onFail } = {}) {
    const count = capturedStrip?.takes;
    if (!capturedStrip || !hasPhoto.value || count < 2 || order?.length !== count || new Set(order).size !== count || !order.every(slot => Number.isInteger(slot) && slot >= 0 && slot < count) || order.every((slot, index) => slot === index)) return false;
    const { canvas, width, height, border } = capturedStrip;
    const context = canvas.getContext('2d');
    const y = shot => border + shot * (height + border);
    const before = Array.from({ length: count }, (_, shot) => context.getImageData(border, y(shot), width, height));
    const paint = frames => { frames.forEach((frame, shot) => context.putImageData(frame, border, y(shot))); capturedStrip.order = (capturedStrip.order || 0) + 1; };
    const takeOrder = capturedStrip.takeOrder;
    paint(order.map(slot => before[slot]));
    capturedStrip.takeOrder = order.map(slot => takeOrder[slot]);
    selectStripDesign(selectedStripDesign.value, { onFail: () => { paint(before); capturedStrip.takeOrder = takeOrder; onFail?.(); } });
    return true;
  }
  // Each printed slot plays its take from 2 s before the shutter to 1 s after, in the current design, layout, and order.
  // shortcut: the clip keeps the filter it was recorded with; re-render from an unfiltered clip if filters must follow later edits.
  async function makeVideoStrip() {
    if (!capturedStrip || !hasPhoto.value || capturedStrip.count < 2 || !clipSource || ['making', 'ready'].includes(stripClip.value?.status) || isSaving.value) return;
    const strip = capturedStrip, designId = selectedStripDesign.value, options = printOptions(strip);
    const starts = strip.takeOrder.slice(0, strip.count).map(take => Math.max(0, clipMoments[take] - 2));
    stripClip.value = { status: 'making' };
    const run = ++stripClipRun;
    let frames, capture;
    const compose = videos => {
      if (!frames) {
        const { videoWidth: width, videoHeight: height } = videos[0];
        const border = Math.round(width * .035);
        frames = document.createElement('canvas');
        frames.width = width + border * 2;
        frames.height = height * strip.count + border * (strip.count + 1);
        capture = { ...strip, canvas: frames, width, height, border };
      }
      const context = frames.getContext('2d');
      videos.forEach((video, shot) => context.drawImage(video, capture.border, capture.border + shot * (capture.height + capture.border), capture.width, capture.height));
      // The clip already carries its filter and mirroring.
      return createStripCanvas(capture, designId, undefined, 'none', options);
    };
    try {
      const blob = await stripClipMaker(clipSource, starts, compose);
      if (run !== stripClipRun) return;
      stripClip.value = { status: 'ready', url: URL.createObjectURL(blob), extension: clipExtension(blob.type) };
    } catch {
      if (run === stripClipRun) stripClip.value = { status: 'failed' };
    }
  }
  function stripClipName() { return downloadName().replace(/\.jpg$/, `-video.${stripClip.value?.extension || 'webm'}`); }
  // Unfiltered render of the current frame and layout, for hold-to-compare. Never replaces the finished photo.
  function renderComparison() {
    if (!capturedStrip || !hasPhoto.value) return Promise.resolve('');
    const key = JSON.stringify([selectedStripDesign.value, capturedStrip.layout, dateStamp.value, customCaption.value, capturedStrip.order]);
    if (comparison?.key === key) return comparison.url;
    comparison?.url.then(url => url && URL.revokeObjectURL(url));
    const revision = designRevision;
    const url = new Promise(resolve => {
      try {
        createStripCanvas(capturedStrip, selectedStripDesign.value, undefined, 'none', printOptions(capturedStrip)).toBlob(blob => resolve(blob && revision === designRevision ? URL.createObjectURL(blob) : ''), 'image/jpeg', .9);
      } catch { resolve(''); }
    });
    comparison = { key, url };
    url.then(result => { if (!result && comparison?.url === url) comparison = undefined; });
    return url;
  }
  async function switchCamera() {
    if (!cameraReady.value || isStarting.value || isCapturing.value || isSaving.value || hasPhoto.value) return;
    const previous = facingMode.value;
    requestId++;
    stream?.getTracks().forEach(track => track.stop());
    stream = undefined;
    cameraReady.value = false;
    facingMode.value = previous === 'user' ? 'environment' : 'user';
    await startCamera();
    if (cameraReady.value) return;
    const message = cameraStatus.value;
    facingMode.value = previous;
    await startCamera();
    if (cameraReady.value) cameraStatus.value = `${message} Still using your current camera.`;
  }
  function canShare() {
    try { return !!navigator.canShare?.({ files: [new File([''], 'capturo.jpg', { type: 'image/jpeg' })] }); } catch { return false; }
  }
  async function sharePhoto() {
    if (!hasPhoto.value || isSaving.value || !photoBlob) return;
    try {
      await navigator.share({ files: [new File([photoBlob], downloadName(), { type: 'image/jpeg' })], title: 'Capturo' });
    } catch (error) {
      if (error?.name !== 'AbortError') cameraStatus.value = 'We couldn’t share that one. Download it instead, then share it from your photos.';
    }
  }
  function downloadName() { return capturedShotCount.value > 1 ? `capturo-${selectedStripDesign.value}-${capturedLayout.value}.jpg` : 'capturo-moment.jpg'; }
  function clipName() { return downloadName().replace(/jpg$/, clip.value?.extension || 'webm'); }
  function retakePhoto() { cancelCapture(); clearPhoto(); cameraStatus.value = cameraReady.value ? 'Ready for one more take.' : 'Enable your camera to take another.'; }
  // iOS pauses the preview (or ends the track) when the app is backgrounded; pick it back up on return.
  function resumeCamera() {
    if (document.visibilityState !== 'visible' || isStarting.value) return;
    if (stream?.getVideoTracks()[0]?.readyState === 'ended') { if (!hasPhoto.value && !isCapturing.value) { stream = undefined; cameraReady.value = false; startCamera(); } return; }
    if (cameraReady.value && video.value?.paused) video.value.play()?.catch(() => {});
  }
  window.addEventListener('pagehide', stopCamera);
  document.addEventListener('visibilitychange', resumeCamera);
  onBeforeUnmount(() => { window.removeEventListener('pagehide', stopCamera); document.removeEventListener('visibilitychange', resumeCamera); stopCamera(); });
  return { spareTakes, stripClip, makeVideoStrip, stripClipName, video, cameraStatus, cameraReady, isStarting, hasPhoto, photoUrl, isSaving, isCapturing, countdown, shotsTaken, capturedShotCount, capturedLayout, capturedAt, downloadName, clip, clipName, selectedStripDesign, customCaption, stripPreviews, cameraFilter, facingMode, canSwitchCamera, startCamera, switchCamera, canShare, sharePhoto, stopCamera, capturePhoto, cancelCapture, retakePhoto, selectStripDesign, changeLayout, reorderShots, renderComparison };
}
