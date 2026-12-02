// CSSgram tones are adapted under MIT; sources and licence are in public/assets/filters/.
export const photoFilters = [
  { id: 'original', name: 'Original', note: 'Just you, as you are.', tag: 'True to life', css: 'none' },
  { id: 'vintage', name: 'Warm vintage', note: 'A little warmth from the good old days.', tag: 'Golden & soft', css: 'sepia(.32) saturate(.8) contrast(.95) brightness(1.04)' },
  { id: 'mono', name: 'Black & white', note: 'Some moments are timeless.', tag: 'A classic', css: 'grayscale(1) contrast(1.12)' },
  { id: 'sepia', name: 'Sepia', note: 'Straight out of an old photo album.', tag: 'Old soul', css: 'sepia(.95) saturate(.7)' },
  { id: 'faded', name: 'Faded film', note: 'Soft colors. A sun-washed memory.', tag: 'Soft & dreamy', css: 'contrast(.78) saturate(.65) brightness(1.12)' },
  { id: 'retro77', name: 'Retro 1977', note: 'A rosy snapshot from another decade.', tag: 'Rosy & bright', css: 'contrast(1.1) brightness(1.1) saturate(1.3)', finish: { tint: '#f36abc', blend: 'screen', opacity: .3 } },
  { id: 'matte', name: 'Matte vintage', note: 'The faded warmth of a well-loved print.', tag: 'Soft & mellow', css: 'sepia(.22) brightness(1.1) contrast(.85) saturate(.75)', finish: { tint: '#efcdad', blend: 'soft-light', opacity: .5 } },
  { id: 'silver', name: 'Silver screen', note: 'A little old Hollywood.', tag: 'Old-time mono', css: 'sepia(.3) contrast(1.1) brightness(1.1) grayscale(1)' },
  { id: 'oldphoto', name: 'Old photo', note: 'Like finding a favorite in an old album.', tag: 'Aged & grainy', css: 'sepia(.7) contrast(.82) saturate(.6) brightness(1.06)', finish: { grain: .16, vignette: .25 } },
  { id: 'grunge', name: 'Grunge vintage', note: 'A little worn. A lot of character.', tag: 'Dust & scratches', css: 'sepia(.4) saturate(.48) contrast(1.18) brightness(.96)', finish: { grain: .3, vignette: .4, distressed: true } },
  { id: 'disposable', name: 'Disposable', note: 'The last few frames on a summer roll.', tag: 'Grain & light leak', css: 'sepia(.2) saturate(.9) contrast(1.12) brightness(1.04)', finish: { grain: .18, vignette: .16, lightLeak: true } },
  { id: 'clarendon', name: 'Bright pop', note: 'Crisp, punchy, and full of life.', tag: 'Vivid & cool', css: 'contrast(1.2) saturate(1.35)', finish: { tint: '#7fbbe3', blend: 'overlay', opacity: .2 } },
  { id: 'gingham', name: 'Pastel', note: 'Gentle colors with a soft haze.', tag: 'Soft & airy', css: 'brightness(1.05) hue-rotate(-10deg)', finish: { tint: '#e6e6fa', blend: 'soft-light', opacity: 1 } },
  { id: 'valencia', name: 'Sunbleached', note: 'Washed-out highlights, like an old summer snapshot.', tag: 'Faded & mellow', css: 'contrast(1.08) brightness(1.08) sepia(.08)', finish: { tint: '#3a0339', blend: 'exclusion', opacity: .5 } },
  // shortcut: keeps CSSgram's peach darken layer and drops its faint blue lighten layer; add multi-layer finishes if it looks off.
  { id: 'nashville', name: 'Peach', note: 'A sweet peachy tint, softly faded.', tag: 'Pink & peachy', css: 'sepia(.2) contrast(1.2) brightness(1.05) saturate(1.2)', finish: { tint: '#f7b099', blend: 'darken', opacity: .56 } },
];

export const filterEffects = Object.fromEntries(photoFilters.map(filter => [filter.id, filter.css]));
const grainTiles = new Map();

function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

export function makeGrainPixels(seed, size = 96) {
  const random = randomGenerator(seed);
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    const shade = random() < .5 ? 0 : 255;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = shade;
    pixels[i + 3] = Math.round(random() * 190);
  }
  return pixels;
}

function grainTile(seed) {
  if (!grainTiles.has(seed)) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 96;
    const context = tile.getContext('2d');
    if (!context) throw new Error('Film texture is unavailable in this browser.');
    const data = context.createImageData(96, 96);
    data.data.set(makeGrainPixels(seed));
    context.putImageData(data, 0, 0);
    grainTiles.set(seed, tile);
  }
  return grainTiles.get(seed);
}

export function drawPhotoFinish(context, x, y, width, height, effect, seed = 1) {
  const finish = photoFilters.find(filter => filter.css === effect)?.finish;
  if (!finish) return;
  context.save();
  context.beginPath(); context.rect(x, y, width, height); context.clip();
  if ('filter' in context) context.filter = 'none';
  if (finish.tint) {
    context.globalCompositeOperation = finish.blend;
    context.globalAlpha = finish.opacity;
    context.fillStyle = finish.tint;
    context.fillRect(x, y, width, height);
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
  }
  if (finish.grain) {
    context.globalAlpha = finish.grain;
    context.fillStyle = context.createPattern(grainTile(seed), 'repeat');
    context.fillRect(x, y, width, height);
    context.globalAlpha = 1;
  }
  if (finish.vignette) {
    const gradient = context.createRadialGradient(x + width / 2, y + height / 2, width * .15, x + width / 2, y + height / 2, Math.hypot(width, height) * .52);
    gradient.addColorStop(0, 'transparent'); gradient.addColorStop(1, `rgba(25, 15, 7, ${finish.vignette})`);
    context.fillStyle = gradient; context.fillRect(x, y, width, height);
  }
  if (finish.lightLeak) {
    const gradient = context.createLinearGradient(x, y, x + width * .55, y + height);
    gradient.addColorStop(0, '#fa6c344d'); gradient.addColorStop(.7, 'transparent');
    context.fillStyle = gradient; context.fillRect(x, y, width, height);
  }
  if (finish.distressed) {
    const random = randomGenerator(seed * 97);
    context.strokeStyle = '#f6ead470'; context.lineWidth = Math.max(.6, width / 1600);
    for (let i = 0; i < 9; i++) {
      const sx = x + random() * width, sy = y + random() * height;
      context.beginPath(); context.moveTo(sx, sy); context.lineTo(sx + width * .003, Math.min(y + height, sy + height * (.08 + random() * .3))); context.stroke();
    }
    for (let i = 0; i < 65; i++) {
      context.fillStyle = i % 2 ? '#352a2466' : '#fff3d980';
      context.fillRect(x + random() * width, y + random() * height, Math.max(1, width / 750), Math.max(1, height / 500));
    }
  }
  context.restore();
}
