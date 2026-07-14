// Deck queue state machine per PLAN.md §2/§3 T3 brief point 1.
//
// Responsibilities:
//   - feed cards from media/assets.ts#fetchCategoryPage in the requested order,
//   - exclude already-reviewed ids (from db/reviews),
//   - keep a lookahead buffer (prefetch the next page when the queue runs low),
//   - decide('keep'|'trash') -> write via the db layer + bump the zustand
//     session store + arm single-level undo,
//   - undo() -> revert the db row, put the card back on top, disarm undo,
//   - skip() -> write NOTHING; just cycle the card to the back of the queue.
//
// Durable truth is SQLite (db/reviews + db/pile); this hook only holds the
// ephemeral in-memory queue. The zustand session store owns the session
// counters + the persistent Undo affordance's target.

import { useCallback, useEffect, useReducer, useRef } from "react";

import {
  type DeckItem,
  type OrderStrategy,
  fetchCategoryPage,
} from "@/media";
import { addToPile } from "@/db/pile";
import { markReviewed, reviewedIdsForCategory, undoLast } from "@/db/reviews";
import type { CategoryKey } from "@/types";
import { useSessionStore } from "@/stores/session";

/** Refill the queue when fewer than this many cards remain. */
const LOOKAHEAD = 5;
const PAGE_SIZE = 20;

export type DeckDecision = "keep" | "trash";

export interface UseDeckResult {
  /** The card currently on top of the deck (undefined while loading/empty). */
  current: DeckItem | undefined;
  /** The card underneath the current one, for the peek-behind stack render. */
  next: DeckItem | undefined;
  /** keep/trash: writes to the db + session store, arms undo. */
  decide: (decision: DeckDecision) => void;
  /** Reverts the last keep/trash (single-level), restoring the card to the top. */
  undo: () => void;
  /** Swipe-up: no db write; moves the current card to the back of the queue. */
  skip: () => void;
  /** True during the very first page load (before any card is available). */
  isLoading: boolean;
  /** True once the category is fully exhausted (nothing left to review). */
  isEmpty: boolean;
  /** Whether an undo is currently available. */
  canUndo: boolean;
  /** Exact remaining count once fully paged in; undefined while more pages exist. */
  remainingCount: number | undefined;
}

interface DeckState {
  queue: DeckItem[];
  endCursor: string | undefined;
  hasNextPage: boolean;
  isLoading: boolean;
  canUndo: boolean;
}

type DeckAction =
  | { type: "reset" }
  | { type: "loaded"; items: DeckItem[]; endCursor: string | undefined; hasNextPage: boolean }
  | { type: "appended"; items: DeckItem[]; endCursor: string | undefined; hasNextPage: boolean }
  | { type: "decided" }
  | { type: "skipped" }
  | { type: "undone"; item: DeckItem };

function dedupeAppend(queue: DeckItem[], incoming: DeckItem[]): DeckItem[] {
  if (incoming.length === 0) return queue;
  const present = new Set(queue.map((i) => i.id));
  const fresh = incoming.filter((i) => !present.has(i.id));
  return fresh.length === 0 ? queue : [...queue, ...fresh];
}

function reducer(state: DeckState, action: DeckAction): DeckState {
  switch (action.type) {
    case "reset":
      return {
        queue: [],
        endCursor: undefined,
        hasNextPage: true,
        isLoading: true,
        canUndo: false,
      };
    case "loaded":
      return {
        ...state,
        queue: action.items,
        endCursor: action.endCursor,
        hasNextPage: action.hasNextPage,
        isLoading: false,
      };
    case "appended":
      return {
        ...state,
        queue: dedupeAppend(state.queue, action.items),
        endCursor: action.endCursor,
        hasNextPage: action.hasNextPage,
      };
    case "decided":
      return { ...state, queue: state.queue.slice(1), canUndo: true };
    case "skipped":
      return state.queue.length > 1
        ? { ...state, queue: [...state.queue.slice(1), state.queue[0]!] }
        : state;
    case "undone":
      return { ...state, queue: [action.item, ...state.queue], canUndo: false };
    default:
      return state;
  }
}

const INITIAL: DeckState = {
  queue: [],
  endCursor: undefined,
  hasNextPage: true,
  isLoading: true,
  canUndo: false,
};

