// Geometry for the fanned frame deck. offset = card index minus the (fractional) front position.
export function deckPose(offset, spacing, spread = 1) {
  const distance = Math.abs(offset);
  return {
    x: offset * spacing * spread,
    y: (distance * 14 + distance * distance * 4) * spread,
    rotate: Math.max(-30, Math.min(30, offset * 7)) * spread,
    scale: 1 - Math.min(distance, 4) * .06,
    z: 100 - Math.round(distance * 10),
    opacity: distance > 4.6 ? 0 : 1,
  };
}

// Follow the pointer; past either end the deck resists instead of stopping dead.
export function deckDragPosition(start, dx, spacing, count) {
  const position = start - dx / spacing, last = count - 1;
  if (position < 0) return position * .35;
  if (position > last) return last + (position - last) * .35;
  return position;
}

// Snap to the nearest card; a quick flick (velocity in px/ms) carries the deck further.
export function deckSnapTarget(position, velocity, spacing, count) {
  return Math.max(0, Math.min(count - 1, Math.round(position - velocity * 200 / spacing)));
}
