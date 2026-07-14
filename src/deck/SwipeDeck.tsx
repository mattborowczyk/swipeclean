// Gesture-driven swipe deck, per PLAN.md §3 T3 brief point 3.
//
// Stack: renders the current card on top of the next card (scaled ~0.95).
// A pan gesture translates + rotates the top card; approaching a threshold
// fades in LEFT=Trash / RIGHT=Keep / UP=Later stamps. Releasing past ~32% of
// the width (or with enough velocity) animates the card off-screen and calls
// decide/skip; otherwise it springs back. A tap (disambiguated from pan via a
// min-distance pan + gesture Race) opens the FullscreenViewer.
//
// Buttons (Trash/Keep) and the Undo pill are the accessibility-friendly
// alternative to gestures. Worklet callbacks hop to JS via runOnJS, reading
// the latest deck actions through a ref so the memoized gestures never go
// stale.

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { DeckItem, OrderStrategy } from "@/media";
import type { CategoryKey } from "@/types";
import { type DeckDecision, useDeck } from "./useDeck";
import { SwipeCard } from "./SwipeCard";
import { VideoCard } from "./VideoCard";
import { FullscreenViewer } from "./FullscreenViewer";
import { DeckEmptyState } from "./DeckEmptyState";
import { isVideoItem } from "@/ui/format";
import { useSessionStore } from "@/stores/session";
import { strings } from "@/ui/strings";

const VELOCITY_THRESHOLD = 800;
const OFFSCREEN_DURATION = 220;
const NEXT_CARD_SCALE = 0.95;

const COLORS = {
  trash: "#FF3B30",
  keep: "#34C759",
  later: "#0A84FF",
};

function CardContent({ item }: { item: DeckItem }) {
  return isVideoItem(item) ? <VideoCard item={item} /> : <SwipeCard item={item} />;
}

interface SwipeDeckProps {
  category: CategoryKey;
  order: OrderStrategy;
}

