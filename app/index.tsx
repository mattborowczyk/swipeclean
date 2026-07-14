import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CATEGORY_DEFS, type CategoryCount, getCategoryCounts } from "@/media";
import { useAppBoot } from "@/ui/appBoot";
import { reviewedCountByCategory } from "@/db/reviews";
import { listPile, type PileListing } from "@/db/pile";
import { getBytesFreedAllTime } from "@/db/stats";
import type { CategoryKey } from "@/types";
import { ProgressRing } from "@/ui/ProgressRing";
import { colors, radius, spacing, typography } from "@/ui/theme";
import { strings } from "@/ui/strings";
import { formatBytes } from "@/ui/format";

// Home screen per PLAN.md §2 (app/index.tsx) + T4 brief point 3.
//
// Category icons: CategoryDef.icon carries an SF Symbol *name* (see
// src/media/categories.ts), but there's no SF-Symbol-rendering package in
// this project's dependencies (expo-symbols isn't declared in package.json,
// even though it happens to be present transitively via expo-router — using
// an undeclared package would violate the "no new dependencies" brief in
// spirit). Emoji glyphs stand in for now; swap for real SF Symbols if/when
// expo-symbols is added as a real dependency.
const CATEGORY_EMOJI: Record<CategoryKey, string> = {
  screenshots: "🖼️",
  videos: "🎬",
  camera: "📷",
  live: "✨",
  pano: "🌄",
  slomo: "🐢",
};

type CountsByCategory = Record<CategoryKey, CategoryCount>;

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const boot = useAppBoot();
  // Home mounts as the initial route before the _layout redirect to
  // /onboarding lands, so never touch MediaLibrary until access is granted —
  // iOS throws "media library permission is required" otherwise.
  const canQuery =
    boot.status === "ready" && boot.access === "granted-full" && boot.onboarded;

  const [counts, setCounts] = useState<CountsByCategory | null>(null);
  const [reviewed, setReviewed] = useState<Record<string, number>>({});
  const [pile, setPile] = useState<PileListing>({ rows: [], totalBytes: 0 });
  const [allTimeBytes, setAllTimeBytes] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    const [nextCounts, nextReviewed, nextPile, nextAllTime] = await Promise.all([
      getCategoryCounts(),
      reviewedCountByCategory(),
      listPile(),
      getBytesFreedAllTime(),
    ]);
    setCounts(nextCounts);
    setReviewed(nextReviewed);
    setPile(nextPile);
    setAllTimeBytes(nextAllTime);
  }, []);

  // Recount every time Home gains focus (returning from a deck or the pile
  // screen changes "N left" / pile size / all-time stat). Also re-fires when
  // canQuery flips true after onboarding completes while Home is focused.
  useFocusEffect(
    useCallback(() => {
      if (canQuery) loadData();
    }, [canQuery, loadData]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  }, [loadData]);

  const openSettings = useCallback(() => router.push("/settings"), [router]);
  const openPile = useCallback(() => router.push("/pile"), [router]);
  const openCategory = useCallback(
    (category: CategoryKey) => {
      router.push({ pathname: "/deck/[category]", params: { category } });
    },
    [router],
  );

  const showPileBar = pile.rows.length > 0;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + spacing.md, paddingBottom: showPileBar ? 88 : insets.bottom + spacing.lg },
        ]}
        refreshControl={<RefreshControl tintColor={colors.text} refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.headerRow}>
          <Text style={styles.title}>{strings.home.title}</Text>
          <Pressable
            onPress={openSettings}
            accessibilityRole="button"
            accessibilityLabel={strings.home.settingsA11y}
            hitSlop={12}
            style={styles.gearButton}
          >
            <Text style={styles.gearGlyph}>⚙︎</Text>
          </Pressable>
        </View>

        <Text style={styles.allTimeStat}>
          {allTimeBytes > 0 ? strings.home.allTimeStat(formatBytes(allTimeBytes)) : strings.home.allTimeStatZero}
        </Text>

        <View style={styles.categoryList}>
          {CATEGORY_DEFS.map((def) => {
            const total = counts?.[def.key].total ?? 0;
            const reviewedN = reviewed[def.key] ?? 0;
            const left = Math.max(0, total - reviewedN);
            const progress = total > 0 ? Math.min(1, reviewedN / total) : 1;
            const done = left <= 0;

            return (
              <Pressable
                key={def.key}
                onPress={() => openCategory(def.key)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.categoryRow, pressed && styles.categoryRowPressed]}
              >
                <View style={styles.iconBadge}>
                  <Text style={styles.iconGlyph}>{CATEGORY_EMOJI[def.key]}</Text>
                </View>
                <View style={styles.categoryInfo}>
                  <Text style={styles.categoryLabel}>{def.label}</Text>
                  <Text style={[styles.categoryCount, done && styles.categoryCountDone]}>
                    {counts === null ? "…" : done ? strings.home.categoryDone : strings.home.categoryLeft(left)}
                  </Text>
                  <ProgressRing progress={progress} width={72} />
                </View>
                <Text style={styles.chevron}>›</Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {showPileBar ? (
        <Pressable
          onPress={openPile}
          accessibilityRole="button"
          style={[styles.pileBar, { paddingBottom: insets.bottom + spacing.md }]}
        >
          <Text style={styles.pileBarText}>{strings.home.pileBar(pile.rows.length, formatBytes(pile.totalBytes))}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    ...typography.largeTitle,
    color: colors.text,
  },
  gearButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.fill,
    alignItems: "center",
    justifyContent: "center",
  },
  gearGlyph: {
    fontSize: 18,
    color: colors.text,
  },
  allTimeStat: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  categoryList: {
    gap: spacing.sm,
  },
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  categoryRowPressed: {
    backgroundColor: colors.surfaceElevated,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.fill,
    alignItems: "center",
    justifyContent: "center",
  },
  iconGlyph: {
    fontSize: 22,
  },
  categoryInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  categoryLabel: {
    ...typography.headline,
    color: colors.text,
  },
  categoryCount: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  categoryCountDone: {
    color: colors.keep,
  },
  chevron: {
    fontSize: 22,
    color: colors.textTertiary,
  },
  pileBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.accent,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  pileBarText: {
    ...typography.bodyBold,
    color: colors.text,
    textAlign: "center",
  },
});
