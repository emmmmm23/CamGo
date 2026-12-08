<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import BrandLogo from './BrandLogo.vue';
import FilterFinish from './FilterFinish.vue';
import { photoFilters as filters } from '../photoFilters.js';
import { filterEffects, useCamera } from '../useCamera.js';
import { recommendFilters } from '../filterRecommendations.js';
import { formatStampDate, stripLayouts } from '../stripDesigns.js';
import { fitGrid } from '../fitGrid.js';
import { clipSupported } from '../motionClip.js';
import { playPrinterSound, unlockPrinterSound } from '../printerSound.js';
import { animate, createTimeline, spring, stagger, utils } from 'animejs';

const props = defineProps({ initialFilter: { type: String, default: 'original' } });
const activeFilter = ref(Object.hasOwn(filterEffects, props.initialFilter) ? props.initialFilter : 'original');
watch(() => props.initialFilter, id => { if (Object.hasOwn(filterEffects, id)) setFilter(id); });
const selectedLook = computed(() => filters.find(filter => filter.id === activeFilter.value));
const heading = ref(null);
const page = ref(null);
const stageFrame = ref(null);
const confettiLayer = ref(null);
const countNumber = ref(null);
const marqueeText = 'Capturo photo booth';
// Motion is a reward, not a requirement: every Anime.js moment is skipped under reduced motion.
const motionQuery = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
const calm = () => !!motionQuery?.matches;
const bouncy = spring({ bounce: .45, duration: 520 });
const confettiColors = ['#a23f2e', '#d9b873', '#334d40', '#efe4cc', '#c98a7d', '#8a6f4e'];
function confettiBurst() {
  const layer = confettiLayer.value;
  if (!layer || calm()) return;
  const pieces = Array.from({ length: 40 }, (_, index) => {
    const piece = document.createElement('i');
    piece.style.background = confettiColors[index % confettiColors.length];
    if (index % 3 === 0) piece.style.borderRadius = '50%';
    layer.append(piece);
    return piece;
  });
  animate(pieces, {
    x: () => utils.random(-260, 260),
    y: [{ to: () => utils.random(-200, -60), duration: 420, ease: 'outQuad' }, { to: () => utils.random(180, 360), duration: () => utils.random(700, 1100), ease: 'inQuad' }],
    rotate: () => utils.random(-540, 540),
    scale: [{ from: .2, to: () => utils.random(8, 13) / 10, duration: 250 }],
    opacity: [{ to: 1, duration: 100 }, { to: 0, delay: 900, duration: 400 }],
    delay: stagger(8),
    onComplete: () => pieces.forEach(piece => piece.remove()),
  });
}

// One visual choice for photo count and arrangement.
const formats = [
  { id: 'single', count: 1, layout: 'strip', name: 'Single', note: '1 photo' },
  { id: 'strip-3', count: 3, layout: 'strip', name: 'Strip', note: '3 photos' },
  { id: 'strip-4', count: 4, layout: 'strip', name: 'Strip', note: '4 photos' },
  { id: 'grid-4', count: 4, layout: 'grid', name: 'Grid', note: '4 photos' },
  { id: 'row-3', count: 3, layout: 'row', name: 'Row', note: '3 photos' },
  { id: 'row-4', count: 4, layout: 'row', name: 'Row', note: '4 photos' },
];
const shotCount = ref(4);
const stripLayout = ref('strip');
const dateStamp = ref(true);
const motionClip = ref(false);
const canRecordClip = clipSupported();
const format = computed(() => formats.find(item => item.count === shotCount.value && (item.count === 1 || item.layout === stripLayout.value)));
function chooseFormat(item) { shotCount.value = item.count; stripLayout.value = item.layout; }

const { video, cameraStatus, cameraReady, isStarting, hasPhoto, photoUrl, isSaving, isCapturing, countdown, shotsTaken, capturedShotCount, capturedLayout, capturedAt, downloadName, clip, clipName, selectedStripDesign, customCaption, stripPreviews, cameraFilter, facingMode, canSwitchCamera, startCamera, switchCamera, canShare, sharePhoto, capturePhoto, cancelCapture, retakePhoto, selectStripDesign, changeLayout, reorderShots, renderComparison, spareTakes, stripClip, makeVideoStrip, stripClipName } = useCamera(activeFilter, shotCount, stripLayout, dateStamp, motionClip);

const step = computed(() => hasPhoto.value ? 3 : isCapturing.value || isSaving.value ? 2 : 1);
const layoutWords = { strip: 'strip', grid: 'grid', row: 'row' };
const summary = computed(() => {
  const count = hasPhoto.value ? capturedShotCount.value : shotCount.value;
  return count === 1 ? 'Single photo' : `${count}-photo ${layoutWords[hasPhoto.value ? capturedLayout.value : stripLayout.value]}`;
});
const editingStrip = computed(() => hasPhoto.value && capturedShotCount.value > 1);
const editorTab = ref('frames');
const panel = computed(() => editingStrip.value ? editorTab.value : 'filters');
const editorTabs = [{ id: 'frames', name: 'Frames' }, { id: 'photos', name: 'Photos' }, { id: 'filters', name: 'Filters' }, { id: 'layout', name: 'Layout' }];
function stepTab(by) {
  const index = Math.max(0, Math.min(editorTabs.length - 1, editorTabs.findIndex(tab => tab.id === editorTab.value) + by));
  editorTab.value = editorTabs[index].id;
  nextTick(() => document.getElementById(`tab-${editorTab.value}`)?.focus());
}
const recommendations = computed(() => editingStrip.value ? recommendFilters(selectedStripDesign.value) : []);
const recommendedIds = computed(() => recommendations.value.map(pick => pick.id));
const orderedFilters = computed(() => [...filters].sort((a, b) => (recommendedIds.value.indexOf(a.id) + 1 || 99) - (recommendedIds.value.indexOf(b.id) + 1 || 99)));
const selectedDesign = computed(() => stripPreviews.value.find(design => design.id === selectedStripDesign.value));
const selectedDesignName = computed(() => selectedDesign.value?.name || 'this frame');
const captionOpen = ref(false);
const captionDraft = ref('');
const captionError = ref('');
const captionButton = ref(null);
const captionField = ref(null);
const captionForm = ref(null);
const captionLimit = 60;

function closeCaption() {
  captionOpen.value = false;
  nextTick(() => captionButton.value?.focus());
}
function toggleCaption() {
  if (captionOpen.value) { closeCaption(); return; }
  captionDraft.value = customCaption.value ?? selectedDesign.value.caption;
  captionError.value = '';
  captionOpen.value = true;
}
watch(captionOpen, async (open, previous, onCleanup) => {
  if (!open) return;
  await nextTick();
  if (!captionOpen.value || !captionField.value) return;
  captionField.value.focus();
  captionField.value.select();
  if (calm()) return;
  const entrance = animate(captionForm.value, { opacity: [0, 1], y: [-4, 0], duration: 160, ease: 'outQuad' });
  onCleanup(() => entrance.revert());
}, { flush: 'post' });
watch([hasPhoto, selectedStripDesign], () => { captionOpen.value = false; });

function applyCaption(value) {
  if (isSaving.value) return;
  if (value === selectedDesign.value.caption) value = null;
  if (value === customCaption.value) { closeCaption(); return; }
  captionError.value = '';
  selectStripDesign(selectedStripDesign.value, {
    caption: value,
    onSaved() { kept.value = false; justSaved.value = false; closeCaption(); },
    onFail() { captionError.value = 'Couldn’t save the caption. Try again.'; },
  });
}
const layoutChoices = computed(() => stripLayouts.filter(item => item.counts.includes(capturedShotCount.value)));
const isCoarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

// Small frames of the user's own camera: filter thumbnails and the shot tray.
const snapshot = ref('/assets/portrait.jpg');
const shotThumbs = ref([]);
// Takes shot per session: what the print needs plus the spares people can swap in afterwards.
const plannedTakes = computed(() => { const count = hasPhoto.value ? capturedShotCount.value : [3, 4].includes(shotCount.value) ? shotCount.value : 1; return count === 1 ? 1 : count + spareTakes; });
function grabFrame(width) {
  const source = video.value;
  if (!source?.videoWidth) return '';
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round(width * source.videoHeight / source.videoWidth);
  const context = canvas.getContext('2d');
  if (!context) return '';
  if (facingMode.value === 'user') { context.translate(width, 0); context.scale(-1, 1); }
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', .7);
}
let snapshotTimer, firstSnapshot;
watch(cameraReady, ready => {
  clearInterval(snapshotTimer); clearTimeout(firstSnapshot);
  if (!ready) return;
  const refresh = () => { if (!isCapturing.value && !hasPhoto.value) snapshot.value = grabFrame(160) || snapshot.value; };
  firstSnapshot = setTimeout(refresh, 500);
  snapshotTimer = setInterval(refresh, 3000);
});
const thumbSource = computed(() => (hasPhoto.value && shotThumbs.value[shotOrder.value[0] ?? 0]) || snapshot.value);

const flashKey = ref(0);
watch(shotsTaken, (taken, previous) => {
  if (!taken) { if (!hasPhoto.value) shotThumbs.value = []; return; }
  if (taken > previous) {
    shotThumbs.value = [...shotThumbs.value.slice(0, taken - 1), grabFrame(120)];
    flashKey.value++;
  }
});
watch(hasPhoto, value => {
  if (value) { editorTab.value = 'frames'; kept.value = false; showHint(); }
  else { shotThumbs.value = []; confirmRetake.value = false; }
});

// The viewfinder takes the real shape of the camera or the print, so it fills the stage without thick bars.
const videoRatio = ref(4 / 3);
const printRatio = ref(3 / 4);
const frameRatio = computed(() => hasPhoto.value ? printRatio.value : cameraReady.value ? videoRatio.value : 4 / 3);
function onVideoMeta() { const source = video.value; if (source?.videoWidth) videoRatio.value = source.videoWidth / source.videoHeight; }
function onPrintLoad(event) { const print = event.target; if (print.naturalWidth) printRatio.value = print.naturalWidth / print.naturalHeight; nextTick(placeSlot); }
// The print slot sits right on top of the print and is just wider than it, like the mouth of a real booth printer.
function placeSlot() {
  const frame = stageFrame.value, finder = frame?.querySelector('.booth-viewfinder.is-print'), slot = frame?.querySelector('.print-slot');
  if (!finder || !slot) return;
  const outer = frame.getBoundingClientRect(), inner = finder.getBoundingClientRect();
  Object.assign(slot.style, { left: `${inner.left - outer.left + inner.width / 2}px`, top: `${inner.top - outer.top - 5}px`, width: `${inner.width + 16}px` });
}

// Filter stepping: swipe on the stage, arrow keys, or the Effects grid.
const filterToast = ref('');
let toastTimer;
function setFilter(id) {
  if (isCapturing.value || (hasPhoto.value && isSaving.value) || activeFilter.value === id) return;
  activeFilter.value = id;
  filterToast.value = filters.find(filter => filter.id === id).name;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { filterToast.value = ''; }, 1100);
}
function stepFilter(direction) {
  const index = filters.findIndex(filter => filter.id === activeFilter.value);
  setFilter(filters[(index + direction + filters.length) % filters.length].id);
}

