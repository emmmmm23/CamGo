import { drawPhotoFinish } from './photoFilters.js';

export const stripDesigns = [
  { id: 'retro-instant', name: 'Pinned instant', description: 'Vintage instant-paper frame.', paper: '#eee5d6', ink: '#67574a', caption: 'a little moment, pinned forever.', frame: '/assets/strip-designs/retro/instant-paper.svg', window: [.09466, .08443, .83069, .69868] },
  { id: 'retro-postage', name: 'Vintage postage', description: 'Scalloped edges & warm paper.', paper: '#ecdfc4', ink: '#665139', caption: 'postmarked memories.', frame: '/assets/strip-designs/retro/postage.png', window: [.06, .06, .88, .88] },
  { id: 'retro-cinema', name: 'Golden cinema', description: 'Red carpet & golden fireworks.', paper: '#21110c', ink: '#ecd59f', caption: 'a night at the pictures.', frame: '/assets/strip-designs/retro/cinema.png', window: [59 / 591, 291 / 1773, 473 / 591, 278 / 1773], cropTop: 246 / 1773, rowEnd: 602 / 1773, footerStart: 1507 / 1773 },
  // Rows tile three scroll repeats (140 of 1102 px each), so the side ornaments never stretch.
  { id: 'retro-victorian', name: 'Victorian scroll', description: 'Ornate scrollwork border.', paper: '#f6efdf', ink: '#3f342b', caption: 'framed like an heirloom.', frame: '/assets/strip-designs/retro/vintage-frame.svg', window: [120 / 822, 119 / 1102, 582 / 822, 863 / 1102], rowEnd: 539 / 1102, footerStart: 959 / 1102 },
  { id: 'film', name: 'Film strip', description: 'Black film & sprocket holes.', paper: '#161412', ink: '#eee5d1', accent: '#eee5d1', caption: 'roll, camera, action.' },
  { id: 'classic', name: 'Classic cream', description: 'Simple, warm, timeless.', paper: '#fffdf4', ink: '#625848', accent: '#c8bda4', caption: 'the good old right now.' },
  { id: 'rose', name: 'Sweetheart', description: 'Blush pink & little hearts.', paper: '#f9dfe2', ink: '#893e50', accent: '#b55a70', caption: 'love these little moments.' },
  { id: 'midnight', name: 'Midnight', description: 'Deep ink & golden stars.', paper: '#26313c', ink: '#f0dfba', accent: '#d9b873', caption: 'a night to remember.' },
  { id: 'meadow', name: 'Meadow', description: 'Soft sage & botanical details.', paper: '#e0e7d9', ink: '#334d40', accent: '#789377', caption: 'a little time together.' },
  { id: 'chiikawa', name: 'Chiikawa picnic', description: 'Little hearts & strawberry pink.', paper: '#fbe6ec', ink: '#80505b', accent: '#d997ad', caption: 'small moments, happy hearts.', artwork: '/assets/strip-designs/chiikawa.png' },
  { id: 'hachiware', name: 'Hachiware sky', description: 'Cloud blue & tiny sparkles.', paper: '#e1f1fb', ink: '#496d88', accent: '#8bb8d8', caption: 'a happy little adventure.', artwork: '/assets/strip-designs/hachiware.png' },
  { id: 'usagi', name: 'Usagi sunshine', description: 'Butter yellow & playful stars.', paper: '#fff1ba', ink: '#856d3e', accent: '#d7b65e', caption: 'one more silly little pose!', artwork: '/assets/strip-designs/usagi.png' },
];

export const stripLayouts = [
  { id: 'strip', name: 'Vertical strip', counts: [3, 4] },
  { id: 'grid', name: '2×2 grid', counts: [4] },
  { id: 'row', name: 'Horizontal row', counts: [3, 4] },
];
// Artwork frames are sliced vertically, so they only fit the classic strip.
export function supportsLayout(design, layout = 'strip') { return layout === 'strip' || !design?.frame; }

