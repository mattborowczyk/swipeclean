# 🧹 SwipeClean

Offline-only iOS app for Tinder-style photo library cleanup. Pick a category,
swipe through your photos, and commit deletions in one batch.

**100% offline. No account, no cloud, no analytics. Nothing ever leaves your phone.**

## How it works

| Gesture | Action |
|---|---|
| Swipe left | Move to trash pile |
| Swipe right | Keep (never shown again) |
| Swipe up | Skip / decide later |
| Tap | Fullscreen zoom |

Swipes only *mark* photos — nothing is deleted until you tap **Empty pile**,
which triggers a single iOS confirmation dialog for the whole batch. The pile
persists across sessions: accumulate all week, commit when ready.

Categories are detected instantly from iOS metadata (Screenshots, Videos,
Camera, Live Photos, Panoramas, Slo-mo), each with smart default ordering
(videos biggest-first, screenshots oldest-first) and per-category progress.
Reviewed photos are remembered forever in a local SQLite DB and never shown
again — resettable from Settings.

## Stack

- [Expo](https://expo.dev) SDK 54 (pinned to the App Store Expo Go client;
  see PLAN.md) + expo-router, TypeScript strict
- `expo-media-library` (library access + batch delete), `expo-sqlite`
  (review memory, trash pile, stats), `expo-image` / `expo-video`
- `react-native-gesture-handler` + `react-native-reanimated` swipe deck
- `zustand` for ephemeral session state

## Development

```bash
npm install
npx expo start --go   # scan the QR with Expo Go on your iPhone
```

The app is iOS-only (it needs Photos full access); the web target does not run.

See [PLAN.md](PLAN.md) for the full spec, architecture, build-phase status,
and the on-device testing checklist. Phase 1 (MVP) is complete; Phase 2 adds
a near-duplicate detection engine via a native Swift perceptual-hash module.
