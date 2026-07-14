import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { deleteAssets, getDeckItemsByIds, type DeckItem } from "@/media";
import { type PileRow, listPile, markCommitted, removeFromPile } from "@/db/pile";
import { addBytesFreed as addBytesFreedAllTime } from "@/db/stats";
import { colors, radius, spacing, typography } from "@/ui/theme";
import { strings } from "@/ui/strings";
import { formatBytes } from "@/ui/format";

// Pile screen per PLAN.md §2 (app/pile.tsx) + T4 brief point 5. Presented as
// a modal (see app/_layout.tsx's Stack.Screen options for "pile").
//
// Commit flow: `deleteAssets` triggers the single native iOS delete dialog
// (per PLAN.md §1 "Mark -> batch-commit model"). On confirm: mark the pile
// rows committed, add the freed bytes to the all-time stat (NOT the session
// store — session `bytesFreedThisSession` is already incremented per-swipe
// by useDeck, see src/deck/useDeck.ts; double-adding here would double
// count), then show the celebration overlay. On cancel: nothing changes,
// no error surfaced — `deleteAssetsAsync` resolving `false` is a normal
// outcome, not a failure.

const CONFETTI_COLORS = [colors.accent, colors.keep, colors.warning, "#BF5AF2", "#FF375F"];
const CONFETTI_COUNT = 10;

export default function PileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [rows, setRows] = useState<PileRow[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [itemsById, setItemsById] = useState<Map<string, DeckItem>>(new Map());
  const [loading, setLoading] = useState(true);
  const [emptying, setEmptying] = useState(false);
  const [celebrationBytes, setCelebrationBytes] = useState<number | null>(null);

  const load = useCallback(async () => {
    const listing = await listPile();
    setRows(listing.rows);
    setTotalBytes(listing.totalBytes);
    const deckItems = await getDeckItemsByIds(listing.rows.map((r) => r.asset_id));
    setItemsById(new Map(deckItems.map((item) => [item.id, item])));
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onPressItem = useCallback(
    (row: PileRow) => {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: strings.pile.removeSheetTitle,
          options: [strings.pile.removeFromPile, strings.pile.cancel],
          cancelButtonIndex: 1,
        },
        async (buttonIndex) => {
          if (buttonIndex === 0) {
            await removeFromPile(row.asset_id);
            load();
          }
        },
      );
    },
    [load],
  );

  const onEmptyPile = useCallback(async () => {
    if (rows.length === 0 || emptying) return;
    setEmptying(true);
    const ids = rows.map((r) => r.asset_id);
    const freedBytes = totalBytes;
    try {
      const confirmed = await deleteAssets(ids);
      if (confirmed) {
        await markCommitted(ids, Date.now());
        await addBytesFreedAllTime(freedBytes);
        setCelebrationBytes(freedBytes);
        await load();
      }
      // else: user cancelled the OS dialog — pile unchanged, nothing to report.
    } catch {
      Alert.alert(strings.pile.deleteFailedTitle, strings.pile.deleteFailedBody);
    } finally {
      setEmptying(false);
    }
  }, [rows, totalBytes, emptying, load]);

  const onCloseHeader = useCallback(() => router.back(), [router]);

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <Pressable onPress={onCloseHeader} hitSlop={12}>
              <Text style={styles.headerCloseText}>{strings.deck.close}</Text>
            </Pressable>
          ),
        }}
      />

      {loading ? (
        <ActivityIndicator style={styles.loadingIndicator} size="large" color={colors.text} />
      ) : rows.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>{strings.pile.emptyTitle}</Text>
          <Text style={styles.emptyBody}>{strings.pile.emptyBody}</Text>
        </View>
      ) : (
        <>
          <Text style={styles.headerCount}>{strings.pile.headerCount(rows.length, formatBytes(totalBytes))}</Text>
          <FlatList
            data={rows}
            keyExtractor={(row) => row.asset_id}
            numColumns={3}
            columnWrapperStyle={styles.gridRow}
            contentContainerStyle={styles.gridContent}
            renderItem={({ item: row }) => (
              <PileCell row={row} deckItem={itemsById.get(row.asset_id)} onPress={() => onPressItem(row)} />
            )}
          />
          <Pressable
            onPress={onEmptyPile}
            disabled={emptying}
            style={[
              styles.emptyButton,
              { marginBottom: insets.bottom + spacing.md },
              emptying && styles.emptyButtonDisabled,
            ]}
          >
            <Text style={styles.emptyButtonText}>
              {emptying ? strings.pile.emptyingButton : strings.pile.emptyPileButton}
            </Text>
          </Pressable>
        </>
      )}

      {celebrationBytes !== null ? (
        <CelebrationOverlay bytes={celebrationBytes} onDone={() => setCelebrationBytes(null)} />
      ) : null}
    </View>
  );
}

