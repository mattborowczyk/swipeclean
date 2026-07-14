// Per-category progress indicator, per PLAN.md T4 brief point 3.
//
// The brief explicitly allows simplifying this: "react-native SVG is NOT
// installed; use a lightweight approach ... or just a thin horizontal
// progress bar if the ring is fragile — prioritize robustness, call it
// ProgressRing either way." We take that option deliberately: a true circular
// ring with no SVG requires either `transformOrigin` (RN Fabric support is
// inconsistent across versions, unverifiable without an on-device build) or
// a multi-transform pivot simulation that's easy to get subtly wrong for
// >50%/<50% progress and can't be visually checked in this environment. A
// rounded horizontal bar is trivial to get pixel-correct with plain
// percentage widths and reads fine at the small sizes this is used at (a
// category row accessory). Kept the `ProgressRing` name per the brief so any
// caller/spec references still line up.

import { StyleSheet, View } from "react-native";

import { colors, radius } from "./theme";

interface ProgressRingProps {
  /** 0..1. Values outside that range are clamped. */
  progress: number;
  width?: number;
  height?: number;
  color?: string;
  trackColor?: string;
}

export function ProgressRing({
  progress,
  width = 56,
  height = 6,
  color = colors.accent,
  trackColor = colors.fill,
}: ProgressRingProps) {
  const pct = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;

  return (
    <View
      style={[
        styles.track,
        { width, height, borderRadius: radius.pill, backgroundColor: trackColor },
      ]}
    >
      <View
        style={[
          styles.fill,
          {
            width: `${pct * 100}%`,
            height,
            borderRadius: radius.pill,
            backgroundColor: color,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    overflow: "hidden",
  },
  fill: {
    // width/height/backgroundColor set inline per-instance.
  },
});
