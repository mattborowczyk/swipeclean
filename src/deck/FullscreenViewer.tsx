// Fullscreen viewer modal, per PLAN.md §3 T3 brief point 5.
//   - Photos: pinch-zoom + double-tap-to-zoom (reanimated pinch/pan/tap),
//     pan to move while zoomed.
//   - Videos: expo-video VideoView, muted by default, native controls, NO
//     autoplay (the user taps play).
//   - Close via swipe-down (when not zoomed) or the X button.

import { memo, useEffect } from "react";
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { VideoView, useVideoPlayer } from "expo-video";
import {
  Gesture,
  GestureDetector,
} from "react-native-gesture-handler";
import Animated, {
  clamp,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { DeckItem } from "@/media";
import { isVideoItem } from "@/ui/format";
import { strings } from "@/ui/strings";

const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;
const CLOSE_DRAG_THRESHOLD = 120;

interface FullscreenViewerProps {
  item: DeckItem | null;
  onClose: () => void;
}

export const FullscreenViewer = memo(function FullscreenViewer({
  item,
  onClose,
}: FullscreenViewerProps) {
  return (
    <Modal
      visible={item !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        {item ? (
          isVideoItem(item) ? (
            <VideoViewer item={item} onClose={onClose} />
          ) : (
            <PhotoViewer item={item} onClose={onClose} />
          )
        ) : null}
        <CloseButton onClose={onClose} />
      </View>
    </Modal>
  );
});

function CloseButton({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      onPress={onClose}
      accessibilityRole="button"
      accessibilityLabel={strings.deck.a11yClose}
      hitSlop={12}
      style={[styles.closeButton, { top: insets.top + 12 }]}
    >
      <Text style={styles.closeGlyph}>✕</Text>
    </Pressable>
  );
}

/** Photo: pinch + double-tap zoom, pan while zoomed, swipe-down to dismiss. */
function PhotoViewer({ item, onClose }: { item: DeckItem; onClose: () => void }) {
  const { width, height } = useWindowDimensions();

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  const resetZoom = () => {
    "worklet";
    scale.value = withTiming(1);
    savedScale.value = 1;
    translateX.value = withTiming(0);
    translateY.value = withTiming(0);
    savedX.value = 0;
    savedY.value = 0;
  };

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = clamp(savedScale.value * e.scale, 1, MAX_SCALE);
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      if (scale.value <= 1) resetZoom();
    });

  // Pan does double duty: move the image while zoomed, or drag-to-dismiss when
  // at rest (scale === 1 and dragging downward).
  const pan = Gesture.Pan()
    .onUpdate((e) => {
      if (scale.value > 1) {
        translateX.value = savedX.value + e.translationX;
        translateY.value = savedY.value + e.translationY;
      } else {
        translateY.value = e.translationY;
      }
    })
    .onEnd((e) => {
      if (scale.value > 1) {
        savedX.value = translateX.value;
        savedY.value = translateY.value;
        return;
      }
      if (e.translationY > CLOSE_DRAG_THRESHOLD || e.velocityY > 900) {
        translateY.value = withTiming(height, undefined, () => {
          runOnJS(onClose)();
        });
      } else {
        translateY.value = withTiming(0);
      }
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (scale.value > 1) {
        resetZoom();
      } else {
        scale.value = withTiming(DOUBLE_TAP_SCALE);
        savedScale.value = DOUBLE_TAP_SCALE;
      }
    });

  const composed = Gesture.Simultaneous(
    Gesture.Exclusive(doubleTap, pan),
    pinch,
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  return (
    <GestureDetector gesture={composed}>
      <Animated.View style={[styles.fill, animatedStyle]}>
        <Image
          source={{ uri: item.uri }}
          style={{ width, height }}
          contentFit="contain"
          recyclingKey={item.id}
        />
      </Animated.View>
    </GestureDetector>
  );
}

/** Video: expo-video, muted, native controls, no autoplay. */
function VideoViewer({ item }: { item: DeckItem; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const player = useVideoPlayer(item.uri, (p) => {
    p.muted = true;
    p.loop = false;
    // Intentionally NOT calling p.play() — no autoplay per spec.
  });

  // Pause playback when the viewer unmounts (defensive; the hook also releases).
  useEffect(() => {
    return () => {
      try {
        player.pause();
      } catch {
        // player may already be released on unmount — ignore.
      }
    };
  }, [player]);

  return (
    <VideoView
      player={player}
      style={{ width, height }}
      contentFit="contain"
      nativeControls
      allowsPictureInPicture={false}
    />
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "#000",
    alignItems: "center",
    justifyContent: "center",
  },
  fill: {
    alignItems: "center",
    justifyContent: "center",
  },
  closeButton: {
    position: "absolute",
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeGlyph: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "700",
    lineHeight: 22,
  },
});
