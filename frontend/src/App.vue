<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { animate, createTimeline, spring, stagger, utils } from 'animejs';
import BrandLogo from './components/BrandLogo.vue';
import FilterFinish from './components/FilterFinish.vue';
import { photoFilters, filterEffects } from './photoFilters.js';
import { createStripCanvas, loadStripArtwork, stripDesigns } from './stripDesigns.js';
import { recommendFilters } from './filterRecommendations.js';

const activeFilter = ref('vintage');
const activeLook = computed(() => photoFilters.find(filter => filter.id === activeFilter.value));
const mobileMenuOpen = ref(false);
const menuButton = ref(null);
const page = ref(null);
const lookPhoto = ref(null);
function openCamera(filter = activeFilter.value) { window.location.hash = `camera?filter=${encodeURIComponent(filter)}`; }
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
  page.value?.querySelectorAll('[data-reveal], [data-reveal-item], .hanging-print').forEach(element => { element.style.removeProperty('opacity'); element.style.removeProperty('transform'); });
}

onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  motionQuery.addEventListener('change', handleMotionPreference);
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
              <button v-for="filter in photoFilters" :key="filter.id" type="button" class="look-chip" :aria-pressed="activeFilter === filter.id" data-reveal-item @click="activeFilter = filter.id">
                <span class="chip-thumb"><img src="/assets/portrait.jpg" alt="" :style="{ filter: filterEffects[filter.id] }" loading="lazy"><FilterFinish :filter="filter.id" :width="120" :height="120" /></span>
                <span class="chip-name">{{ filter.name }}</span>
              </button>
            </div>
            <button class="cta cta-secondary" type="button" @click="openCamera()">Shoot with {{ activeLook.name }}<svg class="icon" aria-hidden="true"><use href="#arrow"/></svg></button>
          </div>
        </div>
      </section>

      <section id="frames" class="frames" aria-labelledby="frames-title" data-reveal>
        <div class="section-head wrap">
          <h2 id="frames-title">Ten frames, printed in your browser.</h2>
          <p>Every strip below was just made on this page by the same renderer the booth uses. Each frame comes with a suggested look.</p>
        </div>
        <ul class="frame-rail" aria-label="Strip frames">
          <li v-for="frame in frames" :key="frame.id" class="frame-card" data-reveal-item>
            <div class="frame-print" :style="{ '--paper': frame.paper }">
              <img v-if="prints[frame.id]" :src="prints[frame.id]" :alt="`${frame.name} frame with the ${frame.look.name} filter`" loading="lazy">
              <span v-else class="print-placeholder" aria-hidden="true"></span>
            </div>
            <strong>{{ frame.name }}</strong>
            <span>Suggested look: {{ frame.look.name }}</span>
          </li>
        </ul>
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
.frame-rail{display:flex;gap:28px;margin:0;padding:8px max(28px,calc((100vw - 1200px) / 2)) 28px;list-style:none;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding-inline:max(28px,calc((100vw - 1200px) / 2));scrollbar-width:thin}
.frame-card{flex:0 0 auto;width:170px;scroll-snap-align:start;display:flex;flex-direction:column;gap:4px}
.frame-print{display:flex;align-items:flex-start;justify-content:center;height:430px;padding:14px 0;border-radius:12px;background:#e4dece;transition:transform .2s cubic-bezier(.23,1,.32,1)}
.frame-print img{display:block;max-width:132px;max-height:100%;width:auto;height:auto;box-shadow:0 14px 24px -14px #2a241c80}
@media (hover:hover) and (pointer:fine){.frame-card:hover .frame-print{transform:translateY(-6px)}}
.frame-card strong{margin-top:12px;font-size:15px;font-weight:600}
.frame-card span{color:var(--muted);font-size:13px}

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
  .frame-rail{padding-inline:20px;scroll-padding-inline:20px;gap:18px}
  .frame-card{width:140px}.frame-print{height:360px}.frame-print img{max-width:110px}
  .how-steps{grid-template-columns:1fr;gap:28px}
  .closing-inner{flex-direction:column;align-items:flex-start}
  .site-footer{flex-wrap:wrap}
  .site-footer p{order:3;width:100%}
}
@media(max-width:360px){.nav-cta{display:none}.menu-toggle{margin-left:auto}}
</style>
