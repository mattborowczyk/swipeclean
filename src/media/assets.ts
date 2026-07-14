// Paged asset fetch, size/date enrichment, delete batch, and the in-memory
// category index used by 'biggest'/'random' ordering — per PLAN.md §2/§3
// T2 brief points 7 and 8.
//
// See src/media/categories.ts for the API surface note (on SDK 54 the
// classic function API is the package's default entry — no `/legacy`
// subpath — and `mediaSubtypes` native filtering only covers inclusion,
// not exclusion, categories).
//
// FILE SIZES: `expo-media-library` has no file-size field anywhere in its
// API surface (`Asset` and `AssetInfo` — checked against the shipped
// .d.ts files on both SDK 54 and 57). Per
// architect decision, sizes are resolved out-of-band by
// `src/media/filesize.ts`: `getAssetInfoAsync(..., { shouldDownloadFromNetwork:
// false })` -> stat `localUri` with expo-file-system. `sizeBytes` stays
// `number | undefined` everywhere — undefined means the asset is
// iCloud-optimized (no local copy) or the stat failed, and the UI renders a
// placeholder. No code path ever triggers a network download for a size.

import * as MediaLibrary from "expo-media-library";

import { classifyAsset, nativeQueryHintForCategory } from "./categories";
import { getAssetSizeBytes, sizeBytesFromInfo } from "./filesize";
import type { CategoryKey } from "@/types";
import {
  type CategoryIndexEntry,
  type OrderStrategy,
  clearSortedMemo,
  getCachedRawIndex,
  getSortedIndex,
  nativeSortForOrder,
  requiresIndex,
  setCachedRawIndex,
  sliceIndexPage,
} from "@/ordering";

export interface DeckItem {
  id: string;
  uri: string;
  mediaType: MediaLibrary.MediaTypeValue;
  subtypes: MediaLibrary.MediaSubtype[];
  creationTime: number;
  /** Seconds; 0 for photos. */
  duration: number;
  /** On-disk size, or undefined when unknown (iCloud-optimized asset / stat failure). */
  sizeBytes?: number;
  filename: string;
}

export interface FetchCategoryPageParams {
  category: CategoryKey;
  /** Opaque cursor from the previous page's `endCursor`. Omit for the first page. */
  after?: string;
  pageSize?: number;
  order: OrderStrategy;
  /**
   * Asset ids to hide (already reviewed). Caller owns this set — typically
   * `db/reviews.ts#reviewedIdsForCategory(category)` — this module has no
   * DB dependency by design (kept a pure media/DB boundary per PLAN.md §4).
   */
  excludeReviewed?: Set<string>;
}

export interface FetchCategoryPageResult {
  items: DeckItem[];
  endCursor?: string;
  hasNextPage: boolean;
}

const DEFAULT_PAGE_SIZE = 20;

/** Concurrency cap for per-asset size resolution (each is a getAssetInfoAsync + stat). */
const SIZE_RESOLVE_BATCH = 16;

function toDeckItem(asset: MediaLibrary.Asset): DeckItem {
  return {
    id: asset.id,
    uri: asset.uri,
    mediaType: asset.mediaType,
    subtypes: asset.mediaSubtypes ?? [],
    creationTime: asset.creationTime,
    duration: asset.duration ?? 0,
    sizeBytes: undefined,
    filename: asset.filename,
  };
}

/** Runs `fn` over `items` in fixed-size concurrent batches, preserving order. */
async function mapInBatches<T, R>(
  items: readonly T[],
  batchSize: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    results.push(...(await Promise.all(batch.map(fn))));
  }
  return results;
}

/**
 * Fetches one page of a category's deck, in the requested order, with
 * already-reviewed ids filtered out.
 *
 * `oldest`/`newest` page natively off MediaLibrary's own cursor (cheap,
 * true paging). `biggest`/`random` page off the in-memory category index
 * (see `buildCategoryIndex`/`ensureCategoryIndex` below) — the first call
 * for a category+order pair may be slow (it walks the whole category once)
 * but every call after that is an in-memory slice.
 */
