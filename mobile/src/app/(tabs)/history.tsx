import { Feather } from '@expo/vector-icons';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Banner } from '@/components/ui/Banner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { api } from '@/lib/api';
import { HISTORY_PAGE_SIZE } from '@/lib/config';
import { checklistSummary, floorLabel, pluralize } from '@/lib/format';
import { deletePhoto } from '@/lib/photos';
import { runSync } from '@/lib/sync';
import { formatClockTime, formatRelativeDateLabel, localDateKey } from '@/lib/time';
import type { MyScansResponseDTO, ScanDTO } from '@/lib/types';
import { useAuthStore } from '@/store/authStore';
import { useNetworkStore } from '@/store/networkStore';
import { useQueueStore, type QueuedScan } from '@/store/queueStore';
import { colors } from '@/theme/tokens';

type Row =
  | { key: string; kind: 'local'; item: QueuedScan }
  | { key: string; kind: 'server'; scan: ScanDTO };

interface Section {
  title: string;
  data: Row[];
}

export default function HistoryScreen() {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.session?.accessToken ?? null);
  const isOnline = useNetworkStore((state) => state.isOnline);
  const queueItems = useQueueStore((state) => state.items);
  const isSyncing = useQueueStore((state) => state.isSyncing);
  const [refreshing, setRefreshing] = useState(false);

  const query = useInfiniteQuery<MyScansResponseDTO>({
    queryKey: ['myScans', user?.id],
    queryFn: ({ pageParam }) => api.myScans(token as string, pageParam as number, HISTORY_PAGE_SIZE),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => (lastPage.pagination.has_more ? lastPage.pagination.page + 1 : undefined),
    enabled: Boolean(token && user?.id),
  });

  const userId = user?.id ?? null;
  const localItems = useMemo(
    () =>
      queueItems
        .filter((item) => item.ownerId === userId)
        .sort((a, b) => Date.parse(b.scannedAt) - Date.parse(a.scannedAt)),
    [queueItems, userId],
  );

  const sections = useMemo<Section[]>(() => {
    const result: Section[] = [];
    const pending = localItems.filter((item) => item.state === 'pending');
    const failed = localItems.filter((item) => item.state === 'failed');

    if (pending.length > 0) {
      result.push({
        title: 'Waiting to sync',
        data: pending.map((item) => ({ key: `local-${item.scanId}`, kind: 'local' as const, item })),
      });
    }
    if (failed.length > 0) {
      result.push({
        title: 'Needs attention',
        data: failed.map((item) => ({ key: `local-${item.scanId}`, kind: 'local' as const, item })),
      });
    }

    const serverScans = query.data?.pages.flatMap((page) => page.data) ?? [];
    if (serverScans.length > 0) {
      const todayKey = localDateKey(new Date().toISOString());
      const grouped = new Map<string, ScanDTO[]>();
      for (const scan of serverScans) {
        const key = localDateKey(scan.scanned_at);
        const list = grouped.get(key) ?? [];
        list.push(scan);
        grouped.set(key, list);
      }
      for (const [dateKey, scans] of grouped) {
        result.push({
          title: formatRelativeDateLabel(dateKey, todayKey),
          data: scans.map((scan) => ({ key: `server-${scan.id}`, kind: 'server' as const, scan })),
        });
      }
    }
    return result;
  }, [localItems, query.data]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([query.refetch(), runSync()]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleLoadMore = () => {
    if (query.hasNextPage && !query.isFetchingNextPage) {
      void query.fetchNextPage();
    }
  };

  const pendingCount = localItems.filter((item) => item.state === 'pending').length;
  const serverScanCount = query.data?.pages[0]?.pagination.total ?? 0;
  const isFirstLoad = query.isLoading && sections.length === 0;

  const renderRow = (row: Row) => (row.kind === 'local' ? <LocalScanCard item={row.item} /> : <ServerScanCard scan={row.scan} />);

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top']}>
      <View className="px-5 pt-3">
        <Text className="font-hk-extrabold text-display text-ink">History</Text>
        <Text className="mt-1 font-hk text-body text-ink-muted">
          {serverScanCount > 0 ? `${pluralize(serverScanCount, 'confirmed cleaning')} on record.` : 'Cleanings confirmed by QR scan.'}
        </Text>
        <View className="mt-4 gap-2.5">
          {!isOnline ? (
            <Banner
              tone="pending"
              icon="wifi-off"
              message="You're offline. Scans made now are saved here until you reconnect."
            />
          ) : pendingCount > 0 ? (
            <Banner
              tone="pending"
              icon="cloud"
              message={isSyncing ? 'Syncing scans…' : `${pluralize(pendingCount, 'scan')} waiting to sync.`}
              actionLabel={isSyncing ? undefined : 'Sync now'}
              onAction={isSyncing ? undefined : () => void runSync()}
            />
          ) : null}
        </View>
      </View>

      {isFirstLoad ? (
        <View className="mt-5 flex-1 gap-2.5 px-5">
          <View className="h-4 w-24 rounded-md bg-surface-muted" />
          <HistoryCardSkeleton />
          <HistoryCardSkeleton />
          <HistoryCardSkeleton />
        </View>
      ) : (
        <SectionList<Row, Section>
          sections={sections}
          keyExtractor={(item) => item.key}
          renderItem={({ item }) => renderRow(item)}
          renderSectionHeader={({ section }) => (
            <Text className="pb-2 pt-5 font-hk-bold text-heading text-ink">{section.title}</Text>
          )}
          ItemSeparatorComponent={() => <View className="h-2.5" />}
          stickySectionHeadersEnabled={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 2, paddingBottom: 28, flexGrow: 1 }}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void handleRefresh()}
              tintColor={colors.accent}
              colors={[colors.accent]}
            />
          }
          ListEmptyComponent={
            query.isError ? (
              <ErrorState
                title="Couldn't load your history"
                message={query.error instanceof Error ? query.error.message : 'Check your connection and try again.'}
                onRetry={() => void handleRefresh()}
              />
            ) : (
              <EmptyState
                icon="clock"
                title="No cleanings yet"
                message="Scan a room's QR card to record your first cleaning. Confirmed cleanings appear here."
              />
            )
          }
          ListFooterComponent={
            query.isFetchingNextPage ? (
              <View className="items-center py-5">
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : query.isFetchNextPageError ? (
              <Pressable accessibilityRole="button" onPress={handleLoadMore} className="items-center py-5" hitSlop={8}>
                <Text className="font-hk-semibold text-small text-accent">Couldn't load more. Tap to retry.</Text>
              </Pressable>
            ) : query.isLoading && sections.length > 0 ? (
              <View className="items-center py-5">
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : (
              <View className="h-2" />
            )
          }
        />
      )}
    </SafeAreaView>
  );
}

