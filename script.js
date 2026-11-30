const filters = {
  original: 'none',
  vintage: 'sepia(.32) saturate(.8) contrast(.95) brightness(1.04)',
  mono: 'grayscale(1) contrast(1.12)',
  sepia: 'sepia(.95) saturate(.7)',
  faded: 'contrast(.78) saturate(.65) brightness(1.12)',
};
let activeFilter = 'original';
let frameName = 'Cream frame';
function updateLookStatus() {
  document.querySelector('#look-status').textContent = `${document.querySelector('.filter-button.selected').textContent} · ${frameName}`;
}
document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
  activeFilter = button.dataset.filter;
  document.querySelectorAll('[data-filter]').forEach(item => {
    const selected = item === button;
    item.classList.toggle('selected', selected);
    item.setAttribute('aria-pressed', String(selected));
  });
  document.querySelector('#look-image').className = `filter-${activeFilter}`;
  updateLookStatus();
}));
document.querySelectorAll('[data-color]').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('[data-color]').forEach(item => {
    const selected = item === button;
    item.classList.toggle('selected', selected);
    item.setAttribute('aria-pressed', String(selected));
  });
  document.querySelector('#preview-print').style.background = button.dataset.color;
  frameName = button.getAttribute('aria-label');
  updateLookStatus();
}));
const dialog = document.querySelector('#camera-dialog');
const video = document.querySelector('#camera-video');
const capture = document.querySelector('#capture-button');
const retake = document.querySelector('#retake-button');
const download = document.querySelector('#download-button');
const captured = document.querySelector('#captured-image');
const status = document.querySelector('#camera-status');
let stream;
let requestId = 0;
let photoUrl;
function clearPhoto() {
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = undefined;
  captured.removeAttribute('src');
  download.removeAttribute('href');
}
function stopCamera() {
  requestId++;
  stream?.getTracks().forEach(track => track.stop());
  stream = undefined;
  video.srcObject = null;
  clearPhoto();
}
async function openCamera() {
  if (dialog.open) return;
  dialog.showModal();
  clearPhoto();
  captured.hidden = true; video.hidden = false;
  capture.hidden = false; capture.disabled = true;
  retake.hidden = true; download.hidden = true;
  status.textContent = 'Allow camera access in your browser to get started.';
  const id = ++requestId;
  if (!navigator.mediaDevices?.getUserMedia) {
    status.textContent = 'Camera access is unavailable. Open Capturo on HTTPS or localhost in a browser with camera support.';
    return;
  }
  try {
    const incoming = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
    if (!dialog.open || id !== requestId) { incoming.getTracks().forEach(track => track.stop()); return; }
    stream = incoming;
    video.srcObject = stream;
    video.style.filter = filters[activeFilter];
    await video.play();
    if (!dialog.open || id !== requestId) return;
    capture.disabled = false;
    status.textContent = 'All set. Your selected filter is applied to this snap.';
  } catch (error) {
    if (!dialog.open || id !== requestId) return;
    stream?.getTracks().forEach(track => track.stop());
    stream = undefined;
    const messages = {
      NotAllowedError: 'Camera access was blocked. Allow it in your browser’s site settings, then close and reopen the camera.',
      NotFoundError: 'No camera was found. Connect a camera, then close and reopen this window.',
      NotReadableError: 'Your camera may be in use by another app. Close that app and try again.',
    };
    status.textContent = messages[error.name] || 'The camera could not start. Check your camera connection and try again.';
  }
}
document.querySelectorAll('[data-camera]').forEach(button => button.addEventListener('click', openCamera));
document.querySelector('#close-camera').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', stopCamera);
dialog.addEventListener('click', event => { if (event.target === dialog) { const box = dialog.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close(); } });
window.addEventListener('pagehide', stopCamera);
capture.addEventListener('click', () => {
  if (!video.videoWidth || !stream) return;
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  const context = canvas.getContext('2d');
  context.filter = filters[activeFilter];
  context.translate(canvas.width, 0); context.scale(-1, 1);
  context.drawImage(video, 0, 0);
  const id = requestId;
  capture.disabled = true;
  canvas.toBlob(blob => {
    if (!dialog.open || id !== requestId) return;
    if (!blob) { capture.disabled = false; status.textContent = 'We couldn’t save that snap. Please try again.'; return; }
    clearPhoto();
    photoUrl = URL.createObjectURL(blob);
    captured.src = photoUrl; download.href = photoUrl;
    captured.hidden = false; video.hidden = true; capture.hidden = true;
    retake.hidden = false; download.hidden = false;
    status.textContent = 'A moment worth keeping. Download it or take another.';
  }, 'image/jpeg', .94);
});
retake.addEventListener('click', () => {
  clearPhoto(); captured.hidden = true; video.hidden = false;
  capture.hidden = false; capture.disabled = false; retake.hidden = true; download.hidden = true;
  status.textContent = 'Ready for one more take.';
});
