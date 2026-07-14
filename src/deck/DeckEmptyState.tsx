// Empty/finished state for a category deck, per PLAN.md §3 T3 brief point 6.
// Shown when there's nothing left to review in the current category.

import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { strings } from "@/ui/strings";

interface DeckEmptyStateProps {
  /** Number of cards reviewed in this session (from the session store). */
  reviewedThisSession: number;
}

export const DeckEmptyState = memo(function DeckEmptyState({
  reviewedThisSession,
}: DeckEmptyStateProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{strings.deck.emptyTitle}</Text>
      {reviewedThisSession > 0 ? (
        <Text style={styles.subtitle}>
          {strings.deck.reviewedThisSession(reviewedThisSession)}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 10,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
  },
  subtitle: {
    fontSize: 15,
    opacity: 0.6,
    textAlign: "center",
  },
});
