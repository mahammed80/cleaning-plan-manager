import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RoomCard, RoomCardSkeleton } from '@/components/rooms/RoomCard';
import { Avatar } from '@/components/ui/Avatar';
import { Banner } from '@/components/ui/Banner';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { useTodayRooms, type RoomView } from '@/hooks/useTodayRooms';
import { pluralize } from '@/lib/format';
import { runSync } from '@/lib/sync';
import { formatClockTime, formatDateHeading } from '@/lib/time';
import type { TodayStatus } from '@/lib/types';
import { useAuthStore } from '@/store/authStore';
import { useNetworkStore } from '@/store/networkStore';
import { useQueueStore } from '@/store/queueStore';
import { colors } from '@/theme/tokens';

type StatusFilter = 'all' | TodayStatus;

const STATUS_TABS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'due', label: 'Due' },
  { key: 'done', label: 'Done' },
  { key: 'overdue', label: 'Overdue' },
];

export default function RoomsScreen() {
  const user = useAuthStore((state) => state.user);
  const isOnline = useNetworkStore((state) => state.isOnline);
  const queueItems = useQueueStore((state) => state.items);
  const isSyncing = useQueueStore((state) => state.isSyncing);
  const {
    date,
    rooms,
    isInitialLoading,
    isError,
    errorMessage,
    isFromSnapshot,
    snapshotSavedAt,
    refetch,
  } = useTodayRooms();

  const [search, setSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [floorFilter, setFloorFilter] = useState<'all' | number>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [refreshing, setRefreshing] = useState(false);

  const pendingCount = queueItems.filter((item) => item.ownerId === user?.id && item.state === 'pending').length;

  const floors = useMemo(
    () => [...new Set(rooms.map((room) => room.room.floor))].sort((a, b) => a - b),
    [rooms],
  );

  const query = search.trim().toLowerCase();
  const matching = useMemo(() => {
    return rooms.filter((room) => {
      if (floorFilter !== 'all' && room.room.floor !== floorFilter) return false;
      if (!query) return true;
      return (
        room.room.name.toLowerCase().includes(query) ||
        `floor ${room.room.floor}`.includes(query) ||
        String(room.room.floor) === query
      );
    });
  }, [rooms, floorFilter, query]);

  const counts: Record<StatusFilter, number> = useMemo(
    () => ({
      all: matching.length,
      due: matching.filter((room) => room.status === 'due').length,
      done: matching.filter((room) => room.status === 'done').length,
      overdue: matching.filter((room) => room.status === 'overdue').length,
    }),
    [matching],
  );

  const visible = useMemo(
    () => (statusFilter === 'all' ? matching : matching.filter((room) => room.status === statusFilter)),
    [matching, statusFilter],
  );

  const doneCount = rooms.filter((room) => room.status === 'done').length;
  const progress = rooms.length > 0 ? Math.round((doneCount / rooms.length) * 100) : 0;

  const clearFilters = () => {
    setSearch('');
    setFloorFilter('all');
    setStatusFilter('all');
  };

  const emptyState =
    rooms.length === 0
      ? {
          icon: 'calendar' as const,
          title: 'No rooms scheduled today',
          message: 'Nothing is assigned to you for today. Check back later or ask your supervisor.',
          actionLabel: undefined,
        }
      : statusFilter === 'due'
        ? {
            icon: 'clock' as const,
            title: 'Nothing due right now',
            message: 'No room is waiting inside its time window right now.',
            actionLabel: 'Show all rooms',
          }
        : statusFilter === 'done'
          ? {
              icon: 'check-circle' as const,
              title: 'Nothing cleaned yet',
              message: "Scan a room's QR card to record your first cleaning for today.",
              actionLabel: 'Show all rooms',
            }
          : statusFilter === 'overdue'
            ? {
                icon: 'shield' as const,
                title: 'Nothing overdue',
                message: 'No room has passed its time window without a cleaning.',
                actionLabel: 'Show all rooms',
              }
            : {
                icon: 'search' as const,
                title: 'No rooms match',
                message: 'Try a different search or clear the filters.',
                actionLabel: 'Clear filters',
              };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([refetch(), runSync()]);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top']}>
      <View className="px-5 pt-3">
        <View className="flex-row items-start justify-between">
          <View className="flex-1 pr-3">
            <Text className="font-hk-medium text-small text-ink-muted">{formatDateHeading(date)}</Text>
            <Text className="mt-0.5 font-hk-extrabold text-display text-ink">Today's rooms</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open profile"
            hitSlop={6}
            onPress={() => router.push('/profile')}
            className="active:opacity-80"
          >
            <Avatar name={user?.name ?? 'User'} size="md" />
          </Pressable>
        </View>

        {isInitialLoading ? (
          <View className="mt-5 gap-3">
            <View className="h-4 w-32 rounded-md bg-surface-muted" />
            <View className="h-1.5 w-full rounded-full bg-surface-muted" />
            <View className="mt-2 h-12 w-full rounded-field bg-surface" />
            <View className="h-10 w-full rounded-field bg-surface-muted" />
          </View>
        ) : rooms.length > 0 ? (
          <>
            <View className="mt-4 flex-row items-center gap-3">
              <Text className="font-hk-semibold text-small text-ink">
                {doneCount} of {rooms.length} cleaned
              </Text>
              <View className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted">
                <View className="h-full rounded-full bg-accent" style={{ width: `${progress}%` }} />
              </View>
            </View>

            <View
              className={`mt-4 h-12 flex-row items-center rounded-field border-[1.5px] bg-surface px-4 ${searchFocused ? 'border-accent' : 'border-transparent'}`}
            >
              <Feather name="search" size={17} color={searchFocused ? colors.accent : colors.inkFaint} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                placeholder="Search rooms or floors"
                placeholderTextColor={colors.inkFaint}
                selectionColor={colors.accent}
                className="ml-2.5 flex-1 py-0 font-hk-medium text-body text-ink"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                accessibilityLabel="Search rooms"
              />
              {search.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  hitSlop={10}
                  onPress={() => setSearch('')}
                  className="h-6 w-6 items-center justify-center rounded-full bg-surface-muted"
                >
                  <Feather name="x" size={13} color={colors.inkMuted} />
                </Pressable>
              ) : null}
            </View>

            <View className="mt-3 flex-row rounded-field bg-surface-muted p-1">
              {STATUS_TABS.map((tab) => {
                const active = statusFilter === tab.key;
                return (
                  <Pressable
                    key={tab.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${tab.label} rooms, ${counts[tab.key]}`}
                    onPress={() => setStatusFilter(tab.key)}
                    className={`flex-1 flex-row items-center justify-center gap-1 rounded-[10px] py-2 active:opacity-80 ${active ? 'bg-surface' : ''}`}
                  >
                    <Text
                      className={`font-hk-semibold text-small ${active ? 'text-ink' : 'text-ink-muted'}`}
                    >
                      {tab.label}
                    </Text>
                    <Text
                      className={`font-hk-semibold text-label ${active ? 'text-accent-ink' : 'text-ink-faint'}`}
                    >
                      {counts[tab.key]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
      </View>

      {isInitialLoading ? (
        <View className="mt-4 flex-1 gap-2.5 px-5">
          <RoomCardSkeleton />
          <RoomCardSkeleton />
          <RoomCardSkeleton />
          <RoomCardSkeleton />
          <RoomCardSkeleton />
        </View>
      ) : isError ? (
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
          <ErrorState
            title="Couldn't load today's rooms"
            message={errorMessage ?? 'Check your connection and try again.'}
            onRetry={() => void handleRefresh()}
          />
        </ScrollView>
      ) : (
        <FlatList<RoomView>
          data={visible}
          keyExtractor={(item) => item.room.id}
          renderItem={({ item }) => <RoomCard room={item} />}
          ItemSeparatorComponent={() => <View className="h-2.5" />}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: 36, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void handleRefresh()}
              tintColor={colors.accent}
              colors={[colors.accent]}
            />
          }
          ListHeaderComponent={
            <View className="mb-3 gap-2.5">
              {!isOnline ? (
                <Banner
                  tone="pending"
                  icon="wifi-off"
                  message="You're offline. New scans are saved on this device and sync later."
                />
              ) : pendingCount > 0 ? (
                <Banner
                  tone="pending"
                  icon="cloud"
                  message={isSyncing ? 'Syncing scans…' : `${pluralize(pendingCount, 'scan')} waiting to sync.`}
                  actionLabel={isSyncing ? undefined : 'Sync now'}
                  onAction={isSyncing ? undefined : () => void runSync()}
                />
              ) : isFromSnapshot ? (
                <Banner tone="pending" icon="cloud-off" message="Showing your saved schedule from earlier." />
              ) : null}

              {rooms.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, paddingRight: 8 }}
                >
                  {[{ key: 'all' as const, label: 'All floors' }, ...floors.map((floor) => ({ key: floor, label: `Floor ${floor}` }))].map(
                    (chip) => {
                      const active = floorFilter === chip.key;
                      return (
                        <Pressable
                          key={String(chip.key)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => setFloorFilter(chip.key)}
                          className={`h-9 items-center justify-center rounded-chip px-4 active:opacity-80 ${active ? 'bg-accent' : 'bg-surface'}`}
                        >
                          <Text
                            className={`font-hk-semibold text-small ${active ? 'text-on-accent' : 'text-ink-muted'}`}
                          >
                            {chip.label}
                          </Text>
                        </Pressable>
                      );
                    },
                  )}
                </ScrollView>
              ) : null}

              {rooms.length > 0 && isFromSnapshot && snapshotSavedAt ? (
                <Text className="font-hk text-label text-ink-faint">
                  Saved schedule from {formatClockTime(new Date(snapshotSavedAt).toISOString())}
                </Text>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon={emptyState.icon}
              title={emptyState.title}
              message={emptyState.message}
              actionLabel={emptyState.actionLabel}
              onAction={emptyState.actionLabel ? clearFilters : undefined}
            />
          }
        />
      )}
    </SafeAreaView>
  );
}