function LocalScanCard({ item }: { item: QueuedScan }) {
  const failed = item.state === 'failed';
  const isSyncing = useQueueStore((state) => state.isSyncing);
  const retryItem = useQueueStore((state) => state.retryItem);
  const removeItem = useQueueStore((state) => state.removeItem);

  const handleRetry = () => {
    retryItem(item.scanId);
    void runSync();
  };

  const handleDiscard = () => {
    deletePhoto(item.photoUri);
    removeItem(item.scanId);
  };

  return (
    <View className="rounded-card bg-surface p-4">
      <View className="flex-row items-start gap-3">
        <View
          className={`h-12 w-12 items-center justify-center rounded-field ${failed ? 'bg-overdue-bg' : 'bg-pending-bg'}`}
        >
          <Feather
            name={failed ? 'alert-triangle' : 'cloud'}
            size={20}
            color={failed ? colors.overdue : colors.pending}
          />
        </View>
        <View className="flex-1">
          <Text className="font-hk-semibold text-subhead text-ink" numberOfLines={1}>
            {item.room.name}
          </Text>
          <View className="mt-1 flex-row items-center gap-2">
            <Text className="font-hk-medium text-small text-ink-muted">{floorLabel(item.room.floor)}</Text>
            <View className="h-3 w-px bg-hairline" />
            <Text className="font-hk-medium text-small text-ink-muted">{formatClockTime(item.scannedAt)}</Text>
          </View>
          <Text className="mt-1 font-hk text-small text-ink-muted">{checklistSummary(item.checklist)}</Text>
        </View>
        <View
          className={`rounded-chip px-2.5 py-1 ${failed ? 'bg-overdue-bg' : 'bg-pending-bg'}`}
        >
          <Text className={`font-hk-semibold text-label ${failed ? 'text-overdue' : 'text-pending'}`}>
            {failed ? 'Not synced' : 'Pending sync'}
          </Text>
        </View>
      </View>

      {failed ? (
        <>
          <Text className="mt-3 font-hk-medium text-small text-overdue">
            {item.errorMessage ?? 'The server could not accept this scan.'}
          </Text>
          <View className="mt-3 flex-row items-center gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={handleRetry}
              disabled={isSyncing}
              className="h-9 flex-row items-center gap-1.5 rounded-field bg-surface-muted px-3.5 active:opacity-70"
            >
              <Feather name="refresh-cw" size={13} color={colors.ink} />
              <Text className="font-hk-semibold text-small text-ink">Retry sync</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={handleDiscard}
              className="h-9 flex-row items-center gap-1.5 rounded-field px-3 active:opacity-70"
            >
              <Feather name="trash-2" size={13} color={colors.overdue} />
              <Text className="font-hk-semibold text-small text-overdue">Discard</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <Text className="mt-3 font-hk text-label text-ink-faint">
          {item.serverConfirmed
            ? 'Cleaning saved. Waiting to upload the photo.'
            : "Saved on this device. It syncs automatically when you're online."}
        </Text>
      )}
    </View>
  );
}