export function useDeck(
  category: CategoryKey,
  order: OrderStrategy,
): UseDeckResult {
  const [state, dispatch] = useReducer(reducer, INITIAL);

  const recordSwipe = useSessionStore((s) => s.recordSwipe);
  const undoSwipe = useSessionStore((s) => s.undoSwipe);
  const addBytesFreed = useSessionStore((s) => s.addBytesFreed);

  // Reviewed ids frozen at load time. Passed as `excludeReviewed` to the media
  // layer. IMPORTANT: this stays frozen for the life of a (category, order)
  // session because the indexed-order pager finds its cursor id inside the
  // excludeReviewed-filtered array — mutating this set mid-session could
  // remove the cursor id and silently restart paging (see media/assets.ts
  // #fetchIndexedPage). Session-reviewed ids are filtered client-side instead.
  const baseExcludeRef = useRef<Set<string>>(new Set());
  // Ids reviewed during this session (in addition to baseExclude). Used only
  // to client-side filter freshly fetched pages, never handed to the pager.
  const sessionReviewedRef = useRef<Set<string>>(new Set());
  // Single-level undo target: the last decided card + its decision.
  const lastDecidedRef = useRef<{ item: DeckItem; decision: DeckDecision } | null>(null);
  // Serializes db writes so a decide immediately followed by undo can't invert.
  const writeChainRef = useRef<Promise<unknown>>(Promise.resolve());
  // Bumped on every (category, order) reload; async callbacks check it to
  // ignore results from a superseded load. Also gates in-flight prefetches.
  const genRef = useRef(0);
  const fetchingRef = useRef(false);

  const enqueueWrite = useCallback((fn: () => Promise<unknown>) => {
    writeChainRef.current = writeChainRef.current.then(fn).catch((err: unknown) => {
      // Swallow so one failed write doesn't poison the chain; surfaces in dev.
      if (__DEV__) console.warn("[useDeck] db write failed:", err);
    });
  }, []);

  // Initial + on-change load. Resets everything for the new (category, order).
  useEffect(() => {
    const gen = ++genRef.current;
    fetchingRef.current = false;
    sessionReviewedRef.current = new Set();
    lastDecidedRef.current = null;
    dispatch({ type: "reset" });

    (async () => {
      try {
        const reviewed = await reviewedIdsForCategory(category);
        if (genRef.current !== gen) return;
        baseExcludeRef.current = reviewed;

        const page = await fetchCategoryPage({
          category,
          order,
          pageSize: PAGE_SIZE,
          excludeReviewed: reviewed,
        });
        if (genRef.current !== gen) return;
        dispatch({
          type: "loaded",
          items: page.items,
          endCursor: page.endCursor,
          hasNextPage: page.hasNextPage,
        });
      } catch (err) {
        if (genRef.current !== gen) return;
        if (__DEV__) console.warn("[useDeck] initial load failed:", err);
        dispatch({ type: "loaded", items: [], endCursor: undefined, hasNextPage: false });
      }
    })();

    return () => {
      // Invalidate any in-flight work belonging to this load.
      genRef.current++;
    };
  }, [category, order]);

  // Prefetch the next page when the buffer runs low.
  useEffect(() => {
    if (state.isLoading || fetchingRef.current) return;
    if (!state.hasNextPage) return;
    if (state.queue.length >= LOOKAHEAD) return;

    const gen = genRef.current;
    fetchingRef.current = true;
    (async () => {
      try {
        const page = await fetchCategoryPage({
          category,
          order,
          pageSize: PAGE_SIZE,
          after: state.endCursor,
          excludeReviewed: baseExcludeRef.current,
        });
        if (genRef.current !== gen) return;
        // Drop anything reviewed this session (the pager only knows the frozen
        // base-exclude set) or already queued.
        const fresh = page.items.filter((i) => !sessionReviewedRef.current.has(i.id));
        dispatch({
          type: "appended",
          items: fresh,
          endCursor: page.endCursor,
          hasNextPage: page.hasNextPage,
        });
      } catch (err) {
        if (__DEV__) console.warn("[useDeck] prefetch failed:", err);
      } finally {
        if (genRef.current === gen) fetchingRef.current = false;
      }
    })();
  }, [category, order, state.isLoading, state.hasNextPage, state.queue.length, state.endCursor]);

  const decide = useCallback(
    (decision: DeckDecision) => {
      const current = state.queue[0];
      if (!current) return;

      const sizeBytes = current.sizeBytes ?? 0;
      const ctime = current.creationTime ?? null;
      enqueueWrite(() =>
        decision === "trash"
          ? addToPile(current.id, category, sizeBytes, ctime)
          : markReviewed(current.id, "keep", category, sizeBytes, ctime),
      );

      sessionReviewedRef.current.add(current.id);
      lastDecidedRef.current = { item: current, decision };
      recordSwipe(current.id, decision);
      // "Freed this session" (deck route session bar) counts bytes marked
      // trash, not just committed ones — the pile hasn't been emptied yet,
      // but this is the number the user is about to reclaim. Mirrored by the
      // subtraction in `undo` below so undoing a trash swipe keeps the
      // counter honest.
      if (decision === "trash") addBytesFreed(sizeBytes);
      dispatch({ type: "decided" });
    },
    [state.queue, category, enqueueWrite, recordSwipe, addBytesFreed],
  );

  const undo = useCallback(() => {
    const last = lastDecidedRef.current;
    if (!last) return;

    enqueueWrite(() => undoLast(last.item.id));
    sessionReviewedRef.current.delete(last.item.id);
    lastDecidedRef.current = null;
    undoSwipe();
    if (last.decision === "trash") addBytesFreed(-(last.item.sizeBytes ?? 0));
    dispatch({ type: "undone", item: last.item });
  }, [enqueueWrite, undoSwipe, addBytesFreed]);

  const skip = useCallback(() => {
    if (!state.queue[0]) return;
    dispatch({ type: "skipped" });
  }, [state.queue]);

  const isEmpty =
    !state.isLoading && state.queue.length === 0 && !state.hasNextPage && !fetchingRef.current;

  return {
    current: state.queue[0],
    next: state.queue[1],
    decide,
    undo,
    skip,
    isLoading: state.isLoading,
    isEmpty,
    canUndo: state.canUndo,
    remainingCount: state.hasNextPage ? undefined : state.queue.length,
  };
}
