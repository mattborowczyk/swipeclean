// Tiny shared design tokens per PLAN.md T4 brief ("clean, dark-friendly,
// iOS-native feel; define a tiny theme (colors/spacing) in src/ui/theme.ts
// and use it everywhere").
//
// Single dark theme only, deliberately — src/deck/* (T3) already hardcodes
// a black/iOS-dark palette (#000 background, #1c1c1e cards, iOS system
// red/green/blue for trash/keep/later) for the swipe deck, which is the
// screen users spend most of their time on. T4 reuses those exact values
// here so the rest of the app matches it instead of clashing. A real
// light/dark-mode switch (app.json already sets `userInterfaceStyle:
// "automatic"`) is out of scope for Phase 1 — flagged in the T4 report.

export const colors = {
  background: "#000000",
  surface: "#1c1c1e",
  surfaceElevated: "#2c2c2e",
  border: "rgba(255,255,255,0.12)",
  hairline: "rgba(255,255,255,0.08)",

  text: "#ffffff",
  textSecondary: "rgba(255,255,255,0.62)",
  textTertiary: "rgba(255,255,255,0.38)",

  accent: "#0A84FF",
  trash: "#FF3B30",
  keep: "#34C759",
  warning: "#FF9F0A",

  fill: "rgba(255,255,255,0.08)",
  fillStrong: "rgba(255,255,255,0.16)",
  overlay: "rgba(0,0,0,0.55)",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

export const typography = {
  largeTitle: { fontSize: 34, fontWeight: "700" as const },
  title: { fontSize: 22, fontWeight: "700" as const },
  headline: { fontSize: 17, fontWeight: "600" as const },
  body: { fontSize: 15, fontWeight: "400" as const },
  bodyBold: { fontSize: 15, fontWeight: "600" as const },
  caption: { fontSize: 13, fontWeight: "400" as const },
  footnote: { fontSize: 12, fontWeight: "500" as const },
};

export const theme = { colors, spacing, radius, typography } as const;
