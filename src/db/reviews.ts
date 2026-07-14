// Review-memory queries per PLAN.md §2 "Key behaviors" + the `reviews` table.
//
// A "review" is a mark: keep or trash. Trash rows start uncommitted
// (committed_at IS NULL) and become the trash pile; they're only removed
// from the library once `pile.markCommitted` runs after a successful
// `deleteAssetsAsync`. Keep rows never get a committed_at — they're
// permanent review memory.
//
// "Hidden from decks" set (per PLAN.md §2 "N left" definition) = rows that
// are either a keep, OR an uncommitted trash mark. Committed trash rows are
// excluded from that set because the underlying asset is already gone from
// the device — MediaLibrary's own count no longer includes it, so counting
// it here too would double-subtract.

import { getDb } from "./index";
import type { CategoryKey } from "@/types";

export type ReviewDecision = "keep" | "trash";

export interface ReviewRow {
  asset_id: string;
  decision: ReviewDecision;
  category: CategoryKey;
  size_bytes: number;
  asset_ctime: number | null;
  reviewed_at: number;
  committed_at: number | null;
}

/** SQL fragment matching rows that count as "reviewed" for deck-exclusion / "N left" purposes. */
const HIDDEN_FROM_DECK_WHERE = "(decision = 'keep' OR committed_at IS NULL)";

/**
 * Marks an asset as reviewed (keep or trash). Idempotent: re-reviewing the
 * same asset id overwrites its previous row (a fresh `reviewed_at`, same
 * primary key).
 */
export async function markReviewed(
  assetId: string,
  decision: ReviewDecision,
  category: CategoryKey,
  sizeBytes: number,
  assetCtime: number | null,
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO reviews (asset_id, decision, category, size_bytes, asset_ctime, reviewed_at, committed_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL)
     ON CONFLICT(asset_id) DO UPDATE SET
       decision = excluded.decision,
       category = excluded.category,
       size_bytes = excluded.size_bytes,
       asset_ctime = excluded.asset_ctime,
       reviewed_at = excluded.reviewed_at,
       committed_at = NULL`,
    [assetId, decision, category, sizeBytes, assetCtime, Date.now()],
  );
}

/**
 * Undo: deletes a specific *uncommitted* review row, putting the asset back
 * into its category's deck. No-ops if the row is already committed (can't
 * undo a delete that already happened) or doesn't exist.
 */
export async function undoLast(assetId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `DELETE FROM reviews WHERE asset_id = ? AND committed_at IS NULL`,
    [assetId],
  );
}

/**
 * Per-category count of rows hidden from the deck (uncommitted trash + all
 * keeps). Used to compute "N left" = MediaLibrary count − this count.
 */
export async function reviewedCountByCategory(): Promise<
  Record<string, number>
> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ category: string; n: number }>(
    `SELECT category, COUNT(*) AS n FROM reviews WHERE ${HIDDEN_FROM_DECK_WHERE} GROUP BY category`,
  );
  const result: Record<string, number> = {};
  for (const row of rows) {
    result[row.category] = row.n;
  }
  return result;
}

/**
 * Asset ids hidden from a category's deck (uncommitted trash + all keeps
 * reviewed under that category).
 */
export async function reviewedIdsForCategory(
  category: CategoryKey,
): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ asset_id: string }>(
    `SELECT asset_id FROM reviews WHERE category = ? AND ${HIDDEN_FROM_DECK_WHERE}`,
    [category],
  );
  return new Set(rows.map((r) => r.asset_id));
}

/**
 * Resets all review memory. Only deletes UNCOMMITTED rows — committed rows
 * (already-deleted assets) are left in place so all-time stats
 * (bytes freed, etc.) stay truthful.
 */
export async function resetAll(): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM reviews WHERE committed_at IS NULL`);
}

/** Same as resetAll, scoped to one category. */
export async function resetCategory(category: CategoryKey): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `DELETE FROM reviews WHERE committed_at IS NULL AND category = ?`,
    [category],
  );
}

/**
 * Resets uncommitted reviews for assets whose *asset* creation time
 * (`asset_ctime`, not `reviewed_at`) is older than `epochMs`. Rows with a
 * null `asset_ctime` are left untouched (unknown age — never auto-reset).
 */
export async function resetOlderThan(epochMs: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `DELETE FROM reviews WHERE committed_at IS NULL AND asset_ctime IS NOT NULL AND asset_ctime < ?`,
    [epochMs],
  );
}
