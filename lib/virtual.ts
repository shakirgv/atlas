/** Which rows of a long list of known heights are on screen. Pure. */

/** Where each row starts, with the total height as the last entry. */
export function offsetsOf(heights: number[]) {
  const out = new Array<number>(heights.length + 1);
  out[0] = 0;
  for (let i = 0; i < heights.length; i++) out[i + 1] = out[i]! + heights[i]!;
  return out;
}

/** The rows [from, to) that overlap the view, with `overscan` extra rows either side. */
export function visibleRange(offsets: number[], scrollTop: number, viewHeight: number, overscan = 4) {
  const count = offsets.length - 1;
  if (count <= 0) return { from: 0, to: 0 };
  // The last row that starts at or before the point.
  const rowAt = (y: number) => {
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (offsets[mid]! <= y) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  return { from: Math.max(0, rowAt(scrollTop) - overscan), to: Math.min(count, rowAt(scrollTop + viewHeight) + 1 + overscan) };
}
