import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  detectICloudLikely,
  openSystemSettings,
  requestFullAccess,
  type MediaAccessLevel,
} from "@/media";
import { getICloudNoticeAck, setICloudNoticeAck, setOnboarded } from "@/db/settings";
import { useAppBoot } from "@/ui/appBoot";
import { colors, radius, spacing, typography } from "@/ui/theme";
import { strings } from "@/ui/strings";

// Onboarding flow per PLAN.md §1 "Safety" + T4 brief point 2:
//   intro (privacy pitch) -> requestFullAccess()
//     granted-full -> mark onboarded -> one-time iCloud notice (if likely) -> Home
//     limited/denied -> friendly explainer (Settings deep-link + Check Again)
//
// Step state lives entirely in this screen; the shared boot gate
// (src/ui/appBoot.tsx) only needs to be told to `refresh()` once onboarding
// is actually done — its own redirect effect in app/_layout.tsx then takes
// the user to Home.

type Step = "intro" | "requesting" | "explainer" | "icloud";

const s = strings.onboarding;

export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const boot = useAppBoot();
  // Returning users who already finished onboarding but had their access
  // downgraded to Limited/denied since (e.g. via the Settings app) land
  // straight on the explainer instead of re-seeing the privacy pitch. `boot`
  // is guaranteed fresh here — app/_layout.tsx only routes to /onboarding
  // once its boot check has resolved.
  const [step, setStep] = useState<Step>(() => (boot.onboarded ? "explainer" : "intro"));

  const proceedAfterAccess = useCallback(async () => {
    // Full access granted (just now, or already had it): mark onboarding
    // complete, then decide whether the one-time iCloud notice is due.
    await setOnboarded(true);
    const alreadyAcked = await getICloudNoticeAck();
    if (!alreadyAcked) {
      const likelihood = await detectICloudLikely();
      // Show the notice unless we're confident the library is NOT
      // iCloud-synced. "unknown" errs toward showing it — better a
      // once-ever notice than a surprised user.
      if (likelihood !== "unlikely") {
        setStep("icloud");
        return;
      }
    }
    await boot.refresh();
  }, [boot]);

  const handleAccessResult = useCallback(
    async (access: MediaAccessLevel) => {
      if (access === "granted-full") {
        await proceedAfterAccess();
      } else {
        setStep("explainer");
      }
    },
    [proceedAfterAccess],
  );

  const onGetStarted = useCallback(async () => {
    setStep("requesting");
    try {
      const access = await requestFullAccess();
      await handleAccessResult(access);
    } catch {
      setStep("explainer");
    }
  }, [handleAccessResult]);

  const onCheckAgain = useCallback(async () => {
    setStep("requesting");
    try {
      const access = await requestFullAccess();
      await handleAccessResult(access);
    } catch {
      setStep("explainer");
    }
  }, [handleAccessResult]);

  const onOpenSettings = useCallback(() => {
    openSystemSettings();
  }, []);

  const onAckICloud = useCallback(async () => {
    await setICloudNoticeAck(true);
    await boot.refresh();
  }, [boot]);

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.lg }]}>
      {step === "intro" || step === "requesting" ? (
        <IntroView requesting={step === "requesting"} onGetStarted={onGetStarted} />
      ) : step === "explainer" ? (
        <ExplainerView onOpenSettings={onOpenSettings} onCheckAgain={onCheckAgain} />
      ) : (
        <ICloudNoticeView onAck={onAckICloud} />
      )}
    </View>
  );
}

function IntroView({
  requesting,
  onGetStarted,
}: {
  requesting: boolean;
  onGetStarted: () => void;
}) {
  return (
    <View style={styles.stepContainer}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{strings.onboarding.title}</Text>
        <Text style={styles.headline}>{s.intro.headline}</Text>
        <Text style={styles.body}>{s.intro.body}</Text>

        <View style={styles.bulletList}>
          {s.intro.bullets.map((bullet) => (
            <View key={bullet} style={styles.bulletRow}>
              <Text style={styles.bulletGlyph}>✓</Text>
              <Text style={styles.bulletText}>{bullet}</Text>
            </View>
          ))}
        </View>
      </ScrollView>

      <Pressable
        onPress={onGetStarted}
        disabled={requesting}
        accessibilityRole="button"
        style={[styles.primaryButton, requesting && styles.primaryButtonDisabled]}
      >
        {requesting ? (
          <ActivityIndicator color={colors.text} />
        ) : (
          <Text style={styles.primaryButtonText}>{s.intro.continueButton}</Text>
        )}
      </Pressable>
    </View>
  );
}

function ExplainerView({
  onOpenSettings,
  onCheckAgain,
}: {
  onOpenSettings: () => void;
  onCheckAgain: () => void;
}) {
  return (
    <View style={styles.stepContainer}>
      <View style={styles.scrollContent}>
        <Text style={styles.title}>{s.explainer.title}</Text>
        <Text style={styles.body}>{s.explainer.body}</Text>
      </View>

      <View style={styles.buttonStack}>
        <Pressable onPress={onOpenSettings} accessibilityRole="button" style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>{s.explainer.openSettingsButton}</Text>
        </Pressable>
        <Pressable onPress={onCheckAgain} accessibilityRole="button" style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>{s.explainer.checkAgainButton}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function ICloudNoticeView({ onAck }: { onAck: () => void }) {
  return (
    <View style={styles.stepContainer}>
      <View style={styles.scrollContent}>
        <Text style={styles.title}>{s.icloud.title}</Text>
        <Text style={styles.body}>{s.icloud.body}</Text>
      </View>

      <Pressable onPress={onAck} accessibilityRole="button" style={styles.primaryButton}>
        <Text style={styles.primaryButtonText}>{s.icloud.ackButton}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.xl,
  },
  stepContainer: {
    flex: 1,
    justifyContent: "space-between",
  },
  scrollContent: {
    gap: spacing.md,
  },
  title: {
    ...typography.largeTitle,
    color: colors.text,
  },
  headline: {
    ...typography.headline,
    color: colors.accent,
    marginTop: spacing.lg,
  },
  body: {
    ...typography.body,
    color: colors.textSecondary,
    lineHeight: 21,
  },
  bulletList: {
    marginTop: spacing.lg,
    gap: spacing.md,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  bulletGlyph: {
    color: colors.keep,
    fontSize: 16,
    fontWeight: "700",
  },
  bulletText: {
    ...typography.body,
    color: colors.text,
    flex: 1,
  },
  buttonStack: {
    gap: spacing.md,
  },
  primaryButton: {
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    paddingVertical: spacing.md + 2,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 52,
  },
  primaryButtonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 17,
  },
  secondaryButton: {
    borderRadius: radius.lg,
    paddingVertical: spacing.md + 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.fill,
  },
  secondaryButtonText: {
    ...typography.bodyBold,
    color: colors.text,
  },
});
