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

// Records the live camera through a canvas so the clip carries the same filter, finish, and mirroring as the still.
// Video only: the camera stream is reused and no microphone is ever requested.
export async function startClipRecording({ stream, effect = 'none', mirror = false, fps = 30, maxWidth = 960 }) {
  if (!clipSupported() || !stream) throw new Error('Video recording is not supported here.');
  const source = document.createElement('video');
  source.muted = true;
  source.playsInline = true;
  source.srcObject = stream;
  let frame, output;
  const release = () => {
    clearInterval(frame);
    output?.getTracks().forEach(track => track.stop());
    source.pause();
    source.srcObject = null;
  };
  try {
    await source.play();
    const scale = Math.min(1, maxWidth / source.videoWidth);
    // Even dimensions keep H.264 encoders happy.
    const width = Math.round(source.videoWidth * scale / 2) * 2, height = Math.round(source.videoHeight * scale / 2) * 2;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    const draw = () => {
      context.save();
      if ('filter' in context) context.filter = effect;
      if (mirror) { context.translate(width, 0); context.scale(-1, 1); }
      context.drawImage(source, 0, 0, width, height);
      context.restore();
      drawPhotoFinish(context, 0, 0, width, height, effect);
    };
    draw();
    // A timer, not requestAnimationFrame: rAF stops in hidden or backgrounded views and would leave a one-frame clip.
    frame = setInterval(draw, 1000 / fps);
    output = canvas.captureStream(fps);
    const mimeType = pickClipFormat(type => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(output, { ...(mimeType && { mimeType }), videoBitsPerSecond: 2_500_000 });
    const chunks = [];
    recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
    const finished = new Promise((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'video/webm' }));
      recorder.onerror = event => reject(event.error || new Error('Recording failed.'));
    });
    finished.catch(() => {});
    recorder.start(250);
    let released = false;
    const end = () => { if (!released) { released = true; release(); } };
    return {
      stop() {
        if (recorder.state !== 'inactive') recorder.stop();
        return finished.finally(end);
      },
      cancel() {
        recorder.ondataavailable = null;
        if (recorder.state !== 'inactive') { try { recorder.stop(); } catch { /* already stopping */ } }
        end();
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}
