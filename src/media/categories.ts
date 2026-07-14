// Phase-1 category catalogue + counts per PLAN.md §2 "Category definitions"
// table and §3 T2 brief.
//
// API surface note (see also src/media/assets.ts, src/media/permissions.ts):
// on SDK 54, `expo-media-library`'s default entry IS the classic function
// API — `getAssetsAsync`, `getAssetInfoAsync`, `deleteAssetsAsync`, etc,
// i.e. exactly the names PLAN.md's brief calls out — and the class-based
// "Next" API lives at `expo-media-library/next` (no `/legacy` subpath
// exists). On SDK 56/57 this flips: the Next API becomes the default entry
// and the functions only work from `/legacy` — adjust imports if the
// project ever upgrades again.
//
// `AssetsOptions.mediaSubtypes` DOES support native filtering, but
// only as an *inclusion* list ("assets having these subtypes"), not
// exclusion. Two of our six categories are defined as an *absence* of a
// subtype (camera = photo with no special subtype; videos = video that
// isn't slo-mo/highFrameRate), which the native option can't express. Also,
// `Asset` (the object `getAssetsAsync` returns) has no file-size field at
// all in this SDK — see the note in `getCategoryCounts` below.
//
// So instead of six separate native-filtered queries, `getCategoryCounts`
// does a single paged pass over all photo+video assets and classifies each
// asset client-side with `classifyAsset` below — one MediaLibrary walk,
// shared across every category, and correct for both inclusion- and
// exclusion-style categories alike. `fetchCategoryPage` (src/media/assets.ts)
// reuses the same `classifyAsset` for consistency.

import * as MediaLibrary from "expo-media-library";

import type { CategoryKey } from "@/types";
import type { OrderStrategy } from "@/ordering";
import { defaultOrderForCategory } from "@/ordering";

export type { CategoryKey };

export interface CategoryDef {
  key: CategoryKey;
  /** Display name shown in the Home category list. */
  label: string;
  /**
   * SF Symbol name (string identifier only — this layer has no UI concerns;
   * whatever renders the icon maps this to a real symbol/glyph).
   */
  icon: string;
  defaultOrder: OrderStrategy;
}

/**
 * Phase-1 categories, in the order they should be listed on Home.
 * `defaultOrder` is computed from `ordering.ts#defaultOrderForCategory`
 * (single source of truth) rather than duplicated here.
 */
const CATEGORY_BASE_DEFS: Array<Omit<CategoryDef, "defaultOrder">> = [
  { key: "screenshots", label: "Screenshots", icon: "camera.viewfinder" },
  { key: "videos", label: "Videos", icon: "video.fill" },
  { key: "camera", label: "Photos", icon: "photo.fill" },
  { key: "live", label: "Live Photos", icon: "livephoto" },
  { key: "pano", label: "Panoramas", icon: "pano.fill" },
  { key: "slomo", label: "Slo-mo", icon: "slowmo" },
];

export const CATEGORY_DEFS: CategoryDef[] = CATEGORY_BASE_DEFS.map((def) => ({
  ...def,
  defaultOrder: defaultOrderForCategory(def.key),
}));

export const CATEGORY_ORDER: CategoryKey[] = CATEGORY_DEFS.map((c) => c.key);

export function getCategoryDef(key: CategoryKey): CategoryDef {
  const def = CATEGORY_DEFS.find((c) => c.key === key);
  if (!def) throw new Error(`Unknown category key: ${key}`);
  return def;
}

/**
 * Single source of truth for "which category does this asset belong to".
 * Exclusive partition — an asset matches exactly one category (or none, if
 * it's some media type we don't have a Phase-1 bucket for, e.g. audio).
 * Priority order matters for assets with multiple subtypes (e.g. a
 * panorama that's also a screenshot is vanishingly rare but not
 * impossible): screenshots and slo-mo take priority over their "no special
 * subtype" siblings by construction, and among the subtype-based photo
 * categories we check screenshot -> live -> pano in that order.
 */
export function classifyAsset(
  asset: Pick<MediaLibrary.Asset, "mediaType" | "mediaSubtypes">,
): CategoryKey | null {
  const subtypes = asset.mediaSubtypes ?? [];

  if (asset.mediaType === "video") {
    return subtypes.includes("highFrameRate") ? "slomo" : "videos";
  }

  if (asset.mediaType === "photo") {
    if (subtypes.includes("screenshot")) return "screenshots";
    if (subtypes.includes("livePhoto")) return "live";
    if (subtypes.includes("panorama")) return "pano";
    return "camera";
  }

  return null;
}

/**
 * Native `AssetsOptions` hints that narrow the MediaLibrary query as much as
 * the native filter can express for a category. This is a *pre-filter*
 * only — callers must still run `classifyAsset` on the results, because:
 *   - inclusion categories (screenshots/live/pano/slomo) could in theory
 *     match more than one native subtype filter simultaneously if an asset
 *     has multiple subtypes, and `classifyAsset`'s priority order is what
 *     resolves that, not the native query;
 *   - exclusion categories (camera/videos) can only be narrowed by
 *     `mediaType` natively — the "no special subtype" / "not slo-mo" part
 *     still has to be checked client-side per asset.
 */
export function nativeQueryHintForCategory(
  category: CategoryKey,
): Pick<MediaLibrary.AssetsOptions, "mediaType" | "mediaSubtypes"> {
  switch (category) {
    case "screenshots":
      return { mediaType: "photo", mediaSubtypes: "screenshot" };
    case "live":
      return { mediaType: "photo", mediaSubtypes: "livePhoto" };
    case "pano":
      return { mediaType: "photo", mediaSubtypes: "panorama" };
    case "slomo":
      return { mediaType: "video", mediaSubtypes: "highFrameRate" };
    case "camera":
      return { mediaType: "photo" };
    case "videos":
      return { mediaType: "video" };
  }
}

export interface CategoryCount {
  total: number;
  /**
   * Total size in bytes, if known. Always `undefined` from
   * `getCategoryCounts`: `expo-media-library` SDK 57 has no size field on
   * `Asset`, and resolving sizes via media/filesize.ts (one
   * `getAssetInfoAsync` + file stat per asset) across the entire library
   * just for Home-screen counts is too expensive. The UI handles the
   * undefined case per the T2 brief; per-asset sizes come lazily from
   * `fetchCategoryPage` / `ensureCategoryIndex` instead.
   */
  sizeBytes?: number;
}

const COUNT_PAGE_SIZE = 200;

/**
 * Counts every Phase-1 category in one paged walk over the whole photo+
 * video library. Cheap relative to per-category queries (one pass instead
 * of six) but still O(library size) — acceptable for MVP per PLAN.md T2
 * brief, revisit if libraries with 50k+ assets prove slow on device.
 */
export async function getCategoryCounts(): Promise<
  Record<CategoryKey, CategoryCount>
> {
  const counts: Record<CategoryKey, CategoryCount> = {
    screenshots: { total: 0 },
    videos: { total: 0 },
    camera: { total: 0 },
    live: { total: 0 },
    pano: { total: 0 },
    slomo: { total: 0 },
  };

  let after: string | undefined;
  let hasNextPage = true;

  while (hasNextPage) {
    const page = await MediaLibrary.getAssetsAsync({
      first: COUNT_PAGE_SIZE,
      after,
      mediaType: ["photo", "video"],
    });

    if (page.assets.length === 0) break;

    for (const asset of page.assets) {
      const key = classifyAsset(asset);
      if (key) counts[key].total += 1;
    }

    hasNextPage = page.hasNextPage;
    after = page.endCursor;
  }

  return counts;
}