// Effects and Layout open over the stage, one at a time, like a photo booth's own buttons.
const effectsOpen = ref(false);
const layoutOpen = ref(false);
const effectsButton = ref(null);
const layoutButton = ref(null);
const effectsGrid = ref(null);
const layoutGrid = ref(null);
const busy = () => isCapturing.value || (hasPhoto.value && isSaving.value);
function toggleEffects() { if (busy()) return; layoutOpen.value = false; effectsOpen.value = !effectsOpen.value; }
function toggleLayout() { if (busy() || hasPhoto.value) return; effectsOpen.value = false; layoutOpen.value = !layoutOpen.value; }
function pickEffect(id) { setFilter(id); effectsOpen.value = false; }
function pickFormat(item, event) {
  chooseFormat(item);
  const card = event?.currentTarget;
  // Closing never waits on the animation, so a slow device can't leave the chooser stuck open.
  setTimeout(() => { layoutOpen.value = false; }, calm() ? 0 : 240);
  if (!calm() && card) animate(card, { scale: [.9, 1], ease: bouncy });
}
function popIn(container, selector, grid) {
  const items = container.querySelectorAll(selector);
  if (calm() || !items.length) return;
  animate(items, { scale: [.86, 1], opacity: [0, 1], y: [14, 0], ease: bouncy, delay: stagger(28, { grid, from: 'center' }), onComplete: () => items.forEach(item => item.style.removeProperty('transform')) });
}
// Size the effects grid so every preview keeps the camera's shape and is as large as the stage allows.
const effectsFit = ref({ cols: 4, cellWidth: 200, gap: 14 });
const effectsRatio = computed(() => (cameraReady.value || hasPhoto.value ? videoRatio.value : 4 / 3));
function fitEffects() {
  const frame = stageFrame.value;
  if (!frame) return;
  const narrow = frame.clientWidth < 520;
  const gap = narrow ? 8 : 14, label = 34, pad = narrow ? 18 : 30;
  const width = frame.clientWidth - pad, height = frame.clientHeight - pad;
  effectsFit.value = { ...fitGrid({ width, height, count: filters.length, ratio: effectsRatio.value, gap, label, minCell: narrow ? 100 : 110 }), gap };
}
let stageResize;
watch(effectsOpen, async open => {
  if (!open) { if (!layoutOpen.value) effectsButton.value?.focus({ preventScroll: true }); return; }
  fitEffects();
  await nextTick();
  const grid = effectsGrid.value;
  if (!grid) return;
  const stream = video.value?.srcObject;
  grid.querySelectorAll('video').forEach(cell => { cell.srcObject = stream; cell.play?.().catch(() => {}); });
  grid.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  const { cols } = effectsFit.value;
  popIn(grid, '.effect-cell', [cols, Math.ceil(filters.length / cols)]);
});
watch(layoutOpen, async open => {
  if (!open) { if (!effectsOpen.value) layoutButton.value?.focus({ preventScroll: true }); return; }
  await nextTick();
  if (!layoutGrid.value) return;
  layoutGrid.value.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  popIn(layoutGrid.value, '.format-card');
});
watch(isCapturing, shooting => { if (shooting) { effectsOpen.value = false; layoutOpen.value = false; } });
watch(hasPhoto, () => { effectsOpen.value = false; layoutOpen.value = false; });

// Hold to compare with the unfiltered photo.
const comparing = ref(false);
const compareUrl = ref('');
async function startCompare() {
  if (!hasPhoto.value || isSaving.value || activeFilter.value === 'original') return;
  comparing.value = true;
  const url = await renderComparison();
  if (comparing.value) compareUrl.value = url;
}
function endCompare() { comparing.value = false; compareUrl.value = ''; }
const hintVisible = ref(false);
let hintTimer;
function showHint() { hintVisible.value = true; clearTimeout(hintTimer); hintTimer = setTimeout(() => { hintVisible.value = false; }, 5000); }

let gesture;
function onPointerDown(event) {
  if (event.target.closest('button, a, video.booth-clip') || effectsOpen.value || layoutOpen.value || !(cameraReady.value || hasPhoto.value) || isCapturing.value) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, hold: hasPhoto.value ? setTimeout(startCompare, 200) : undefined };
}
function onPointerMove(event) {
  if (!gesture || event.pointerId !== gesture.id) return;
  if (Math.abs(event.clientX - gesture.x) > 10 || Math.abs(event.clientY - gesture.y) > 10) { clearTimeout(gesture.hold); endCompare(); }
}
function onPointerUp(event) {
  if (!gesture || event.pointerId !== gesture.id) return;
  clearTimeout(gesture.hold);
  const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) { stepFilter(dx < 0 ? 1 : -1); hintVisible.value = false; }
  endCompare();
  gesture = undefined;
}
function cancelGesture() { clearTimeout(gesture?.hold); gesture = undefined; endCompare(); }

// Finish actions: a second tap confirms discarding an unsaved result.
const kept = ref(false);
const keptVideo = ref(false);
const unsaved = computed(() => !kept.value ? 'Your edit isn’t downloaded yet.' : clip.value && clip.value.status !== 'unavailable' && !keptVideo.value ? 'Your video isn’t saved yet.' : '');
const confirmRetake = ref(false);
const justSaved = ref(false);
let confirmTimer, savedTimer;
function onRetake() {
  if (unsaved.value && !confirmRetake.value) {
    confirmRetake.value = true;
    clearTimeout(confirmTimer);
    confirmTimer = setTimeout(() => { confirmRetake.value = false; }, 3000);
    return;
  }
  confirmRetake.value = false;
  retakePhoto();
}
function onDownload() { kept.value = true; justSaved.value = true; clearTimeout(savedTimer); savedTimer = setTimeout(() => { justSaved.value = false; }, 2000); }
const justSavedVideo = ref(false);
let videoSavedTimer;
function onSaveVideo() { keptVideo.value = true; justSavedVideo.value = true; clearTimeout(videoSavedTimer); videoSavedTimer = setTimeout(() => { justSavedVideo.value = false; }, 2000); }
function onShare() { kept.value = true; sharePhoto(); }
function onLayout(id) { stripLayout.value = id; changeLayout(id); }
// Photos: the first capturedShotCount slots are printed, the rest are spare takes. Drag a card onto a slot, or tap one and then
// tap its new slot (the single-pointer alternative), or use arrow keys. Inside the print a photo moves and the others shift over;
// between the print and the spares two takes swap places.
// The cards answer instantly; the full-size strip reprints once things settle, so a heavy reprint never stalls a gesture.
const ordinals = ['1st', '2nd', '3rd', '4th'];
const reorderGrid = ref(null);
const shotOrder = ref([]); // shotOrder[slot] = which shot (and thumbnail) sits in that slot
const picked = ref(null), dragging = ref(null), reorderNote = ref('');
let printedOrder = [], printTimer, drag, skipClick = false;
watch([hasPhoto, capturedShotCount], () => {
  clearTimeout(printTimer);
  shotOrder.value = hasPhoto.value ? [...Array(plannedTakes.value).keys()] : [];
  printedOrder = [...shotOrder.value];
  picked.value = dragging.value = null; reorderNote.value = '';
}, { immediate: true });
const shotCards = () => [...(reorderGrid.value?.querySelectorAll('.reorder-card') || [])];
const printedSlots = computed(() => shotOrder.value.slice(0, capturedShotCount.value).map((shot, slot) => ({ shot, slot })));
const spareSlots = computed(() => shotOrder.value.slice(capturedShotCount.value).map((shot, index) => ({ shot, slot: capturedShotCount.value + index })));
function arranged(order, from, to) {
  const next = [...order];
  if (from < capturedShotCount.value && to < capturedShotCount.value) next.splice(to, 0, next.splice(from, 1)[0]);
  else [next[from], next[to]] = [next[to], next[from]];
  return next;
}
const slotName = slot => slot < capturedShotCount.value ? (capturedShotCount.value === 1 ? 'your photo' : `the ${ordinals[slot]} photo`) : `spare take ${slot - capturedShotCount.value + 1}`;
function printOrder() {
  if (drag?.moved) { printTimer = setTimeout(printOrder, 250); return; } // never block the main thread mid-drag
  const previous = printedOrder, next = [...shotOrder.value];
  if (reorderShots(next.map(shot => previous.indexOf(shot)), { onFail: () => { printedOrder = previous; shotOrder.value = [...previous]; } })) printedOrder = next;
}
async function placeShot(from, to, { refocus } = {}) {
  if (from === to || to < 0 || to >= shotOrder.value.length) return;
  const cards = shotCards();
  utils.remove(cards); // stop any slide in flight so it can't fight the new one
  const before = new Map(cards.map(card => [card.dataset.shot, card.getBoundingClientRect()]));
  const moved = shotOrder.value[from], next = arranged(shotOrder.value, from, to);
  const lifted = dragging.value !== null;
  shotOrder.value = next; dragging.value = null;
  reorderNote.value = to >= capturedShotCount.value ? 'Moved to the spare takes.' : from >= capturedShotCount.value ? `Spare take swapped in as ${slotName(to)}.` : `Photo moved to ${ordinals[to]} place.`;
  clearTimeout(printTimer); printTimer = setTimeout(printOrder, calm() ? 0 : 350);
  await nextTick();
  // FLIP: every card starts where it was on screen and springs into its new slot.
  shotCards().forEach(card => {
    utils.set(card, { x: 0, y: 0, scale: 1 });
    const old = before.get(card.dataset.shot), now = card.getBoundingClientRect();
    if (!old || calm()) return;
    const x = old.left - now.left, y = old.top - now.top, isMoved = card.dataset.shot === String(moved);
    if (!x && !y && !(lifted && isMoved)) return;
    animate(card, { x: [x, 0], y: [y, 0], scale: lifted && isMoved ? [1.06, 1] : 1, ease: bouncy });
    // The slot's number stays put; it pops to say "this slot has a new photo".
    const badge = card.parentElement.querySelector('.reorder-place');
    if (badge) animate(badge, { scale: [.4, 1], rotate: [-25, 0], ease: bouncy, delay: 60 });
  });
  if (refocus) shotCards().find(card => card.dataset.shot === String(moved))?.focus({ preventScroll: true });
}
function onCardDown(event, slot) {
  if (event.button > 0 || drag) return;
  drag = { slot, target: slot, id: event.pointerId, x: event.clientX, y: event.clientY, el: event.currentTarget, moved: false };
}
// Where each card sits when `from` is dropped on `to`, as an offset from its own slot.
function shiftCards(to) {
  const { slot: from, cards, boxes } = drag;
  const next = arranged(cards.map((_, slot) => slot), from, to);
  cards.forEach((card, slot) => {
    if (slot === from) return;
    const lands = next.indexOf(slot);
    const x = boxes[lands].left - boxes[slot].left, y = boxes[lands].top - boxes[slot].top;
    if (calm()) utils.set(card, { x, y });
    else animate(card, { x, y, duration: 170, ease: 'outQuad' });
  });
}
function onCardMove(event) {
  if (!drag || event.pointerId !== drag.id) return;
  const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    try { drag.el.setPointerCapture(drag.id); } catch { /* pointer already gone; the drag still follows its events */ }
    // Measure once: slots (the list items) never move, so the drag loop below reads no layout at all.
    drag.cards = shotCards();
    utils.remove(drag.cards);
    drag.boxes = drag.cards.map(card => card.parentElement.getBoundingClientRect());
    drag.baseX = parseFloat(utils.get(drag.el, 'x')) || 0; drag.baseY = parseFloat(utils.get(drag.el, 'y')) || 0;
    picked.value = null; dragging.value = drag.slot;
    if (!calm()) animate(drag.el, { scale: 1.06, duration: 120, ease: 'outQuad' });
  }
  utils.set(drag.el, { x: drag.baseX + dx, y: drag.baseY + dy });
  const over = drag.boxes.findIndex(box => event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom);
  if (over >= 0 && over !== drag.target) { drag.target = over; shiftCards(over); }
}
function onCardUp(event, cancelled = false) {
  if (!drag || event.pointerId !== drag.id) return;
  const { moved, slot, target, cards } = drag; drag = undefined;
  if (!moved) return;
  skipClick = true; setTimeout(() => { skipClick = false; });
  if (!cancelled && target !== slot) { placeShot(slot, target); return; }
  dragging.value = null;
  if (calm()) utils.set(cards, { x: 0, y: 0, scale: 1 });
  else animate(cards, { x: 0, y: 0, scale: 1, ease: bouncy });
}
function onCardTap(slot) {
  if (skipClick) return;
  if (picked.value === null) { picked.value = slot; reorderNote.value = `Picked up ${slotName(slot)}. Tap where it goes.`; return; }
  const from = picked.value; picked.value = null;
  if (from === slot) { reorderNote.value = 'Photo put back.'; return; }
  placeShot(from, slot);
}
function onCardKey(event, slot) {
  const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
  if (step) { event.preventDefault(); picked.value = null; placeShot(slot, slot + step, { refocus: true }); }
  else if (event.key === 'Escape' && picked.value !== null) { event.stopPropagation(); picked.value = null; reorderNote.value = 'Photo put back.'; }
}

