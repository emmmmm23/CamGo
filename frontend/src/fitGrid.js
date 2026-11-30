// Pick the column count that makes same-shaped cells (preview + label) as wide as possible inside a box.
// If even the best fit would be smaller than minCell, keep cells readable and let the box scroll vertically.
export function fitGrid({ width, height, count, ratio, gap = 14, label = 34, minCols = 2, maxCols = 6, minCell = 0 }) {
  let best = { cols: minCols, cellWidth: 0 };
  for (let cols = minCols; cols <= maxCols; cols++) {
    const rows = Math.ceil(count / cols);
    const byWidth = (width - gap * (cols - 1)) / cols;
    const byHeight = ((height - gap * (rows - 1)) / rows - label) * ratio;
    const cellWidth = Math.min(byWidth, byHeight);
    if (cellWidth > best.cellWidth) best = { cols, cellWidth };
  }
  if (best.cellWidth >= minCell) return { cols: best.cols, cellWidth: Math.floor(best.cellWidth), scroll: false };
  const cols = Math.max(1, Math.min(maxCols, Math.floor((width + gap) / (minCell + gap))));
  return { cols, cellWidth: Math.floor((width - gap * (cols - 1)) / cols), scroll: true };
}
