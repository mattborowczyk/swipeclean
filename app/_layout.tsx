import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AppBootProvider, useAppBoot } from "@/ui/appBoot";
import { colors } from "@/ui/theme";
import { strings } from "@/ui/strings";

// Root gate per PLAN.md T4 brief point 1: open the DB (migrations) + check
// permission/onboarding state before anything else renders, and keep the
// user parked on /onboarding until both are satisfied. See src/ui/appBoot.tsx
// for the shared boot state (also consumed by app/onboarding.tsx).

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppBootProvider>
          <RootNavigator />
        </AppBootProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  const boot = useAppBoot();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (boot.status !== "ready") return;
    const inOnboarding = segments[0] === "onboarding";
    const needsOnboarding = boot.access !== "granted-full" || !boot.onboarded;

    if (needsOnboarding && !inOnboarding) {
      router.replace("/onboarding");
    } else if (!needsOnboarding && inOnboarding) {
      router.replace("/");
    }
  }, [boot.status, boot.access, boot.onboarded, segments, router]);

  if (boot.status !== "ready") {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.text} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="deck/[category]" options={{ headerShown: true, headerTintColor: colors.text, headerStyle: { backgroundColor: colors.background }, title: "" }} />
      <Stack.Screen
        name="pile"
        options={{
          presentation: "modal",
          headerShown: true,
          title: strings.pile.title,
          headerTintColor: colors.text,
          headerStyle: { backgroundColor: colors.background },
        }}
      />
      <Stack.Screen
        name="settings"
        options={{
          headerShown: true,
          title: strings.settings.title,
          headerTintColor: colors.text,
          headerStyle: { backgroundColor: colors.background },
        }}
      />
    </Stack>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
});