export function SwipeDeck({ category, order }: SwipeDeckProps) {
  const deck = useDeck(category, order);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const threshold = width * 0.32;

  const swipedThisSession = useSessionStore((s) => s.swipedThisSession);
  const [fullscreenItem, setFullscreenItem] = useState<DeckItem | null>(null);

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);

  // Latest deck actions + current item, read by the stable runOnJS handlers so
  // memoized gestures don't capture stale closures.
  const actionsRef = useRef({
    decide: deck.decide,
    skip: deck.skip,
    current: deck.current,
  });
  actionsRef.current = { decide: deck.decide, skip: deck.skip, current: deck.current };

  const runDecide = useCallback((decision: DeckDecision) => {
    actionsRef.current.decide(decision);
  }, []);
  const runSkip = useCallback(() => {
    actionsRef.current.skip();
  }, []);
  const openFullscreen = useCallback(() => {
    const item = actionsRef.current.current;
    if (item) setFullscreenItem(item);
  }, []);

  // Recenter the top card whenever the front item changes (after a decision the
  // card is left off-screen; the queue pop swaps in the new item, then this
  // snaps the shared values back to center for it).
  const currentId = deck.current?.id;
  useLayoutEffect(() => {
    translateX.value = 0;
    translateY.value = 0;
  }, [currentId, translateX, translateY]);

  // Programmatic flick used by the Trash/Keep buttons (a11y alternative).
  const flick = useCallback(
    (decision: DeckDecision) => {
      if (!deck.current) return;
      const toX = decision === "keep" ? width * 1.5 : -width * 1.5;
      translateX.value = withTiming(toX, { duration: OFFSCREEN_DURATION }, (finished) => {
        "worklet";
        if (finished) runOnJS(runDecide)(decision);
      });
    },
    [deck.current, width, translateX, runDecide],
  );

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(12)
        .onUpdate((e) => {
          translateX.value = e.translationX;
          translateY.value = e.translationY;
        })
        .onEnd((e) => {
          const dx = e.translationX;
          const dy = e.translationY;
          const vx = e.velocityX;
          const vy = e.velocityY;

          // Up = skip (only when the vertical intent clearly dominates).
          if (
            (dy < -threshold || vy < -VELOCITY_THRESHOLD) &&
            Math.abs(dy) > Math.abs(dx)
          ) {
            translateY.value = withTiming(
              -height * 1.3,
              { duration: OFFSCREEN_DURATION },
              (finished) => {
                if (finished) runOnJS(runSkip)();
              },
            );
            return;
          }
          // Right = keep.
          if (dx > threshold || vx > VELOCITY_THRESHOLD) {
            translateX.value = withTiming(
              width * 1.5,
              { duration: OFFSCREEN_DURATION },
              (finished) => {
                if (finished) runOnJS(runDecide)("keep");
              },
            );
            return;
          }
          // Left = trash.
          if (dx < -threshold || vx < -VELOCITY_THRESHOLD) {
            translateX.value = withTiming(
              -width * 1.5,
              { duration: OFFSCREEN_DURATION },
              (finished) => {
                if (finished) runOnJS(runDecide)("trash");
              },
            );
            return;
          }
          // Not past any threshold — spring back to center.
          translateX.value = withSpring(0);
          translateY.value = withSpring(0);
        }),
    [threshold, width, height, translateX, translateY, runDecide, runSkip],
  );

  const tapGesture = useMemo(
    () =>
      Gesture.Tap()
        .maxDuration(250)
        .onEnd(() => {
          runOnJS(openFullscreen)();
        }),
    [openFullscreen],
  );

  const composedGesture = useMemo(
    () => Gesture.Race(panGesture, tapGesture),
    [panGesture, tapGesture],
  );

  const frontStyle = useAnimatedStyle(() => {
    const rotate = interpolate(
      translateX.value,
      [-width, 0, width],
      [-12, 0, 12],
      Extrapolation.CLAMP,
    );
    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { rotateZ: `${rotate}deg` },
      ],
    };
  });

  const trashStampStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-threshold, 0], [1, 0], Extrapolation.CLAMP),
  }));
  const keepStampStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, threshold], [0, 1], Extrapolation.CLAMP),
  }));
  const laterStampStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.value, [-threshold, 0], [1, 0], Extrapolation.CLAMP),
  }));

  const hasCard = deck.current !== undefined;

  return (
    <View style={styles.root}>
      {/* Header: Undo pill + remaining count. */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={deck.undo}
          disabled={!deck.canUndo}
          accessibilityRole="button"
          accessibilityLabel={strings.deck.a11yUndo}
          accessibilityState={{ disabled: !deck.canUndo }}
          style={[styles.undoPill, !deck.canUndo && styles.undoPillDisabled]}
        >
          <Text style={[styles.undoText, !deck.canUndo && styles.undoTextDisabled]}>
            ↺ {strings.deck.undo}
          </Text>
        </Pressable>
        {deck.remainingCount !== undefined ? (
          <Text style={styles.remaining}>{deck.remainingCount}</Text>
        ) : null}
      </View>

      {/* Card stack area. */}
      <View style={styles.stage}>
        {deck.isLoading ? (
          <ActivityIndicator size="large" />
        ) : deck.isEmpty ? (
          <DeckEmptyState reviewedThisSession={swipedThisSession} />
        ) : !hasCard ? (
          <ActivityIndicator size="large" />
        ) : (
          <>
            {/* Back (next) card. */}
            {deck.next ? (
              <View
                style={[styles.cardLayer, { transform: [{ scale: NEXT_CARD_SCALE }] }]}
                pointerEvents="none"
              >
                <CardContent item={deck.next} />
              </View>
            ) : null}

            {/* Front (current) card with gestures + stamps. */}
            <GestureDetector gesture={composedGesture}>
              <Animated.View style={[styles.cardLayer, frontStyle]}>
                <CardContent item={deck.current!} />

                <Animated.View
                  style={[styles.stamp, styles.stampLeft, trashStampStyle]}
                  pointerEvents="none"
                >
                  <Text style={[styles.stampText, { color: COLORS.trash, borderColor: COLORS.trash }]}>
                    {strings.deck.trashStamp}
                  </Text>
                </Animated.View>

                <Animated.View
                  style={[styles.stamp, styles.stampRight, keepStampStyle]}
                  pointerEvents="none"
                >
                  <Text style={[styles.stampText, { color: COLORS.keep, borderColor: COLORS.keep }]}>
                    {strings.deck.keepStamp}
                  </Text>
                </Animated.View>

                <Animated.View
                  style={[styles.stamp, styles.stampUp, laterStampStyle]}
                  pointerEvents="none"
                >
                  <Text style={[styles.stampText, { color: COLORS.later, borderColor: COLORS.later }]}>
                    {strings.deck.laterStamp}
                  </Text>
                </Animated.View>
              </Animated.View>
            </GestureDetector>
          </>
        )}
      </View>

      {/* Action buttons (accessibility alternative to gestures). */}
      <View style={[styles.actions, { paddingBottom: insets.bottom + 16 }]}>
        <Pressable
          onPress={() => flick("trash")}
          disabled={!hasCard}
          accessibilityRole="button"
          accessibilityLabel={strings.deck.a11yTrash}
          style={[styles.actionButton, { borderColor: COLORS.trash }, !hasCard && styles.actionDisabled]}
        >
          <Text style={[styles.actionText, { color: COLORS.trash }]}>{strings.deck.trashButton}</Text>
        </Pressable>
        <Pressable
          onPress={() => flick("keep")}
          disabled={!hasCard}
          accessibilityRole="button"
          accessibilityLabel={strings.deck.a11yKeep}
          style={[styles.actionButton, { borderColor: COLORS.keep }, !hasCard && styles.actionDisabled]}
        >
          <Text style={[styles.actionText, { color: COLORS.keep }]}>{strings.deck.keepButton}</Text>
        </Pressable>
      </View>

      <FullscreenViewer item={fullscreenItem} onClose={() => setFullscreenItem(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#000",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  undoPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  undoPillDisabled: {
    opacity: 0.4,
  },
  undoText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  undoTextDisabled: {
    color: "rgba(255,255,255,0.6)",
  },
  remaining: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 15,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  stage: {
    flex: 1,
    margin: 16,
    alignItems: "stretch",
    justifyContent: "center",
  },
  cardLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  stamp: {
    position: "absolute",
  },
  stampLeft: {
    top: 40,
    right: 28,
    transform: [{ rotateZ: "18deg" }],
  },
  stampRight: {
    top: 40,
    left: 28,
    transform: [{ rotateZ: "-18deg" }],
  },
  stampUp: {
    left: 0,
    right: 0,
    bottom: 120,
    alignItems: "center",
  },
  stampText: {
    fontSize: 34,
    fontWeight: "900",
    letterSpacing: 2,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderWidth: 4,
    borderRadius: 12,
    textTransform: "uppercase",
  },
  actions: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 16,
    paddingHorizontal: 24,
  },
  actionButton: {
    flex: 1,
    maxWidth: 200,
    alignItems: "center",
    paddingVertical: 14,
    borderRadius: 999,
    borderWidth: 2,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  actionDisabled: {
    opacity: 0.35,
  },
  actionText: {
    fontSize: 16,
    fontWeight: "700",
  },
});
