// DDL + migrations list per PLAN.md §2 "Data model (SQLite)".
//
// The PLAN.md snippet shows the `reviews` table being created and then
// ALTER'd to add `committed_at` as a separate step (to illustrate how the
// column was introduced historically). Per PLAN.md §4 conventions and the
// T2 task brief, we fold that ALTER into the initial CREATE — there is no
// shipped version of this app without `committed_at`, so there is nothing
// to migrate *from*. This whole DDL block is migration 1.

import type { SQLiteDatabase } from "expo-sqlite";

/** One migration: bumps `PRAGMA user_version` to `version` after running `up`. */
export interface Migration {
  version: number;
  up: (db: SQLiteDatabase) => Promise<void>;
}

const MIGRATION_1_UP = async (db: SQLiteDatabase): Promise<void> => {
  // NOTE: no PRAGMA journal_mode here — WAL cannot be enabled inside a
  // transaction, and migrations run inside withExclusiveTransactionAsync.
  // WAL is set once per connection in db/index.ts#openAndMigrate.
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS reviews (
      asset_id     TEXT PRIMARY KEY,          -- MediaLibrary asset id
      decision     TEXT NOT NULL CHECK (decision IN ('keep','trash')),
      category     TEXT NOT NULL,             -- category key at review time
      size_bytes   INTEGER NOT NULL DEFAULT 0,
      asset_ctime  INTEGER,                   -- asset creationTime, for older-than reset
      reviewed_at  INTEGER NOT NULL,          -- epoch ms
      committed_at INTEGER                    -- set on successful batch delete; NULL = uncommitted
    );

    CREATE INDEX IF NOT EXISTS idx_reviews_pile ON reviews (decision, committed_at);
    CREATE INDEX IF NOT EXISTS idx_reviews_category ON reviews (category);

    CREATE TABLE IF NOT EXISTS stats (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    ); -- bytes_freed_all_time, …

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    ); -- icloud_notice_ack, per-category order overrides, …
  `);
};

/**
 * Ordered list of migrations, applied in order starting from the DB's
 * current `PRAGMA user_version`. Append new migrations here; never edit a
 * migration that has already shipped.
 */
export const migrations: Migration[] = [{ version: 1, up: MIGRATION_1_UP }];

/** Phase 2 (not run by Phase 1 migrations — documented here for reference):
 * CREATE TABLE hash_cache (asset_id TEXT PRIMARY KEY, dhash BLOB NOT NULL, indexed_at INTEGER NOT NULL);
 */