function PileCell({
  row,
  deckItem,
  onPress,
}: {
  row: PileRow;
  deckItem: DeckItem | undefined;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.cell}>
      {deckItem ? (
        <Image source={{ uri: deckItem.uri }} style={styles.cellImage} contentFit="cover" recyclingKey={row.asset_id} />
      ) : (
        <View style={[styles.cellImage, styles.cellPlaceholder]} />
      )}
      <View style={styles.cellSizeBadge}>
        <Text style={styles.cellSizeText}>{formatBytes(row.size_bytes)}</Text>
      </View>
    </Pressable>
  );
}

function CelebrationOverlay({ bytes, onDone }: { bytes: number; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const scale = useSharedValue(0.6);
  const opacity = useSharedValue(0);

  useEffect(() => {
    scale.value = withSpring(1, { damping: 9, stiffness: 140 });
    opacity.value = withTiming(1, { duration: 220 });
  }, [opacity, scale]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  const dots = useMemo(() => Array.from({ length: CONFETTI_COUNT }, (_, i) => i), []);

  const onOpenPhotos = useCallback(async () => {
    try {
      await Linking.openURL("photos-redirect://");
    } catch {
      // No-op: the reminder text below already explains the manual path.
    }
  }, []);

  return (
    <Modal transparent animationType="fade" statusBarTranslucent>
      <View
        style={[
          styles.celebrationBackdrop,
          { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl },
        ]}
      >
        <View style={styles.confettiField} pointerEvents="none">
          {dots.map((i) => (
            <ConfettiDot key={i} index={i} />
          ))}
        </View>

        <Animated.View style={[styles.celebrationCard, cardStyle]}>
          <Text style={styles.celebrationTitle}>{strings.pile.celebration.title}</Text>
          <Text style={styles.celebrationFreed}>{strings.pile.celebration.freedLine(formatBytes(bytes))}</Text>
          <Text style={styles.celebrationReminder}>{strings.pile.celebration.reminder}</Text>

          <Pressable onPress={onOpenPhotos} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>{strings.pile.celebration.openPhotosButton}</Text>
          </Pressable>
          <Pressable onPress={onDone} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>{strings.pile.celebration.doneButton}</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

function ConfettiDot({ index }: { index: number }) {
  const angle = (index / CONFETTI_COUNT) * Math.PI * 2;
  const distance = 110 + (index % 3) * 24;
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    tx.value = withTiming(Math.cos(angle) * distance, { duration: 700 });
    ty.value = withTiming(Math.sin(angle) * distance, { duration: 700 });
    opacity.value = withDelay(300, withTiming(0, { duration: 400 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: tx.value }, { translateY: ty.value }],
  }));

  return <Animated.View style={[styles.confettiDot, { backgroundColor: CONFETTI_COLORS[index % CONFETTI_COLORS.length] }, style]} />;
}

const CELL_GAP = spacing.sm;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerCloseText: {
    ...typography.body,
    color: colors.accent,
  },
  loadingIndicator: {
    flex: 1,
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xxl,
    gap: spacing.sm,
  },
  emptyTitle: {
    ...typography.headline,
    color: colors.text,
    textAlign: "center",
  },
  emptyBody: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
  },
  headerCount: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: "center",
    paddingVertical: spacing.sm,
  },
  gridContent: {
    paddingHorizontal: spacing.md,
    gap: CELL_GAP,
  },
  gridRow: {
    gap: CELL_GAP,
  },
  cell: {
    flex: 1 / 3,
    aspectRatio: 1,
    borderRadius: radius.sm,
    overflow: "hidden",
    backgroundColor: colors.surface,
  },
  cellImage: {
    ...StyleSheet.absoluteFillObject,
  },
  cellPlaceholder: {
    backgroundColor: colors.surfaceElevated,
  },
  cellSizeBadge: {
    position: "absolute",
    left: 4,
    bottom: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: colors.overlay,
  },
  cellSizeText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: "700",
  },
  emptyButton: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.trash,
    borderRadius: radius.lg,
    paddingVertical: spacing.md + 2,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyButtonDisabled: {
    opacity: 0.6,
  },
  emptyButtonText: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 17,
  },
  celebrationBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
  },
  confettiField: {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: 0,
    height: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  confettiDot: {
    position: "absolute",
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  celebrationCard: {
    width: "100%",
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.sm,
    alignItems: "center",
  },
  celebrationTitle: {
    ...typography.title,
    color: colors.text,
  },
  celebrationFreed: {
    ...typography.largeTitle,
    color: colors.keep,
    marginVertical: spacing.xs,
  },
  celebrationReminder: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  primaryButton: {
    width: "100%",
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    ...typography.bodyBold,
    color: colors.text,
  },
  secondaryButton: {
    width: "100%",
    backgroundColor: colors.fill,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xs,
  },
  secondaryButtonText: {
    ...typography.bodyBold,
    color: colors.text,
  },
});
