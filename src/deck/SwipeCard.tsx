// Full-bleed photo card with a bottom metadata overlay, per PLAN.md §3 T3
// brief point 2. Presentational only — gestures/animation live in SwipeDeck.
//
// The `CardShell` + `CardOverlay` pieces are shared with VideoCard so photo
// and video cards look identical apart from their media surface.

import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";

import type { DeckItem } from "@/media";
import { formatBytes, formatDate, typeBadgeLabel } from "@/ui/format";

interface CardShellProps {
  children: React.ReactNode;
}

/** Rounded, shadowed, clipping container that every deck card shares. */
export const CardShell = memo(function CardShell({ children }: CardShellProps) {
  return <View style={styles.shell}>{children}</View>;
});

interface CardOverlayProps {
  item: DeckItem;
  /** Extra content rendered on the leading side of the overlay (e.g. duration). */
  leading?: React.ReactNode;
}

/**
 * Bottom gradient-ish scrim with creation date, file size, and a type badge.
 * (Uses a translucent solid rather than a real gradient to avoid pulling in
 * expo-linear-gradient for T3; the media surface reads fine behind it.)
 */
export const CardOverlay = memo(function CardOverlay({ item, leading }: CardOverlayProps) {
  const badge = typeBadgeLabel(item);
  return (
    <View style={styles.overlay} pointerEvents="none">
      <View style={styles.overlayRow}>
        {leading}
        <View style={styles.overlayText}>
          <Text style={styles.date}>{formatDate(item.creationTime)}</Text>
          <Text style={styles.size}>{formatBytes(item.sizeBytes)}</Text>
        </View>
        {badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
});

interface SwipeCardProps {
  item: DeckItem;
}

/** A photo card: full-bleed image + metadata overlay. */
export const SwipeCard = memo(function SwipeCard({ item }: SwipeCardProps) {
  return (
    <CardShell>
      <Image
        source={{ uri: item.uri }}
        style={styles.media}
        contentFit="cover"
        recyclingKey={item.id}
        transition={120}
      />
      <CardOverlay item={item} />
    </CardShell>
  );
});

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    borderRadius: 24,
    overflow: "hidden",
    backgroundColor: "#1c1c1e",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 8,
  },
  media: {
    ...StyleSheet.absoluteFillObject,
  },
  overlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 32,
    paddingBottom: 18,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  overlayRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  overlayText: {
    flex: 1,
    gap: 2,
  },
  date: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "600",
  },
  size: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  badgeText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },
});