function shoot() { unlockPrinterSound(); effectsOpen.value = false; layoutOpen.value = false; if (cameraReady.value && !hasPhoto.value && !isSaving.value && !isCapturing.value) capturePhoto(); }
function onKey(event) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const onControl = event.target.closest?.('button, a');
  if (event.key === 'Escape' && (effectsOpen.value || layoutOpen.value)) { effectsOpen.value = false; layoutOpen.value = false; return; }
  if (event.key === 'Escape' && isCapturing.value) { cancelCapture(); return; }
  if (onControl || effectsOpen.value || layoutOpen.value) return;
  if (event.key === ' ' && !hasPhoto.value && cameraReady.value) { event.preventDefault(); shoot(); }
  else if (event.key === 'ArrowRight') stepFilter(1);
  else if (event.key === 'ArrowLeft') stepFilter(-1);
}

// The booth opens for business: curtains draw back, marquee letters bounce in, console buttons pop up.
onMounted(() => {
  heading.value.focus({ preventScroll: true });
  window.addEventListener('keydown', onKey);
  stageResize = new ResizeObserver(() => { if (effectsOpen.value) fitEffects(); if (hasPhoto.value) placeSlot(); });
  if (stageFrame.value) stageResize.observe(stageFrame.value);
  // Already allowed on an earlier visit: skip the Enable camera card. Browsers without a 'camera' permission query keep the button.
  navigator.permissions?.query({ name: 'camera' }).then(status => { if (status.state === 'granted') startCamera(); }).catch(() => {});
  if (calm() || !page.value) return;
  const curtains = [...page.value.querySelectorAll('.curtain')];
  const openWidth = `${curtains[0]?.offsetWidth || 0}px`;
  curtains.forEach(curtain => { curtain.style.width = `${Math.ceil(window.innerWidth / 2) + 2}px`; });
  const controls = page.value.querySelectorAll('.booth-console button');
  createTimeline({ defaults: { ease: bouncy } })
    .add(curtains, { width: openWidth, duration: 1200, ease: 'inOutQuart', delay: 350 })
    .add(page.value.querySelectorAll('.marquee-letter'), { y: [-14, 0], opacity: [0, 1], rotate: { from: () => utils.random(-20, 20), to: 0 }, delay: stagger(28) }, '-=650')
    .add(controls, { scale: [.85, 1], opacity: [0, 1], delay: stagger(70) }, '-=500')
    // Hand sizes and pressed-state transforms back to CSS once the show is over.
    .call(() => { curtains.forEach(curtain => curtain.style.removeProperty('width')); controls.forEach(control => control.style.removeProperty('transform')); });
});
// Countdown digits punch in; each shot jolts the stage and drops a print in the tray.
// The live window's light swells on each countdown beat and flares with each shot, so the glow always means something.
const glow = (from, duration) => { if (!calm() && stageFrame.value) animate(stageFrame.value, { '--glow': [from, 1], duration, ease: 'outQuad' }); };
watch(() => cameraReady.value && !hasPhoto.value, async live => {
  if (!live || calm()) return;
  await nextTick();
  const finder = stageFrame.value?.querySelector('.booth-viewfinder.is-live');
  if (!finder) return;
  animate(finder, { scale: [.98, 1], opacity: [.6, 1], duration: 500, ease: 'outQuad' });
  animate(stageFrame.value, { '--glow': [0, 1], duration: 900, ease: 'outQuad' });
  const corners = finder.querySelector('.viewfinder-corners');
  if (corners) animate(corners, { opacity: [0, 1], duration: 500, delay: 200, ease: 'outQuad' });
});
watch(flashKey, key => { if (key) glow(1.8, 700); });
watch(countdown, value => {
  if (value) glow(1.3, 600);
  if (value && !calm() && countNumber.value) animate(countNumber.value, { scale: [1.7, 1], opacity: [0, 1], ease: 'outElastic(1, .55)', duration: 650 });
}, { flush: 'post' });
watch(shotsTaken, (taken, previous) => {
  if (!taken || taken <= previous || calm() || !stageFrame.value) return;
  animate(stageFrame.value, { x: [0, -6, 5, -2, 0], duration: 320, ease: 'outQuad' });
  const slot = page.value?.querySelectorAll('.tray-slot')[taken - 1];
  if (slot) animate(slot, { scale: [.4, 1], rotate: [-25, 0], ease: bouncy });
}, { flush: 'post' });
// Motion clip playback is always user-triggered and ends back on the photo.
const playingClip = ref(false);
watch(() => clip.value?.url, () => { playingClip.value = false; keptVideo.value = false; });
// A strip previews as its video strip (made on first play); a single photo previews its clip.
const isStripSession = computed(() => capturedShotCount.value > 1);
const previewUrl = computed(() => isStripSession.value ? stripClip.value?.status === 'ready' && stripClip.value.url : clip.value?.url);
const makingPreview = computed(() => playingClip.value && isStripSession.value && stripClip.value?.status === 'making');
watch(() => stripClip.value?.status, status => { if (status !== 'ready' && status !== 'making') playingClip.value = false; });
// A strip's video is its video strip: made on demand, then downloaded through the same link.
async function saveVideoStrip() {
  await makeVideoStrip();
  if (stripClip.value?.status !== 'ready') return;
  await nextTick();
  page.value?.querySelector('a.video-pill')?.click();
}
function togglePreview() {
  playingClip.value = !playingClip.value;
  if (playingClip.value && isStripSession.value) makeVideoStrip();
}
watch(() => clip.value?.status, status => {
  if (status !== 'ready' || calm()) return;
  const actions = page.value?.querySelectorAll('.clip-action, .video-pill');
  if (actions?.length) animate(actions, { scale: [.85, 1], opacity: [0, 1], ease: bouncy, delay: stagger(60), onComplete: () => actions.forEach(action => action.style.removeProperty('transform')) });
}, { flush: 'post' });
// The print feeds out of the slot in motor-driven jerks, swings like fresh paper, and the booth throws confetti.
let printFeed, stopPrinterSound;
// Three short feeds with motor pauses, then the last stretch glides out as the rollers let go: [paper out, ms].
const feedSteps = [[.2, 280], [.45, 300], [.7, 300], [1, 620]], feedPause = 140;
watch(hasPhoto, async value => {
  printFeed?.cancel(); printFeed = undefined; stopPrinterSound?.(); stopPrinterSound = undefined;
  if (!value) return;
  await nextTick(); placeSlot();
  if (calm()) return;
  const sheet = page.value?.querySelector('.booth-looks');
  if (sheet) animate(sheet, { y: [80, 0], opacity: [0, 1], ease: spring({ bounce: .2, duration: 700 }), delay: 250, onComplete: () => sheet.style.removeProperty('transform') });
  const print = stageFrame.value?.querySelector('.booth-captured');
  const slot = stageFrame.value?.querySelector('.print-slot');
  if (!print) { setTimeout(confettiBurst, 900); return; }
  // Hidden inside the machine: shifted up by its own height and clipped at the slot, so only the part that is out shows.
  // As it comes out it develops from pale to full colour, like fresh booth paper.
  const paper = { out: 0 };
  const feed = () => {
    const inside = (1 - paper.out) * 100;
    print.style.translate = `0 ${-inside}%`;
    print.style.clipPath = `inset(${inside}% 0 -40px 0)`;
    print.style.filter = `saturate(${.3 + .7 * paper.out}) brightness(${1.25 - .25 * paper.out}) drop-shadow(0 10px 18px #000a)`;
  };
  // The slot shudders while the motor runs. It uses `translate`, so its centring `transform` is never touched.
  const shudder = () => { if (slot) slot.style.translate = `${(Math.random() - .5) * 2.4}px ${(Math.random() - .5) * 1.2}px`; };
  const still = () => slot?.style.removeProperty('translate');
  const release = () => { ['translate', 'clip-path', 'filter'].forEach(name => print.style.removeProperty(name)); still(); };
  feed();
  await print.decode?.().catch(() => {});
  if (!hasPhoto.value || print !== stageFrame.value?.querySelector('.booth-captured')) return;
  const timeline = createTimeline({ onComplete: () => {
    release();
    animate(print, { rotate: [0, -2.5, 1.5, -.6, 0], duration: 900, ease: 'outQuad' });
    confettiBurst();
  } });
  const sound = [];
  let at = 0;
  feedSteps.forEach(([out, duration], step) => {
    if (step) at += feedPause;
    sound.push([at, duration]);
    timeline.add(paper, { out, duration, ease: step === feedSteps.length - 1 ? 'outCubic' : 'inOutSine', onUpdate: () => { feed(); shudder(); }, onComplete: still }, at);
    at += duration;
  });
  printFeed = timeline;
  stopPrinterSound = playPrinterSound(sound);
  // Safety net: if animation frames never run (a backgrounded tab), still hand over the print.
  setTimeout(() => { if (printFeed === timeline && paper.out < 1) { timeline.cancel(); stopPrinterSound?.(); release(); } }, at + 1500);
}, { flush: 'post' });
onBeforeUnmount(() => {
  stageResize?.disconnect();
  window.removeEventListener('keydown', onKey);
  [snapshotTimer].forEach(clearInterval);
  [firstSnapshot, toastTimer, hintTimer, confirmTimer, savedTimer, videoSavedTimer, gesture?.hold].forEach(clearTimeout);
});
</script>

