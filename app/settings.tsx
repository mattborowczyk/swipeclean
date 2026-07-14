import { useCallback, useState } from "react";
import { ActionSheetIOS, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";

import { CATEGORY_DEFS } from "@/media";
import { resetAll, resetCategory, resetOlderThan } from "@/db/reviews";
import { getBytesFreedAllTime } from "@/db/stats";
import type { CategoryKey } from "@/types";
import { colors, radius, spacing, typography } from "@/ui/theme";
import { strings } from "@/ui/strings";
import { formatBytes } from "@/ui/format";

// Settings screen per PLAN.md §2 (app/settings.tsx) + T4 brief point 6.
// Three reset options, each confirmed and each explicit that it only clears
// review memory ("N left" counts) and never deletes any photos. Sensitivity
// (Phase 2, duplicate detection) is a disabled placeholder row per brief.

function epochMsMonthsAgo(months: number): number {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return d.getTime();
}

export default function SettingsScreen() {
  const [allTimeBytes, setAllTimeBytes] = useState(0);

  useFocusEffect(
    useCallback(() => {
      getBytesFreedAllTime().then(setAllTimeBytes);
    }, []),
  );

  const onResetAll = useCallback(() => {
    Alert.alert(strings.settings.resetAll.confirmTitle, strings.settings.resetAll.confirmBody, [
      { text: strings.pile.cancel, style: "cancel" },
      { text: strings.settings.resetAll.confirmButton, style: "destructive", onPress: () => resetAll() },
    ]);
  }, []);

  const onResetCategory = useCallback(() => {
    const labels = CATEGORY_DEFS.map((def) => def.label);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: strings.settings.resetCategory.pickerTitle,
        options: [...labels, strings.pile.cancel],
        cancelButtonIndex: labels.length,
      },
      (index) => {
        if (index >= labels.length) return;
        const def = CATEGORY_DEFS[index];
        if (!def) return;
        confirmResetCategory(def.key, def.label);
      },
    );
  }, []);

  const confirmResetCategory = useCallback((category: CategoryKey, label: string) => {
    Alert.alert(
      strings.settings.resetCategory.confirmTitle,
      strings.settings.resetCategory.confirmBody(label),
      [
        { text: strings.pile.cancel, style: "cancel" },
        {
          text: strings.settings.resetCategory.confirmButton,
          style: "destructive",
          onPress: () => resetCategory(category),
        },
      ],
    );
  }, []);

  const onResetOlderThan = useCallback(() => {
    const presets = strings.settings.resetOlderThan.presets;
    const labels = presets.map((p) => p.label);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: strings.settings.resetOlderThan.pickerTitle,
        options: [...labels, strings.pile.cancel],
        cancelButtonIndex: labels.length,
      },
      (index) => {
        const preset = presets[index];
        if (!preset) return;
        confirmResetOlderThan(preset.months, preset.label);
      },
    );
  }, []);

  const confirmResetOlderThan = useCallback((months: number, label: string) => {
    Alert.alert(
      strings.settings.resetOlderThan.confirmTitle,
      strings.settings.resetOlderThan.confirmBody(label),
      [
        { text: strings.pile.cancel, style: "cancel" },
        {
          text: strings.settings.resetOlderThan.confirmButton,
          style: "destructive",
          onPress: () => resetOlderThan(epochMsMonthsAgo(months)),
        },
      ],
    );
  }, []);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.allTimeStat}>{strings.settings.allTimeStat(formatBytes(allTimeBytes))}</Text>

      <Section title={strings.settings.resetSectionTitle} footnote={strings.settings.resetSectionFootnote}>
        <SettingsRow
          title={strings.settings.resetAll.title}
          subtitle={strings.settings.resetAll.subtitle}
          onPress={onResetAll}
        />
        <SettingsRow
          title={strings.settings.resetCategory.title}
          subtitle={strings.settings.resetCategory.subtitle}
          onPress={onResetCategory}
        />
        <SettingsRow
          title={strings.settings.resetOlderThan.title}
          subtitle={strings.settings.resetOlderThan.subtitle}
          onPress={onResetOlderThan}
          last
        />
      </Section>

      <Section title="">
        <SettingsRow title={strings.settings.sensitivity.title} subtitle={strings.settings.sensitivity.subtitle} disabled last />
      </Section>

      <Section title={strings.settings.about.title}>
        <Text style={styles.aboutBody}>{strings.settings.about.body}</Text>
      </Section>
    </ScrollView>
  );
}

function Section({
  title,
  footnote,
  children,
}: {
  title: string;
  footnote?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      <View style={styles.sectionBody}>{children}</View>
      {footnote ? <Text style={styles.sectionFootnote}>{footnote}</Text> : null}
    </View>
  );
}

function SettingsRow({
  title,
  subtitle,
  onPress,
  disabled,
  last,
}: {
  title: string;
  subtitle: string;
  onPress?: () => void;
  disabled?: boolean;
  last?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      style={({ pressed }) => [
        styles.row,
        !last && styles.rowDivider,
        pressed && !disabled && styles.rowPressed,
        disabled && styles.rowDisabled,
      ]}
    >
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSubtitle}>{subtitle}</Text>
      </View>
      {!disabled ? <Text style={styles.chevron}>›</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.xl,
  },
  allTimeStat: {
    ...typography.title,
    color: colors.text,
    textAlign: "center",
  },
  section: {
    gap: spacing.xs,
  },
  sectionTitle: {
    ...typography.footnote,
    color: colors.textSecondary,
    textTransform: "uppercase",
    marginBottom: spacing.xs,
    marginLeft: spacing.xs,
  },
  sectionBody: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: "hidden",
  },
  sectionFootnote: {
    ...typography.footnote,
    color: colors.textTertiary,
    marginTop: spacing.xs,
    marginLeft: spacing.xs,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  rowPressed: {
    backgroundColor: colors.surfaceElevated,
  },
  rowDisabled: {
    opacity: 0.45,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    ...typography.body,
    color: colors.text,
  },
  rowSubtitle: {
    ...typography.footnote,
    color: colors.textSecondary,
  },
  chevron: {
    fontSize: 20,
    color: colors.textTertiary,
  },
  aboutBody: {
    ...typography.body,
    color: colors.textSecondary,
    lineHeight: 21,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
});
