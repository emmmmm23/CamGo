import { drawPhotoFinish } from './photoFilters.js';

// Preference order: MP4 plays almost everywhere; WebM is the common fallback.
const clipFormats = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

export function pickClipFormat(isTypeSupported) {
  return clipFormats.find(type => { try { return isTypeSupported(type); } catch { return false; } }) || '';
}
export function clipExtension(mimeType) { return /mp4/i.test(mimeType) ? 'mp4' : 'webm'; }
export function clipSupported() {
  return typeof window !== 'undefined' && typeof window.MediaRecorder === 'function'
    && typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}
// Timelapse speed that fits a session into about 5.5 seconds; 16× is the browser's playback ceiling.
export function timelapseRate(seconds, target = 5.5) {
  if (!Number.isFinite(seconds) || seconds <= target * 1.05) return 1;
  return Math.min(16, seconds / target);
}

// Weak phones (few cores or little memory) record smaller and slower so the booth stays smooth.
export function lowPowerDevice(nav = typeof navigator === 'undefined' ? {} : navigator) {
  return (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory || 8) <= 4;
}
// Skips frames while the last one was expensive: a frame that took `cost` ms blocks the next for 3×cost,
// so recording never takes more than about a third of the main thread, however slow the phone is.
export function throttledFrames(draw, now = () => performance.now()) {
  let next = -Infinity;
  return () => {
    const start = now();
    if (start < next) return false;
    draw();
    next = start + (now() - start) * 3;
    return true;
  };
}

// Records a canvas while `draw` repaints it on a timer (not requestAnimationFrame, which stops in hidden views).
function recordCanvas(canvas, draw, fps) {
  const frame = throttledFrames(draw);
  frame();
  const timer = setInterval(frame, 1000 / fps);
  const output = canvas.captureStream(fps);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    clearInterval(timer);
    output.getTracks().forEach(track => track.stop());
  };
  try {
    const mimeType = pickClipFormat(type => MediaRecorder.isTypeSupported(type));
    // About 4 bits per pixel per second: ~1.6 Mbps at 640×360, plenty for a phone keepsake and light to encode.
    const videoBitsPerSecond = Math.max(600_000, Math.min(2_500_000, Math.round(canvas.width * canvas.height * 7)));
    const recorder = new MediaRecorder(output, { ...(mimeType && { mimeType }), videoBitsPerSecond });
    const chunks = [];
    recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
    const finished = new Promise((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'video/webm' }));
      recorder.onerror = event => reject(event.error || new Error('Recording failed.'));
    });
    finished.catch(() => {});
    recorder.start(250);
    return {
      stop() {
        if (recorder.state !== 'inactive') recorder.stop();
        return finished.finally(release);
      },
      cancel() {
        recorder.ondataavailable = null;
        if (recorder.state !== 'inactive') { try { recorder.stop(); } catch { /* already stopping */ } }
        release();
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  // Even dimensions keep H.264 encoders happy.
  canvas.width = Math.round(width / 2) * 2;
  canvas.height = Math.round(height / 2) * 2;
  return canvas;
}

// Records the live camera through a canvas so the clip carries the same filter, finish, and mirroring as the still.
// Video only: the camera stream is reused and no microphone is ever requested.
export async function startClipRecording({ stream, effect = 'none', mirror = false, fps = lowPowerDevice() ? 20 : 24, maxWidth = lowPowerDevice() ? 480 : 640 }) {
  if (!clipSupported() || !stream) throw new Error('Video recording is not supported here.');
  const source = document.createElement('video');
  source.muted = true;
  source.playsInline = true;
  source.srcObject = stream;
  const releaseSource = () => { source.pause(); source.srcObject = null; };
  try {
    await source.play();
    const scale = Math.min(1, maxWidth / source.videoWidth);
    const canvas = makeCanvas(source.videoWidth * scale, source.videoHeight * scale);
    const { width, height } = canvas;
    const context = canvas.getContext('2d');
    const recording = recordCanvas(canvas, () => {
      context.save();
      if ('filter' in context) context.filter = effect;
      if (mirror) { context.translate(width, 0); context.scale(-1, 1); }
      context.drawImage(source, 0, 0, width, height);
      context.restore();
      drawPhotoFinish(context, 0, 0, width, height, effect);
    }, fps);
    return {
      stop: () => recording.stop().finally(releaseSource),
      cancel() { recording.cancel(); releaseSource(); },
    };
  } catch (error) {
    releaseSource();
    throw error;
  }
}

function waitFor(video, name, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${name}.`)), ms);
    video.addEventListener(name, () => { clearTimeout(timer); resolve(); }, { once: true });
  });
}

// Plays one copy of the session clip per strip slot, each from its own start (seconds), and records `compose(videos)`,
// a canvas that lays the current frames into the strip, for `seconds`. Scaled to fit `maxSide` for the encoder.
export async function makeStripClip(blob, starts, compose, { seconds = 3, fps = lowPowerDevice() ? 20 : 24, maxSide = lowPowerDevice() ? 960 : 1280 } = {}) {
  const url = URL.createObjectURL(blob);
  const videos = starts.map(() => Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto', src: url }));
  let recording;
  try {
    await Promise.all(videos.map(async (video, index) => {
      await waitFor(video, 'loadedmetadata', 5000);
      video.currentTime = starts[index];
      await waitFor(video, 'seeked', 5000);
    }));
    const first = compose(videos);
    const scale = Math.min(1, maxSide / Math.max(first.width, first.height));
    const canvas = makeCanvas(first.width * scale, first.height * scale);
    const context = canvas.getContext('2d');
    recording = recordCanvas(canvas, () => context.drawImage(compose(videos), 0, 0, canvas.width, canvas.height), fps);
    await Promise.all(videos.map(video => video.play()));
    await new Promise(resolve => setTimeout(resolve, seconds * 1000));
    const clip = await recording.stop();
    recording = undefined;
    if (!clip.size) throw new Error('The video strip came out empty.');
    return clip;
  } catch (error) {
    recording?.cancel();
    throw error;
  } finally {
    videos.forEach(video => { video.pause(); video.removeAttribute('src'); video.load(); });
    URL.revokeObjectURL(url);
  }
}

// Turns a real-time clip into a ~5.5-second timelapse by replaying it fast into a fresh recording.
// Returns the original clip when it is already short or the browser can't replay it.
export async function makeTimelapse(blob, { target = 5.5, fps = lowPowerDevice() ? 20 : 24 } = {}) {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  const once = (name, ms) => waitFor(video, name, ms);
  let recording;
  try {
    await once('loadedmetadata', 5000);
    let seconds = video.duration;
    if (!Number.isFinite(seconds)) {
      // MediaRecorder files often omit their duration until the end has been seen.
      video.currentTime = 1e9;
      await once('seeked', 5000);
      seconds = video.duration;
      video.currentTime = 0;
      await once('seeked', 5000);
    }
    const rate = timelapseRate(seconds, target);
    if (rate === 1) return blob;
    const canvas = makeCanvas(video.videoWidth, video.videoHeight);
    const context = canvas.getContext('2d');
    video.playbackRate = rate;
    recording = recordCanvas(canvas, () => context.drawImage(video, 0, 0, canvas.width, canvas.height), fps);
    const ended = once('ended', (seconds / rate) * 1000 * 3 + 3000);
    await video.play();
    await ended;
    const fast = await recording.stop();
    return fast.size ? fast : blob;
  } catch (error) {
    recording?.cancel();
    throw error;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
