// Open the SQLite database and run migrations per PLAN.md §2/§3.
//
//   db/index.ts     — open DB, migrations runner (this file)
//   db/schema.ts    — DDL + migration list
//   db/reviews.ts   — review-memory queries (mark/undo/counts/reset)
//   db/pile.ts      — trash pile queries (add/remove/commit/list)
//   db/stats.ts     — all-time bytes freed, misc counters
//   db/settings.ts  — key-value settings store

import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";

import { migrations } from "./schema";

export type Database = SQLiteDatabase;

const DATABASE_NAME = "swipeclean.db";

let dbPromise: Promise<SQLiteDatabase> | null = null;

async function runMigrations(db: SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>(
    "PRAGMA user_version",
  );
  let currentVersion = row?.user_version ?? 0;

  const pending = migrations
    .filter((m) => m.version > currentVersion)
    .sort((a, b) => a.version - b.version);

  for (const migration of pending) {
    await db.withExclusiveTransactionAsync(async (txn) => {
      // `txn` is expo-sqlite's unexported `Transaction` class, which extends
      // `SQLiteDatabase` — structurally assignable, no cast needed.
      await migration.up(txn);
    });
    currentVersion = migration.version;
    // PRAGMA statements can't be parameterized; version is a trusted internal int.
    await db.execAsync(`PRAGMA user_version = ${currentVersion}`);
  }
}

async function openAndMigrate(): Promise<SQLiteDatabase> {
  const db = await openDatabaseAsync(DATABASE_NAME);
  // WAL must be enabled outside any transaction (SQLite rejects the switch
  // mid-transaction, and our migrations run in an exclusive transaction).
  await db.execAsync("PRAGMA journal_mode = WAL;");
  await runMigrations(db);
  return db;
}

/** Singleton DB handle. Safe to call repeatedly; opens + migrates once. */
export function getDb(): Promise<SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = openAndMigrate().catch((err) => {
      // Allow a subsequent call to retry instead of permanently caching a rejection.
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

/** Test/dev-only escape hatch: forces the next getDb() call to reopen. */
export function resetDbSingletonForTests(): void {
  dbPromise = null;
}

export * from "./schema";
export * as reviews from "./reviews";
export * as pile from "./pile";
export * as stats from "./stats";
export * as settings from "./settings";
