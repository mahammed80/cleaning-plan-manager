import { Feather } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { DEFAULT_CHECKLIST } from '@/lib/config';
import { persistScanPhoto } from '@/lib/photos';
import { queryClient } from '@/lib/queryClient';
import { loadRoomsSnapshot } from '@/lib/roomsCache';
import { parseRoomQrPayload } from '@/lib/scanRules';
import { runSync } from '@/lib/sync';
import { formatClockTime, formatWindowTime } from '@/lib/time';
import type { ChecklistItem, MyRoomsResponseDTO, TodayRoomDTO } from '@/lib/types';
import { useAuthStore } from '@/store/authStore';
import { useNetworkStore } from '@/store/networkStore';
import { useQueueStore } from '@/store/queueStore';
import { colors } from '@/theme/tokens';

export default function ScanReviewScreen() {
  const params = useLocalSearchParams<{ qr?: string; scannedAt?: string }>();
  const user = useAuthStore((state) => state.user);
  const isOnline = useNetworkStore((state) => state.isOnline);

  const qr = typeof params.qr === 'string' ? params.qr : '';
  const scannedAt = typeof params.scannedAt === 'string' ? params.scannedAt : new Date().toISOString();
  const parsed = useMemo(() => parseRoomQrPayload(qr), [qr]);

  // Resolve the room from the live query cache, falling back to the offline snapshot.
  const cached = user?.id ? queryClient.getQueryData<MyRoomsResponseDTO>(['myRooms', user.id]) : undefined;
  const liveRoom = parsed ? cached?.rooms.find((entry) => entry.room.id === parsed.roomId) : undefined;
  const [snapshotRoom, setSnapshotRoom] = useState<TodayRoomDTO | null | undefined>(undefined);

  useEffect(() => {
    if (liveRoom || !parsed || !user?.id) return;
    let cancelled = false;
    void loadRoomsSnapshot(user.id).then((snapshot) => {
      if (cancelled) return;
      setSnapshotRoom(snapshot?.rooms.find((entry) => entry.room.id === parsed.roomId) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [liveRoom, parsed, user?.id]);

  const roomEntry = liveRoom ?? (snapshotRoom === undefined ? undefined : snapshotRoom);

  const [checked, setChecked] = useState<boolean[]>(() => DEFAULT_CHECKLIST.map(() => false));
  const [pickedPhotoUri, setPickedPhotoUri] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [workingPhoto, setWorkingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const toggleItem = (index: number) => {
    setChecked((current) => current.map((value, itemIndex) => (itemIndex === index ? !value : value)));
  };

  const takePhoto = async () => {
    setPhotoError(null);
    setWorkingPhoto(true);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setPhotoError('Camera access is off. Allow it in Settings or choose a photo from your library.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.6,
      });
      const uri = result.canceled ? null : result.assets[0]?.uri;
      if (uri) setPickedPhotoUri(uri);
    } catch {
      setPhotoError('Could not open the camera. Try again or choose a photo from your library.');
    } finally {
      setWorkingPhoto(false);
    }
  };

  const chooseFromLibrary = async () => {
    setPhotoError(null);
    setWorkingPhoto(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setPhotoError('Photo library access is off. Allow it in Settings to pick a proof photo.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.6,
      });
      const uri = result.canceled ? null : result.assets[0]?.uri;
      if (uri) setPickedPhotoUri(uri);
    } catch {
      setPhotoError('Could not open your photo library. Try again.');
    } finally {
      setWorkingPhoto(false);
    }
  };

  const handleConfirm = async () => {
    if (!user || !parsed || !roomEntry || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const scanId = Crypto.randomUUID();
      let photoUri: string | null = null;
      if (pickedPhotoUri) {
        try {
          photoUri = await persistScanPhoto(scanId, pickedPhotoUri);
        } catch {
          photoUri = null;
        }
      }
      const checklist: ChecklistItem[] = DEFAULT_CHECKLIST.map((item, index) => ({
        item,
        done: checked[index] ?? false,
      }));

      useQueueStore.getState().addItem({
        scanId,
        ownerId: user.id,
        qrToken: parsed.qrToken,
        room: { id: roomEntry.room.id, name: roomEntry.room.name, floor: roomEntry.room.floor },
        scannedAt,
        checklist,
        photoUri,
        state: 'pending',
        serverConfirmed: false,
        createdAt: new Date().toISOString(),
      });

      // Fire-and-forget: the confirmation screen shows live sync progress.
      void runSync();

      router.replace({
        pathname: '/scan-confirm',
        params: {
          scanId,
          roomName: roomEntry.room.name,
          floor: String(roomEntry.room.floor),
          scannedAt,
        },
      });
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Could not save this cleaning. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!parsed || roomEntry === null) {
    return (
      <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'bottom']}>
        <View className="flex-row items-center px-5 pt-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={8}
            onPress={() => router.back()}
            className="h-10 w-10 items-center justify-center rounded-full bg-surface active:opacity-70"
          >
            <Feather name="chevron-left" size={20} color={colors.ink} />
          </Pressable>
        </View>
        <View className="flex-1 items-center justify-center px-8">
          <View className="h-16 w-16 items-center justify-center rounded-full bg-overdue-bg">
            <Feather name="alert-circle" size={26} color={colors.overdue} />
          </View>
          <Text className="mt-4 text-center font-hk-bold text-heading text-ink">Room not available</Text>
          <Text className="mt-1.5 text-center font-hk text-body text-ink-muted">
            This room isn't part of today's saved schedule. Go back and scan the QR card again.
          </Text>
          <Button label="Back to scan" onPress={() => router.back()} style={{ marginTop: 20 }} />
        </View>
      </SafeAreaView>
    );
  }

  if (roomEntry === undefined) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-canvas" edges={['top', 'bottom']}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  const checkedCount = checked.filter(Boolean).length;

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'bottom']}>
      <View className="flex-row items-center gap-3 px-5 pb-2 pt-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={8}
          onPress={() => router.back()}
          className="h-10 w-10 items-center justify-center rounded-full bg-surface active:opacity-70"
        >
          <Feather name="chevron-left" size={20} color={colors.ink} />
        </Pressable>
        <Text className="font-hk-bold text-heading text-ink">Confirm cleaning</Text>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View className="rounded-card bg-surface p-4">
          <Text className="font-hk-bold text-title text-ink">{roomEntry.room.name}</Text>
          <View className="mt-1.5 flex-row items-center gap-2">
            <Text className="font-hk-medium text-small text-ink-muted">Floor {roomEntry.room.floor}</Text>
            <View className="h-3 w-px bg-hairline" />
            <Feather name="clock" size={13} color={colors.inkMuted} />
            <Text className="font-hk-medium text-small text-ink-muted">
              {formatWindowTime(roomEntry.schedule.window_start)} – {formatWindowTime(roomEntry.schedule.window_end)}
            </Text>
          </View>
          <View className="mt-3 flex-row items-center gap-2 self-start rounded-field bg-accent-soft px-3 py-2">
            <Feather name="check-circle" size={14} color={colors.accentInk} />
            <Text className="font-hk-semibold text-small text-accent-ink">
              QR scanned at {formatClockTime(scannedAt)}
            </Text>
          </View>
        </View>

        <View className="mt-6 flex-row items-baseline justify-between">
          <Text className="font-hk-bold text-heading text-ink">Checklist</Text>
          <Text className="font-hk-medium text-label text-ink-muted">
            Optional, {checkedCount} of {DEFAULT_CHECKLIST.length} done
          </Text>
        </View>
        <View className="mt-2.5 overflow-hidden rounded-card bg-surface">
          {DEFAULT_CHECKLIST.map((item, index) => {
            const isChecked = checked[index] ?? false;
            const isLast = index === DEFAULT_CHECKLIST.length - 1;
            return (
              <Pressable
                key={item}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isChecked }}
                accessibilityLabel={item}
                onPress={() => toggleItem(index)}
                className={`flex-row items-center gap-3 px-4 py-3.5 active:bg-surface-muted ${isLast ? '' : 'border-b border-hairline'}`}
              >
                <View
                  className={`h-[22px] w-[22px] items-center justify-center rounded-[7px] ${isChecked ? 'bg-accent' : 'border-[1.5px] border-hairline bg-surface'}`}
                >
                  {isChecked ? <Feather name="check" size={14} color={colors.onAccent} /> : null}
                </View>
                <Text
                  className={`flex-1 font-hk-medium text-subhead ${isChecked ? 'text-ink' : 'text-ink-muted'}`}
                >
                  {item}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View className="mt-6 flex-row items-baseline justify-between">
          <Text className="font-hk-bold text-heading text-ink">Proof photo</Text>
          <Text className="font-hk-medium text-label text-ink-muted">Optional</Text>
        </View>

        {pickedPhotoUri ? (
          <View className="mt-2.5">
            <Image
              source={{ uri: pickedPhotoUri }}
              style={{ width: '100%', height: 208, borderRadius: 20, backgroundColor: colors.surfaceMuted }}
              contentFit="cover"
              transition={150}
            />
            <View className="mt-3 flex-row gap-3">
              <View className="flex-1">
                <Button
                  label="Replace"
                  variant="secondary"
                  size="sm"
                  icon={<Feather name="camera" size={15} color={colors.ink} />}
                  onPress={() => void takePhoto()}
                  loading={workingPhoto}
                />
              </View>
              <View className="flex-1">
                <Button
                  label="Remove"
                  variant="danger"
                  size="sm"
                  icon={<Feather name="trash-2" size={15} color={colors.overdue} />}
                  onPress={() => setPickedPhotoUri(null)}
                  disabled={workingPhoto}
                />
              </View>
            </View>
          </View>
        ) : (
          <View className="mt-2.5 items-center rounded-card border border-dashed border-hairline bg-surface px-4 py-6">
            <View className="h-12 w-12 items-center justify-center rounded-full bg-surface-muted">
              <Feather name="camera" size={21} color={colors.inkMuted} />
            </View>
            <Text className="mt-3 text-center font-hk-medium text-small text-ink-muted">
              Add a photo of the finished room as proof.
            </Text>
            <View className="mt-4 w-full flex-row gap-3">
              <View className="flex-1">
                <Button
                  label="Take photo"
                  variant="secondary"
                  size="sm"
                  icon={<Feather name="camera" size={15} color={colors.ink} />}
                  onPress={() => void takePhoto()}
                  loading={workingPhoto}
                />
              </View>
              <View className="flex-1">
                <Button
                  label="Library"
                  variant="secondary"
                  size="sm"
                  icon={<Feather name="image" size={15} color={colors.ink} />}
                  onPress={() => void chooseFromLibrary()}
                  disabled={workingPhoto}
                />
              </View>
            </View>
          </View>
        )}

        {photoError ? (
          <View className="mt-3">
            <Banner tone="danger" icon="alert-circle" message={photoError} />
          </View>
        ) : null}

        {!isOnline ? (
          <View className="mt-5 flex-row items-center gap-2.5 rounded-field bg-pending-bg px-3.5 py-3">
            <Feather name="wifi-off" size={16} color={colors.pending} />
            <Text className="flex-1 font-hk-medium text-small text-pending">
              You're offline. This cleaning is saved on your phone and syncs automatically when you're back online.
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <View className="border-t border-hairline bg-canvas px-5 pb-2 pt-3">
        {submitError ? (
          <View className="mb-3">
            <Banner tone="danger" icon="alert-circle" message={submitError} />
          </View>
        ) : null}
        <Button
          label="Confirm cleaning"
          icon={<Feather name="check" size={18} color={colors.onAccent} />}
          onPress={() => void handleConfirm()}
          loading={submitting}
        />
      </View>
    </SafeAreaView>
  );
}
