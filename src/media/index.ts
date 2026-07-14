// Media layer barrel per PLAN.md §2 directory layout.
//   media/categories.ts   — category defs -> MediaLibrary queries (metadata only)
//   media/assets.ts       — paged asset fetch, size/date enrichment, delete batch
//   media/filesize.ts     — asset file-size resolution via expo-file-system stat
//   media/permissions.ts  — full-access flow helpers, iCloud detection

// `CategoryKey` itself is re-exported transitively via ./categories (which
// re-exports it from @/types) — no need to also export it here.
// `OrderStrategy` is re-exported for consumers (e.g. deck/useDeck) that
// interact with ordering purely through `fetchCategoryPage` params.
export type { OrderStrategy } from "@/ordering";
export * from "./categories";
export * from "./assets";
export * from "./filesize";
export * from "./permissions";