function arrangement(capture) {
  const { width, height, count, border, layout = 'strip' } = capture;
  if (layout === 'grid' && count !== 4) throw new Error('A grid needs four photos.');
  const cols = layout === 'grid' ? 2 : layout === 'row' ? count : 1;
  const rows = Math.ceil(count / cols);
  return { cols, rows, base: width + border * 2, bodyWidth: cols * width + (cols + 1) * border, bodyHeight: rows * height + (rows + 1) * border };
}

// Booth-print date, taken from the capture time so restyling never changes it.
export function formatStampDate(date) {
  return `${date.toLocaleString('en-US', { month: 'short' }).toUpperCase()} ${date.getDate()} · ${date.getFullYear()}`;
}
function drawStamp(context, design, text, x, y, base) {
  context.save();
  context.fillStyle = design.ink;
  context.globalAlpha = .78;
  context.font = `500 ${Math.round(base * .022)}px Outfit, 'Trebuchet MS', sans-serif`;
  if ('letterSpacing' in context) context.letterSpacing = `${Math.round(base * .004)}px`;
  context.textAlign = 'center'; context.textBaseline = 'middle';
  context.fillText(text, x, y);
  context.restore();
}

// Shrinks the font until the caption fits, so long captions stay readable instead of being squashed sideways.
function fillCaption(context, text, x, y, maxWidth, size) {
  context.font = `italic ${size}px Georgia, serif`;
  const width = context.measureText?.(text).width || 0;
  if (width > maxWidth) context.font = `italic ${Math.floor(size * maxWidth / width)}px Georgia, serif`;
  context.fillText(text, x, y, maxWidth);
}

let artworkPromise;
export function loadStripArtwork() {
  artworkPromise ||= Promise.all(stripDesigns.filter(design => design.artwork || design.frame).map(design => new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve([design.id, image]);
    image.onerror = () => resolve([design.id, null]);
    image.src = design.artwork || design.frame;
  }))).then(Object.fromEntries);
  return artworkPromise;
}

function frameLayout(capture, design, frame, stamp = '') {
  const { canvas: source, width, height, count, border } = capture;
  const fw = frame.naturalWidth, fh = frame.naturalHeight, scale = source.width / fw;
  const [left, top, innerWidth, innerHeight] = design.window;
  const photoWidth = source.width * innerWidth, photoHeight = height * photoWidth / width;
  const gap = source.width * .035;
  const topSource = fh * top, cropTop = fh * (design.cropTop || 0);
  const topHeight = (topSource - cropTop) * scale;
  const middleHeight = photoHeight * count + gap * (count - 1);
  const bottomSource = fh * (design.footerStart || top + innerHeight);
  const bottomHeight = (fh - bottomSource) * scale;
  const footer = source.width * (stamp ? .19 : .14);
  const totalHeight = Math.round(topHeight + middleHeight + bottomHeight + footer);
  return { source, width, height, count, border, fw, fh, left, top, innerHeight, photoWidth, photoHeight, gap, topSource, cropTop, topHeight, middleHeight, bottomSource, bottomHeight, footer, totalHeight };
}

