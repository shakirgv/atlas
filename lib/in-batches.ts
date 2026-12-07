type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
type RangeQuery<T> = { range(from: number, to: number): Page<T> };

/** Ids per request: a long `.in()` list makes the URL too long and the request fails. */
const CHUNK = 100;
/** Supabase returns at most 1000 rows per request. */
const PAGE = 1000;

/**
 * Runs a `.in(column, ids)` query in small id batches and pages past the 1000-row cap,
 * so big trips (hundreds of cities, thousands of stops) load completely.
 * `build` gets one batch of ids and returns the query without `.range()`.
 * Pass `compare` to restore the order a single query would have had.
 */
export async function selectInBatches<T>(
  ids: readonly string[],
  build: (chunk: string[]) => RangeQuery<T>,
  compare?: (a: T, b: T) => number,
): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK));
  try {
    const parts = await Promise.all(
      chunks.map(async (chunk) => {
        const rows: T[] = [];
        for (let from = 0; ; from += PAGE) {
          const { data, error } = await build(chunk).range(from, from + PAGE - 1);
          if (error) throw error;
          rows.push(...(data ?? []));
          if (!data || data.length < PAGE) break;
        }
        return rows;
      }),
    );
    const all = parts.flat();
    if (compare) all.sort(compare);
    return { data: all, error: null };
  } catch (e) {
    const message = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e);
    return { data: null, error: { message } };
  }
}

export const byNumber =
  <T>(key: (row: T) => number | null | undefined) =>
  (a: T, b: T) =>
    (key(a) ?? 0) - (key(b) ?? 0);

export const byText =
  <T>(key: (row: T) => string | null | undefined) =>
  (a: T, b: T) =>
    (key(a) ?? "").localeCompare(key(b) ?? "");
