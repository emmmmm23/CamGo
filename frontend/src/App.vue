<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { animate, spring, stagger, utils } from 'animejs';
import BrandLogo from './components/BrandLogo.vue';

const activeFilter = ref('vintage');
const frameColor = ref('#fffdf4');
const mobileMenuOpen = ref(false);
const menuButton = ref(null);
const heroIntro = ref(null);
const previewImage = ref(null);
const previewWorkspace = ref(null);
const frameOptions = ref(null);
const album = ref(null);
const stamp = ref(null);
const developVeil = ref(null);
let revealObserver;
const filters = [
  { id: 'original', name: 'Original' },
  { id: 'vintage', name: 'Warm vintage' },
  { id: 'mono', name: 'Black & white' },
  { id: 'sepia', name: 'Sepia' },
  { id: 'faded', name: 'Faded film' },
];
const frames = [
  { color: '#fffdf4', name: 'Cream' },
  { color: '#e9b4ae', name: 'Rose' },
  { color: '#c1c8aa', name: 'Sage' },
  { color: '#edc65a', name: 'Butter yellow' },
  { color: '#c9bfda', name: 'Lavender' },
];
const filterName = computed(() => filters.find(filter => filter.id === activeFilter.value).name);
const frameName = computed(() => frames.find(frame => frame.color === frameColor.value).name);
const lookStatus = computed(() => `${filterName.value} / ${frameName.value} frame`);
function openCamera() { window.location.hash = `camera?filter=${encodeURIComponent(activeFilter.value)}`; }
let motionPreference;
let entranceMotion;
let previewMotion;
let workspaceMotion;
let frameMotion;
const arrowMotion = new Map();

function closeMenu(event) {
  if (!mobileMenuOpen.value) return;
  mobileMenuOpen.value = false;
  if (event?.key === 'Escape') menuButton.value?.focus();
}
function handleEscape(event) { if (event.key === 'Escape') closeMenu(event); }
function resetMotion() {
  entranceMotion?.revert();
  previewMotion?.revert();
  workspaceMotion?.revert();
  frameMotion?.revert();
  arrowMotion.forEach((animation, element) => {
    animation.revert();
    element.style.removeProperty('transform');
  });
  arrowMotion.clear();
}
function animateCameraAction(event, engaged) {
  if (motionPreference?.matches || (event.pointerType && event.pointerType !== 'mouse')) return;
  const arrow = event.currentTarget.querySelector('.icon:last-child');
  if (!arrow) return;
  arrowMotion.get(arrow)?.pause();
  const forward = engaged || event.currentTarget.matches(':focus-visible');
  arrowMotion.set(arrow, animate(arrow, { translateX: forward ? 4 : 0, duration: forward ? 200 : 150, ease: 'out(3)' }));
}
function handleMotionPreference() {
  if (!motionPreference.matches) return;
  resetMotion();
  revealObserver?.disconnect();
  album.value?.querySelectorAll('.section-intro, .steps li, .questions > *, .closing').forEach(section => { section.style.removeProperty('opacity'); section.style.removeProperty('transform'); });
}
watch(activeFilter, () => {
  previewMotion?.revert();
  if (!motionPreference?.matches && previewImage.value) {
    previewMotion = animate(previewImage.value, { opacity: [.8, 1], duration: 280, ease: 'out(3)' });
  }
});
watch(frameColor, () => {
  frameMotion?.revert();
  const swatch = frameOptions.value?.querySelector('[aria-pressed="true"] span');
  if (!motionPreference?.matches && swatch) {
    frameMotion = animate(swatch, { scale: [.88, 1], duration: 240, ease: 'out(3)' });
  }
}, { flush: 'post' });
onMounted(() => {
  motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  motionPreference.addEventListener('change', handleMotionPreference);
  window.addEventListener('keydown', handleEscape);
  if (!motionPreference.matches) {
    // Vintage entrance: headline words set like type, the sample print develops, the postmark lands.
    const words = album.value.querySelectorAll('.hero-copy .word');
    utils.set(words, { opacity: 0 });
    utils.set(developVeil.value, { opacity: 1 });
    utils.set(stamp.value, { opacity: 0 });
    animate(words, { y: [26, 0], opacity: [0, 1], rotate: { from: () => utils.random(-5, 5), to: 0 }, delay: stagger(90, { start: 150 }), duration: 750, ease: 'out(4)' });
    animate(developVeil.value, { opacity: [1, 0], duration: 2200, delay: 400, ease: 'inOutSine' });
    animate(stamp.value, { scale: [1.9, 1], opacity: [0, 1], rotate: [-28, 0], ease: spring({ bounce: .5, duration: 600 }), delay: 1700, onComplete: () => stamp.value?.style.removeProperty('transform') });
    // Sections ink in as they scroll into view; content is only hidden once JS is running.
    const sections = album.value.querySelectorAll('.section-intro, .steps li, .questions > *, .closing');
    utils.set(sections, { opacity: 0, y: 28 });
    revealObserver = new IntersectionObserver(entries => entries.forEach((entry, index) => {
      if (!entry.isIntersecting) return;
      revealObserver.unobserve(entry.target);
      animate(entry.target, { opacity: 1, y: 0, duration: 800, delay: index * 110, ease: 'out(3)', onComplete: () => entry.target.style.removeProperty('transform') });
    }), { rootMargin: '0px 0px -10% 0px' });
    sections.forEach(section => revealObserver.observe(section));
    entranceMotion = animate(heroIntro.value, { opacity: [.8, 1], translateY: [8, 0], duration: 480, ease: 'out(3)' });
    workspaceMotion = animate(previewWorkspace.value, { opacity: [.85, 1], translateY: [12, 0], duration: 600, delay: 80, ease: 'out(4)' });
  }
});
onBeforeUnmount(() => {
  revealObserver?.disconnect();
  resetMotion();
  motionPreference?.removeEventListener('change', handleMotionPreference);
  window.removeEventListener('keydown', handleEscape);
});
</script>

