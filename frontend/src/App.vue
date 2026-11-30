<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { animate, createTimeline, spring, stagger, utils } from 'animejs';
import BrandLogo from './components/BrandLogo.vue';
import FilterFinish from './components/FilterFinish.vue';
import { photoFilters, filterEffects } from './photoFilters.js';
import { createStripCanvas, loadStripArtwork, stripDesigns } from './stripDesigns.js';
import { recommendFilters } from './filterRecommendations.js';
import { deckDragPosition, deckPose, deckSnapTarget } from './deckLayout.js';

const activeFilter = ref('vintage');
const activeLook = computed(() => photoFilters.find(filter => filter.id === activeFilter.value));
const mobileMenuOpen = ref(false);
const menuButton = ref(null);
const page = ref(null);
const lookPhoto = ref(null);
const pickedLook = ref(false);
function openCamera(filter = pickedLook.value ? activeFilter.value : 'original') { window.location.hash = `camera?filter=${encodeURIComponent(filter)}`; }
function closeMenu(event) {
  if (!mobileMenuOpen.value) return;
  mobileMenuOpen.value = false;
  if (event?.key === 'Escape') menuButton.value?.focus();
}
function handleEscape(event) { if (event.key === 'Escape') closeMenu(event); }

// Real sample prints, made by the same renderer the booth uses, each with its suggested look.
const frames = stripDesigns.map(design => ({ ...design, look: photoFilters.find(filter => filter.id === (recommendFilters(design.id)[0]?.id || 'original')) }));
const heroFrames = ['retro-cinema', 'rose', 'retro-instant'].map(id => frames.find(frame => frame.id === id));
const prints = ref({});
function loadImage(src) {
  return new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = src; });
}
async function buildSampleCapture() {
  const [images, artwork] = await Promise.all([Promise.all(['friends', 'portrait', 'coast'].map(name => loadImage(`/assets/${name}.jpg`))), loadStripArtwork()]);
  const width = 640, height = 480, border = Math.round(width * .035), count = images.length;
  const canvas = document.createElement('canvas');
  canvas.width = width + border * 2;
  canvas.height = height * count + border * (count + 1);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fffdf4';
  context.fillRect(0, 0, canvas.width, canvas.height);
  images.forEach((image, index) => {
    // Cover-crop each sample to the booth's 4:3 shot, never stretched.
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const cropWidth = width / scale, cropHeight = height / scale;
    context.drawImage(image, (image.naturalWidth - cropWidth) / 2, (image.naturalHeight - cropHeight) / 2, cropWidth, cropHeight, border, border + index * (height + border), width, height);
  });
  return { canvas, width, height, count, border, layout: 'strip', artwork };
}
function renderPrint(capture, frame) {
  try { return createStripCanvas(capture, frame.id, 280, filterEffects[frame.look.id]).toDataURL('image/jpeg', .86); }
  catch { return createStripCanvas(capture, frame.id, 280, 'none').toDataURL('image/jpeg', .86); }
}

// Motion: strips drop onto the line and sway; sections slide in once. Nothing moves under reduced motion.
let motionQuery;
const calm = () => !!motionQuery?.matches;
const running = [];
let revealObserver;
function dropPrints() {
  if (!page.value || calm()) return;
  const hanging = page.value.querySelectorAll('.hanging-print');
  const swing = spring({ bounce: .55, duration: 900 });
  createTimeline()
    .add(hanging, { y: ['-120%', '0%'], rotate: { from: () => utils.random(-14, 14), to: 0 }, opacity: [0, 1], ease: swing, delay: stagger(140) })
    .call(() => hanging.forEach((print, index) => {
      running.push(animate(print, { rotate: [index % 2 ? 1.6 : -1.6, index % 2 ? -1.6 : 1.6], duration: utils.random(3400, 4600), ease: 'inOutSine', loop: true, alternate: true }));
    }));
}
function revealOnScroll() {
  if (!page.value || calm()) return;
  const blocks = page.value.querySelectorAll('[data-reveal]');
  utils.set(blocks, { opacity: 0, y: 32 });
  revealObserver = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    revealObserver.unobserve(entry.target);
    const items = entry.target.querySelectorAll('[data-reveal-item]');
    animate(entry.target, { opacity: 1, y: 0, duration: 700, ease: 'out(3)' });
    if (items.length) animate(items, { opacity: [0, 1], y: [24, 0], delay: stagger(70, { start: 120 }), duration: 600, ease: 'out(3)' });
  }), { rootMargin: '0px 0px -12% 0px' });
  blocks.forEach(block => revealObserver.observe(block));
}
watch(activeFilter, () => {
  if (!calm() && lookPhoto.value) running.push(animate(lookPhoto.value, { opacity: [.55, 1], scale: [1.015, 1], duration: 420, ease: 'out(3)' }));
});
function handleMotionPreference() {
  if (!motionQuery.matches) return;
  running.forEach(animation => animation.revert());
  revealObserver?.disconnect();
  deckObserver?.disconnect();
  deckState.spread = 1;
  layoutDeck();
  page.value?.querySelectorAll('[data-reveal], [data-reveal-item], .hanging-print').forEach(element => { element.style.removeProperty('opacity'); element.style.removeProperty('transform'); });
}

