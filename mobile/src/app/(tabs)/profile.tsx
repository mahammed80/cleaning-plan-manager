import { Feather } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { StatusChip } from '@/components/ui/StatusChip';
import { API_URL } from '@/lib/config';
import { roleLabel } from '@/lib/format';
import { queryClient } from '@/lib/queryClient';
import { runSync } from '@/lib/sync';
import { formatClockTime, formatRelativeDateLabel, localDateKey } from '@/lib/time';
import { useAuthStore } from '@/store/authStore';
import { useNetworkStore } from '@/store/networkStore';
import { useQueueStore } from '@/store/queueStore';
import { colors } from '@/theme/tokens';

function formatLastSynced(lastSyncedAt: number | null): string {
  if (!lastSyncedAt) return 'Not yet';
  const date = new Date(lastSyncedAt);
  const iso = date.toISOString();
  const todayKey = localDateKey(new Date().toISOString());
  return `${formatRelativeDateLabel(localDateKey(iso), todayKey)} at ${formatClockTime(iso)}`;
}

function serverHost(): string {
  return API_URL.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
}

export default function ProfileScreen() {
  const user = useAuthStore((state) => state.user);
  const signOut = useAuthStore((state) => state.signOut);
  const isOnline = useNetworkStore((state) => state.isOnline);
  const items = useQueueStore((state) => state.items);
  const isSyncing = useQueueStore((state) => state.isSyncing);
  const lastSyncedAt = useQueueStore((state) => state.lastSyncedAt);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const mine = items.filter((item) => item.ownerId === user?.id);
  const pendingCount = mine.filter((item) => item.state === 'pending').length;
  const failedCount = mine.filter((item) => item.state === 'failed').length;
  const version = Constants.expoConfig?.version ?? '1.0.0';

  const handleSyncNow = async () => {
    setSyncMessage(null);
    if (!isOnline) {
      setSyncMessage("You're offline. Scans stay queued on this device until you reconnect.");
      return;
    }
    setChecking(true);
    try {
      const outcome = await runSync();
      if (outcome.networkError) {
        setSyncMessage("Couldn't reach the server. Check your connection and try again.");
        return;
      }
      // A completed check counts as a sync point even when nothing was queued,
      // and refreshing the cached queries brings today's rooms and history up to date.
      useQueueStore.getState().setLastSyncedAt(Date.now());
      void queryClient.invalidateQueries();
      if (outcome.failed > 0 || outcome.photoFailed > 0) {
        setSyncMessage('Some items need attention. Open History to see what the server rejected.');
      } else if (outcome.synced + outcome.duplicates > 0) {
        setSyncMessage('All queued scans are synced.');
      } else {
        setSyncMessage('Everything is up to date.');
      }
    } finally {
      setChecking(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert(
      'Sign out?',
      'Scans that have not synced yet stay on this device. Sign back in and reconnect to finish syncing them.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: () => void signOut('manual') },
      ],
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top']}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32 }}
      >
        <Text className="font-hk-extrabold text-display text-ink">Profile</Text>

        {!isOnline ? (
          <View className="mt-4">
            <Banner tone="pending" icon="wifi-off" message="You're offline. Queued scans sync when you reconnect." />
          </View>
        ) : null}

        <View className="mt-6 flex-row items-center gap-4">
          <Avatar name={user?.name ?? 'User'} size="lg" />
          <View className="flex-1">
            <Text className="font-hk-bold text-title text-ink" numberOfLines={1}>
              {user?.name ?? 'Team member'}
            </Text>
            <Text className="mt-0.5 font-hk text-body text-ink-muted" numberOfLines={1}>
              {user?.email ?? ''}
            </Text>
            <View className="mt-2">
              <StatusChip tone="accent" label={roleLabel(user?.role ?? 'staff')} />
            </View>
          </View>
        </View>

        <Text className="mt-7 font-hk-bold text-heading text-ink">Sync</Text>
        <View className="mt-2.5 rounded-card bg-surface p-4">
          <View className="flex-row items-center justify-between py-3">
            <Text className="font-hk-medium text-subhead text-ink-muted">Waiting to sync</Text>
            <Text className="font-hk-semibold text-subhead text-ink">{pendingCount}</Text>
          </View>
          <View className="h-px bg-hairline" />
          <View className="flex-row items-center justify-between py-3">
            <Text className="font-hk-medium text-subhead text-ink-muted">Needs attention</Text>
            <Text
              className={`font-hk-semibold text-subhead ${failedCount > 0 ? 'text-overdue' : 'text-ink'}`}
            >
              {failedCount}
            </Text>
          </View>
          <View className="h-px bg-hairline" />
          <View className="flex-row items-center justify-between py-3">
            <Text className="font-hk-medium text-subhead text-ink-muted">Last synced</Text>
            <Text className="font-hk-semibold text-subhead text-ink">{formatLastSynced(lastSyncedAt)}</Text>
          </View>

          <View className="mt-3">
            <Button
              label={pendingCount > 0 ? 'Sync now' : 'Check for updates'}
              variant="secondary"
              size="sm"
              icon={<Feather name="refresh-cw" size={15} color={colors.ink} />}
              loading={isSyncing || checking}
              disabled={isSyncing || checking}
              onPress={() => void handleSyncNow()}
            />
          </View>

          {syncMessage ? (
            <Text className="mt-3 font-hk-medium text-small text-ink-muted">{syncMessage}</Text>
          ) : null}
        </View>

        <Text className="mt-7 font-hk-bold text-heading text-ink">App</Text>
        <View className="mt-2.5 rounded-card bg-surface px-4 py-1">
          <View className="flex-row items-center justify-between py-3">
            <Text className="font-hk-medium text-subhead text-ink-muted">Version</Text>
            <Text className="font-hk-semibold text-subhead text-ink">{version}</Text>
          </View>
          <View className="h-px bg-hairline" />
          <View className="flex-row items-center justify-between py-3">
            <Text className="font-hk-medium text-subhead text-ink-muted">Server</Text>
            <Text className="font-hk-semibold text-subhead text-ink">{serverHost()}</Text>
          </View>
          <View className="h-px bg-hairline" />
          <View className="flex-row items-center justify-between py-3">
            <Text className="font-hk-medium text-subhead text-ink-muted">Schedule timezone</Text>
            <Text className="font-hk-semibold text-subhead text-ink">Africa/Cairo</Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={handleSignOut}
          className="mt-7 h-[52px] flex-row items-center justify-center gap-2 rounded-field bg-overdue-bg active:opacity-80"
        >
          <Feather name="log-out" size={17} color={colors.overdue} />
          <Text className="font-hk-semibold text-subhead text-overdue">Sign out</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
