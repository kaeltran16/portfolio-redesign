// scroll-to-fill math for the experience timeline; no dom, so it is unit tested

// the height, as a share of the viewport, where the timeline draws up to
export const READING_LINE = 0.6;

// NaN counts as 0 so a not-yet-measured role reads as unfilled
function clamp01(value: number): number {
  return Number.isNaN(value) ? 0 : Math.min(1, Math.max(0, value));
}

// share of the box that is above `line`
export function fillFraction(top: number, height: number, line: number): number {
  if (height <= 0) return line < top ? 0 : 1;
  return clamp01((line - top) / height);
}
