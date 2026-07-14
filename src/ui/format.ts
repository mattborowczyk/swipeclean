// Small pure display formatters shared by the deck UI (and reusable by later
// screens). Kept separate from strings.ts: strings.ts holds static English
// copy, this holds value-derived formatting logic. No React / RN imports so
// these stay trivially unit-testable and worklet-safe if ever needed.

import { strings } from "./strings";
import type { DeckItem } from "@/media";

/**
 * Human-readable byte size. Returns the "unknown" placeholder ("—") when
 * `bytes` is undefined — expo-media-library SDK 57 exposes no file-size
 * field, so `DeckItem.sizeBytes` is frequently undefined (see PLAN.md T2).
 */
export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return strings.deck.unknown;
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"] as const;
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${units[unitIndex]}`;
}

/** Human date like "Jul 13, 2026" from an epoch-ms timestamp. */
export function formatDate(epochMs: number): string {
  try {
    return new Date(epochMs).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    // Extremely defensive — some RN engines have partial Intl. Fall back to ISO date.
    return new Date(epochMs).toISOString().slice(0, 10);
  }
}

/** Duration as m:ss (or h:mm:ss for long videos) from a seconds value. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => n.toString().padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** True for items that should render as a video card (video or slo-mo). */
export function isVideoItem(item: DeckItem): boolean {
  return item.mediaType === "video";
}

/**
 * Short type badge label for a card, or null for a plain camera photo (no
 * badge). Mirrors the classification precedence in
 * src/media/categories.ts#classifyAsset, but returns display copy.
 */
export function typeBadgeLabel(item: DeckItem): string | null {
  const subtypes = item.subtypes ?? [];
  if (item.mediaType === "video") {
    return subtypes.includes("highFrameRate")
      ? strings.deck.badges.slomo
      : strings.deck.badges.video;
  }
  if (subtypes.includes("screenshot")) return strings.deck.badges.screenshot;
  if (subtypes.includes("livePhoto")) return strings.deck.badges.live;
  if (subtypes.includes("panorama")) return strings.deck.badges.pano;
  return null;
}
