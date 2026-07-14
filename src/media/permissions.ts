// Full-access permission flow + iCloud detection per PLAN.md §1 "Safety"
// ("request Full Access (explainer + Settings deep-link if Limited/denied)")
// and §2 (`media/permissions.ts`).
//
// SDK note: on SDK 54, `expo-media-library`'s default entry IS the classic
// function API (`getAssetsAsync`, `deleteAssetsAsync`, `getPermissionsAsync`,
// etc. — the functions PLAN.md calls by name); the new class-based "Next"
// API lives at `expo-media-library/next` and there is no `/legacy` subpath.
// (On SDK 56/57 this flips: the default entry is the Next API and the
// functions only work from `/legacy` — if this project ever upgrades again,
// switch these imports back to `expo-media-library/legacy`.) See
// src/media/assets.ts and src/media/categories.ts for the same note.

import * as MediaLibrary from "expo-media-library";
import * as Linking from "expo-linking";

/**
 * Access level distinguishing the cases the onboarding flow (PLAN.md §1)
 * needs to branch on. `undetermined` (permission never asked) is kept
 * separate from `denied` even though PLAN.md's brief only names three
 * states, because iOS meaningfully distinguishes "haven't asked yet"
 * (show the request prompt) from "user said no" (show the Settings
 * deep-link explainer) — collapsing them would make the onboarding screen
 * (T4) show the wrong CTA.
 */
export type MediaAccessLevel =
  | "granted-full"
  | "granted-limited"
  | "denied"
  | "undetermined";

function levelFromResponse(
  response: MediaLibrary.PermissionResponse,
): MediaAccessLevel {
  if (response.accessPrivileges === "all") return "granted-full";
  if (response.accessPrivileges === "limited") return "granted-limited";
  if (response.status === "undetermined") return "undetermined";
  return "denied";
}

/** Current permission state, without prompting the user. */
export async function getAccessLevel(): Promise<MediaAccessLevel> {
  const response = await MediaLibrary.getPermissionsAsync(false);
  return levelFromResponse(response);
}

/**
 * Prompts the user for full library access. Resolves to the resulting
 * access level — if the user picks "Select Photos" this comes back as
 * `granted-limited`, not an error; callers should check the result rather
 * than assume success.
 */
export async function requestFullAccess(): Promise<MediaAccessLevel> {
  const response = await MediaLibrary.requestPermissionsAsync(false);
  return levelFromResponse(response);
}

/** Deep-links into the OS Settings app for this app (to upgrade Limited → Full, etc). */
export async function openSystemSettings(): Promise<void> {
  await Linking.openSettings();
}

/**
 * Best-effort heuristic for "is this library likely using iCloud Photos
 * sync with Optimize Storage" — relevant because such assets aren't fully
 * downloaded on-device and deleting/reviewing them can trigger network
 * fetches. There is no public, reliable, device-level API for "is iCloud
 * Photo Library sync on" — `expo-media-library` only exposes
 * `AssetInfo.isNetworkAsset` (iOS-only, per-asset, requires
 * `getAssetInfoAsync({ shouldDownloadFromNetwork: false })`), which tells
 * us whether one specific asset is a cloud-only placeholder. We sample a
 * handful of recent assets and infer from that:
 *   - any sampled asset reports `isNetworkAsset: true`      -> 'likely'
 *   - all sampled assets resolved but none are network assets -> 'unlikely'
 *   - nothing could be sampled, or the field never came back -> 'unknown'
 * This is a heuristic, not a guarantee — document this at call sites
 * that gate the one-time iCloud notice on it.
 */
export type ICloudLikelihood = "likely" | "unlikely" | "unknown";

export async function detectICloudLikely(
  sampleSize = 20,
): Promise<ICloudLikelihood> {
  try {
    const page = await MediaLibrary.getAssetsAsync({
      first: sampleSize,
      mediaType: ["photo", "video"],
      sortBy: [["creationTime", false]],
    });
    if (page.assets.length === 0) return "unknown";

    let sawDefinedSignal = false;
    for (const asset of page.assets) {
      const info = await MediaLibrary.getAssetInfoAsync(asset, {
        shouldDownloadFromNetwork: false,
      });
      if (typeof info.isNetworkAsset === "boolean") {
        sawDefinedSignal = true;
        if (info.isNetworkAsset) return "likely";
      }
    }
    return sawDefinedSignal ? "unlikely" : "unknown";
  } catch {
    return "unknown";
  }
}
