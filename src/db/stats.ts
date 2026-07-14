// All-time stats KV store per PLAN.md §2 `stats` table
// ("bytes_freed_all_time, …"). Simple string-keyed counters.

import { getDb } from "./index";

const KEY_BYTES_FREED_ALL_TIME = "bytes_freed_all_time";

/** All-time total bytes freed via committed pile deletions. */
export async function getBytesFreedAllTime(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    `SELECT value FROM stats WHERE key = ?`,
    [KEY_BYTES_FREED_ALL_TIME],
  );
  return row ? Number(row.value) || 0 : 0;
}

/** Adds `n` bytes to the all-time freed total (upsert). */
export async function addBytesFreed(n: number): Promise<void> {
  if (n <= 0) return;
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO stats (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + ? AS TEXT)`,
    [KEY_BYTES_FREED_ALL_TIME, String(n), n],
  );
}
