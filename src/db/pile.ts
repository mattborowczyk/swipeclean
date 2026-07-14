// Trash pile queries per PLAN.md §2.
// "Trash pile == reviews WHERE decision='trash' AND committed_at IS NULL"

import { getDb } from "./index";
import { markReviewed, undoLast } from "./reviews";
import type { CategoryKey } from "@/types";

export interface PileRow {
  asset_id: string;
  category: CategoryKey;
  size_bytes: number;
  asset_ctime: number | null;
  reviewed_at: number;
}

export interface PileListing {
  rows: PileRow[];
  totalBytes: number;
}

/** Adding an asset to the pile is just a trash review. */
export async function addToPile(
  assetId: string,
  category: CategoryKey,
  sizeBytes: number,
  assetCtime: number | null,
): Promise<void> {
  await markReviewed(assetId, "trash", category, sizeBytes, assetCtime);
}

/** All uncommitted trash rows (the pile), plus their total size in bytes. */
export async function listPile(): Promise<PileListing> {
  const db = await getDb();
  const rows = await db.getAllAsync<PileRow>(
    `SELECT asset_id, category, size_bytes, asset_ctime, reviewed_at
     FROM reviews
     WHERE decision = 'trash' AND committed_at IS NULL
     ORDER BY reviewed_at DESC`,
  );
  const totalBytes = rows.reduce((sum, row) => sum + row.size_bytes, 0);
  return { rows, totalBytes };
}

/**
 * Removes an asset from the pile by flipping it back to unreviewed
 * (deleting its review row entirely) — same mechanism as undo.
 */
export async function removeFromPile(assetId: string): Promise<void> {
  await undoLast(assetId);
}

/**
 * Marks a batch of pile asset ids as committed (their underlying assets
 * were successfully deleted via MediaLibrary). Runs in one transaction.
 * Does not touch `stats` — callers should add freed bytes via
 * `stats.addBytesFreed` themselves (they know the authoritative freed total
 * from the pile listing taken just before the delete call).
 */
export async function markCommitted(
  assetIds: string[],
  committedAt: number,
): Promise<void> {
  if (assetIds.length === 0) return;
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const assetId of assetIds) {
      await txn.runAsync(
        `UPDATE reviews SET committed_at = ? WHERE asset_id = ? AND decision = 'trash' AND committed_at IS NULL`,
        [committedAt, assetId],
      );
    }
  });
}
