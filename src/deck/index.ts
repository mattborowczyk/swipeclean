// Swipe deck layer barrel per PLAN.md §2 directory layout (T3).
//   deck/useDeck.ts           — deck queue state machine (feed, decide, undo, skip)
//   deck/SwipeCard.tsx        — full-bleed photo card + metadata overlay
//   deck/VideoCard.tsx        — video poster + duration badge + prominent size
//   deck/SwipeDeck.tsx        — gesture-driven card stack, undo, buttons, fullscreen
//   deck/FullscreenViewer.tsx — tap-to-zoom / video-playback modal
//   deck/DeckEmptyState.tsx   — "all done in this category" finished state

export { SwipeDeck } from "./SwipeDeck";
export { SwipeCard, CardShell, CardOverlay } from "./SwipeCard";
export { VideoCard } from "./VideoCard";
export { FullscreenViewer } from "./FullscreenViewer";
export { DeckEmptyState } from "./DeckEmptyState";
export { useDeck } from "./useDeck";
export type { UseDeckResult, DeckDecision } from "./useDeck";

/** A single swipe decision, per PLAN.md §2 data model `decision` column. */
export type SwipeDecision = "keep" | "trash" | "skip";
