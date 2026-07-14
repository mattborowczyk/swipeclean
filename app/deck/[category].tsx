import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";

import { SwipeDeck } from "@/deck";
import { CATEGORY_ORDER, getCategoryCounts, getCategoryDef } from "@/media";
import type { OrderStrategy } from "@/ordering";
import { defaultOrderForCategory } from "@/ordering";
import { reviewedIdsForCategory } from "@/db/reviews";
import { clearCategoryOrderOverride, getCategoryOrderOverride, setCategoryOrderOverride } from "@/db/settings";
import type { CategoryKey } from "@/types";
import { useSessionStore } from "@/stores/session";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { colors, spacing, typography } from "@/ui/theme";
import { strings } from "@/ui/strings";
import { formatBytes } from "@/ui/format";

// Deck route per PLAN.md §2 (app/deck/[category].tsx) + T4 brief point 4.
// The deck itself (gestures, undo, cards) is done in src/deck/SwipeDeck.tsx
// (T3) — this route adds the surrounding chrome: category name + "N left",
// the order toggle (persisted per-category via db settings), and the live
// "freed this session" bar.
//
// Month filter: PLAN.md calls this "optional... skip if it balloons, it's
// spec-optional" — skipped for T4 to keep this route's scope contained; the
// order toggle + review-memory exclusion already give a workable browsing
// experience. Flagged in the T4 report as a Phase-1.x follow-up.

const ORDER_SEGMENTS: ReadonlyArray<{ value: OrderStrategy; label: string }> = [
  { value: "biggest", label: strings.deck.order.biggest },
  { value: "oldest", label: strings.deck.order.oldest },
  { value: "newest", label: strings.deck.order.newest },
  { value: "random", label: strings.deck.order.random },
];

function isCategoryKey(value: string | undefined): value is CategoryKey {
  return value !== undefined && (CATEGORY_ORDER as string[]).includes(value);
}

export default function DeckScreen() {
  const { category } = useLocalSearchParams<{ category: string }>();

  if (!isCategoryKey(category)) {
    return (
      <View style={styles.container}>
        <Text style={styles.unknownTitle}>{strings.deck.unknownCategoryTitle}</Text>
      </View>
    );
  }

  return <CategoryDeckScreen category={category} />;
}

function CategoryDeckScreen({ category }: { category: CategoryKey }) {
  const def = getCategoryDef(category);
  const bytesFreedThisSession = useSessionStore((s) => s.bytesFreedThisSession);
  const swipedThisSession = useSessionStore((s) => s.swipedThisSession);

  const [order, setOrder] = useState<OrderStrategy>(defaultOrderForCategory(category));
  const [categoryTotal, setCategoryTotal] = useState<number | null>(null);
  const [reviewedCount, setReviewedCount] = useState(0);

  // Load the persisted per-category order override, if any.
  useEffect(() => {
    let cancelled = false;
    setOrder(defaultOrderForCategory(category));
    (async () => {
      const override = await getCategoryOrderOverride(category);
      if (!cancelled && override) setOrder(override);
    })();
    return () => {
      cancelled = true;
    };
  }, [category]);

  const onChangeOrder = useCallback(
    (next: OrderStrategy) => {
      setOrder(next);
      if (next === defaultOrderForCategory(category)) {
        clearCategoryOrderOverride(category);
      } else {
        setCategoryOrderOverride(category, next);
      }
    },
    [category],
  );

  // Category total: one whole-library walk, only on category change (not
  // re-run per swipe — see reviewedCount below for the part that does
  // update live).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const counts = await getCategoryCounts();
      if (!cancelled) setCategoryTotal(counts[category].total);
    })();
    return () => {
      cancelled = true;
    };
  }, [category]);

  // Reviewed-count: a cheap indexed query, re-run after every swipe
  // (app-wide `swipedThisSession` ticks on every keep/trash decide) so the
  // header's "N left" stays live without needing SwipeDeck/useDeck to expose
  // a per-swipe callback.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ids = await reviewedIdsForCategory(category);
      if (!cancelled) setReviewedCount(ids.size);
    })();
    return () => {
      cancelled = true;
    };
  }, [category, swipedThisSession]);

  const leftCount = categoryTotal !== null ? Math.max(0, categoryTotal - reviewedCount) : null;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: def.label }} />

      <View style={styles.chrome}>
        <Text style={styles.leftCount}>{leftCount !== null ? strings.deck.leftCount(leftCount) : "…"}</Text>

        <SegmentedControl segments={ORDER_SEGMENTS} value={order} onChange={onChangeOrder} />

        {bytesFreedThisSession > 0 ? (
          <Text style={styles.sessionFreed}>{strings.deck.sessionFreed(formatBytes(bytesFreedThisSession))}</Text>
        ) : null}
      </View>

      <View style={styles.deckArea}>
        <SwipeDeck category={category} order={order} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  unknownTitle: {
    ...typography.headline,
    color: colors.text,
  },
  chrome: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  leftCount: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  sessionFreed: {
    ...typography.footnote,
    color: colors.keep,
    textAlign: "center",
  },
  deckArea: {
    flex: 1,
  },
});
