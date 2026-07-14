// File-size resolution for media assets — T2 follow-up per architect
// decision (expo-media-library exposes no size field anywhere, see
// src/media/assets.ts).
//
// Strategy: `MediaLibrary.getAssetInfoAsync(id, { shouldDownloadFromNetwork:
// false })` yields a `localUri` only when the asset bytes are actually on
// device; we stat that path with expo-file-system. iCloud-optimized assets
// (no local copy) resolve to `undefined` — we NEVER trigger a network
// download to learn a size (`shouldDownloadFromNetwork: false` guarantees
// this, and the stat itself is a pure local filesystem call).
//
// expo-file-system API note (true on SDK 54+): the package's main entry is
// the new class-based API — `new File(uri)` with synchronous `.exists` /
// `.size` properties (`size` is 0 when unreadable, and property access can
// throw for invalid URIs). The old `getInfoAsync` function only survives
// under `expo-file-system/legacy`. We use the new `File` class.

import { File } from "expo-file-system";
import * as MediaLibrary from "expo-media-library";

/**
 * Session-scope memo keyed by asset id. Caches `undefined` results too —
 * an asset that is iCloud-only stays iCloud-only for the practical length
 * of a session, and re-probing it on every page fetch would repeat the
 * expensive `getAssetInfoAsync` round-trip for nothing.
 */
const sizeMemo = new Map<string, number | undefined>();

/** Stat a local file URI. Returns undefined for non-file URIs, missing files, or stat errors. */
function statLocalUri(localUri: string): number | undefined {
  if (!localUri.startsWith("file://")) return undefined;
  try {
    const file = new File(localUri);
    if (!file.exists) return undefined;
    const size = file.size;
    // `File.size` is documented as 0 "if the file does not exist, or it
    // cannot be read" — a genuinely 0-byte photo/video doesn't exist, so
    // treat 0 as unknown rather than reporting an impossible size.
    return size > 0 ? size : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Extracts a size from an already-fetched `AssetInfo` (avoids a second
 * `getAssetInfoAsync` round-trip on code paths that fetched one anyway).
 * Memoizes under the asset's id.
 */
export function sizeBytesFromInfo(
  info: Pick<MediaLibrary.AssetInfo, "id" | "localUri">,
): number | undefined {
  if (sizeMemo.has(info.id)) return sizeMemo.get(info.id);
  const size = info.localUri ? statLocalUri(info.localUri) : undefined;
  sizeMemo.set(info.id, size);
  return size;
}

/**
 * Resolves the on-disk size of an asset in bytes, or `undefined` when the
 * asset isn't stored locally (iCloud-optimized) or the size can't be read.
 * Never triggers a network download.
 */
export async function getAssetSizeBytes(
  asset: MediaLibrary.AssetRef,
): Promise<number | undefined> {
  const id = typeof asset === "string" ? asset : asset.id;
  if (sizeMemo.has(id)) return sizeMemo.get(id);

  try {
    const info = await MediaLibrary.getAssetInfoAsync(id, {
      shouldDownloadFromNetwork: false,
    });
    return sizeBytesFromInfo(info);
  } catch {
    sizeMemo.set(id, undefined);
    return undefined;
  }
}

/** Test/dev escape hatch. */
export function clearSizeMemoForTests(): void {
  sizeMemo.clear();
}
