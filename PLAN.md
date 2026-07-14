# SwipeClean — Implementation Plan

> **Resume instructions:** This file is the single source of truth for build progress.
> If you are a fresh Claude session: read this file top to bottom, check the **Task Board**
> below, and continue from the first task that is not `[x] done`. Spec source:
> Notion page "SwipeClean — Photo Cleanup App Spec" (396ab2c0f05881e99f7dd12bc0726f66).
> Workflow: architect (Fable) delegates each task to a Sonnet/Opus subagent, then reviews
> the diff and applies small fixes itself. Do not implement large tasks in the main session.

## 1. Product summary (from spec)

Offline-only iOS app for Tinder-style photo library cleanup. Expo custom dev build.
No account, no network, no analytics — nothing leaves the device.

- **Core loop:** pick a category → swipe deck. Left = trash pile, right = keep,
  up = skip, tap = fullscreen zoom. Persistent Undo button reverts last swipe.
- **Mark → batch-commit model:** swipes only mark. "Empty pile" deletes the whole
  batch via ONE iOS system dialog (`MediaLibrary.deleteAssetsAsync`). Pile persists
  across sessions.
- **Categories** (instant, from iOS metadata): Screenshots, Videos, Photos/Camera,
  Live Photos, Panoramas, Slo-mo, and (Phase 2) Duplicates.
- **Review memory:** reviewed photos never shown again; counts show "N left";
  reset options in Settings (all / per-category / older-than-date).
- **Ordering:** per-category smart default (Videos & Camera → biggest-first,
  Screenshots → oldest-first) + Biggest/Oldest/Newest/Random toggle.
- **Video cards:** first-frame thumbnail, duration badge, prominent file size,
  tap-to-play inline muted with scrubber, no autoplay.
- **Safety:** privacy-first onboarding → request Full Access (explainer + Settings
  deep-link if Limited/denied); one-time iCloud sync notice; post-commit "GB freed"
  + Recently Deleted reminder/deep-link.
- **Feel:** GB-freed session counter, "N left", per-category progress rings,
  satisfying commit animation, all-time GB stat. NO streaks/goals/notifications.
- **Phase 2:** near-duplicate engine — native Swift dHash module, resumable
  background index into SQLite, clustering, group review UI with keeper
  auto-suggest (sharpness + resolution + size, prefer Favorited/edited),
  Strict/Balanced/Loose sensitivity.

## 2. Architecture

### Stack
- Expo **SDK 54** (downgraded from 57 on 2026-07-14: the App Store's Expo Go
  is v54.0.2 — Expo never shipped the 55/56/57 Go clients to the store, so
  Expo Go can only run SDK 54 projects. Changes forced: media-library imports
  are plain `expo-media-library` (the `/legacy` subpath only exists in 56/57 —
  flip imports back when upgrading), `StyleSheet.absoluteFillObject` instead
  of spreading `absoluteFill` (RN 0.81 types), app.json: no expo-image plugin,
  `savePhotosPermission` key. file-system `File` API unchanged. The stale
  SDK-57 `ios/` dir needs `npx expo prebuild --clean` before any custom dev
  build. Bump back to latest SDK when Phase 2 moves to a custom dev build.)
- **custom dev build** (expo-dev-client) eventually; Expo Go works for Phase 1
- TypeScript strict
- **expo-router** — file-based navigation
- **expo-media-library** — read library, batch delete, permissions
- **expo-sqlite** — review memory, trash pile, stats, settings, (P2) hash cache
- **react-native-gesture-handler + react-native-reanimated** — swipe deck
- **expo-image** (thumbnails), **expo-video** (inline playback), **expo-image-manipulator** (P2 downscale for hashing)
- **zustand** — light UI state (session stats, deck state); SQLite is the durable source of truth
- Phase 2: local Expo native module (Swift) for perceptual dHash

### Directory layout
```
swipeclean/
  app/                        # expo-router routes
    _layout.tsx               # root: gesture handler, DB provider, onboarding gate
    index.tsx                 # Home: category list + progress rings + pile bar
    onboarding.tsx            # privacy intro → permission request → explainers
    deck/[category].tsx       # swipe deck screen
    pile.tsx                  # trash pile review + commit
    settings.tsx              # resets, sensitivity (P2), about
  src/
    db/
      index.ts                # open DB, migrations runner
      schema.ts               # DDL + migration list
      reviews.ts              # review-memory queries (mark/undo/counts/reset)
      pile.ts                 # trash pile queries (add/remove/commit/list)
      stats.ts                # all-time bytes freed, misc counters
      settings.ts             # key-value settings store
    media/
      categories.ts           # category defs → MediaLibrary queries (metadata only)
      assets.ts               # paged asset fetch, size/date enrichment, delete batch
      permissions.ts          # full-access flow helpers, iCloud detection
    deck/
      SwipeCard.tsx           # full-bleed card + overlay (date, size, type badge)
      SwipeDeck.tsx           # gesture logic, card stack, undo integration
      VideoCard.tsx           # thumbnail + duration badge + inline player
      FullscreenViewer.tsx    # tap-to-zoom modal
      useDeck.ts              # deck queue state machine (feed, decide, undo, skip)
    ordering.ts               # sort strategies + per-category defaults
    stores/session.ts         # zustand: session GB freed, counts
    ui/                       # shared bits: ProgressRing, StatBar, buttons, theme
  PLAN.md
```

