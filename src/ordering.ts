// Sort strategies + per-category defaults per PLAN.md §1 ("Ordering:
// per-category smart default (Videos & Camera -> biggest-first, Screenshots
// -> oldest-first) + Biggest/Oldest/Newest/Random toggle") and §3 T2 brief.
//
// `oldest`/`newest` map directly onto MediaLibrary's native
// `sortBy: [['creationTime', asc]]` — the media layer (src/media/assets.ts)
// can page natively for those two.
//
// `biggest` and `random` cannot be done as a native paged sort:
//   - `biggest` needs a total-order-by-size, but nothing in
//     `expo-media-library` sorts by size natively.
//   - `random` has no native "shuffle" sort at all, and paging through a
//     query with no explicit sort gives an unstable/undefined order that
//     would repeat or skip items across pages.
// For both, the approach is to build a small in-memory index of the whole
// category (id + creationTime, one shallow walk — see
// `media/assets.ts#buildCategoryIndex`) and sort/shuffle *that*, then page
// through the resulting fixed-order array. `CategoryIndexCache` below is
// that in-memory cache; the media layer populates it, this module only
// contains the pure sorting/shuffling and cache bookkeeping logic.
//
// FILE SIZES: `expo-media-library` SDK 57 exposes no size field anywhere,
// so sizes come from `src/media/filesize.ts` (expo-file-system stat on
// `AssetInfo.localUri`, per architect decision). iCloud-optimized assets
// have no local file to stat, so `CategoryIndexEntry.sizeBytes` is
// `number | undefined`; the `biggest` comparator sorts unknown-size entries
// last, with a newest-first tiebreak within each group.

import type { CategoryKey } from "@/types";

export type OrderStrategy = "biggest" | "oldest" | "newest" | "random";

/** Per-category smart defaults per PLAN.md §1. */
export function defaultOrderForCategory(category: CategoryKey): OrderStrategy {
  switch (category) {
    case "videos":
    case "camera":
      return "biggest";
    case "screenshots":
      return "oldest";
    case "live":
    case "pano":
    case "slomo":
      return "newest";
  }
}

/** A native MediaLibrary `sortBy` descriptor, or `null` if `order` has no native equivalent. */
export function nativeSortForOrder(
  order: OrderStrategy,
): [["creationTime", boolean]] | null {
  if (order === "oldest") return [["creationTime", true]]; // ascending
  if (order === "newest") return [["creationTime", false]]; // descending
  return null; // "biggest" / "random" — caller must use the in-memory index path
}

export function requiresIndex(order: OrderStrategy): boolean {
  return order === "biggest" || order === "random";
}

// ---------------------------------------------------------------------------
// In-memory category index: id + creationTime + sizeBytes (undefined when
// the asset has no local copy to stat) for every asset in a category, built
// once per app session and consumed by 'biggest'/'random' paging.
// ---------------------------------------------------------------------------

export interface CategoryIndexEntry {
  id: string;
  creationTime: number;
  /** On-disk size, or undefined when unknown (iCloud-optimized asset / stat failure). */
  sizeBytes: number | undefined;
}

/** Pure comparator for a fixed (non-random) order over index entries. */
export function compareEntries(
  order: Exclude<OrderStrategy, "random">,
  a: CategoryIndexEntry,
  b: CategoryIndexEntry,
): number {
  switch (order) {
    case "biggest": {
      // Known sizes first (descending); unknown sizes sort last;
      // newest-first tiebreak within each group.
      if (a.sizeBytes !== undefined && b.sizeBytes !== undefined) {
        return b.sizeBytes - a.sizeBytes || b.creationTime - a.creationTime;
      }
      if (a.sizeBytes !== undefined) return -1;
      if (b.sizeBytes !== undefined) return 1;
      return b.creationTime - a.creationTime;
    }
    case "oldest":
      return a.creationTime - b.creationTime;
    case "newest":
      return b.creationTime - a.creationTime;
  }
}