function drawFrameStrip(context, capture, design, effect, stamp, caption) {
  const frame = capture.artwork[design.id];
  const { source, width, height, count, border, fw, fh, left, top, innerHeight, photoWidth, photoHeight, gap, topSource, cropTop, topHeight, middleHeight, bottomSource, bottomHeight, footer, totalHeight } = frameLayout(capture, design, frame, stamp);
  context.fillStyle = design.paper; context.fillRect(0, 0, source.width, totalHeight);
  context.drawImage(frame, 0, cropTop, fw, topSource - cropTop, 0, 0, source.width, topHeight);
  if (!design.rowEnd) context.drawImage(frame, 0, topSource, fw, fh * innerHeight, 0, topHeight, source.width, middleHeight);
  for (let shot = 0; shot < count; shot++) {
    const y = topHeight + shot * (photoHeight + gap);
    if (design.rowEnd) context.drawImage(frame, 0, topSource, fw, fh * (design.rowEnd - top), 0, y, source.width, photoHeight + (shot < count - 1 ? gap : 0));
    context.save();
    if ('filter' in context) context.filter = effect;
    context.drawImage(source, border, border + shot * (height + border), width, height, source.width * left, y, photoWidth, photoHeight);
    context.restore();
    drawPhotoFinish(context, source.width * left, y, photoWidth, photoHeight, effect, shot + 1);
  }
  context.drawImage(frame, 0, bottomSource, fw, fh - bottomSource, 0, topHeight + middleHeight, source.width, bottomHeight);
  context.fillStyle = design.ink;
  context.textAlign = 'center'; context.textBaseline = 'middle';
  const captionY = stamp ? totalHeight - footer + source.width * .07 : totalHeight - footer / 2;
  fillCaption(context, caption, source.width / 2, captionY, source.width * .85, Math.round(source.width * .032));
  if (stamp) drawStamp(context, design, stamp, source.width / 2, captionY + source.width * .05, source.width);
  return totalHeight;
}

function drawMotif(context, design, x, y, size) {
  context.fillStyle = design.accent;
  context.beginPath();
  if (design.id === 'rose' || design.id === 'chiikawa') {
    context.moveTo(x, y + size / 2);
    context.bezierCurveTo(x - size, y, x - size / 2, y - size, x, y - size / 3);
    context.bezierCurveTo(x + size / 2, y - size, x + size, y, x, y + size / 2);
  } else if (['midnight', 'hachiware', 'usagi'].includes(design.id)) {
    context.moveTo(x, y - size);
    context.lineTo(x + size / 4, y - size / 4);
    context.lineTo(x + size, y);
    context.lineTo(x + size / 4, y + size / 4);
    context.lineTo(x, y + size);
    context.lineTo(x - size / 4, y + size / 4);
    context.lineTo(x - size, y);
    context.lineTo(x - size / 4, y - size / 4);
  } else if (design.id === 'meadow') {
    context.moveTo(x, y + size);
    context.bezierCurveTo(x - size, y, x - size / 2, y - size, x + size / 2, y - size);
    context.bezierCurveTo(x + size, y, x + size / 2, y + size / 2, x, y + size);
  }
  context.closePath();
  context.fill();
}

// Sprocket holes run along the film's long edges: left and right, or top and bottom for a horizontal row.
function drawSprockets(context, design, W, H, border, horizontal) {
  const holeW = border * .5, holeH = border * .36, step = border * .8;
  context.fillStyle = design.accent;
  context.globalAlpha = .85;
  const length = horizontal ? W : H;
  for (let at = step / 2; at < length; at += step) {
    for (const edge of [border / 2, (horizontal ? H : W) - border / 2]) {
      const [x, y, w, h] = horizontal ? [at - holeH / 2, edge - holeW / 2, holeH, holeW] : [edge - holeW / 2, at - holeH / 2, holeW, holeH];
      context.beginPath(); context.roundRect ? context.roundRect(x, y, w, h, border * .04) : context.rect(x, y, w, h); context.fill();
    }
  }
  context.globalAlpha = 1;
}

