// Ephemeral session UI state per PLAN.md §2 conventions.
// "zustand — light UI state (session stats, deck state); SQLite is the
// durable source of truth." Nothing here needs to survive app restarts —
// durable state (reviews, pile, all-time stats) lives in src/db.

import { create } from "zustand";

import type { ReviewDecision } from "@/db/reviews";

export interface LastUndoable {
  assetId: string;
  decision: ReviewDecision;
}

interface SessionState {
  /**
   * Bytes marked as trash so far in this session (incremented per trash
   * swipe by useDeck, decremented on undo). Actual disk space is only
   * reclaimed at pile commit; the all-time stat in db/stats is added there.
   */
  bytesFreedThisSession: number;
  /** Number of swipe decisions (keep/trash — not skip) made so far this session. */
  swipedThisSession: number;
  /** The single most recent swipe, for the persistent Undo button. Null once undone or after a fresh session. */
  lastUndoable: LastUndoable | null;

  addBytesFreed: (bytes: number) => void;
  /** Records a swipe decision: bumps the counter and sets it as the undo target. */
  recordSwipe: (assetId: string, decision: ReviewDecision) => void;
  /** Clears the undo target (e.g. after a successful undo, or once it's no longer the most recent action). */
  clearUndoable: () => void;
  /**
   * Reverts the most recent swipe: decrements the session counter (never
   * below zero) and clears the undo target. Used by the deck's single-level
   * undo so "N reviewed this session" stays accurate.
   */
  undoSwipe: () => void;
  resetSession: () => void;
}

const initialState = {
  bytesFreedThisSession: 0,
  swipedThisSession: 0,
  lastUndoable: null as LastUndoable | null,
};

export const useSessionStore = create<SessionState>((set) => ({
  ...initialState,
  addBytesFreed: (bytes) =>
    set((state) => ({ bytesFreedThisSession: state.bytesFreedThisSession + bytes })),
  recordSwipe: (assetId, decision) =>
    set((state) => ({
      swipedThisSession: state.swipedThisSession + 1,
      lastUndoable: { assetId, decision },
    })),
  clearUndoable: () => set({ lastUndoable: null }),
  undoSwipe: () =>
    set((state) => ({
      swipedThisSession: Math.max(0, state.swipedThisSession - 1),
      lastUndoable: null,
    })),
  resetSession: () => set({ ...initialState }),
}));
