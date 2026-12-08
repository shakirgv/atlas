/** Validators the cards show as warnings. Pure. */

const minutes = (t: string | null | undefined) => {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h! * 60 + m! : null;
};

/**
 * Pairs of stops on one day whose times overlap. A stop without an end time lasts until the next
 * stop starts, so only stops with both ends, or a start inside another's range, can clash.
 */
export function findOverlaps(stops: { title: string; start_time: string | null; end_time: string | null }[]): [string, string][] {
  const timed = stops
    .map((s) => ({ title: s.title, start: minutes(s.start_time), end: minutes(s.end_time) }))
    .filter((s): s is { title: string; start: number; end: number | null } => s.start !== null)
    .sort((a, b) => a.start - b.start);
  const out: [string, string][] = [];
  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) {
      const a = timed[i]!;
      const b = timed[j]!;
      const aEnd = a.end ?? a.start;
      if (b.start < aEnd || (a.start === b.start && a.title !== b.title)) out.push([a.title, b.title]);
    }
  }
  return out;
}
