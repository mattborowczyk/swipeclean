// All user-facing English copy lives here per PLAN.md §4 conventions
// ("All copy in a single `src/ui/strings.ts`"). No inline strings in
// components.

export const strings = {
  appName: "SwipeClean",

  home: {
    title: "SwipeClean",
    settingsA11y: "Settings",
    allTimeStat: (gb: string) => `${gb} reclaimed all-time`,
    allTimeStatZero: "Nothing cleaned up yet",
    categoryLeft: (n: number) => (n === 1 ? "1 left" : `${n} left`),
    categoryDone: "All clear",
    pileBar: (n: number, gb: string) =>
      `Pile: ${n} ${n === 1 ? "item" : "items"} · ${gb} — Review & empty`,
    loading: "Loading your library…",
  },

  onboarding: {
    title: "Welcome to SwipeClean",
    intro: {
      headline: "100% private, 100% offline",
      body: "SwipeClean cleans up your photo library without ever sending anything anywhere. Everything happens on this device.",
      bullets: [
        "No account or sign-in",
        "No cloud or network access",
        "No analytics or tracking",
        "Your photos never leave this phone",
      ],
      continueButton: "Get Started",
      requesting: "Requesting access…",
    },
    explainer: {
      title: "Full access needed",
      body: "SwipeClean needs full photo library access to show your library and clean it up. With Limited access, only a handful of photos are visible — the app can't do its job.",
      openSettingsButton: "Open Settings",
      checkAgainButton: "Check Again",
    },
    icloud: {
      title: "About iCloud Photos",
      body: "Your library looks like it syncs with iCloud Photos. Deleting a photo here removes it from every device signed into this iCloud account — iPad, Mac, and iCloud.com included.",
      ackButton: "I Understand",
    },
  },

  deck: {
    // Swipe-stamp overlays (shown while dragging toward a threshold).
    trashStamp: "Trash",
    keepStamp: "Keep",
    laterStamp: "Later",
    // Buttons / controls (also the a11y-alternative action row).
    trashButton: "Trash",
    keepButton: "Keep",
    undo: "Undo",
    close: "Close",
    loading: "Loading…",
    // Empty / finished state.
    emptyTitle: "All done in this category 🎉",
    reviewedThisSession: (n: number) =>
      n === 1 ? "1 reviewed this session" : `${n} reviewed this session`,
    // Type badges shown on cards.
    badges: {
      live: "Live",
      pano: "Pano",
      slomo: "Slo-mo",
      video: "Video",
      screenshot: "Screenshot",
    },
    // Accessibility labels.
    a11yTrash: "Move to trash",
    a11yKeep: "Keep",
    a11yUndo: "Undo last swipe",
    a11yFullscreen: "View fullscreen",
    a11yClose: "Close fullscreen",
    a11yPlay: "Play video",
    // Placeholder shown when a value (e.g. file size) is unknown.
    unknown: "—",

    // T4 route chrome: order toggle, session bar, header.
    leftCount: (n: number) => (n === 1 ? "1 left" : `${n} left`),
    order: {
      biggest: "Biggest",
      oldest: "Oldest",
      newest: "Newest",
      random: "Random",
    },
    sessionFreed: (gb: string) => `${gb} freed this session`,
    unknownCategoryTitle: "Unknown category",
  },

  pile: {
    title: "Pile",
    headerCount: (n: number, gb: string) => `${n} ${n === 1 ? "item" : "items"} · ${gb}`,
    emptyTitle: "Your pile is empty",
    emptyBody: "Swipe left on photos you don't need — they'll show up here before anything is deleted.",
    emptyPileButton: "Empty Pile",
    emptyingButton: "Emptying…",
    removeSheetTitle: "Remove this from the pile?",
    removeFromPile: "Remove from Pile",
    cancel: "Cancel",
    celebration: {
      title: "Nice work! 🎉",
      freedLine: (gb: string) => `${gb} freed`,
      reminder: "Deleted photos move to Recently Deleted and still take up storage for 30 days until you empty it there.",
      openPhotosButton: "Open Photos App",
      openPhotosFallback: "Open the Photos app, then Albums → Recently Deleted, to purge them for good.",
      doneButton: "Done",
    },
    deleteFailedTitle: "Couldn't empty pile",
    deleteFailedBody: "Something went wrong deleting these photos. Your pile hasn't changed — try again.",
  },

  settings: {
    title: "Settings",
    allTimeStat: (gb: string) => `${gb} reclaimed all-time`,
    resetSectionTitle: "Reset Review Memory",
    resetSectionFootnote:
      "These only clear what SwipeClean remembers reviewing — they never delete any photos. Photos waiting in your trash pile are un-marked too.",
    resetAll: {
      title: "Reset Everything",
      subtitle: "Re-show every photo you've already reviewed",
      confirmTitle: "Reset everything?",
      confirmBody: "Every category will show its full photo count again. This never deletes any photos.",
      confirmButton: "Reset Everything",
    },
    resetCategory: {
      title: "Reset by Category",
      subtitle: "Re-review just one category",
      pickerTitle: "Choose a category",
      confirmTitle: "Reset this category?",
      confirmBody: (category: string) =>
        `${category} will show its full photo count again. This never deletes any photos.`,
      confirmButton: "Reset Category",
    },
    resetOlderThan: {
      title: "Re-show Older Photos",
      subtitle: "Only re-show photos older than a chosen date",
      pickerTitle: "Re-show photos older than…",
      confirmTitle: "Re-show older photos?",
      confirmBody: (label: string) =>
        `Photos taken before ${label} will show up again. This never deletes any photos.`,
      confirmButton: "Reset",
      presets: [
        { label: "1 month ago", months: 1 },
        { label: "6 months ago", months: 6 },
        { label: "1 year ago", months: 12 },
        { label: "2 years ago", months: 24 },
      ] as const,
    },
    about: {
      title: "About Privacy",
      body: "SwipeClean works entirely offline. Your photos, and any information about them, never leave this device. There's no account, no cloud sync, and no analytics.",
    },
    sensitivity: {
      title: "Duplicate Detection Sensitivity",
      subtitle: "Coming in a future update",
    },
  },
} as const;

export type Strings = typeof strings;
