import { Feather } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { useTodayRooms } from '@/hooks/useTodayRooms';
import { queryClient } from '@/lib/queryClient';
import { loadRoomsSnapshot } from '@/lib/roomsCache';
import { evaluateRoomScan } from '@/lib/scanRules';
import { formatDateHeading } from '@/lib/time';
import type { MyRoomsResponseDTO } from '@/lib/types';
import { useAuthStore } from '@/store/authStore';
import { useNetworkStore } from '@/store/networkStore';
import { useQueueStore } from '@/store/queueStore';
import { colors } from '@/theme/tokens';

interface ScanIssue {
  title: string;
  message: string;
}

export default function ScanScreen() {
  const user = useAuthStore((state) => state.user);
  const isOnline = useNetworkStore((state) => state.isOnline);
  const queueItems = useQueueStore((state) => state.items);
  const { date, rooms } = useTodayRooms();
  const [permission, requestPermission] = useCameraPermissions();

  const [focused, setFocused] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [issue, setIssue] = useState<ScanIssue | null>(null);
  const [requesting, setRequesting] = useState(false);
  const lockRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      lockRef.current = false;
      setFocused(true);
      setIssue(null);
      return () => {
        setFocused(false);
        setTorchOn(false);
      };
    }, []),
  );

  const pendingCount = queueItems.filter((item) => item.ownerId === user?.id && item.state === 'pending').length;
  const remainingRooms = rooms.filter((room) => room.status !== 'done').length;
  const overdueRooms = rooms.filter((room) => room.status === 'overdue').length;

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (lockRef.current || !focused) return;
    lockRef.current = true;
    void processScan(result.data);
  };

  const processScan = async (payload: string) => {
    const userId = user?.id;
    if (!userId) return;

    // Prefer the live schedule cached by the Rooms query; fall back to the offline snapshot.
    const live = queryClient.getQueryData<MyRoomsResponseDTO>(['myRooms', userId]) ?? null;
    const roomsData = live ?? (await loadRoomsSnapshot(userId));

    const evaluation = evaluateRoomScan({ payload, roomsData, queueItems, userId });
    if (!evaluation.ok) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setIssue({ title: evaluation.title, message: evaluation.message });
      return;
    }

    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.push({
      pathname: '/scan-review',
      params: {
        qr: payload,
        scannedAt: evaluation.scannedAt,
      },
    });
  };

  const handleEnableCamera = async () => {
    if (!permission?.canAskAgain) {
      void Linking.openSettings();
      return;
    }
    setRequesting(true);
    try {
      await requestPermission();
    } finally {
      setRequesting(false);
    }
  };

  const cameraActive = focused && permission?.granted === true;

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top']}>
      <View className="px-5 pb-4 pt-3">
        <Text className="font-hk-medium text-small text-ink-muted">{formatDateHeading(date)}</Text>
        <Text className="mt-0.5 font-hk-extrabold text-display text-ink">Scan room</Text>
        <Text className="mt-1 font-hk text-body text-ink-muted">
          Point at the QR card on the room door to record a cleaning.
        </Text>
      </View>

      <View className="mx-5 flex-1 overflow-hidden rounded-card bg-ink">
        {permission?.granted ? (
          cameraActive ? (
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              enableTorch={torchOn}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarcodeScanned}
            />
          ) : (
            <View className="flex-1 items-center justify-center">
              <Feather name="camera" size={30} color={colors.inkFaint} />
            </View>
          )
        ) : permission ? (
          <View className="flex-1 items-center justify-center px-7">
            <View className="h-[72px] w-[72px] items-center justify-center rounded-[20px] bg-white/[0.06]">
              <View className="absolute left-2 top-2 h-6 w-6 rounded-tl-[10px] border-l-[2.5px] border-t-[2.5px] border-white/80" />
              <View className="absolute right-2 top-2 h-6 w-6 rounded-tr-[10px] border-r-[2.5px] border-t-[2.5px] border-white/80" />
              <View className="absolute bottom-2 left-2 h-6 w-6 rounded-bl-[10px] border-b-[2.5px] border-l-[2.5px] border-white/80" />
              <View className="absolute bottom-2 right-2 h-6 w-6 rounded-br-[10px] border-b-[2.5px] border-r-[2.5px] border-white/80" />
              <Feather name="camera" size={26} color="#FFFFFF" />
            </View>
            <Text className="mt-5 text-center font-hk-bold text-heading text-white">Camera access needed</Text>
            <Text className="mt-1.5 max-w-[280px] text-center font-hk text-body text-white/70">
              Allow camera access to scan the QR card on each room door.
            </Text>
            <Button
              label={permission.canAskAgain ? 'Allow camera' : 'Open settings'}
              onPress={() => void handleEnableCamera()}
              loading={requesting}
              fullWidth={false}
              style={{ marginTop: 22 }}
            />
          </View>
        ) : (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color="#FFFFFF" />
          </View>
        )}

        {/* Viewfinder corners */}
        {cameraActive && !issue ? (
          <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
            <View className="h-[252px] w-[252px]">
              <View className="absolute left-0 top-0 h-8 w-8 rounded-tl-[18px] border-l-[3.5px] border-t-[3.5px] border-white" />
              <View className="absolute right-0 top-0 h-8 w-8 rounded-tr-[18px] border-r-[3.5px] border-t-[3.5px] border-white" />
              <View className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-[18px] border-b-[3.5px] border-l-[3.5px] border-white" />
              <View className="absolute bottom-0 right-0 h-8 w-8 rounded-br-[18px] border-b-[3.5px] border-r-[3.5px] border-white" />
            </View>
          </View>
        ) : null}

        {cameraActive && !issue ? (
          <>
            <View pointerEvents="none" className="absolute bottom-5 left-0 right-0 items-center">
              <View className="rounded-chip bg-black/60 px-4 py-2">
                <Text className="font-hk-medium text-small text-white">Hold the QR card inside the frame</Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={torchOn ? 'Turn flashlight off' : 'Turn flashlight on'}
              onPress={() => setTorchOn((current) => !current)}
              className="absolute right-4 top-4 h-11 w-11 items-center justify-center rounded-full bg-black/50 active:opacity-80"
            >
              <Feather name={torchOn ? 'zap' : 'zap-off'} size={19} color="#FFFFFF" />
            </Pressable>
          </>
        ) : null}

        {!isOnline && !issue ? (
          <View className="absolute left-4 top-4 flex-row items-center gap-1.5 rounded-chip bg-black/60 px-3 py-1.5">
            <Feather name="wifi-off" size={13} color="#FFFFFF" />
            <Text className="font-hk-semibold text-label text-white">Offline: scans are queued</Text>
          </View>
        ) : null}

        {issue ? (
          <View className="absolute inset-0 items-center justify-center bg-black/70 px-5">
            <View className="w-full rounded-card bg-surface p-5">
              <View className="h-11 w-11 items-center justify-center rounded-full bg-overdue-bg">
                <Feather name="alert-triangle" size={20} color={colors.overdue} />
              </View>
              <Text className="mt-3 font-hk-bold text-heading text-ink">{issue.title}</Text>
              <Text className="mt-1 font-hk text-body text-ink-muted">{issue.message}</Text>
              <View className="mt-4">
                <Button
                  label="Scan again"
                  onPress={() => {
                    setIssue(null);
                    lockRef.current = false;
                  }}
                />
              </View>
            </View>
          </View>
        ) : null}
      </View>

      <View className="flex-row items-center justify-between gap-3 px-5 py-4">
        <View className="flex-1 flex-row items-center gap-2">
          <Feather
            name={overdueRooms > 0 ? 'alert-circle' : 'check-circle'}
            size={15}
            color={overdueRooms > 0 ? colors.overdue : colors.inkMuted}
          />
          <Text className="flex-1 font-hk-medium text-small text-ink-muted" numberOfLines={1}>
            {rooms.length === 0
              ? 'No rooms scheduled today'
              : remainingRooms === 0
                ? 'All rooms cleaned today'
                : `${remainingRooms} ${remainingRooms === 1 ? 'room' : 'rooms'} left today`}
          </Text>
        </View>
        <View className="flex-row items-center gap-3">
          {overdueRooms > 0 ? (
            <Text className="font-hk-semibold text-small text-overdue">{overdueRooms} overdue</Text>
          ) : null}
          {pendingCount > 0 ? (
            <Text className="font-hk-semibold text-small text-pending">{pendingCount} pending sync</Text>
          ) : null}
        </View>
      </View>
    </SafeAreaView>
  );
}