function ServerScanCard({ scan }: { scan: ScanDTO }) {
  return (
    <View className="flex-row items-center gap-3 rounded-card bg-surface p-3.5">
      {scan.photo_signed_url ? (
        <Image
          source={{ uri: scan.photo_signed_url }}
          style={{ width: 56, height: 56, borderRadius: 14, backgroundColor: colors.surfaceMuted }}
          contentFit="cover"
          transition={120}
        />
      ) : (
        <View className="h-14 w-14 items-center justify-center rounded-field bg-accent-soft">
          <Feather name="check" size={22} color={colors.accentInk} />
        </View>
      )}
      <View className="flex-1">
        <Text className="font-hk-semibold text-subhead text-ink" numberOfLines={1}>
          {scan.room.name}
        </Text>
        <View className="mt-1 flex-row items-center gap-2">
          <Text className="font-hk-medium text-small text-ink-muted">{floorLabel(scan.room.floor)}</Text>
          <View className="h-3 w-px bg-hairline" />
          <Feather name="clock" size={12} color={colors.inkMuted} />
          <Text className="font-hk-medium text-small text-ink-muted">{formatClockTime(scan.scanned_at)}</Text>
        </View>
        <Text className="mt-1 font-hk text-small text-ink-muted">{checklistSummary(scan.checklist)}</Text>
      </View>
    </View>
  );
}

function HistoryCardSkeleton() {
  return (
    <View className="flex-row items-center gap-3 rounded-card bg-surface p-3.5">
      <View className="h-14 w-14 rounded-field bg-surface-muted" />
      <View className="flex-1 gap-2">
        <View className="h-4 w-1/2 rounded-md bg-surface-muted" />
        <View className="h-3.5 w-2/3 rounded-md bg-surface-muted" />
        <View className="h-3 w-1/3 rounded-md bg-surface-muted" />
      </View>
    </View>
  );
}