// Fanned frame deck: drag, flick, tap, buttons, or arrow keys bring a frame to the front.
const deck = ref(null);
// Start a few cards in so the fan opens to both sides.
const deckIndex = ref(2);
const deckState = { position: 2, spread: 1 };
let deckMotion, deckDrag, deckObserver;
const deckSpacing = () => (window.innerWidth < 700 ? 62 : 124);
function layoutDeck() {
  deck.value?.querySelectorAll('.deck-card').forEach((card, index) => {
    const pose = deckPose(index - deckState.position, deckSpacing(), deckState.spread);
    card.style.transform = `translate(calc(-50% + ${pose.x}px), ${pose.y}px) rotate(${pose.rotate}deg) scale(${pose.scale})`;
    card.style.zIndex = pose.z;
    card.style.opacity = pose.opacity;
    card.toggleAttribute('inert', pose.opacity === 0);
  });
}
function goToFrame(index) {
  const target = Math.max(0, Math.min(frames.length - 1, index));
  deckIndex.value = target;
  deckMotion?.pause();
  if (calm()) { deckState.position = target; layoutDeck(); return; }
  deckMotion = animate(deckState, { position: target, ease: spring({ bounce: .22, duration: 700 }), onRender: layoutDeck });
}
function deckPointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  deckMotion?.pause();
  deckDrag = { id: event.pointerId, x: event.clientX, start: deckState.position, moved: false, lastX: event.clientX, lastTime: performance.now(), velocity: 0 };
}
function deckPointerMove(event) {
  if (!deckDrag || event.pointerId !== deckDrag.id) return;
  const dx = event.clientX - deckDrag.x;
  if (!deckDrag.moved && Math.abs(dx) < 6) return;
  if (!deckDrag.moved) { deckDrag.moved = true; deck.value.setPointerCapture(event.pointerId); }
  const now = performance.now();
  deckDrag.velocity = (event.clientX - deckDrag.lastX) / Math.max(1, now - deckDrag.lastTime);
  deckDrag.lastX = event.clientX; deckDrag.lastTime = now;
  deckState.position = deckDragPosition(deckDrag.start, dx, deckSpacing(), frames.length);
  layoutDeck();
}
function deckPointerUp(event) {
  if (!deckDrag || event.pointerId !== deckDrag.id) return;
  const { moved, velocity } = deckDrag;
  deckDrag = undefined;
  if (moved) goToFrame(deckSnapTarget(deckState.position, velocity, deckSpacing(), frames.length));
}
function deckKey(event) {
  if (event.key === 'ArrowRight') { event.preventDefault(); goToFrame(deckIndex.value + 1); }
  else if (event.key === 'ArrowLeft') { event.preventDefault(); goToFrame(deckIndex.value - 1); }
}
function dealDeck() {
  if (!deck.value) return;
  if (calm()) { layoutDeck(); return; }
  deckState.spread = 0;
  layoutDeck();
  deckObserver = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    deckObserver.disconnect();
    running.push(animate(deckState, { spread: 1, ease: spring({ bounce: .3, duration: 1100 }), delay: 150, onRender: layoutDeck }));
  }, { threshold: .35 });
  deckObserver.observe(deck.value);
}