<template>
  <svg class="icon-definitions" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>
    <symbol id="camera" viewBox="0 0 24 24"><path d="M4 7h4l2-3h4l2 3h4v13H4z"/><circle cx="12" cy="13" r="4"/></symbol>
    <symbol id="arrow" viewBox="0 0 24 24"><path d="M4 12h15M13 5l7 7-7 7"/></symbol>
    <symbol id="close" viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></symbol>
    <symbol id="check" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></symbol>
  </defs></svg>
  <a class="skip-link" href="#main">Skip to content</a>
  <div ref="album" class="vintage">

  <header class="site-header wrap">
    <a class="brand-link" href="#" aria-label="Capturo home"><BrandLogo /></a>
    <nav id="main-navigation" :class="{ 'is-open': mobileMenuOpen }" aria-label="Main navigation">
      <a href="#preview" @click="closeMenu">Explore filters</a>
      <a href="#how-it-works" @click="closeMenu">How it works</a>
      <a href="#questions" @click="closeMenu">FAQ</a>
    </nav>
    <button class="header-action" @click="openCamera" @pointerenter="animateCameraAction($event, true)" @pointerleave="animateCameraAction($event, false)" @focus="animateCameraAction($event, true)" @blur="animateCameraAction($event, false)">Open camera <svg class="icon" aria-hidden="true"><use href="#arrow"/></svg></button>
    <button ref="menuButton" class="menu-toggle" :aria-expanded="mobileMenuOpen" aria-controls="main-navigation" :aria-label="mobileMenuOpen ? 'Close navigation' : 'Open navigation'" @click="mobileMenuOpen = !mobileMenuOpen">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path v-if="!mobileMenuOpen" d="M4 7h16M4 12h16M4 17h16"/><use v-else href="#close"/></svg>
    </button>
  </header>

  <main id="main">
    <section class="hero wrap" aria-labelledby="hero-title">
      <div ref="heroIntro" class="hero-intro hero-copy">
        <p class="vintage-kicker"><span>A browser photo booth</span></p>
        <h1 id="hero-title"><span class="word">Retro</span> <span class="word">photos.</span><br><em><span class="word">Made</span> <span class="word">personal.</span></em></h1>
        <div class="hero-description">
          <p>A free photo booth for your browser. Choose a vintage look, take a photo, and save it straight to your device.</p>
          <button class="button primary" @click="openCamera" @pointerenter="animateCameraAction($event, true)" @pointerleave="animateCameraAction($event, false)" @focus="animateCameraAction($event, true)" @blur="animateCameraAction($event, false)"><svg class="icon" aria-hidden="true"><use href="#camera"/></svg> Open camera <svg class="icon" aria-hidden="true"><use href="#arrow"/></svg></button>
          <p class="supporting-note">Free to use. No account required.</p>
        </div>
      </div>

      <div ref="previewWorkspace" id="preview" class="preview-workspace" role="region" aria-label="Interactive photo preview">
        <span ref="stamp" class="postmark" aria-hidden="true"><span>Developed</span><strong>in your browser</strong><span>No. 001</span></span>
        <div class="preview-heading"><span>Try a look</span><span>{{ filterName }}</span></div>
        <div class="photo-column">
          <figure class="photo-proof" :style="{ backgroundColor: frameColor }">
            <img ref="previewImage" :class="`filter-${activeFilter}`" src="/assets/friends.jpg" alt="Friends sitting together outdoors, showing the selected retro photo treatment" width="900" height="600" fetchpriority="high">
            <figcaption><span>Time well spent.</span><span>Capturo</span></figcaption>
            <span v-for="corner in ['tl', 'tr', 'bl', 'br']" :key="corner" class="photo-corner" :class="corner" aria-hidden="true"></span>
            <span ref="developVeil" class="develop-veil" aria-hidden="true"></span>
          </figure>
          
        </div>

        <div class="preview-controls">
          
          <fieldset>
            <legend>Photo filter</legend>
            <div class="filter-options">
              <button v-for="filter in filters" :key="filter.id" type="button" class="filter-button" :class="{ selected: activeFilter === filter.id }" :aria-pressed="activeFilter === filter.id" @click="activeFilter = filter.id">
                {{ filter.name }}<svg v-if="activeFilter === filter.id" class="icon" aria-hidden="true"><use href="#check"/></svg>
              </button>
            </div>
          </fieldset>
          <fieldset class="frame-fieldset">
            <legend>Frame color <span>{{ frameName }}</span></legend>
            <div ref="frameOptions" class="frame-options">
              <button v-for="frame in frames" :key="frame.color" type="button" class="frame-swatch" :class="{ selected: frameColor === frame.color }" :aria-label="`${frame.name} frame`" :aria-pressed="frameColor === frame.color" @click="frameColor = frame.color"><span :style="{ backgroundColor: frame.color }"></span></button>
            </div>
          </fieldset>
          <p class="look-status" role="status">{{ lookStatus }}</p>
          <p class="sample-note">Sample photo · Frame colors are a preview.</p>
        </div>
      </div>
    </section>

    <section id="how-it-works" class="how-section wrap" aria-labelledby="how-title">
      <div class="section-intro"><h2 id="how-title">From camera to keepsake.</h2><p>A few simple steps. A photo worth saving.</p></div>
      <ol class="steps">
        <li><h3>Start with your camera.</h3><p>Allow camera access, get in the frame, and take your photo. Retake it until you're happy.</p></li>
        <li><h3>Choose a different look.</h3><p>Explore the filters above, then open the camera with your selected finish.</p></li>
        <li><h3>Save it to your device.</h3><p>Download your photo directly. No account, online gallery, or photo uploads.</p></li>
      </ol>
    </section>

    <section id="questions" class="questions wrap" aria-labelledby="questions-title">
      <div><h2 id="questions-title">Before you begin.</h2><p>About your camera, photos,<br> and what Capturo can do.</p></div>
      <div class="faq-list">
        <details><summary>Is Capturo free to use?</summary><p>Yes. Take single photos or 3- and 4-photo strips, grids, and rows, then download or share them, all for free and without an account.</p></details>
        <details><summary>Are my photos uploaded anywhere?</summary><p>No. Capture, filters, frames, and printing all happen in your browser. A photo leaves the page only when you download it or send it through your device’s share sheet.</p></details>
        <details><summary>Can I use my phone?</summary><p>Yes, in a browser that supports camera access. Allow camera permission when prompted, and use Flip to switch between your front and rear cameras. On phones, Share sends your print straight to other apps. Capturo needs HTTPS or localhost for camera access.</p></details>
        <details><summary>How do photo strips work?</summary><p>Before you shoot, open Layout and pick a single photo, a 3- or 4-photo strip, a 2×2 grid, or a row, then choose a look with Effects. Each strip photo gets a three-second countdown. Afterwards you can change the frame, filter, and layout, and turn the date stamp on or off, all without retaking. Filters suggested for each frame are marked.</p></details>
        <details><summary>Can I upload an existing photo?</summary><p>Not yet. Capturo works with your camera. The frame colors above are an interactive sample; the camera page has the full set of frames.</p></details>
      </div>
    </section>

    <section class="closing wrap" aria-labelledby="closing-title">
      <div><h2 id="closing-title">Make room for a new memory.</h2><p>Your camera is all you need.</p></div>
      <button class="button primary" @click="openCamera" @pointerenter="animateCameraAction($event, true)" @pointerleave="animateCameraAction($event, false)" @focus="animateCameraAction($event, true)" @blur="animateCameraAction($event, false)">Take a photo <svg class="icon" aria-hidden="true"><use href="#arrow"/></svg></button>
    </section>
  </main>

  <footer class="site-footer wrap">
    <a class="brand-link" href="#" aria-label="Capturo home"><BrandLogo /></a>
    <p>A browser photo booth, with a vintage perspective.</p>
    <span>© {{ new Date().getFullYear() }} Capturo</span>
  </footer>
  </div>

</template>