export function createStripCanvas(capture, designId, outputWidth, effect = 'none', options = {}) {
  const design = stripDesigns.find(item => item.id === designId);
  if (!design) throw new Error('Unknown strip design.');
  const { canvas: source, width, height, count, border } = capture;
  if (count > 1 && !supportsLayout(design, capture.layout)) throw new Error('This frame is available for vertical strips only.');
  const plan = count > 1 ? arrangement(capture) : null;
  // base = one strip column; sizes scale from it so every arrangement shares the strip's proportions.
  const base = plan?.base ?? source.width;
  const nativeWidth = plan && !design.frame ? plan.bodyWidth : count === 1 ? width : source.width;
  const stamp = count > 1 && options.date ? formatStampDate(options.date) : '';
  const caption = options.caption ?? design.caption;
  const captionFooter = count === 1 ? 0 : Math.round(base * (design.artwork ? .4 : .2));
  const footer = captionFooter + (stamp ? Math.round(base * .06) : 0);
  const canvas = document.createElement('canvas');
  outputWidth ??= nativeWidth;
  const scale = outputWidth / nativeWidth;
  canvas.width = outputWidth;
  let nativeHeight = count === 1 ? height : plan.bodyHeight + footer;
  if (count > 1 && design.frame) {
    const frame = capture.artwork?.[design.id];
    if (!frame) throw new Error('Frame artwork is unavailable. Choose another design.');
    nativeHeight = frameLayout(capture, design, frame, stamp).totalHeight;
  }
  canvas.height = Math.round(nativeHeight * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Photo styling is unavailable in this browser.');
  if (effect !== 'none' && !('filter' in context)) throw new Error('Photo filters are unavailable in this browser.');
  context.scale(scale, scale);
  if (count === 1) {
    if ('filter' in context) context.filter = effect;
    // Only the first row is printed; any rows under it are spare takes.
    context.drawImage(source, border, border, width, height, 0, 0, width, height);
    drawPhotoFinish(context, 0, 0, width, height, effect);
    return canvas;
  }
  if (design.frame) { drawFrameStrip(context, capture, design, effect, stamp, caption); return canvas; }
  const { cols, bodyWidth: W, bodyHeight: H } = plan;
  context.fillStyle = design.paper;
  context.fillRect(0, 0, W, H + footer);
  for (let shot = 0; shot < count; shot++) {
    const sourceY = border + shot * (height + border);
    const x = border + (shot % cols) * (width + border), y = border + Math.floor(shot / cols) * (height + border);
    context.save();
    if ('filter' in context) context.filter = effect;
    context.drawImage(source, border, sourceY, width, height, x, y, width, height);
    context.restore();
    drawPhotoFinish(context, x, y, width, height, effect, shot + 1);
    if (!['classic', 'film'].includes(design.id) && shot % cols === 0) {
      drawMotif(context, design, border / 2, y + height / 2, border * .3);
      drawMotif(context, design, W - border / 2, y + height / 2, border * .3);
    }
  }
  if (design.artwork) {
    const artwork = capture.artwork?.[design.id];
    if (!artwork) throw new Error('Character artwork is unavailable. Choose another design.');
    const artHeight = captionFooter * .64;
    const artWidth = artHeight * artwork.naturalWidth / artwork.naturalHeight;
    context.drawImage(artwork, (W - artWidth) / 2, H, artWidth, artHeight);
    drawMotif(context, design, W / 2 - base * .25, H + artHeight / 2, base * .022);
    drawMotif(context, design, W / 2 + base * .25, H + artHeight / 2, base * .022);
  } else if (design.id === 'film') {
    drawSprockets(context, design, W, H, border, capture.layout === 'row');
  } else if (design.id === 'classic') {
    context.strokeStyle = design.accent;
    context.lineWidth = Math.max(1, base * .001);
    context.beginPath();
    context.moveTo(W / 2 - base * .2, H + captionFooter * .25);
    context.lineTo(W / 2 + base * .2, H + captionFooter * .25);
    context.stroke();
  } else {
    drawMotif(context, design, W / 2, H + captionFooter * .25, base * .018);
  }
  context.fillStyle = design.ink;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const captionY = H + captionFooter * (design.artwork ? .84 : .65);
  fillCaption(context, caption, W / 2, captionY, W * .85, Math.round(base * .036));
  if (stamp) drawStamp(context, design, stamp, W / 2, captionY + base * .05, base);
  return canvas;
}
