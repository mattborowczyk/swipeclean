// Video/slo-mo deck card, per PLAN.md §3 T3 brief point 4: poster thumbnail,
// duration badge (m:ss), prominent file-size text. Playback does NOT happen
// here — tapping a card in the deck opens FullscreenViewer, which is where
// videos actually play (expo-video). This card is a still poster only.
//
// Poster source: expo-image against the asset uri. On iOS expo-image renders
// a video's first-frame thumbnail from a `ph://`/`assets-library` uri; if that
// proves unreliable on device we can swap to a paused expo-video VideoView as
// the poster (flagged in the T3 report / PLAN "Needs device testing").

import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";

import type { DeckItem } from "@/media";
import { CardOverlay, CardShell } from "./SwipeCard";
import { formatBytes, formatDuration } from "@/ui/format";

interface VideoCardProps {
  item: DeckItem;
}

export const VideoCard = memo(function VideoCard({ item }: VideoCardProps) {
  return (
    <CardShell>
      <Image
        source={{ uri: item.uri }}
        style={styles.poster}
        contentFit="cover"
        recyclingKey={item.id}
        transition={120}
      />

      {/* Centered play glyph so a still poster reads as playable. */}
      <View style={styles.playHint} pointerEvents="none">
        <View style={styles.playCircle}>
          <View style={styles.playTriangle} />
        </View>
        <Text style={styles.prominentSize}>{formatBytes(item.sizeBytes)}</Text>
      </View>

      {/* Duration badge, top-right. */}
      <View style={styles.durationBadge} pointerEvents="none">
        <Text style={styles.durationText}>{formatDuration(item.duration)}</Text>
      </View>

      <CardOverlay item={item} />
    </CardShell>
  );
});

const styles = StyleSheet.create({
  poster: {
    ...StyleSheet.absoluteFillObject,
  },
  playHint: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
  },
  playCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  playTriangle: {
    marginLeft: 6,
    width: 0,
    height: 0,
    borderTopWidth: 16,
    borderBottomWidth: 16,
    borderLeftWidth: 26,
    borderTopColor: "transparent",
    borderBottomColor: "transparent",
    borderLeftColor: "#fff",
  },
  prominentSize: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "800",
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  durationBadge: {
    position: "absolute",
    top: 14,
    right: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  durationText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
