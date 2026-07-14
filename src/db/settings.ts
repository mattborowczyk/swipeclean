// Key-value settings store per PLAN.md §2 `settings` table
// ("icloud_notice_ack, order overrides…").

import { getDb } from "./index";
import type { CategoryKey } from "@/types";
import type { OrderStrategy } from "@/ordering";

const KEY_ICLOUD_NOTICE_ACK = "icloud_notice_ack";
const KEY_ONBOARDED = "onboarded";
const orderOverrideKey = (category: CategoryKey) => `order_override_${category}`;

/** Raw string get. Returns null if the key isn't set. */
export async function getSetting(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    `SELECT value FROM settings WHERE key = ?`,
    [key],
  );
  return row?.value ?? null;
}

/** Raw string set (upsert). */
export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value],
  );
}

/** Deletes a setting key entirely (e.g. to clear an order override back to the category default). */
export async function deleteSetting(key: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM settings WHERE key = ?`, [key]);
}

/** Whether the user has acknowledged the one-time iCloud sync notice. */
export async function getICloudNoticeAck(): Promise<boolean> {
  const value = await getSetting(KEY_ICLOUD_NOTICE_ACK);
  return value === "1";
}

export async function setICloudNoticeAck(ack: boolean): Promise<void> {
  await setSetting(KEY_ICLOUD_NOTICE_ACK, ack ? "1" : "0");
}

/** Whether the user has completed the onboarding flow (privacy intro + Full Access granted). */
export async function getOnboarded(): Promise<boolean> {
  const value = await getSetting(KEY_ONBOARDED);
  return value === "1";
}

export async function setOnboarded(onboarded: boolean): Promise<void> {
  await setSetting(KEY_ONBOARDED, onboarded ? "1" : "0");
}

/** Per-category ordering override (falls back to the category default when unset). */
export async function getCategoryOrderOverride(
  category: CategoryKey,
): Promise<OrderStrategy | null> {
  const value = await getSetting(orderOverrideKey(category));
  if (
    value === "biggest" ||
    value === "oldest" ||
    value === "newest" ||
    value === "random"
  ) {
    return value;
  }
  return null;
}

export async function setCategoryOrderOverride(
  category: CategoryKey,
  order: OrderStrategy,
): Promise<void> {
  await setSetting(orderOverrideKey(category), order);
}

export async function clearCategoryOrderOverride(
  category: CategoryKey,
): Promise<void> {
  await deleteSetting(orderOverrideKey(category));
}