/** Deterministic PRNG (mulberry32) so a session seed reproduces the same shuffle. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded Fisher-Yates shuffle — pure, does not mutate `items`. */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const result = items.slice();
  const rand = mulberry32(seed);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Sorts (or shuffles, for `random`) a full category index according to
 * `order`. Pure function — the cache below decides when to call this and
 * memoizes the result per (category, order, seed).
 */
export function sortIndex(
  entries: readonly CategoryIndexEntry[],
  order: OrderStrategy,
  randomSeed?: number,
): CategoryIndexEntry[] {
  if (order === "random") {
    return seededShuffle(entries, randomSeed ?? 0);
  }
  return entries.slice().sort((a, b) => compareEntries(order, a, b));
}

// ---------------------------------------------------------------------------
// Session-scoped cache: raw per-category index + a random seed, plus the
// sorted view for whatever order is currently active. Populated by
// media/assets.ts#buildCategoryIndex (async, touches MediaLibrary); this
// module only stores/reads/sorts what it's given.
// ---------------------------------------------------------------------------

interface CacheEntry {
  raw: CategoryIndexEntry[];
  seed: number;
  sortedByOrder: Partial<Record<OrderStrategy, CategoryIndexEntry[]>>;
}

const cache = new Map<CategoryKey, CacheEntry>();

function newSeed(): number {
  return Math.floor(Math.random() * 0xffffffff);
}

/** Raw (unsorted) index for a category, if it's already been built this session. */
export function getCachedRawIndex(
  category: CategoryKey,
): CategoryIndexEntry[] | undefined {
  return cache.get(category)?.raw;
}

/** Stores a freshly-built raw index for a category (called after a MediaLibrary walk). */
export function setCachedRawIndex(
  category: CategoryKey,
  entries: CategoryIndexEntry[],
): void {
  cache.set(category, { raw: entries, seed: newSeed(), sortedByOrder: {} });
}

export function invalidateCategoryIndex(category: CategoryKey): void {
  cache.delete(category);
}

/**
 * The sorted/shuffled view of a category's index for `order`, computed
 * lazily and memoized. Returns `undefined` if the raw index hasn't been
 * built yet (caller should build it via the media layer first).
 */
export function getSortedIndex(
  category: CategoryKey,
  order: OrderStrategy,
): CategoryIndexEntry[] | undefined {
  const entry = cache.get(category);
  if (!entry) return undefined;
  const memoized = entry.sortedByOrder[order];
  if (memoized) return memoized;
  const sorted = sortIndex(entry.raw, order, entry.seed);
  entry.sortedByOrder[order] = sorted;
  return sorted;
}

/**
 * Drops the memoized sorted view for one (category, order) pair, forcing the
 * next `getSortedIndex` call to re-sort. Used after the raw index entries
 * are enriched in place (e.g. media/assets.ts resolves file sizes into an
 * index that was originally built without them, invalidating a previously
 * memoized 'biggest' sort).
 */
export function clearSortedMemo(
  category: CategoryKey,
  order: OrderStrategy,
): void {
  const entry = cache.get(category);
  if (entry) delete entry.sortedByOrder[order];
}

/** Re-rolls the random seed for a category (e.g. user hits "shuffle again") and clears its random-sort memo. */
export function reshuffleCategory(category: CategoryKey): void {
  const entry = cache.get(category);
  if (!entry) return;
  entry.seed = newSeed();
  delete entry.sortedByOrder.random;
}

/** Slices a page out of a fixed-order array using an opaque `after` cursor (the previous page's last id). */
export function sliceIndexPage(
  sorted: readonly CategoryIndexEntry[],
  after: string | undefined,
  pageSize: number,
): { page: CategoryIndexEntry[]; hasNextPage: boolean } {
  let startIndex = 0;
  if (after) {
    const idx = sorted.findIndex((e) => e.id === after);
    startIndex = idx === -1 ? 0 : idx + 1;
  }
  const page = sorted.slice(startIndex, startIndex + pageSize);
  return { page, hasNextPage: startIndex + page.length < sorted.length };
}