onMounted(() => {
  window.addEventListener('resize', layoutDeck);
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  motionQuery.addEventListener('change', handleMotionPreference);
  dealDeck();
  window.addEventListener('keydown', handleEscape);
  if (!calm()) {
    utils.set(page.value.querySelectorAll('.hanging-print'), { opacity: 0 });
    animate(page.value.querySelectorAll('.hero-line'), { y: ['110%', '0%'], duration: 900, delay: stagger(110), ease: 'out(4)' });
    animate(page.value.querySelectorAll('.hero-fade'), { opacity: [0, 1], y: [12, 0], duration: 700, delay: stagger(90, { start: 380 }), ease: 'out(3)' });
  }
  revealOnScroll();
  buildSampleCapture().then(capture => {
    prints.value = Object.fromEntries(frames.map(frame => [frame.id, renderPrint(capture, frame)]));
    requestAnimationFrame(dropPrints);
  }).catch(() => {
    // Sample prints are decorative; without them the page still works.
    page.value?.querySelectorAll('.hanging-print').forEach(print => print.style.removeProperty('opacity'));
  });
});
onBeforeUnmount(() => {
  deckMotion?.pause();
  deckObserver?.disconnect();
  window.removeEventListener('resize', layoutDeck);
  running.forEach(animation => animation.revert());
  revealObserver?.disconnect();
  motionQuery?.removeEventListener('change', handleMotionPreference);
  window.removeEventListener('keydown', handleEscape);
});
</script>