### Data model (SQLite)
```sql
-- schema_version handled by migrations runner
CREATE TABLE reviews (
  asset_id    TEXT PRIMARY KEY,          -- MediaLibrary asset id
  decision    TEXT NOT NULL CHECK (decision IN ('keep','trash')),
  category    TEXT NOT NULL,             -- category key at review time
  size_bytes  INTEGER NOT NULL DEFAULT 0,
  asset_ctime INTEGER,                   -- asset creationTime, for older-than reset
  reviewed_at INTEGER NOT NULL           -- epoch ms
);
-- Trash pile == reviews WHERE decision='trash' AND committed_at IS NULL
ALTER TABLE reviews ADD COLUMN committed_at INTEGER; -- set on successful batch delete
CREATE INDEX idx_reviews_pile ON reviews (decision, committed_at);
CREATE TABLE stats    (key TEXT PRIMARY KEY, value TEXT NOT NULL); -- bytes_freed_all_time…
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); -- icloud_notice_ack, order overrides…
-- Phase 2:
CREATE TABLE hash_cache (asset_id TEXT PRIMARY KEY, dhash BLOB NOT NULL, indexed_at INTEGER NOT NULL);
```
Key behaviors:
- **Undo** = delete the most recent uncommitted review row (session keeps a small in-memory undo stack; only "last swipe" required).
- **Commit** = `deleteAssetsAsync(pileIds)` → on success set `committed_at`, add sizes to `stats.bytes_freed_all_time`. On user-cancel of the iOS dialog: pile unchanged.
- **"N left"** per category = MediaLibrary count − reviewed(uncommitted-or-kept) count for that category.
- **Reset** = delete review rows (all / by category / `asset_ctime < cutoff`), never touching committed rows' stats.

### Category definitions (metadata only, zero compute)
| Key | MediaLibrary query |
|---|---|
| screenshots | mediaSubtypes contains `photoScreenshot` |
| videos | mediaType `video` (excluding slo-mo subtype) |
| camera | mediaType `photo`, no special subtype |
| live | subtype `photoLive` |
| pano | subtype `photoPanorama` |
| slomo | video subtype `videoHighFrameRate` |
| duplicates (P2) | from hash_cache clustering |

Note: expo-media-library exposes `mediaSubtypes` on iOS; where a subtype filter isn't
supported directly in `getAssetsAsync`, fetch pages and filter client-side, caching
counts. Verify actual API surface during implementation — this is a known risk area.

## 3. Build phases & task board

Legend: `[ ]` todo · `[~]` in progress · `[x]` done (reviewed by architect)
Each task lists the model to delegate to. Update this board after every task.

### Phase 1 — MVP (shippable, no duplicates)

- [x] **T1. Scaffold** (Sonnet — done, Expo SDK 57, tsc clean, expo-doctor 20/20) — `create-expo-app` (TS, expo-router), add deps
  (expo-media-library, expo-sqlite, expo-image, expo-video, gesture-handler,
  reanimated, expo-dev-client, zustand), app.json config: iOS-only intent,
  `NSPhotoLibraryUsageDescription`, media-library plugin with full-access,
  strict tsconfig. Stub all routes so `npx tsc --noEmit` passes.
- [x] **T2. Data + media layer** (Sonnet — done, tsc clean). Key findings:
  - Must import from `expo-media-library/legacy` — the SDK 57 default export is
    a new class-based API where the plain functions throw.
  - `mediaSubtypes` filtering is inclusion-only; `camera`/`videos` classified
    client-side via shared `classifyAsset`. Subtype literals are `screenshot`,
    `livePhoto`, `panorama`, `highFrameRate`, etc.
  - **No fileSize anywhere in SDK 57 media-library.** Architect decision: stat
    `AssetInfo.localUri` via expo-file-system when local; `sizeBytes` stays
    `undefined` for iCloud-only assets and UI shows a placeholder. Biggest-first
    ordering + GB stats therefore cover local assets only (fine for MVP; note
    "Optimize iPhone Storage" libraries will have gaps — device-test).
