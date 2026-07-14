// Small generic iOS-style segmented control. Used by the deck route's
// order toggle (Biggest/Oldest/Newest/Random per PLAN.md T4 brief point 4);
// generic over a string-literal union so it isn't tied to `OrderStrategy`.

import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, radius, spacing, typography } from "./theme";

interface Segment<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  segments: ReadonlyArray<Segment<T>>;
  value: T;
  onChange: (value: T) => void;
}

export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
}: SegmentedControlProps<T>) {
  return (
    <View style={styles.container}>
      {segments.map((segment) => {
        const active = segment.value === value;
        return (
          <Pressable
            key={segment.value}
            onPress={() => onChange(segment.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[styles.segment, active && styles.segmentActive]}
            hitSlop={4}
          >
            <Text style={[styles.label, active && styles.labelActive]}>{segment.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    backgroundColor: colors.fill,
    borderRadius: radius.md,
    padding: 2,
  },
  segment: {
    flex: 1,
    paddingVertical: spacing.sm - 2,
    alignItems: "center",
    borderRadius: radius.md - 2,
  },
  segmentActive: {
    backgroundColor: colors.surfaceElevated,
  },
  label: {
    ...typography.footnote,
    color: colors.textSecondary,
  },
  labelActive: {
    color: colors.text,
    fontWeight: "700",
  },
});