<template>
  <svg class="icon-definitions" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>
    <symbol id="camera" viewBox="0 0 24 24"><path d="M4 7h4l2-3h4l2 3h4v13H4z"/><circle cx="12" cy="13" r="4"/></symbol>
    <symbol id="arrow" viewBox="0 0 24 24"><path d="M4 12h15M13 5l7 7-7 7"/></symbol>
    <symbol id="close" viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></symbol>
    <symbol id="lock" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></symbol>
    <symbol id="user-off" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 13-6.2M3 3l18 18"/></symbol>
    <symbol id="phone" viewBox="0 0 24 24"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></symbol>
  </defs></svg>
  <a class="skip-link" href="#main">Skip to content</a>

  <div ref="page" class="landing">
    <header class="site-header wrap">
      <a class="brand-link" href="#" aria-label="Capturo home"><BrandLogo /></a>
      <nav id="main-navigation" :class="{ 'is-open': mobileMenuOpen }" aria-label="Main navigation">
        <a href="#looks" @click="closeMenu">Looks</a>
        <a href="#frames" @click="closeMenu">Frames</a>
        <a href="#how-it-works" @click="closeMenu">How it works</a>
        <a href="#questions" @click="closeMenu">FAQ</a>
      </nav>
      <button class="nav-cta" type="button" @click="openCamera()">Open the booth</button>
      <button ref="menuButton" class="menu-toggle" type="button" :aria-expanded="mobileMenuOpen" aria-controls="main-navigation" :aria-label="mobileMenuOpen ? 'Close navigation' : 'Open navigation'" @click="mobileMenuOpen = !mobileMenuOpen">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path v-if="!mobileMenuOpen" d="M4 7h16M4 12h16M4 17h16"/><use v-else href="#close"/></svg>
      </button>
    </header>

    <main id="main">
      <section class="hero wrap" aria-labelledby="hero-title">
        <div class="hero-copy">
          <h1 id="hero-title"><span class="hero-mask"><span class="hero-line">Your browser is</span></span><span class="hero-mask"><span class="hero-line">the photo booth.</span></span></h1>
          <p class="hero-lede hero-fade">Strike a pose, get a printed strip. Eleven film looks, ten frames, and nothing to install. Your photos never leave your device.</p>
          <div class="hero-actions hero-fade">
            <button class="cta" type="button" @click="openCamera()"><svg class="icon" aria-hidden="true"><use href="#camera"/></svg>Open the booth</button>
            <a class="text-link" href="#how-it-works">See how it works</a>
          </div>
          <ul class="hero-facts hero-fade" aria-label="Why Capturo">
            <li><svg class="icon" aria-hidden="true"><use href="#user-off"/></svg>No sign-up</li>
            <li><svg class="icon" aria-hidden="true"><use href="#lock"/></svg>Nothing uploaded</li>
            <li><svg class="icon" aria-hidden="true"><use href="#phone"/></svg>Works on phones</li>
          </ul>
        </div>

        <div class="print-line" aria-label="Sample photo strips made with Capturo">
          <span class="line-string" aria-hidden="true"></span>
          <figure v-for="frame in heroFrames" :key="frame.id" class="hanging-print">
            <span class="clip" aria-hidden="true"></span>
            <img v-if="prints[frame.id]" :src="prints[frame.id]" :alt="`Sample strip in the ${frame.name} frame with the ${frame.look.name} filter`">
            <span v-else class="print-placeholder" aria-hidden="true"></span>
          </figure>
        </div>
      </section>

      <section id="looks" class="looks wrap" aria-labelledby="looks-title" data-reveal>
        <div class="section-head">
          <h2 id="looks-title">Eleven looks. Try them on.</h2>
          <p>The same filters you get in the booth, from clean to properly worn-in. Change your mind after the shoot; your originals stay untouched.</p>
        </div>
        <div class="looks-stage">
          <figure class="look-photo">
            <div class="look-frame">
              <img ref="lookPhoto" src="/assets/friends.jpg" alt="Friends sitting together outdoors, shown with the selected filter" width="900" height="506" :style="{ filter: filterEffects[activeFilter] }">
              <FilterFinish :filter="activeFilter" :width="900" :height="506" />
            </div>
            <figcaption><strong>{{ activeLook.name }}</strong><span>{{ activeLook.note }}</span></figcaption>
          </figure>
          <div class="look-picker">
            <div class="look-grid" role="group" aria-label="Choose a filter">
              <button v-for="filter in photoFilters" :key="filter.id" type="button" class="look-chip" :aria-pressed="activeFilter === filter.id" data-reveal-item @click="activeFilter = filter.id; pickedLook = true">
                <span class="chip-thumb"><img src="/assets/portrait.jpg" alt="" :style="{ filter: filterEffects[filter.id] }" loading="lazy"><FilterFinish :filter="filter.id" :width="120" :height="120" /></span>
                <span class="chip-name">{{ filter.name }}</span>
              </button>
            </div>
            <button class="cta cta-secondary" type="button" @click="openCamera(activeFilter)">Shoot with {{ activeLook.name }}<svg class="icon" aria-hidden="true"><use href="#arrow"/></svg></button>
          </div>
        </div>
      </section>

      <section id="frames" class="frames" aria-labelledby="frames-title" data-reveal>
        <div class="section-head wrap">
          <h2 id="frames-title">Ten frames, printed in your browser.</h2>
          <p>Every strip in this deck was just made on this page by the same renderer the booth uses. Slide through and each frame shows its suggested look.</p>
        </div>
        <div class="deck-wrap" role="group" aria-roledescription="carousel" aria-label="Strip frames" @keydown="deckKey">
          <ul ref="deck" class="deck" @pointerdown="deckPointerDown" @pointermove="deckPointerMove" @pointerup="deckPointerUp" @pointercancel="deckPointerUp">
            <li v-for="(frame, index) in frames" :key="frame.id" class="deck-item">
              <button type="button" class="deck-card" :class="{ 'is-front': deckIndex === index }" :aria-label="`${frame.name}, frame ${index + 1} of ${frames.length}`" :aria-current="deckIndex === index ? 'true' : undefined" @click="goToFrame(index)">
                <span class="deck-print">
                  <img v-if="prints[frame.id]" :src="prints[frame.id]" :alt="`${frame.name} frame with the ${frame.look.name} filter`" draggable="false">
                  <span v-else class="print-placeholder" aria-hidden="true"></span>
                </span>
                <span class="deck-label"><span>{{ String(index + 1).padStart(2, '0') }} / {{ frame.name }}</span></span>
              </button>
            </li>
          </ul>
          <div class="deck-controls">
            <button type="button" class="deck-arrow" aria-label="Previous frame" :disabled="deckIndex === 0" @click="goToFrame(deckIndex - 1)"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H5m6-7-7 7 7 7"/></svg></button>
            <div class="deck-caption" aria-live="polite"><strong>{{ frames[deckIndex].name }}</strong><span>{{ frames[deckIndex].description }} Suggested look: {{ frames[deckIndex].look.name }}.</span></div>
            <button type="button" class="deck-arrow" aria-label="Next frame" :disabled="deckIndex === frames.length - 1" @click="goToFrame(deckIndex + 1)"><svg class="icon" aria-hidden="true"><use href="#arrow"/></svg></button>
          </div>
          <p class="deck-hint" aria-hidden="true">Drag or swipe the deck · tap a card · ← →</p>
        </div>
      </section>

      <section id="how-it-works" class="how wrap" aria-labelledby="how-title" data-reveal>
        <h2 id="how-title">Three steps. About a minute.</h2>
        <ol class="how-steps">
          <li data-reveal-item><span class="step-number">1</span><h3>Choose a layout</h3><p>A single photo, a classic strip, a 2×2 grid, or a row. Pick a look now or later.</p></li>
          <li data-reveal-item><span class="step-number">2</span><h3>Strike your poses</h3><p>A three-second countdown before every shot, with each photo landing in the tray.</p></li>
          <li data-reveal-item><span class="step-number">3</span><h3>Print and share</h3><p>Swap frames, filters, and the date stamp without retaking, then download or share.</p></li>
        </ol>
      </section>

      <section class="privacy" aria-labelledby="privacy-title" data-reveal>
        <div class="wrap privacy-inner">
          <h2 id="privacy-title">Nothing leaves your device.</h2>
          <ul>
            <li data-reveal-item><strong>No uploads.</strong> Your camera, filters, and printing all run inside your browser.</li>
            <li data-reveal-item><strong>No account.</strong> Open the booth and start shooting. There’s nothing to sign up for.</li>
            <li data-reveal-item><strong>Your call.</strong> Photos leave the page only when you download or share them.</li>
          </ul>
        </div>
      </section>

      <section id="questions" class="questions wrap" aria-labelledby="questions-title" data-reveal>
        <h2 id="questions-title">Questions, answered.</h2>
        <div class="faq-list">
          <details><summary>Is Capturo free to use?</summary><p>Yes. Take single photos or 3- and 4-photo strips, grids, and rows, then download or share them, all for free and without an account.</p></details>
          <details><summary>Are my photos uploaded anywhere?</summary><p>No. Capture, filters, frames, and printing all happen in your browser. A photo leaves the page only when you download it or send it through your device’s share sheet.</p></details>
          <details><summary>Can I use my phone?</summary><p>Yes, in a browser that supports camera access. Allow camera permission when prompted, and use Flip to switch between your front and rear cameras. On phones, Share sends your print straight to other apps. Capturo needs HTTPS or localhost for camera access.</p></details>
          <details><summary>How do photo strips work?</summary><p>Before you shoot, open Layout and pick a single photo, a 3- or 4-photo strip, a 2×2 grid, or a row, then choose a look with Effects. Each strip photo gets a three-second countdown. Afterwards you can change the frame, filter, and layout, and turn the date stamp on or off, all without retaking. Filters suggested for each frame are marked.</p></details>
          <details><summary>Can I upload an existing photo?</summary><p>Not yet. Capturo works with your camera.</p></details>
        </div>
      </section>

      <section class="closing" aria-labelledby="closing-title" data-reveal>
        <div class="wrap closing-inner">
          <h2 id="closing-title">Your next strip is one click away.</h2>
          <button class="cta cta-light" type="button" @click="openCamera()"><svg class="icon" aria-hidden="true"><use href="#camera"/></svg>Open the booth</button>
        </div>
      </section>
    </main>

    <footer class="site-footer wrap">
      <a class="brand-link" href="#" aria-label="Capturo home"><BrandLogo /></a>
      <p>A free photo booth that runs in your browser.</p>
      <span>© {{ new Date().getFullYear() }} Capturo</span>
    </footer>
  </div>
