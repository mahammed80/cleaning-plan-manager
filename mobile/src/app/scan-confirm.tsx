import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusChip } from '@/components/ui/StatusChip';
import { Button } from '@/components/ui/Button';
import { deletePhoto } from '@/lib/photos';
import { runSync } from '@/lib/sync';
import { formatClockTime } from '@/lib/time';
import { useQueueStore } from '@/store/queueStore';
import { colors } from '@/theme/tokens';

export default function ScanConfirmScreen() {
  const params = useLocalSearchParams<{ scanId?: string; roomName?: string; floor?: string; scannedAt?: string }>();
  const scanId = typeof params.scanId === 'string' ? params.scanId : '';
  const roomName = typeof params.roomName === 'string' ? params.roomName : 'Room';
  const floor = typeof params.floor === 'string' ? params.floor : '';
  const scannedAt = typeof params.scannedAt === 'string' ? params.scannedAt : new Date().toISOString();

  const item = useQueueStore((state) => state.items.find((entry) => entry.scanId === scanId));
  const isSyncing = useQueueStore((state) => state.isSyncing);
  const retryItem = useQueueStore((state) => state.retryItem);
  const removeItem = useQueueStore((state) => state.removeItem);
  const [discarding, setDiscarding] = useState(false);

  const scale = useRef(new Animated.Value(0.72)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(scale, {
        toValue: 1,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
  }, [opacity, scale]);

  const state: 'synced' | 'pending' | 'failed' = !item ? 'synced' : item.state === 'failed' ? 'failed' : 'pending';

  const handleRetry = () => {
    if (!item) return;
    retryItem(item.scanId);
    void runSync();
  };

  const handleDiscard = () => {
    if (!item) return;
    setDiscarding(true);
    deletePhoto(item.photoUri);
    removeItem(item.scanId);
    router.replace('/');
  };

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'bottom']}>
      <View className="flex-1 items-center justify-center px-7">
        <Animated.View
          style={{
            width: 96,
            height: 96,
            borderRadius: 48,
            alignItems: 'center',
            justifyContent: 'center',
            transform: [{ scale }],
            opacity,
            backgroundColor: state === 'failed' ? colors.overdueBg : colors.accent,
          }}
        >
          <Feather
            name={state === 'failed' ? 'alert-triangle' : 'check'}
            size={42}
            color={state === 'failed' ? colors.overdue : colors.onAccent}
          />
        </Animated.View>

        <Text className="mt-7 text-center font-hk-extrabold text-display text-ink">
          {state === 'failed' ? 'Saved on this device' : 'Cleaning recorded'}
        </Text>
        <Text className="mt-2.5 text-center font-hk-semibold text-heading text-ink">{roomName}</Text>
        <View className="mt-1 flex-row items-center gap-2">
          {floor ? (
            <>
              <Text className="font-hk-medium text-small text-ink-muted">Floor {floor}</Text>
              <View className="h-3 w-px bg-hairline" />
            </>
          ) : null}
          <Text className="font-hk-medium text-small text-ink-muted">{formatClockTime(scannedAt)}</Text>
        </View>

        <View className="mt-5">
          {state === 'synced' ? (
            <StatusChip
              tone="done"
              label="Synced"
              icon={<Feather name="check-circle" size={13} color={colors.done} />}
            />
          ) : state === 'pending' ? (
            <StatusChip
              tone="pending"
              label="Pending sync"
              icon={<Feather name="clock" size={13} color={colors.pending} />}
            />
          ) : (
            <StatusChip
              tone="overdue"
              label="Needs attention"
              icon={<Feather name="alert-circle" size={13} color={colors.overdue} />}
            />
          )}
        </View>

        <Text className="mt-4 max-w-[300px] text-center font-hk text-body text-ink-muted">
          {state === 'synced'
            ? 'This cleaning is confirmed on the server and visible in the proof trail.'
            : state === 'pending'
              ? "Saved on this device. It will sync automatically as soon as you're back online."
              : (item?.errorMessage ?? 'The server could not accept this scan yet. You can retry syncing it.')}
        </Text>
      </View>

      <View className="gap-3 px-5 pb-3">
        {state === 'failed' ? (
          <>
            <Button
              label="Try sync again"
              icon={<Feather name="refresh-cw" size={17} color={colors.onAccent} />}
              onPress={handleRetry}
              loading={isSyncing}
            />
            <Button label="View history" variant="secondary" onPress={() => router.replace('/history')} />
            <Button label="Discard from this device" variant="ghost" onPress={handleDiscard} disabled={discarding} />
          </>
        ) : (
          <>
            <Button label="Back to rooms" onPress={() => router.replace('/')} />
            <Button label="View history" variant="secondary" onPress={() => router.replace('/history')} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}