export async function fetchCategoryPage(
  params: FetchCategoryPageParams,
): Promise<FetchCategoryPageResult> {
  const { category, after, order, excludeReviewed } = params;
  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE;

  if (requiresIndex(order)) {
    return fetchIndexedPage(category, after, pageSize, order, excludeReviewed);
  }
  return fetchNativePage(category, after, pageSize, order, excludeReviewed);
}

async function fetchNativePage(
  category: CategoryKey,
  after: string | undefined,
  pageSize: number,
  order: OrderStrategy,
  excludeReviewed: Set<string> | undefined,
): Promise<FetchCategoryPageResult> {
  const sortBy = nativeSortForOrder(order);
  const hint = nativeQueryHintForCategory(category);

  const items: DeckItem[] = [];
  let cursor = after;
  let hasNextPage = true;

  // Walk native pages until we've collected at least `pageSize` matching
  // items or run out of assets. Needed because the native `mediaSubtypes`
  // hint only narrows (doesn't fully resolve) exclusion categories, and
  // because `excludeReviewed` removes items MediaLibrary doesn't know
  // about. Every asset in a fetched native batch is always examined (never
  // break mid-batch) — `endCursor` marks "past this whole batch", so
  // stopping early partway through one would silently skip the unexamined
  // remainder forever. A single call can therefore return a bit more than
  // `pageSize` items; that's fine, under-returning (dropped assets) is not.
  while (items.length < pageSize && hasNextPage) {
    const nativePage = await MediaLibrary.getAssetsAsync({
      first: pageSize,
      after: cursor,
      mediaType: hint.mediaType,
      mediaSubtypes: hint.mediaSubtypes,
      sortBy: sortBy ?? undefined,
    });

    if (nativePage.assets.length === 0) {
      hasNextPage = false;
      break;
    }

    for (const asset of nativePage.assets) {
      if (classifyAsset(asset) !== category) continue;
      if (excludeReviewed?.has(asset.id)) continue;
      items.push(toDeckItem(asset));
    }

    hasNextPage = nativePage.hasNextPage;
    cursor = nativePage.endCursor;
  }

  // Lazy per-page size enrichment (memoized by asset id in media/filesize.ts,
  // so re-visiting a page is free). Needed for the card overlay.
  await mapInBatches(items, SIZE_RESOLVE_BATCH, async (item) => {
    item.sizeBytes = await getAssetSizeBytes(item.id);
  });

  return { items, endCursor: cursor, hasNextPage };
}

/** Categories whose cached index entries have had file sizes resolved this session. */
const indexSizesResolved = new Set<CategoryKey>();

/**
 * Walks the entire category once (id + creationTime) and caches it via
 * `ordering.ts#setCachedRawIndex`. Idempotent: no-ops if already cached
 * for this session.
 *
 * With `withSizes` (needed by the 'biggest' order), additionally resolves
 * every entry's file size via media/filesize.ts during the build — one
 * `getAssetInfoAsync` + stat per asset, batched. This is the expensive
 * "fetch all ids+sizes once into a memory index" pass the T2 brief calls
 * for; acceptable for MVP, and the per-asset results are memoized so the
 * per-page deck enrichment later gets them for free. If the index was
 * first built without sizes (e.g. for 'random') and 'biggest' is requested
 * later, sizes are resolved into the existing cached entries in place and
 * the memoized 'biggest' sort is invalidated.
 */
