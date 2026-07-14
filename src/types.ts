// Shared cross-layer types per PLAN.md §2. Lives outside src/db and
// src/media so both can depend on it without a circular import (db/reviews
// needs CategoryKey; media/categories defines the category catalogue but
// db shouldn't import from media just for a string-union type).

/** Category keys per PLAN.md §2 "Category definitions" table (Phase 1). */
export type CategoryKey =
  | "screenshots"
  | "videos"
  | "camera"
  | "live"
  | "pano"
  | "slomo";
// | "duplicates" — Phase 2