<template>
  <div ref="page" class="booth-page" :class="{ 'is-finishing': hasPhoto, 'is-shooting': isCapturing }">
    <span class="curtain curtain-left" aria-hidden="true"></span>
    <span class="curtain curtain-right" aria-hidden="true"></span>
    <div class="booth-awning" aria-hidden="true"></div>

    <header class="booth-top">
      <a class="home-plaque" href="#" aria-label="Back to the Capturo home page"><BrandLogo /></a>
      <div class="booth-marquee" :class="{ chasing: isCapturing }" aria-hidden="true"><span class="bulbs"></span><span class="marquee-title"><span v-for="(letter, index) in marqueeText" :key="index" class="marquee-letter">{{ letter === ' ' ? ' ' : letter }}</span></span><span class="bulbs"></span></div>
      <div class="admit-ticket" aria-hidden="true"><span>Admit one</span><small>No coins needed</small></div>
    </header>

    <main class="booth-main" aria-labelledby="booth-title">
      <h1 id="booth-title" ref="heading" class="visually-hidden" tabindex="-1">Capturo photo booth</h1>
      <ol class="booth-steps" aria-label="Progress">
        <li v-for="(label, index) in ['Choose', 'Shoot', 'Finish']" :key="label" :class="{ current: step === index + 1, done: step > index + 1 }" :aria-current="step === index + 1 ? 'step' : undefined"><span aria-hidden="true">{{ step > index + 1 ? '✓' : index + 1 }}</span>{{ label }}</li>
      </ol>

      <div class="booth-stage">
        <section ref="stageFrame" class="stage-frame" :class="{ 'is-live': cameraReady && !hasPhoto }" aria-label="Camera and photo capture" @pointerdown="onPointerDown" @pointermove="onPointerMove" @pointerup="onPointerUp" @pointercancel="cancelGesture" @pointerleave="cancelGesture" @contextmenu="hasPhoto && $event.preventDefault()">
          <div class="booth-viewfinder" :class="{ 'is-print': hasPhoto, 'is-live': cameraReady && !hasPhoto, developing: hasPhoto && isSaving }" :style="{ '--ratio': frameRatio }">
            <video ref="video" :class="{ mirrored: facingMode === 'user' }" :hidden="!cameraReady || hasPhoto" :style="{ filter: cameraFilter }" aria-label="Live camera preview with your selected filter" autoplay playsinline muted @loadedmetadata="onVideoMeta"></video>
            <FilterFinish v-if="cameraReady && !hasPhoto" :filter="activeFilter" :width="video?.videoWidth || 1280" :height="video?.videoHeight || 960" :seed="shotsTaken + 1" />
            <img v-if="hasPhoto" class="booth-captured" :src="photoUrl" :alt="capturedShotCount > 1 ? `Your ${summary} with the ${selectedLook.name} filter` : `Your photo with the ${selectedLook.name} filter`" draggable="false" @load="onPrintLoad">
            <img v-if="comparing && compareUrl" class="booth-captured booth-compare" :src="compareUrl" alt="The same photos without a filter" draggable="false">
            <video v-if="hasPhoto && playingClip && previewUrl" class="booth-clip" :src="previewUrl" :loop="isStripSession" autoplay muted playsinline controls :aria-label="isStripSession ? 'Your video strip' : 'Your motion clip'" @ended="playingClip = false"></video>
            <img v-if="!cameraReady && !hasPhoto" class="booth-sample" src="/assets/coast.jpg" alt="Mountain lake showing a sample of your selected filter" :style="{ filter: cameraFilter }">
            <div v-if="cameraReady && !hasPhoto" class="viewfinder-corners" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
            <div v-if="countdown" class="countdown-overlay" aria-hidden="true">
              <div class="countdown-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="ring-track" cx="50" cy="50" r="45"/><circle :key="`${shotsTaken}-${countdown}`" class="ring-progress" cx="50" cy="50" r="45"/></svg><span ref="countNumber">{{ countdown }}</span></div>
              <p>{{ countdown === 1 ? 'Say cheese!' : plannedTakes === 1 ? 'Get ready' : `Take ${shotsTaken + 1} of ${plannedTakes}` }}</p>
            </div>
            <div v-if="flashKey" :key="flashKey" class="shot-flash" aria-hidden="true"></div>
          </div>

          <div v-if="!cameraReady && !hasPhoto" class="camera-permission">
            <svg class="permission-icon icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h4l2-3h4l2 3h4v13H4z"/><circle cx="12" cy="13" r="4"/></svg>
            <h2>Step right in.</h2>
            <p>Turn on your camera and the booth is all yours.</p>
            <button class="button primary" :disabled="isStarting" @click="startCamera">{{ isStarting ? 'Connecting…' : 'Enable camera' }}<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg></button>
            <span>Only with your permission. Photos never leave your device.</span>
          </div>
          <span v-if="hasPhoto" class="print-slot" aria-hidden="true"></span>
          <button v-if="cameraReady && !hasPhoto && canSwitchCamera && !effectsOpen && !layoutOpen" class="switch-camera" :disabled="isCapturing || isSaving || isStarting" :aria-label="facingMode === 'user' ? 'Switch to rear camera' : 'Switch to front camera'" @click="switchCamera"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h4l2-3h4l2 3h4v13H4z"/><path d="M9 12a3 3 0 0 1 5.2-2M15 14a3 3 0 0 1-5.2 2M14.5 8v2.2h-2.2M9.5 18v-2.2h2.2"/></svg><span>Flip</span></button>
          <span v-if="comparing && compareUrl" class="stage-pill">Original</span>
          <span v-else-if="hasPhoto && isSaving" class="stage-pill" aria-hidden="true">Printing…</span>
          <p class="filter-toast" :class="{ visible: filterToast }" aria-live="polite">{{ filterToast }}</p>
          <button v-if="hasPhoto && activeFilter !== 'original'" class="compare-button" :class="{ pulse: hintVisible }" type="button" @pointerdown.prevent="startCompare" @pointerup="endCompare" @pointerleave="endCompare" @keydown.space.prevent="startCompare" @keyup.space="endCompare" @keydown.enter.prevent="startCompare" @keyup.enter="endCompare"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M5 7h4v10H5zM15 7h4v10h-4z"/></svg><span>Hold to compare</span></button>
          <span v-if="!hasPhoto && clip?.status === 'recording'" class="rec-indicator" role="status"><i aria-hidden="true"></i>Recording clip</span>
          <div v-if="hasPhoto && clip" class="clip-actions" aria-live="polite">
            <template v-if="clip.status === 'ready'">
              <button type="button" class="clip-action" :aria-pressed="playingClip" :disabled="makingPreview || (isStripSession && isSaving)" @click="togglePreview"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path v-if="!playingClip" d="M8 5v14l11-7z"/><path v-else d="M4 5h16v14H4zM8 15l3-3 2 2 3-4 2 5"/></svg>{{ makingPreview ? 'Making video strip…' : playingClip ? 'Show photo' : isStripSession ? 'Play video strip' : 'Play clip' }}</button>
            </template>
            <span v-else-if="clip.status === 'unavailable'" class="clip-note">Video unavailable · photo saved</span>
          </div>
          <p v-if="hasPhoto && hintVisible && !clip" class="finish-hint" aria-hidden="true">{{ isCoarse ? 'Swipe for filters · hold to compare' : '← → for filters · hold to compare' }}</p>
          <div ref="confettiLayer" class="confetti-layer" aria-hidden="true"></div>

          <div v-if="effectsOpen" ref="effectsGrid" id="effects-grid" class="stage-overlay effects-grid" role="group" aria-label="Choose an effect" :style="{ '--cols': effectsFit.cols, '--cell-w': `${effectsFit.cellWidth}px`, '--gap': `${effectsFit.gap}px`, '--cell-ratio': effectsRatio }">
            <button v-for="filter in filters" :key="filter.id" type="button" class="effect-cell" :aria-pressed="activeFilter === filter.id" @click="pickEffect(filter.id)">
              <span class="effect-preview">
                <video v-if="cameraReady && !hasPhoto" :class="{ mirrored: facingMode === 'user' }" :style="{ filter: filterEffects[filter.id] }" autoplay playsinline muted></video>
                <img v-else :src="hasPhoto ? thumbSource : '/assets/coast.jpg'" alt="" :style="{ filter: filterEffects[filter.id] }">
                <FilterFinish :filter="filter.id" :width="320" :height="240" />
                <span v-if="recommendedIds.includes(filter.id)" class="suggested-badge">Suggested</span>
              </span>
              <span class="effect-name">{{ filter.name }}</span>
            </button>
          </div>

          <div v-if="layoutOpen" ref="layoutGrid" id="layout-grid" class="stage-overlay layout-overlay" role="group" aria-labelledby="layout-title">
            <p id="layout-title" class="overlay-title">Choose your layout</p>
            <div class="layout-cards">
              <button v-for="item in formats" :key="item.id" type="button" class="format-card" :aria-pressed="format?.id === item.id" @click="pickFormat(item, $event)">
                <span class="format-icon" :class="`is-${item.count === 1 ? 'single' : item.layout}`" aria-hidden="true"><i v-for="cell in item.count" :key="cell"></i></span>
                <span class="format-name">{{ item.name }}</span><span class="format-note">{{ item.note }}</span>
              </button>
            </div>
          </div>
        </section>

        <aside v-if="hasPhoto" class="booth-looks" aria-labelledby="looks-title">
          <h2 id="looks-title" class="squiggle">Make it yours.</h2>
          <p class="looks-intro">{{ editingStrip ? 'Try frames, filters, and layouts. Swap in a spare take under Photos.' : 'Try another filter. Your photo stays the same.' }}</p>

          <div v-if="editingStrip" class="print-tools">
            <label class="stamp-toggle">
              <input v-model="dateStamp" type="checkbox" role="switch" :disabled="isSaving">
              <span class="switch" aria-hidden="true"></span>
              <span class="stamp-text"><strong>Date stamp</strong><small>{{ capturedAt ? formatStampDate(capturedAt) : '' }} · printed under the caption</small></span>
            </label>
            <button ref="captionButton" type="button" class="caption-trigger" aria-controls="caption-editor" :aria-expanded="captionOpen" :disabled="isSaving" @click="toggleCaption">
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1 12-12a2.8 2.8 0 0 0-4-4L4.8 15.2 4 20Z"/></svg>
              Edit caption
            </button>
          </div>
          <form v-if="editingStrip" v-show="captionOpen" id="caption-editor" ref="captionForm" class="caption-form" @submit.prevent="applyCaption(captionDraft.trim())" @keydown.esc.stop.prevent="closeCaption">
            <div class="caption-label"><label for="print-caption">Frame caption</label><small aria-hidden="true">{{ captionDraft.length }}/{{ captionLimit }}</small></div>
            <input id="print-caption" ref="captionField" v-model="captionDraft" type="text" :maxlength="captionLimit" :disabled="isSaving" placeholder="Leave blank for no caption">
            <p v-if="captionError" role="alert" class="caption-error">{{ captionError }}</p>
            <div class="caption-actions">
              <button v-if="customCaption !== null" class="frame-default" type="button" :disabled="isSaving" @click="applyCaption(null)">Use frame text</button>
              <button type="button" :disabled="isSaving" @click="closeCaption">Cancel</button>
              <button class="apply-caption" type="submit" :disabled="isSaving">Apply</button>
            </div>
          </form>
          <div v-if="editingStrip" class="editor-options" role="tablist" aria-label="Edit your photos">
            <button v-for="tab in editorTabs" :id="`tab-${tab.id}`" :key="tab.id" role="tab" :aria-selected="editorTab === tab.id" :aria-controls="`panel-${tab.id}`" :tabindex="editorTab === tab.id ? 0 : -1" @click="editorTab = tab.id" @keydown.left.prevent="stepTab(-1)" @keydown.right.prevent="stepTab(1)" @keydown.home.prevent="stepTab(-editorTabs.length)" @keydown.end.prevent="stepTab(editorTabs.length)">{{ tab.name }}</button>
          </div>

          <section v-if="panel === 'photos'" id="panel-photos" class="photos-panel" role="tabpanel" aria-labelledby="tab-photos">
            <h3 id="reorder-title" class="reorder-title">{{ capturedShotCount === 1 ? 'Your photo' : 'Your photos' }}</h3>
            <p id="reorder-hint" class="reorder-hint">{{ picked !== null ? `Now tap where ${slotName(picked)} goes.` : capturedShotCount === 1 ? 'Like a spare take better? Drag it onto your photo, or tap it and then tap your photo.' : 'Drag photos to reorder them, or drag a spare take onto a photo to swap it in. You can also tap one, then tap where it goes.' }}</p>
            <div ref="reorderGrid" :class="{ 'is-dragging': dragging !== null }">
              <ol class="reorder-grid" :class="{ 'is-single': capturedShotCount === 1 }" aria-label="Printed">
                <li v-for="item in printedSlots" :key="item.shot" class="reorder-slot">
                  <span v-if="capturedShotCount > 1" class="reorder-place" aria-hidden="true">{{ item.slot + 1 }}</span>
                  <button type="button" class="reorder-card" :class="{ 'is-lifted': dragging === item.slot, 'is-picked': picked === item.slot, 'is-spare': item.slot >= capturedShotCount }" :data-shot="item.shot" :aria-pressed="picked === item.slot" :aria-label="`${slotName(item.slot)[0].toUpperCase()}${slotName(item.slot).slice(1)}${item.slot < capturedShotCount ? ', printed' : ', not printed'}. Arrow keys move it.`" aria-describedby="reorder-hint" @pointerdown="onCardDown($event, item.slot)" @pointermove="onCardMove" @pointerup="onCardUp" @pointercancel="onCardUp($event, true)" @click="onCardTap(item.slot)" @keydown="onCardKey($event, item.slot)">
                  <img :src="shotThumbs[item.shot]" alt="" draggable="false" :style="{ filter: cameraFilter }">
                </button>
                </li>
              </ol>
              <h4 class="spare-title">Spare takes <span>not printed</span></h4>
              <ol class="reorder-grid spare-grid" aria-label="Spare takes">
                <li v-for="item in spareSlots" :key="item.shot" class="reorder-slot">
                  <button type="button" class="reorder-card" :class="{ 'is-lifted': dragging === item.slot, 'is-picked': picked === item.slot, 'is-spare': item.slot >= capturedShotCount }" :data-shot="item.shot" :aria-pressed="picked === item.slot" :aria-label="`${slotName(item.slot)[0].toUpperCase()}${slotName(item.slot).slice(1)}${item.slot < capturedShotCount ? ', printed' : ', not printed'}. Arrow keys move it.`" aria-describedby="reorder-hint" @pointerdown="onCardDown($event, item.slot)" @pointermove="onCardMove" @pointerup="onCardUp" @pointercancel="onCardUp($event, true)" @click="onCardTap(item.slot)" @keydown="onCardKey($event, item.slot)">
                  <img :src="shotThumbs[item.shot]" alt="" draggable="false" :style="{ filter: cameraFilter }">
                </button>
                </li>
              </ol>
            </div>
            <p class="visually-hidden" aria-live="polite">{{ reorderNote }}</p>
          </section>

          <fieldset v-if="panel === 'frames'" id="panel-frames" class="panel-fieldset" role="tabpanel" aria-labelledby="tab-frames" :disabled="isSaving">
            <legend class="visually-hidden">Pick a frame</legend>
            <div class="strip-design-grid"><button v-for="design in stripPreviews" :key="design.id" class="strip-design-choice" :class="{ 'is-selected': selectedStripDesign === design.id, 'is-unavailable': design.unavailable }" :aria-pressed="selectedStripDesign === design.id" :disabled="design.unavailable" @click="selectStripDesign(design.id)"><span class="design-thumbnail" :style="{ background: design.unavailable ? '#eee8d9' : design.paper }"><img v-if="!design.unavailable" :src="design.url" alt=""><span v-else class="design-unavailable">Vertical strip only</span><span v-if="selectedStripDesign === design.id" class="look-check" aria-hidden="true">✓</span></span><span class="look-name">{{ design.name }}</span><span class="look-tag">{{ design.description }}</span></button></div>
            <div v-if="recommendations.length" class="pairing" aria-live="polite">
              <p><strong>Pairs well with {{ selectedDesignName }}:</strong> {{ recommendations[0].reason }}</p>
              <div class="pairing-options"><button v-for="pick in recommendations" :key="pick.id" type="button" :aria-pressed="activeFilter === pick.id" @click="setFilter(pick.id)">{{ pick.name }}</button></div>
            </div>
            <p class="design-source">Retro frames adapted from Openclipart, FreeSVG, and Lux. <a href="/assets/strip-designs/SOURCES.md" target="_blank" rel="noopener noreferrer">Artwork sources</a></p>
          </fieldset>

          <fieldset v-else-if="panel === 'layout'" id="panel-layout" class="panel-fieldset" role="tabpanel" aria-labelledby="tab-layout" :disabled="isSaving">
            <legend class="visually-hidden">Arrange your photos</legend>
            <div class="layout-grid">
              <button v-for="item in layoutChoices" :key="item.id" type="button" class="format-card" :aria-pressed="capturedLayout === item.id" @click="onLayout(item.id)">
                <span class="format-icon" :class="`is-${item.id}`" aria-hidden="true"><i v-for="cell in capturedShotCount" :key="cell"></i></span>
                <span class="format-name">{{ item.name }}</span>
              </button>
            </div>
            <p class="design-guidance">Same photos, new arrangement. Artwork frames fit vertical strips only, so other layouts switch to Classic cream.</p>
          </fieldset>

          <fieldset v-else-if="panel === 'filters'" id="panel-filters" class="panel-fieldset" :role="editingStrip ? 'tabpanel' : undefined" :aria-labelledby="editingStrip ? 'tab-filters' : undefined" :disabled="isSaving">
            <legend class="visually-hidden">Choose a photo filter</legend>
            <p v-if="recommendations.length" class="pairing-note">Suggested for {{ selectedDesignName }}: {{ recommendations.map(pick => pick.name).join(', ') }}. {{ recommendations[0].reason }}</p>
            <div class="booth-filter-grid">
              <button v-for="filter in orderedFilters" :key="filter.id" class="look-choice" :class="{ 'is-selected': activeFilter === filter.id }" :aria-pressed="activeFilter === filter.id" @click="setFilter(filter.id)">
                <span class="look-thumbnail"><img :src="thumbSource" alt="" :style="{ filter: filterEffects[filter.id] }"><FilterFinish :filter="filter.id" :width="240" :height="300" /><span v-if="activeFilter === filter.id" class="look-check" aria-hidden="true">✓</span><span v-if="recommendedIds.includes(filter.id)" class="suggested-badge">Suggested</span></span>
                <span class="look-name">{{ filter.name }}</span><span class="look-tag">{{ filter.tag }}</span>
              </button>
            </div>
            <div class="selected-look-note"><span class="look-note-line"></span><p>{{ selectedLook.note }}</p></div>
          </fieldset>

          <div class="booth-privacy"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg><div><strong>Just between you and your camera.</strong><p>Your photos stay on your device. No uploads. No sign-up.</p></div></div>
        </aside>
      </div>

      <label v-if="!hasPhoto" class="clip-toggle">
        <input v-model="motionClip" type="checkbox" role="switch" :disabled="!canRecordClip || isCapturing || isSaving">
        <span class="switch" aria-hidden="true"></span>
        <span class="clip-text"><strong>Motion clip</strong><small>{{ canRecordClip ? 'Save a short video with your photo.' : 'Video clips aren’t supported in this browser.' }}</small></span>
      </label>
      <p class="booth-status" :class="{ urgent: confirmRetake }" role="status">{{ confirmRetake ? `${unsaved} Tap again to discard it.` : cameraStatus }}</p>

      <div class="booth-console">
        <div class="console-left">
          <button v-if="hasPhoto" type="button" class="console-pill retake-button" :class="{ confirming: confirmRetake }" :aria-label="confirmRetake ? 'Tap again to discard' : 'Retake'" @click="onRetake"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 2 8M4 4v6h6"/></svg><span class="pill-text">{{ confirmRetake ? 'Tap again' : 'Retake' }}</span></button>
          <div v-else-if="isCapturing || isSaving" class="shot-tray" role="img" :aria-label="`${shotsTaken} of ${plannedTakes} takes done`">
            <span v-for="slot in plannedTakes" :key="slot" class="tray-slot" :class="{ filled: shotThumbs[slot - 1], next: isCapturing && slot === shotsTaken + 1 }"><img v-if="shotThumbs[slot - 1]" :src="shotThumbs[slot - 1]" alt="" :style="{ filter: cameraFilter }"><template v-else>{{ slot }}</template></span>
          </div>
          <button v-else ref="layoutButton" type="button" class="console-pill layout-button" :aria-expanded="layoutOpen" aria-controls="layout-grid" :aria-label="`Layout: ${summary}`" @click="toggleLayout">
            <span class="format-icon" :class="`is-${format.count === 1 ? 'single' : format.layout}`" aria-hidden="true"><i v-for="cell in format.count" :key="cell"></i></span>
            <span class="pill-text">{{ format.name }}<template v-if="format.count > 1"> · {{ format.count }}</template></span>
            <svg class="pill-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>
          </button>
        </div>

        <div class="console-center">
          <template v-if="hasPhoto">
            <button v-if="isSaving" class="download-pill" disabled>Printing…</button>
            <a v-else class="download-pill" :download="downloadName()" :href="photoUrl" @click="onDownload">{{ justSaved ? 'Saved ✓' : clip ? 'Save image' : 'Download' }}<svg v-if="!justSaved" class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg></a>
            <template v-if="clip?.status === 'ready'">
              <a v-if="!isStripSession || stripClip?.status === 'ready'" class="download-pill video-pill" :download="isStripSession ? stripClipName() : clipName()" :href="isStripSession ? stripClip.url : clip.url" @click="onSaveVideo">{{ justSavedVideo ? 'Saved ✓' : 'Save video' }}<svg v-if="!justSavedVideo" class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/></svg></a>
              <button v-else class="download-pill video-pill" type="button" :disabled="isSaving || stripClip?.status === 'making'" @click="saveVideoStrip">{{ stripClip?.status === 'making' ? 'Making video…' : stripClip?.status === 'failed' ? 'Retry video' : 'Save video' }}<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/></svg></button>
            </template>
            <button v-else-if="clip && clip.status !== 'unavailable'" class="download-pill video-pill" type="button" disabled>Saving video…</button>
          </template>
          <button v-else class="shutter" :aria-label="`${shotCount === 1 ? 'Take photo' : `Start ${summary}`}${motionClip && canRecordClip ? ' with motion clip' : ''}`" :disabled="!cameraReady || isSaving || isCapturing" @click="shoot"><span aria-hidden="true">Snap</span></button>
        </div>

        <div class="console-right">
          <button v-if="isCapturing" class="cancel-session" @click="cancelCapture">Cancel<kbd v-if="!isCoarse">Esc</kbd></button>
          <template v-else>
            <button v-if="hasPhoto && canShare()" type="button" class="console-pill" :disabled="isSaving" aria-label="Share" @click="onShare"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-5 5 5-5 5 5M5 12v9h14v-9"/></svg><span class="pill-text">Share</span></button>
            <!-- After a photo, the editor's Filters tab already picks the filter, so Effects is only for the live camera. -->
            <button v-if="!hasPhoto" ref="effectsButton" type="button" class="console-pill effects-button" :aria-expanded="effectsOpen" aria-controls="effects-grid" :disabled="isSaving" @click="toggleEffects"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg><span class="pill-text">{{ effectsOpen ? 'Done' : 'Effects' }}</span></button>
          </template>
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
/* The whole screen is the booth: awning on top, curtains at the edges, a lit interior, and a console below. */
.booth-page{
  --ease-out:cubic-bezier(.23,1,.32,1);
  --curtain:clamp(18px,3.4vw,58px);
  --edge:calc(var(--curtain) + 18px);
  --cream:#efe4cc;--gold:#f3d58c;--brass:#b8925a;--console:#3b403b;--interior:#1d211e;
  position:fixed;inset:0;display:flex;flex-direction:column;overflow:hidden;color:var(--cream);
  background:radial-gradient(110% 70% at 50% 0%,#5b4a35 0%,#33302a 40%,#0000 72%),repeating-linear-gradient(90deg,#2e312d 0 58px,#272a27 58px 60px),#292c29;
}
.booth-page::after{content:'';position:absolute;inset:0;z-index:0;pointer-events:none;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .36 0 0 0 0 .27 0 0 0 0 .17 0 0 0 .08 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");mix-blend-mode:screen;opacity:.6}
.visually-hidden{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

/* Awning and curtains */
.booth-awning{position:relative;z-index:5;flex-shrink:0;height:46px;background:repeating-linear-gradient(90deg,#a23f2e 0 36px,#efe4cc 36px 72px);box-shadow:inset 0 8px 0 #0000001f}
.booth-awning::after{content:'';position:absolute;left:0;right:0;top:100%;height:18px;background:radial-gradient(circle at 18px 0,#a23f2e 17px,#0000 18px) 0 0/72px 18px repeat-x,radial-gradient(circle at 54px 0,#efe4cc 17px,#0000 18px) 0 0/72px 18px repeat-x;filter:drop-shadow(0 4px 3px #0006)}
.curtain{position:absolute;top:0;bottom:0;z-index:4;width:var(--curtain);pointer-events:none;background:repeating-linear-gradient(90deg,#a23f2e 0 14px,#8a3324 14px 20px,#b04a37 20px 23px);box-shadow:inset -12px 0 20px #0007}
.curtain-left{left:0}
.curtain-right{right:0;transform:scaleX(-1)}

/* Sign row: home plaque, marquee, admission ticket */
.booth-top{position:relative;z-index:3;flex-shrink:0;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:16px;padding:24px var(--edge) 4px}
.home-plaque{justify-self:start;display:flex;align-items:center;padding:3px 12px;border-radius:8px;background:var(--cream);box-shadow:0 0 0 2px var(--brass),0 8px 16px -8px #000c;transition:transform .16s var(--ease-out)}
.home-plaque:active{transform:scale(.97)}
.home-plaque:focus-visible{outline:2px solid var(--gold);outline-offset:3px}
.home-plaque :deep(.brand-logo){width:92px;height:38px}
.booth-marquee{display:flex;align-items:center;gap:12px;min-width:min(560px,50vw);padding:9px 16px;border-radius:12px;background:var(--red);color:#f8f7f3;box-shadow:inset 0 0 0 2px #d9b873,inset 0 -3px 0 #0002,0 10px 20px -12px #000}
.marquee-title{flex-shrink:0;font-family:var(--display);font-size:15px;letter-spacing:.24em;text-transform:uppercase}
.marquee-letter{display:inline-block}
.bulbs{flex:1;height:10px;background:radial-gradient(circle,#f3d58c 0 3px,#0000 3.5px) 0 50%/16px 10px repeat-x;animation:bulb-chase 1.6s steps(2) infinite}
.chasing .bulbs{animation-duration:.4s}
.chasing .bulbs:last-child{animation-direction:reverse}
@keyframes bulb-chase{to{background-position-x:16px}}
.admit-ticket{justify-self:end;display:flex;flex-direction:column;align-items:center;gap:1px;padding:8px 16px 7px;rotate:6deg;background:var(--cream);color:var(--red);border:1.5px dashed #a23f2e88;outline:4px solid var(--cream);box-shadow:0 8px 14px -8px #000c;mask:radial-gradient(circle 6px at 0 50%,#0000 98%,#000) left/51% 100% no-repeat,radial-gradient(circle 6px at 100% 50%,#0000 98%,#000) right/51% 100% no-repeat}
.admit-ticket span{font-family:var(--display);font-size:14px;letter-spacing:.14em;text-transform:uppercase}
.admit-ticket small{font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:#7a5a44}

/* Progress steps */
.booth-steps{position:relative;z-index:1;flex-shrink:0;display:flex;justify-content:center;gap:6px;list-style:none;margin:10px 0 10px;padding:0}
.booth-steps li{display:flex;align-items:center;gap:6px;padding:4px 10px 4px 4px;border-radius:20px;color:#c9c4b5;font-size:12px;transition:background-color .2s ease,color .2s ease}
.booth-steps li>span{display:flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;border:1px solid #5c625c;font-size:10px}
.booth-steps li.current{background:#3b403b;color:#f8f7f3;font-weight:500}.booth-steps li.current>span{background:var(--gold);border-color:var(--gold);color:#292c29}
.booth-steps li.done>span{background:#3b403b;border-color:#3b403b;color:var(--gold)}

/* Stage: the viewfinder takes the camera's own shape and grows to fill the space */
.booth-main{position:relative;z-index:1;flex:1;min-height:0;display:flex;flex-direction:column;padding:0 var(--edge)}
.booth-stage{flex:1;min-height:0;display:flex;gap:18px}
.stage-frame{position:relative;flex:1;min-width:0;min-height:0;container-type:size;display:grid;place-items:center;padding:16px;border-radius:14px;background:var(--interior);box-shadow:inset 0 0 0 2px #b8925a66,inset 0 16px 40px #000a;touch-action:pan-y;user-select:none;-webkit-user-select:none}
.booth-viewfinder{position:relative;width:min(100cqw,calc(100cqh * var(--ratio)));height:min(100cqh,calc(100cqw / var(--ratio)));overflow:hidden;border-radius:8px;background:#26392e;isolation:isolate;box-shadow:0 14px 34px -14px #000}
.booth-viewfinder video,.booth-viewfinder>img{display:block;width:100%;height:100%;object-fit:cover}
.booth-viewfinder video.mirrored{transform:scaleX(-1)}
.booth-viewfinder .booth-sample{opacity:.85}
.stage-frame{--glow:1}
/* The live camera is a lit booth window: brass bezel, warm glow, a spotlight on the stage and a soft vignette. --glow is driven by anime.js. */
/* Less padding while live so the preview itself gets the room; the thin bezel needs only a few pixels. */
.stage-frame.is-live{padding:6px}
.stage-frame.is-live{background:radial-gradient(ellipse 70% 62% at 50% 50%,#f3d58c0d,#0000 72%),var(--interior);background:radial-gradient(ellipse 70% 62% at 50% 50%,color-mix(in srgb,#f3d58c calc(var(--glow) * 5%),#0000),#0000 72%),var(--interior)}
.booth-viewfinder.is-live{box-shadow:0 0 0 2px #141714,0 0 0 4px #b8925acc,0 0 22px 2px #f3d58c1f,0 20px 40px -18px #000;box-shadow:0 0 0 2px #141714,0 0 0 4px #b8925acc,0 0 calc(var(--glow) * 22px) calc(var(--glow) * 2px) color-mix(in srgb,#f3d58c calc(var(--glow) * 12%),#0000),0 20px 40px -18px #000}
.booth-viewfinder.is-live::before{content:'';position:absolute;inset:0;pointer-events:none;border-radius:inherit;background:radial-gradient(ellipse at center,#0000 58%,#00000026 100%)}
.is-live .viewfinder-corners i{border-color:#f3d58ca6}
.booth-viewfinder.is-print{align-self:start;background:transparent;border-radius:2px;overflow:visible;box-shadow:none}
.booth-viewfinder .booth-captured{object-fit:contain;filter:drop-shadow(0 10px 18px #000a);-webkit-touch-callout:none;transition:opacity .2s ease,filter .2s ease}
.booth-viewfinder .booth-compare{position:absolute;inset:0;animation:none}
.developing .booth-captured:not(.booth-compare){opacity:.72;filter:blur(1.5px) drop-shadow(0 10px 18px #000a)}
.viewfinder-corners{position:absolute;inset:18px;pointer-events:none;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}.viewfinder-corners i{height:24px;width:24px;border-color:#fff9;border-style:solid;border-width:1.5px 0 0 1.5px}.viewfinder-corners i:nth-child(2){justify-self:end;transform:rotate(90deg)}.viewfinder-corners i:nth-child(3){align-self:end;transform:rotate(-90deg)}.viewfinder-corners i:nth-child(4){align-self:end;justify-self:end;transform:rotate(180deg)}
.print-slot{position:absolute;top:8px;left:50%;transform:translateX(-50%);width:min(60%,300px);height:10px;transition:none;border-radius:0 0 8px 8px;background:#0a0a0a;box-shadow:inset 0 -2px 0 #444;pointer-events:none;z-index:2}

/* Welcome card before the camera is on */
.camera-permission{position:absolute;left:50%;top:50%;z-index:5;transform:translate(-50%,-50%);width:min(360px,calc(100% - 32px));max-height:calc(100% - 24px);overflow:auto;padding:26px 24px 20px;text-align:center;color:var(--ink);background:#f6efdfee;border-radius:10px;box-shadow:0 0 0 2px var(--brass),0 20px 50px -20px #000;backdrop-filter:blur(6px)}
.camera-permission .permission-icon{width:30px;height:30px;color:var(--green);margin-bottom:10px}
.camera-permission h2{font-family:var(--display);font-weight:400;font-size:30px;line-height:1.15}
.camera-permission p{margin:10px 0 18px;color:var(--muted);font-size:14px;line-height:1.6}
.camera-permission .button{min-height:48px;padding:12px 20px;font-size:14px;gap:16px}.camera-permission .button .icon{width:17px}
.camera-permission>span{display:block;font-size:11px;color:var(--muted);margin-top:12px;line-height:1.5}

/* Stage overlays: pills, flip, compare, toast */
.switch-camera{position:absolute;top:26px;right:26px;z-index:3;display:flex;align-items:center;gap:6px;min-height:44px;min-width:44px;padding:0 14px;border:1px solid #ffffff45;border-radius:22px;background:#1c2a22b3;color:#fffdf4;font-size:13px;backdrop-filter:blur(6px);transition:transform .16s var(--ease-out)}
.switch-camera .icon{width:20px;height:20px}.switch-camera:active{transform:scale(.96)}.switch-camera:disabled{opacity:.45;cursor:not-allowed}
.stage-pill,.filter-toast{position:absolute;top:28px;left:50%;z-index:3;transform:translateX(-50%);margin:0;padding:7px 14px;border-radius:20px;background:#1c2a22e0;color:#fffdf4;font-size:12px;pointer-events:none}
.filter-toast{transform:translate(-50%,-6px);opacity:0;transition:opacity .18s ease,transform .18s var(--ease-out)}
.filter-toast.visible{opacity:1;transform:translate(-50%,0)}
.compare-button{position:absolute;left:26px;bottom:26px;z-index:3;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border:1px solid #ffffff55;border-radius:22px;background:#1c2a22d0;color:#fffdf4;font-size:13px;backdrop-filter:blur(6px);touch-action:none;transition:transform .16s var(--ease-out)}
.compare-button:active{transform:scale(.96)}.compare-button.pulse{box-shadow:0 0 0 3px #fffdf455}
.finish-hint{position:absolute;right:26px;bottom:30px;z-index:3;margin:0;padding:6px 12px;border-radius:20px;background:#fffdf4e6;color:var(--ink);font-size:12px;pointer-events:none}
.confetti-layer{position:absolute;left:50%;top:40%;width:0;height:0;pointer-events:none;z-index:7}
.confetti-layer i{position:absolute;width:10px;height:13px;border-radius:2px;opacity:0}

/* Countdown ring and capture flash */
.countdown-overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:white;pointer-events:none;background:radial-gradient(circle,#0000 40%,#0003)}
.countdown-ring{position:relative;width:clamp(120px,24cqmin,190px);aspect-ratio:1;display:flex;align-items:center;justify-content:center}
.countdown-ring svg{position:absolute;inset:0;transform:rotate(-90deg)}.countdown-ring circle{fill:none;stroke-width:4}.ring-track{stroke:#ffffff40}
.ring-progress{stroke:#fffdf4;stroke-linecap:round;stroke-dasharray:283;stroke-dashoffset:0;animation:ring-drain 1s linear forwards}
.countdown-ring>span{font-size:clamp(64px,13cqmin,110px);line-height:1;font-weight:500;text-shadow:0 2px 15px #0008}
.countdown-overlay p{font-size:14px;margin-top:14px;background:#26392ec9;border-radius:20px;padding:8px 18px}
@keyframes ring-drain{to{stroke-dashoffset:283}}
.shot-flash{position:absolute;inset:0;background:#fffdf4;pointer-events:none;opacity:0;animation:flash .28s ease-out}
@keyframes flash{from{opacity:.85}to{opacity:0}}

/* Effects and Layout overlays cover the whole stage */
.stage-overlay{position:absolute;inset:0;z-index:6;padding:14px;border-radius:14px;background:#1d211ef5;overflow:auto}
.effects-grid{display:grid;grid-template-columns:repeat(var(--cols),var(--cell-w));grid-auto-rows:max-content;gap:var(--gap);justify-content:safe center;align-content:safe center;overflow-x:hidden;scrollbar-width:none}
.effects-grid::-webkit-scrollbar{display:none}
.effect-cell{position:relative;display:flex;flex-direction:column;padding:0;border:2px solid #0000;border-radius:8px;background:#2f3530;color:var(--cream);overflow:hidden;transition:border-color .15s ease,transform .16s var(--ease-out)}
.effect-cell:active{transform:scale(.97)}
.effect-cell[aria-pressed=true]{border-color:var(--gold)}
@media (hover:hover) and (pointer:fine){.effect-cell:hover{border-color:#efe4cc88}}
.effect-preview{position:relative;flex:none;aspect-ratio:var(--cell-ratio);isolation:isolate;background:#111}
.effect-preview video,.effect-preview img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.effect-preview video.mirrored{transform:scaleX(-1)}
.effect-preview :deep(.filter-finish){object-fit:cover}
.effect-preview .suggested-badge{z-index:1}
.effect-name{flex-shrink:0;padding:6px 8px 7px;font-size:13px;line-height:1.2;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.effect-cell[aria-pressed=true] .effect-name{background:var(--gold);color:#292c29;font-weight:500}
.layout-overlay{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px}
.overlay-title{margin:0;font-family:var(--display);font-size:15px;letter-spacing:.2em;text-transform:uppercase;color:var(--gold)}
.layout-cards{display:grid;grid-template-columns:repeat(3,minmax(0,190px));gap:16px;justify-content:center;width:100%}
.layout-overlay .format-card{min-height:140px;gap:10px}
.layout-overlay .format-icon{transform:scale(1.6);margin:10px 0 6px}
.layout-overlay .format-name{font-size:16px}.layout-overlay .format-note{font-size:12px}

/* Format cards (layout chooser and Finish layout tab) */
.format-card{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:84px;padding:12px 6px 8px;border:0;border-bottom:4px solid #c4b393;border-radius:8px;background:#f1e8d4;color:#62665e;transition:transform .12s var(--ease-out),border-bottom-width .12s var(--ease-out),background-color .15s ease}
.format-card:active{transform:translateY(2px);border-bottom-width:2px}
.format-card[aria-pressed=true]{background:var(--green);border-bottom-color:#1f3128;color:#f8f7f3}
.format-card[aria-pressed=true] .format-name{color:#f8f7f3}
.format-name{font-size:13px;font-weight:500;color:var(--ink);line-height:1.2}.format-note{font-size:11px;line-height:1.2}
.format-icon{display:grid;gap:2px;height:30px;align-content:center;justify-content:center}.format-icon i{display:block;background:currentColor;border-radius:1.5px;opacity:.85}
.format-icon.is-single{grid-template-columns:24px}.format-icon.is-single i{height:18px}
.format-icon.is-strip{grid-template-columns:12px}.format-icon.is-strip i{height:6px}
.format-icon.is-grid{grid-template-columns:repeat(2,12px)}.format-icon.is-grid i{height:9px}
.format-icon.is-row{grid-auto-flow:column}.format-icon.is-row i{width:9px;height:12px}

/* Motion clip: toggle, recording badge, and result actions */
.clip-toggle{position:relative;z-index:1;flex-shrink:0;display:flex;align-items:center;justify-content:center;gap:12px;min-height:44px;margin-top:6px;cursor:pointer;color:var(--cream)}
.clip-toggle input{position:absolute;opacity:0;width:1px;height:1px}
.clip-toggle .switch{position:relative;width:40px;height:24px;flex-shrink:0;border-radius:12px;background:#5c625c;transition:background-color .2s ease}
.clip-toggle .switch::after{content:'';position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fffdf4;box-shadow:0 1px 2px #0005;transition:transform .2s var(--ease-out)}
.clip-toggle input:checked+.switch{background:var(--red)}.clip-toggle input:checked+.switch::after{transform:translateX(16px)}
.clip-toggle input:focus-visible+.switch{outline:2px solid var(--gold);outline-offset:3px}
.clip-toggle input:disabled+.switch,.clip-toggle input:disabled~.clip-text{opacity:.55}
.clip-toggle:has(input:disabled){cursor:not-allowed}
.clip-text{display:flex;flex-direction:column;gap:1px;line-height:1.3}.clip-text strong{font-size:13px;font-weight:550}.clip-text small{font-size:12px;color:#c9c4b5}
.rec-indicator{position:absolute;top:26px;left:26px;z-index:3;display:inline-flex;align-items:center;gap:8px;min-height:32px;padding:0 12px;border-radius:16px;background:#1c2a22e0;color:#fffdf4;font-size:12px;font-weight:550;letter-spacing:.04em;pointer-events:none}
.rec-indicator i{width:10px;height:10px;border-radius:50%;background:#e5483a;box-shadow:0 0 0 3px #e5483a40;animation:rec-pulse 1.2s ease-in-out infinite}
@keyframes rec-pulse{50%{opacity:.35}}
.booth-viewfinder .booth-clip{position:absolute;inset:0;z-index:2;width:100%;height:100%;object-fit:contain;background:#000}
.clip-actions{position:absolute;right:26px;bottom:26px;z-index:3;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px}
.clip-action{display:inline-flex;align-items:center;gap:7px;min-height:44px;padding:0 15px;border:1px solid #ffffff55;border-radius:22px;background:#1c2a22d0;color:#fffdf4;font-size:13px;text-decoration:none;backdrop-filter:blur(6px);transition:transform .16s var(--ease-out),border-color .15s ease}
.clip-action:active{transform:scale(.96)}
@media (hover:hover) and (pointer:fine){.clip-action:hover{border-color:#fffdf4}}
.clip-action[aria-pressed=true]{border-color:var(--gold);color:var(--gold)}
.clip-action .icon{width:16px;height:16px}
.clip-note{display:inline-flex;align-items:center;min-height:36px;padding:0 13px;border-radius:18px;background:#1c2a22d0;color:#efe4cc;font-size:12px}

/* Status line and console */
.booth-status{position:relative;z-index:1;flex-shrink:0;margin:8px 0 0;min-height:18px;text-align:center;font-size:12px;line-height:1.5;color:#c9c4b5}
.booth-console{position:relative;z-index:1;flex-shrink:0;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:14px;margin:8px 0 calc(16px + env(safe-area-inset-bottom));padding:12px 18px;border-radius:18px;background:var(--console);box-shadow:inset 0 2px 0 #ffffff12,0 0 0 2px #b8925a55,0 14px 30px -16px #000}
.console-left{justify-self:start;display:flex;align-items:center;gap:10px;min-width:0}
.console-right{justify-self:end;display:flex;align-items:center;gap:10px;min-width:0}
.console-pill{display:inline-flex;align-items:center;gap:10px;min-height:50px;padding:0 20px;border:1px solid #6c726b;border-radius:25px;background:#2f3430;color:var(--cream);font-size:14px;white-space:nowrap;transition:transform .16s var(--ease-out),border-color .15s ease,color .15s ease}
.console-pill:active:not(:disabled){transform:scale(.96)}
@media (hover:hover) and (pointer:fine){.console-pill:not(:disabled):hover{border-color:var(--cream)}}
.console-pill[aria-expanded=true]{border-color:var(--gold);color:var(--gold)}
.console-pill:disabled{opacity:.45;cursor:not-allowed}
.console-pill .icon{width:20px;height:20px}
.console-pill .format-icon{height:22px;color:var(--cream)}
.pill-chevron{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;opacity:.7}
.retake-button.confirming{border-color:#f3b3a5;color:#f3b3a5}
.shot-tray{display:flex;gap:6px;align-items:center}
.tray-slot{width:38px;height:38px;flex-shrink:0;display:flex;align-items:center;justify-content:center;border:1px dashed #6c726b;border-radius:5px;background:#2f3430;color:#c9c4b5;font-size:11px;overflow:hidden;transition:border-color .2s ease}
.tray-slot.next{border:1.5px solid var(--gold);color:var(--gold)}
.tray-slot.filled{border:1px solid #f8f7f3}.tray-slot img{width:100%;height:100%;object-fit:cover}
.cancel-session{min-height:46px;display:flex;align-items:center;gap:8px;padding:0 6px;border:0;background:transparent;color:#f3b3a5;font-size:14px}
.cancel-session kbd{font-family:inherit;font-size:10px;border:1px solid #7a5a52;border-radius:3px;padding:1px 5px}
.shutter{width:84px;height:84px;padding:6px;border:0;border-radius:50%;background:#e9dcc9;box-shadow:0 6px 0 #b9ab94,0 10px 16px -6px #000a;transition:transform .12s var(--ease-out),box-shadow .12s var(--ease-out)}
.shutter>span{display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:50%;background:var(--red);box-shadow:inset 0 -5px 0 #7e2f21,inset 0 3px 0 #c45a46;color:#f8f7f3;font-size:13px;font-weight:500;letter-spacing:.14em;text-transform:uppercase}
.shutter:not(:disabled):active{transform:translateY(5px);box-shadow:0 1px 0 #b9ab94,0 3px 8px -4px #000a}
.shutter:disabled{opacity:.45;cursor:not-allowed}
.shutter:not(:disabled){animation:snap-invite 2.4s ease-in-out infinite}
.is-shooting .shutter{animation:none}.is-shooting .shutter>span{opacity:.75}
@keyframes snap-invite{0%,70%,100%{box-shadow:0 6px 0 #b9ab94,0 10px 16px -6px #000a,0 0 0 0 #f3d58c00}85%{box-shadow:0 6px 0 #b9ab94,0 10px 16px -6px #000a,0 0 0 12px #f3d58c55}}
@media (hover:hover) and (pointer:fine){.shutter:not(:disabled):hover{transform:translateY(-1px)}}
.download-pill{display:inline-flex;align-items:center;gap:10px;min-height:58px;padding:0 30px;border:0;border-radius:29px;background:var(--red);color:#fffaf0;font-size:16px;font-weight:500;text-decoration:none;box-shadow:inset 0 -4px 0 #7e2f21,0 6px 0 #5c2016,0 12px 18px -8px #000a;transition:transform .12s var(--ease-out),box-shadow .12s var(--ease-out)}
.download-pill:active{transform:translateY(4px);box-shadow:inset 0 -4px 0 #7e2f21,0 2px 0 #5c2016}
.download-pill:disabled{opacity:.6}
.download-pill .icon{width:20px;height:20px}
.console-center{display:flex;align-items:center;gap:12px}
.video-pill{background:var(--green);box-shadow:inset 0 -4px 0 #1f3128,0 6px 0 #16241d,0 12px 18px -8px #000a}
.video-pill:active{box-shadow:inset 0 -4px 0 #1f3128,0 2px 0 #16241d}

/* Finish panel: a cream menu card inside the booth */
.booth-looks{flex:0 0 clamp(320px,32vw,440px);min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:22px 22px 18px;border-radius:14px;color:var(--ink);background:#f6efdf;box-shadow:0 0 0 2px var(--brass),0 16px 34px -14px #000c}
.booth-looks h2{font-size:28px}
.squiggle{position:relative;padding-bottom:10px}
.squiggle::after{content:'';position:absolute;left:0;bottom:0;width:120px;height:8px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='8'%3E%3Cpath d='M0 4 Q6 0 12 4 T24 4' fill='none' stroke='%23a23f2e' stroke-width='2.2' stroke-linecap='round'/%3E%3C/svg%3E") 0 0/24px 8px repeat-x}
.looks-intro{color:var(--muted);font-size:13px;line-height:1.6;margin-top:10px}
.print-tools{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:16px;flex-wrap:wrap}
.stamp-toggle{display:flex;align-items:center;gap:12px;min-height:44px;cursor:pointer;flex:1 1 145px}
.caption-trigger,.caption-actions button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:var(--green);font-size:13px;font-weight:550}
.caption-trigger{box-shadow:inset 0 0 0 1px #334d4040}
.caption-trigger .icon{width:15px;height:15px}
.caption-trigger[aria-expanded=true],.caption-trigger:hover,.caption-actions button:hover{background:#334d4010}
.caption-form{margin-top:8px;padding:12px;background:var(--surface);border:1px solid var(--line);border-radius:8px}
.caption-label,.caption-actions{display:flex;align-items:center;justify-content:space-between;gap:8px}
.caption-label label{font-size:13px;font-weight:550}
.caption-label small{font-size:12px;font-variant-numeric:tabular-nums;color:var(--muted)}
.caption-form input{width:100%;min-height:44px;margin:5px 0;padding:8px 10px;border:1px solid #83877d;border-radius:4px;background:var(--surface);color:var(--ink);font:inherit;font-size:16px}
.caption-actions{justify-content:flex-end;flex-wrap:wrap}
.caption-actions .frame-default{margin-right:auto;padding-inline:4px;text-decoration:underline;text-underline-offset:3px}
.caption-actions .apply-caption{padding-inline:16px;background:var(--green);color:var(--surface)}
.caption-actions .apply-caption:hover{background:var(--ink)}
.caption-error{color:var(--red);font-size:13px}
.stamp-toggle input{position:absolute;opacity:0;width:1px;height:1px}
.stamp-toggle .switch{position:relative;width:40px;height:24px;flex-shrink:0;border-radius:12px;background:#cfcabb;transition:background-color .2s ease}
.stamp-toggle .switch::after{content:'';position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fffdf4;box-shadow:0 1px 2px #0003;transition:transform .2s var(--ease-out)}
.stamp-toggle input:checked+.switch{background:var(--green)}.stamp-toggle input:checked+.switch::after{transform:translateX(16px)}
.stamp-toggle input:focus-visible+.switch{outline:2px solid var(--green);outline-offset:2px}
.stamp-toggle input:disabled+.switch{opacity:.5}
.stamp-text{display:flex;flex-direction:column;gap:2px}.stamp-text strong{font-size:13px;font-weight:500}.stamp-text small{font-size:11px;color:var(--muted);letter-spacing:.02em}
.editor-options{display:flex;gap:4px;margin-top:16px;padding:4px;background:#eee4cf;border:1px solid #dccfb4;border-radius:8px}
.editor-options button{flex:1;min-height:44px;border:0;border-radius:5px;background:transparent;color:var(--muted);font-size:13px;transition:background-color .15s ease,color .15s ease}
.editor-options button[aria-selected=true]{background:var(--green);color:#fffdf4}
.panel-fieldset{margin-top:18px;min-width:0}
.booth-filter-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px 12px}
.look-choice{padding:0;border:0;background:transparent;min-width:0;text-align:left;color:var(--ink);border-radius:4px}
.look-thumbnail{display:block;position:relative;aspect-ratio:1/1.05;padding:5px 5px 16px;background:#fbf6ea;border:1px solid #dccfb4;border-radius:4px;box-shadow:0 6px 14px -10px #18231c66;transition:border-color .15s ease,transform .16s var(--ease-out),rotate .25s var(--ease-out)}
.look-thumbnail img{width:100%;height:100%;object-fit:cover;display:block;border-radius:2px}
.look-choice:nth-child(odd) .look-thumbnail,.strip-design-choice:nth-child(odd) .design-thumbnail{rotate:-1.6deg}
.look-choice:nth-child(even) .look-thumbnail,.strip-design-choice:nth-child(even) .design-thumbnail{rotate:1.4deg}
@media (hover:hover) and (pointer:fine){.look-choice:not(:disabled):hover .look-thumbnail,.strip-design-choice:not(:disabled):hover .design-thumbnail{rotate:0deg;border-color:var(--muted)}}
.look-choice:not(:disabled):active .look-thumbnail{transform:scale(.97)}
.is-selected .look-thumbnail{rotate:0deg;transform:scale(1.04);border:2px solid var(--red);padding:4px 4px 15px}
.look-check{position:absolute;bottom:8px;right:8px;display:flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:var(--red);color:white;font-size:12px;transform:rotate(-12deg)}
.look-name{display:block;margin-top:8px;font-size:12px;line-height:1.5;font-weight:500}.is-selected .look-name{color:var(--red)}
.look-tag{display:block;font-size:10px;color:var(--muted);margin-top:2px}
.look-choice:disabled{opacity:1;cursor:default}
.suggested-badge{position:absolute;top:7px;left:7px;background:var(--green);color:#fffdf4;font-size:9px;line-height:1;padding:4px 6px;border-radius:3px}
.strip-design-grid{display:grid;grid-template-columns:1fr 1fr;gap:17px 12px}
.strip-design-choice{min-width:0;padding:0;border:0;background:transparent;text-align:left;color:var(--ink);border-radius:4px}
.design-thumbnail{display:flex;align-items:center;justify-content:center;position:relative;height:150px;border:1px solid #dccfb4;border-radius:4px;padding:10px;box-shadow:0 6px 14px -10px #18231c66;transition:border-color .15s ease,transform .16s var(--ease-out),rotate .25s var(--ease-out)}
.design-thumbnail img{display:block;max-width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 2px 3px #302e2630)}
.strip-design-choice.is-selected .design-thumbnail{rotate:0deg;transform:scale(1.04);border:2px solid var(--red);padding:9px}
.strip-design-choice:not(:disabled):active .design-thumbnail{transform:scale(.97)}
.strip-design-choice .look-tag{font-size:10px;line-height:1.5}
.strip-design-choice.is-unavailable{cursor:not-allowed}.strip-design-choice.is-unavailable .look-name{color:var(--muted)}
.design-unavailable{font-size:10px;line-height:1.4;color:var(--muted);text-align:center}
.design-guidance,.design-source{color:var(--muted);font-size:11px;line-height:1.7;margin-top:16px}.design-source{font-size:10px;margin-top:12px}.design-source a{text-decoration:underline;text-underline-offset:3px}
.layout-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.layout-grid .format-card{min-height:96px}
.reorder-title{margin-top:22px;font-size:13px;font-weight:500;color:var(--ink)}
.reorder-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:10px;margin:10px 0 0;padding:0;list-style:none}
.reorder-hint{margin-top:4px;color:var(--muted);font-size:12px;line-height:1.5}
.reorder-slot{position:relative}
.reorder-place{position:absolute;top:7px;left:7px;z-index:3;display:grid;place-items:center;width:30px;height:30px;border:2px solid #fffaf0;border-radius:50%;background:var(--green);color:#fffdf4;font-size:15px;font-weight:700;line-height:1;box-shadow:0 2px 6px rgba(31,49,40,.35);pointer-events:none}
.reorder-card:focus-visible{outline:3px solid var(--green);outline-offset:2px}
.reorder-card{position:relative;display:block;width:100%;padding:0;border:2px solid transparent;border-radius:8px;background:none;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;transition:border-color .15s ease,box-shadow .15s ease,opacity .15s ease}
.reorder-card img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:6px;pointer-events:none}
.reorder-card:hover{border-color:#dccfb4}
.reorder-card.is-lifted{z-index:4;cursor:grabbing;border-color:var(--green);box-shadow:0 12px 24px rgba(31,49,40,.28)}
.is-dragging .reorder-card{will-change:transform}
.photos-panel{margin-bottom:18px}
.reorder-grid.is-single{grid-template-columns:minmax(0,220px)}
.spare-title{margin-top:18px;font-size:12px;font-weight:500;color:var(--ink)}.spare-title span{margin-left:6px;color:var(--muted);font-weight:400}
.spare-grid{grid-template-columns:repeat(auto-fill,minmax(84px,1fr))}
.reorder-card.is-spare{border:2px dashed #cdbd9c;opacity:.85}
.reorder-card.is-spare.is-lifted,.reorder-card.is-spare.is-picked{opacity:1;border-style:solid}
.reorder-card.is-picked{border-color:var(--green);box-shadow:0 0 0 3px rgba(51,77,64,.25)}
.reorder-card:disabled{cursor:default;opacity:.6}
.pairing{margin-top:18px;padding:13px 14px;border:1px solid #dccfb4;border-radius:8px;background:#efe5cf}.pairing p{font-size:12px;line-height:1.6;color:var(--muted)}.pairing strong{color:var(--ink);font-weight:500}
.pairing-options{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.pairing-options button{min-height:44px;padding:0 14px;border:1px solid #dccfb4;border-radius:22px;background:#fffaf0;color:var(--ink);font-size:12px;transition:transform .16s var(--ease-out)}
.pairing-options button:active:not(:disabled){transform:scale(.97)}
.pairing-options button[aria-pressed=true]{background:var(--green);border-color:var(--green);color:#fffdf4}
.pairing-options button:disabled{opacity:.5}
.pairing-note{font-size:12px;line-height:1.6;color:var(--muted);margin-bottom:14px}
.selected-look-note{display:flex;gap:10px;align-items:center;margin-top:20px}.look-note-line{width:20px;height:1px;background:var(--red);flex-shrink:0}.selected-look-note p{font-family:var(--display);font-style:italic;font-size:15px;line-height:1.5;color:var(--red)}
.booth-privacy{display:flex;align-items:flex-start;gap:12px;border-top:1px solid #dccfb4;margin-top:22px;padding-top:18px}.booth-privacy .icon{width:19px;height:19px;color:var(--green)}.booth-privacy strong{font-weight:500;font-size:12px}.booth-privacy p{font-size:11px;color:var(--muted);line-height:1.8;margin-top:6px}

@media(max-width:1100px){.admit-ticket{display:none}.booth-top{grid-template-columns:auto minmax(0,1fr)}.booth-marquee{min-width:0}}

/* Phones: the same booth, tighter. Finish stacks the print over the editing card. */
@media(max-width:760px){
  .booth-page{--curtain:10px;--edge:calc(var(--curtain) + 8px)}
  .booth-awning{height:28px;background:repeating-linear-gradient(90deg,#a23f2e 0 24px,#efe4cc 24px 48px)}
  .booth-awning::after{height:12px;background:radial-gradient(circle at 12px 0,#a23f2e 11px,#0000 12px) 0 0/48px 12px repeat-x,radial-gradient(circle at 36px 0,#efe4cc 11px,#0000 12px) 0 0/48px 12px repeat-x}
  .booth-top{padding:16px var(--edge) 2px;gap:10px}
  .home-plaque{padding:2px 8px}.home-plaque :deep(.brand-logo){width:64px;height:28px}
  .booth-marquee{padding:6px 10px;gap:8px}.marquee-title{font-size:11px;letter-spacing:.14em}
  .booth-steps{margin:6px 0}.booth-steps li{font-size:11px;padding-right:8px}
  .stage-frame{padding:8px;border-radius:12px}
  .switch-camera{top:14px;right:14px}
  .stage-pill,.filter-toast{top:16px}
  .compare-button{left:14px;bottom:14px}
  .camera-permission{padding:18px 16px 14px}.camera-permission h2{font-size:24px}.camera-permission p{font-size:13px;margin:8px 0 14px}
  .effects-grid{padding:8px}
  .effect-name{font-size:11px;padding:5px 4px}
  .layout-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .layout-overlay .format-card{min-height:96px}
  .layout-overlay .format-icon{transform:scale(1.3)}
  .booth-status{font-size:11px;margin-top:6px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .booth-console{gap:8px;padding:10px;margin:6px 0 calc(10px + env(safe-area-inset-bottom));border-radius:16px}
  .console-pill{min-height:46px;padding:0 14px;font-size:13px;gap:8px}
  .shutter{width:72px;height:72px;padding:5px}
  .tray-slot{width:26px;height:26px}.shot-tray{gap:4px}
  .download-pill{min-height:50px;padding:0 16px;gap:8px;font-size:14px}
  .is-finishing .booth-awning,.is-finishing .booth-top,.is-finishing .booth-steps{display:none}
  .is-finishing .booth-main{padding-top:calc(10px + env(safe-area-inset-top))}
  .is-finishing .booth-stage{flex-direction:column;gap:10px}
  .is-finishing .stage-frame{flex:1 1 52%;min-height:220px;padding:10px;overflow:hidden}
  .is-finishing .booth-looks{flex:1 1 48%;min-height:230px;padding:12px 14px 14px;border-radius:18px}
  .is-finishing .booth-filter-grid,.is-finishing .strip-design-grid{margin-inline:-14px;padding-inline:14px;scroll-padding-inline:14px}
  .is-finishing .booth-looks{overflow-x:hidden}
  .is-finishing .booth-looks>h2{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  .is-finishing .looks-intro{display:none}
  .is-finishing .print-tools{margin-top:0}
  .is-finishing .stamp-text small{font-size:11px}
  .is-finishing .editor-options{margin-top:8px}
  .is-finishing .panel-fieldset{margin-top:12px}
  .is-finishing .booth-privacy{display:none}
  .is-finishing .booth-status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;margin:0}
  .is-finishing .booth-status.urgent{position:static;width:auto;height:auto;clip-path:none;white-space:normal;margin-top:6px;color:#f3b3a5}
  .is-finishing .booth-console{display:flex;align-items:center;gap:8px;margin-top:8px}
  .is-finishing .console-center{flex:1;min-width:0}
  /* With a clip, both saves take their own full-width row above the icon controls. */
  .is-finishing:has(.video-pill) .booth-console{flex-wrap:wrap}
  .is-finishing:has(.video-pill) .console-center{order:-1;flex:1 1 100%;gap:8px}
  .is-finishing:has(.video-pill) .console-center>*{flex:1;min-width:0;min-height:50px}
  .is-finishing:has(.video-pill) .console-right{margin-left:auto}
  .is-finishing .download-pill{width:100%;justify-content:center;padding:0 14px}
  .is-finishing .console-left .pill-text{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .is-finishing .console-left .console-pill,.is-finishing .console-right .console-pill{width:48px;min-height:48px;padding:0;justify-content:center}
  .is-finishing .console-right{gap:8px}
  .compare-button{left:12px;bottom:12px;padding:0 12px;font-size:12px}
  .clip-actions{right:12px;bottom:12px;flex-direction:column;align-items:flex-end;gap:6px}
  .clip-action{padding:0 12px;font-size:12px}
  .rec-indicator{top:14px;left:14px}
  .clip-toggle{margin-top:4px;justify-content:flex-start}
  .compare-button .icon{width:16px;height:16px}
  .is-finishing .console-right .pill-text{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .finish-hint{display:none}
  .booth-looks h2{font-size:22px}
  .booth-filter-grid,.strip-design-grid{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;margin-inline:-16px;padding:4px 16px 10px;scroll-padding-inline:16px;scrollbar-width:none}
  .booth-filter-grid::-webkit-scrollbar,.strip-design-grid::-webkit-scrollbar{display:none}
  .look-choice{flex:0 0 80px;scroll-snap-align:start}.look-name{font-size:11px}.look-tag{display:none}
  .look-thumbnail{padding:3px 3px 10px}.is-selected .look-thumbnail{padding:2px 2px 9px}
  .look-check{width:16px;height:16px;bottom:5px;right:5px;font-size:10px}
  .strip-design-choice{flex:0 0 104px;scroll-snap-align:start}.design-thumbnail{height:clamp(110px,18dvh,150px)}.strip-design-choice .look-tag{display:none}
}
@media (prefers-reduced-motion:reduce){
  .rec-indicator i{animation:none}
  .ring-progress,.tray-slot img,.bulbs,.chasing .bulbs,.booth-viewfinder .booth-captured,.shutter:not(:disabled){animation:none}
  .shot-flash{animation-duration:.12s}
  .filter-toast{transform:translate(-50%,0)}
  .effect-cell,.stamp-toggle .switch,.stamp-toggle .switch::after,.format-card,.shutter,.look-thumbnail,.design-thumbnail,.console-pill,.download-pill,.home-plaque{transition:none}
}
</style>