- [x] **T3. Swipe deck** (Opus — done, tsc clean. Tap-vs-pan via Gesture.Race;
  undo serialized with decide via promise chain; sizes now real via
  expo-file-system `File` class (T2 follow-up) for local assets.) — `src/deck/*`:
  gesture-driven card stack (left/right/up + spring-back), undo, tap → fullscreen
  viewer, video card with inline muted playback + scrubber, overlay badges.
  Integrate with `useDeck` queue fed from media+db layers.
- [x] **T4. Screens & wiring** (Sonnet — done, tsc clean. Simplifications:
  ProgressRing is a bar, emoji icons, month filter skipped (spec-optional),
  dark theme only.) — onboarding/permission flow (+ Limited/
  denied explainer with Settings deep-link, one-time iCloud notice), Home with
  category counts/sizes + progress rings + pile bar, deck route wiring with
  ordering toggle + month filter, pile screen with commit flow (system dialog →
  GB-freed celebration + Recently Deleted deep-link), settings screen with the
  three reset options, session stat counters.
- [x] **T5. Architect review pass** (Fable — done 2026-07-14). Reviewed useDeck,
  session store, pile commit flow, reviews.ts reset semantics, root gate;
  grepped for network calls (none) and non-legacy media-library imports (none).
  No double-counting: session bytes counter increments per trash swipe
  (zustand), all-time stat only at commit (db/stats). Fixes applied inline:
  stale session-store docstring; reset copy now mentions pile marks are
  cleared (that IS the behavior — resets delete all uncommitted rows incl.
  pile); "photos reviewed before" → "photos taken before" (SQL filters on
  asset_ctime, copy was wrong). tsc clean, expo-doctor 20/20.

### Phase 2 — Duplicate engine (only after Phase 1 reviewed)

- [ ] **T6. Native dHash module** (Opus) — local Expo module in Swift: dHash of a
  downscaled thumbnail, batch API. Fallback pure-JS hash behind same interface
  so simulator/dev works.
- [ ] **T7. Indexer** (Sonnet) — resumable background scan with progress,
  incremental for new assets, writes hash_cache.
- [ ] **T8. Clustering + group review UI** (Opus) — hamming-distance clustering
  with Strict/Balanced/Loose thresholds, keeper auto-suggest ranking
  (sharpness+resolution+size, prefer favorited/edited), override-keeper UI,
  non-keepers → pile.
- [ ] **T9. Architect review pass 2** (Fable).

### Phase 3 — later ideas (not planned in detail)
Selfies bucket (front-camera detection), richer space analytics.

## 4. Constraints & conventions for implementing agents

- TypeScript strict; no `any` unless justified with a comment.
- SQLite is the durable source of truth; zustand only for ephemeral session state.
- No network calls of any kind. No analytics libs. This is a hard product rule.
- All copy in a single `src/ui/strings.ts` (English only for now).
- After your task: run `npx tsc --noEmit` and fix errors before finishing.
- Cannot run the app on device here — correctness bar is: typechecks, coherent
  API usage per expo docs, logic reviewed by architect.
- Do not edit PLAN.md status boxes; the architect updates the board.

## 5. Verification status

- Typecheck: CLEAN (2026-07-14). expo-doctor: 20/20.
- Phase 1 code-complete and architect-reviewed. Phase 2 (T6–T9) not started.
- Device testing: requires user's iPhone + `npx expo run:ios` (custom dev
  build). Nothing here has run on a device yet.

## Needs device testing (collected from T1–T5)

1. Onboarding permission flow end-to-end: Full / Limited / Denied branches,
   Settings deep-link round-trip, AppState-resume re-check of access level.
2. `detectICloudLikely()` heuristic (samples `AssetInfo.isNetworkAsset`) on a
   real iCloud-synced library — does the one-time notice fire appropriately?
3. File sizes: `expo-file-system` `File(localUri).size` on real assets; with
   "Optimize iPhone Storage" many sizes will be undefined → biggest-first
   deck sorts unknowns last; card shows "—". Assess how bad this is in
   practice (possible Phase-2 fix: size via the native Swift module and
   PHAssetResource).
4. Swipe feel: thresholds (32% width / 800 velocity), spring-back, stamp
   opacity, off-screen→recenter transition — all tuned by eye.
5. Tap-vs-pan disambiguation (Gesture.Race) and FullscreenViewer pinch/
   double-tap/swipe-down composition.
6. expo-image rendering of `ph://` video first frames in VideoCard/pile grid;
   fallback is a paused expo-video VideoView (noted in VideoCard.tsx).
7. `deleteAssetsAsync` single system dialog + `photos-redirect://` deep-link
   from the celebration screen.
8. Worklets babel transform at runtime (no babel.config.js — relies on
   babel-preset-expo auto-including react-native-worklets/plugin).
9. ActionSheetIOS sheets (pile remove, settings pickers); layout crowding on
   the deck route on small screens; ProgressRing (bar) visual check.
10. Home-screen category counts perf: one full-library paged walk per refresh
    — check timing on a 10k+ photo library.