</template>

<style scoped>
.landing{overflow-x:clip}

/* Header */
.site-header{position:relative;z-index:10;display:flex;align-items:center;gap:32px;min-height:84px}
.site-header nav{display:flex;gap:28px;margin-left:auto}
.site-header nav a{display:flex;align-items:center;min-height:44px;color:var(--muted);font-size:14px;transition:color .15s ease}
.site-header nav a:hover{color:var(--ink)}
.nav-cta{min-height:44px;padding:0 20px;border:0;border-radius:22px;background:var(--ink);color:#fffaf0;font-size:14px;font-weight:500;transition:background-color .15s ease,transform .16s cubic-bezier(.23,1,.32,1)}
.nav-cta:hover{background:#3d413d}.nav-cta:active{transform:scale(.97)}
.menu-toggle{display:none;min-width:44px;min-height:44px;align-items:center;justify-content:center;background:transparent;color:var(--ink);border:1px solid var(--line);border-radius:22px}

/* Hero: plain promise on the left, real prints on the right */
.hero{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);align-items:center;gap:48px;min-height:calc(100svh - 84px);padding-block:24px 56px}
.hero h1{font-size:clamp(46px,6.4vw,96px);font-weight:650;line-height:.98;letter-spacing:-.045em;color:var(--ink)}
.hero-mask{display:block;overflow:hidden;padding-bottom:.06em}
.hero-line{display:block}
.hero-lede{max-width:38ch;margin-top:28px;font-size:clamp(17px,1.4vw,20px);line-height:1.6;color:var(--muted)}
.hero-actions{display:flex;flex-wrap:wrap;align-items:center;gap:14px 26px;margin-top:34px}
.cta{display:inline-flex;align-items:center;gap:12px;min-height:56px;padding:0 28px;border:0;border-radius:28px;background:var(--red);color:#fffaf0;font-size:16px;font-weight:550;box-shadow:0 10px 24px -12px #a23f2eaa;transition:background-color .15s ease,transform .16s cubic-bezier(.23,1,.32,1),box-shadow .2s ease}
.cta:hover{background:var(--red-hover);box-shadow:0 14px 28px -12px #a23f2ecc}
.cta:active{transform:scale(.97)}
.cta .icon{width:20px;height:20px}
.text-link{min-height:44px;display:inline-flex;align-items:center;color:var(--ink);font-size:15px;font-weight:500;text-decoration:underline;text-decoration-color:#a23f2e66;text-underline-offset:6px;transition:text-decoration-color .15s ease}
.text-link:hover{text-decoration-color:var(--red)}
.hero-facts{display:flex;flex-wrap:wrap;gap:10px 22px;margin:34px 0 0;padding:0;list-style:none;color:var(--muted);font-size:14px}
.hero-facts li{display:flex;align-items:center;gap:8px}
.hero-facts .icon{width:18px;height:18px;color:var(--green)}

.print-line{position:relative;display:flex;justify-content:center;align-items:flex-start;gap:clamp(14px,2.4vw,34px);padding-top:30px;min-height:520px}
.line-string{position:absolute;left:-6%;right:-6%;top:22px;height:2px;background:#8a6f4e;border-radius:2px;transform:rotate(-2deg);box-shadow:0 2px 3px #0002}
.hanging-print{position:relative;margin:0;width:clamp(124px,14vw,210px);transform-origin:50% 0;filter:drop-shadow(0 18px 22px #2a241c40)}
.hanging-print:nth-of-type(1){margin-top:6px}.hanging-print:nth-of-type(2){margin-top:-4px}.hanging-print:nth-of-type(3){margin-top:-14px}
.hanging-print img{display:block;width:100%;height:auto}
.clip{position:absolute;top:-16px;left:50%;z-index:2;width:16px;height:34px;margin-left:-8px;border-radius:3px;background:linear-gradient(90deg,#b98d5d,#d6ae7c 50%,#a87d4f);box-shadow:0 2px 3px #0003}
.clip::after{content:'';position:absolute;left:3px;right:3px;top:12px;height:2px;background:#7a5a3a88}
.print-placeholder{display:block;width:100%;aspect-ratio:1/3.2;border-radius:2px;background:#ece6d8}

/* Looks */
.section-head{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px 64px;align-items:end;margin-bottom:40px}
.section-head h2{font-size:clamp(32px,3.6vw,52px);font-weight:600;line-height:1.05;letter-spacing:-.035em}
.section-head p{max-width:46ch;color:var(--muted);font-size:16px;line-height:1.7}
.looks{padding-block:96px 104px}
.looks-stage{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:40px;align-items:start}
.look-photo{margin:0}
.look-frame{position:relative;overflow:hidden;border-radius:14px;isolation:isolate;box-shadow:0 30px 60px -30px #2a241c66}
.look-frame img{display:block;width:100%;height:auto;aspect-ratio:900/506;object-fit:cover}
.look-photo figcaption{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 14px;margin-top:16px}
.look-photo figcaption strong{font-size:18px;font-weight:600}
.look-photo figcaption span{color:var(--muted);font-size:15px}
.look-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.look-chip{display:flex;flex-direction:column;gap:8px;padding:0;border:0;background:transparent;color:var(--ink);text-align:left}
.chip-thumb{position:relative;display:block;aspect-ratio:1;overflow:hidden;border-radius:10px;isolation:isolate;outline:2px solid #0000;outline-offset:2px;transition:outline-color .15s ease,transform .16s cubic-bezier(.23,1,.32,1)}
.chip-thumb img{width:100%;height:100%;object-fit:cover;object-position:50% 20%}
.look-chip:active .chip-thumb{transform:scale(.96)}
@media (hover:hover) and (pointer:fine){.look-chip:hover .chip-thumb{outline-color:#29292940}}
.look-chip[aria-pressed=true] .chip-thumb{outline-color:var(--red)}
.chip-name{font-size:13px;line-height:1.3;color:var(--muted)}
.look-chip[aria-pressed=true] .chip-name{color:var(--ink);font-weight:600}
.cta-secondary{margin-top:28px;background:var(--ink);box-shadow:none}
.cta-secondary:hover{background:#3d413d;box-shadow:none}

/* Frames: a scrolling rail of real prints */
.frames{padding-block:96px;background:#efebe0}
.frames{overflow:hidden}
.deck-wrap{position:relative}
.deck{position:relative;height:600px;margin:12px 0 0;padding:0;list-style:none;touch-action:pan-y;user-select:none;-webkit-user-select:none;cursor:grab}
.deck:active{cursor:grabbing}
.deck-item{display:contents}
.deck-card{position:absolute;left:50%;top:0;display:flex;flex-direction:column;width:236px;padding:12px 12px 14px;border:0;border-radius:14px;background:#22261f;color:#efe9dc;text-align:left;transform-origin:50% 120%;will-change:transform;box-shadow:0 26px 44px -26px #1d1a14cc,0 0 0 1px #ffffff12;cursor:inherit;transition:box-shadow .2s ease}
.deck-card.is-front{box-shadow:0 34px 56px -26px #1d1a14ee,0 0 0 2px #d9b873}
.deck-card:focus-visible{outline:2px solid var(--red);outline-offset:4px}
.deck-print{display:flex;align-items:flex-start;justify-content:center;height:460px;padding:14px 0;border-radius:8px;background:#efebe0;overflow:hidden}
.deck-print img{display:block;max-width:158px;max-height:100%;width:auto;height:auto;box-shadow:0 14px 24px -14px #2a241c80;pointer-events:none;-webkit-user-drag:none}
.deck-print .print-placeholder{width:150px}
.deck-label{display:flex;justify-content:space-between;gap:8px;margin-top:12px;padding-inline:2px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#cfc7b4}
.deck-card.is-front .deck-label{color:#f3d58c}
.deck-controls{display:flex;align-items:center;justify-content:center;gap:28px;margin-top:4px;padding-inline:20px}
.deck-arrow{display:grid;place-items:center;flex-shrink:0;width:52px;height:52px;border:1px solid #29292933;border-radius:50%;background:transparent;color:var(--ink);transition:background-color .15s ease,border-color .15s ease,transform .16s cubic-bezier(.23,1,.32,1)}
.deck-arrow:hover:not(:disabled){background:var(--ink);border-color:var(--ink);color:#fffaf0}
.deck-arrow:active:not(:disabled){transform:scale(.94)}
.deck-arrow:disabled{opacity:.3}
.deck-caption{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:min(360px,60vw);text-align:center}
.deck-caption strong{font-size:20px;font-weight:600}
.deck-caption span{color:var(--muted);font-size:14px;line-height:1.5}
.deck-hint{margin-top:14px;text-align:center;color:var(--muted);font-size:12px;letter-spacing:.04em}

/* How it works */
.how{padding-block:104px 96px}
.how h2{font-size:clamp(32px,3.6vw,52px);font-weight:600;line-height:1.05;letter-spacing:-.035em;max-width:16ch}
.how-steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:40px;margin:48px 0 0;padding:0;list-style:none}
.how-steps li{padding-top:24px;border-top:2px solid var(--ink)}
.step-number{display:block;font-size:56px;font-weight:650;line-height:1;letter-spacing:-.04em;color:var(--red)}
.how-steps h3{margin-top:18px;font-size:21px;font-weight:600}
.how-steps p{max-width:34ch;margin-top:10px;color:var(--muted);font-size:15px;line-height:1.7}

/* Privacy band */
.privacy{padding-block:96px;background:var(--ink);color:#f3efe6}
.privacy-inner{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:40px 64px;align-items:start}
.privacy h2{font-size:clamp(34px,4vw,60px);font-weight:600;line-height:1.02;letter-spacing:-.04em;color:#fffaf0}
.privacy ul{display:grid;gap:22px;margin:0;padding:0;list-style:none}
.privacy li{padding-bottom:22px;border-bottom:1px solid #ffffff1f;color:#c9c6bd;font-size:16px;line-height:1.7}
.privacy li strong{color:#fffaf0;font-weight:600}

/* FAQ */
.questions{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:40px 64px;padding-block:104px}
.questions h2{font-size:clamp(32px,3.6vw,52px);font-weight:600;line-height:1.05;letter-spacing:-.035em}
.faq-list details{border-bottom:1px solid var(--line)}
.faq-list details:first-child{border-top:1px solid var(--line)}
summary{display:flex;align-items:center;justify-content:space-between;gap:20px;min-height:64px;padding-block:18px;cursor:pointer;list-style:none;font-size:17px;font-weight:500}
summary::-webkit-details-marker{display:none}
summary::after{content:'+';flex-shrink:0;font-size:24px;font-weight:300;color:var(--muted);transition:transform .2s cubic-bezier(.23,1,.32,1)}
details[open] summary::after{transform:rotate(45deg)}
.faq-list p{max-width:62ch;padding:0 32px 22px 0;color:var(--muted);font-size:15px;line-height:1.8}

/* Closing */
.closing{padding-block:88px;background:var(--red);color:#fffaf0}
.closing-inner{display:flex;align-items:center;justify-content:space-between;gap:32px}
.closing h2{max-width:16ch;font-size:clamp(32px,4vw,56px);font-weight:600;line-height:1.02;letter-spacing:-.04em;color:#fffaf0}
.cta-light{flex-shrink:0;background:#fffaf0;color:var(--red);box-shadow:0 14px 28px -14px #0006}
.cta-light:hover{background:#fff;box-shadow:0 18px 32px -14px #0007}

/* Footer */
.site-footer{display:flex;align-items:center;justify-content:space-between;gap:24px;padding-block:28px}
.site-footer p,.site-footer>span{color:var(--muted);font-size:13px}

@media(max-width:1000px){
  .hero{grid-template-columns:1fr;min-height:0;padding-block:24px 72px;gap:40px}
  .print-line{min-height:0;padding-top:34px}
  .hanging-print{width:clamp(104px,26vw,170px)}
  .section-head,.privacy-inner,.questions{grid-template-columns:1fr}
  .looks-stage{grid-template-columns:1fr}
  .look-grid{grid-template-columns:repeat(6,minmax(0,1fr))}
}
@media(max-width:700px){
  .site-header{min-height:72px;gap:12px}
  .site-header nav{display:none;position:absolute;top:calc(100% + 6px);left:0;right:0;flex-direction:column;gap:0;padding:10px 18px;background:var(--surface);border:1px solid var(--line);border-radius:14px;box-shadow:0 20px 40px -20px #0004}
  .site-header nav.is-open{display:flex}
  .nav-cta{margin-left:auto;padding:0 16px;font-size:13px}
  .menu-toggle{display:inline-flex}
  .hero h1{font-size:clamp(42px,12vw,60px)}
  .hero-lede{font-size:17px}
  .cta{min-height:52px;padding:0 24px;font-size:15px}
  .look-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
  .looks,.how,.questions{padding-block:72px}
  .frames,.privacy{padding-block:72px}
  .deck{height:470px}
  .deck-card{width:184px;padding:10px 10px 12px}
  .deck-print{height:360px}.deck-print img{max-width:124px}.deck-print .print-placeholder{width:118px}
  .deck-label{font-size:10px;letter-spacing:.08em}
  .deck-controls{gap:14px}
  .deck-caption{min-width:0}.deck-caption strong{font-size:17px}.deck-caption span{font-size:13px}
  .how-steps{grid-template-columns:1fr;gap:28px}
  .closing-inner{flex-direction:column;align-items:flex-start}
  .site-footer{flex-wrap:wrap}
  .site-footer p{order:3;width:100%}
}
@media(max-width:360px){.nav-cta{display:none}.menu-toggle{margin-left:auto}}
</style>