export async function ensureCategoryIndex(
  category: CategoryKey,
  options?: { withSizes?: boolean },
): Promise<CategoryIndexEntry[]> {
  let entries = getCachedRawIndex(category);

  if (!entries) {
    const hint = nativeQueryHintForCategory(category);
    const built: CategoryIndexEntry[] = [];
    let after: string | undefined;
    let hasNextPage = true;

    while (hasNextPage) {
      const page = await MediaLibrary.getAssetsAsync({
        first: 200,
        after,
        mediaType: hint.mediaType,
        mediaSubtypes: hint.mediaSubtypes,
      });

      if (page.assets.length === 0) break;

      for (const asset of page.assets) {
        if (classifyAsset(asset) !== category) continue;
        built.push({
          id: asset.id,
          creationTime: asset.creationTime,
          sizeBytes: undefined,
        });
      }

      hasNextPage = page.hasNextPage;
      after = page.endCursor;
    }

    setCachedRawIndex(category, built);
    indexSizesResolved.delete(category);
    entries = built;
  }

  if (options?.withSizes && !indexSizesResolved.has(category)) {
    await mapInBatches(entries, SIZE_RESOLVE_BATCH, async (entry) => {
      entry.sizeBytes = await getAssetSizeBytes(entry.id);
    });
    indexSizesResolved.add(category);
    // A 'biggest' sort memoized before sizes existed is now stale.
    clearSortedMemo(category, "biggest");
  }

  return entries;
}

async function fetchIndexedPage(
  category: CategoryKey,
  after: string | undefined,
  pageSize: number,
  order: OrderStrategy,
  excludeReviewed: Set<string> | undefined,
): Promise<FetchCategoryPageResult> {
  await ensureCategoryIndex(category, { withSizes: order === "biggest" });
  const sorted = getSortedIndex(category, order) ?? [];

  const filtered = excludeReviewed
    ? sorted.filter((e) => !excludeReviewed.has(e.id))
    : sorted;

  const { page, hasNextPage } = sliceIndexPage(filtered, after, pageSize);
  if (page.length === 0) return { items: [], endCursor: after, hasNextPage: false };

  // Re-fetch full Asset objects for just this page's ids (uri/filename/etc
  // aren't in the lightweight index). `getAssetsAsync` doesn't support an
  // "id in [...]" filter, so we fetch each individually — fine at page
  // scale (~20 assets), not for a whole category.
  const items = await Promise.all(
    page.map(async (entry) => {
      const info = await MediaLibrary.getAssetInfoAsync(entry.id, {
        shouldDownloadFromNetwork: false,
      });
      const item = toDeckItem(info);
      // The index's creationTime is authoritative for ordering purposes
      // even if getAssetInfoAsync disagrees by a millisecond; keep them in sync.
      item.creationTime = entry.creationTime;
      // Prefer the size already resolved during a 'biggest' index build;
      // otherwise derive it from the AssetInfo we just fetched anyway
      // (stat of localUri — memoized, never downloads).
      item.sizeBytes = entry.sizeBytes ?? sizeBytesFromInfo(info);
      return item;
    }),
  );

  return { items, endCursor: page[page.length - 1]?.id, hasNextPage };
}

/**
 * Deletes assets via the OS system dialog. Returns whether the user
 * confirmed (and the deletion actually happened) — `deleteAssetsAsync`
 * resolves `false` (not a rejection) when the user cancels the dialog.
 */
export async function deleteAssets(ids: string[]): Promise<boolean> {
  if (ids.length === 0) return true;
  return MediaLibrary.deleteAssetsAsync(ids);
}

/**
 * Resolves full `DeckItem`s (uri, mediaType, duration, size, …) for a known
 * list of asset ids. Needed by T4's pile screen: `db/pile.ts#PileRow` only
 * stores id/category/size/ctime (no uri — the db layer has no MediaLibrary
 * dependency by design), so rendering pile thumbnails needs this lookup.
 * One `getAssetInfoAsync` per id, same as `fetchIndexedPage`'s per-page
 * refetch — fine at pile scale (a user's trash pile), not for a whole
 * category. Ids whose asset can no longer be resolved (e.g. deleted outside
 * the app) are silently dropped rather than throwing.
 */
export async function getDeckItemsByIds(ids: string[]): Promise<DeckItem[]> {
  const items = await Promise.all(
    ids.map(async (id): Promise<DeckItem | null> => {
      try {
        const info = await MediaLibrary.getAssetInfoAsync(id, {
          shouldDownloadFromNetwork: false,
        });
        const item = toDeckItem(info);
        item.sizeBytes = sizeBytesFromInfo(info);
        return item;
      } catch {
        return null;
      }
    }),
  );
  return items.filter((item): item is DeckItem => item !== null);
}
