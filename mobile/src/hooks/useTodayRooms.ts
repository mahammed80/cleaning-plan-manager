import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { loadRoomsSnapshot, saveRoomsSnapshot, type RoomsSnapshot } from '../lib/roomsCache';
import { zonedDateString } from '../lib/time';
import type { MyRoomsResponseDTO, TodayRoomDTO } from '../lib/types';
import { useAuthStore } from '../store/authStore';
import { useNetworkStore } from '../store/networkStore';
import { useQueueStore, type QueuedScan } from '../store/queueStore';

export interface RoomView extends TodayRoomDTO {
  /** A queued offline scan for this room today (not yet confirmed by the server). */
  pendingScan?: QueuedScan;
}

export interface TodayRoomsState {
  date: string;
  timezone: string;
  rooms: RoomView[];
  isInitialLoading: boolean;
  isError: boolean;
  errorMessage: string | null;
  isRefetching: boolean;
  /** True when the displayed data comes from the last saved snapshot because the network failed. */
  isFromSnapshot: boolean;
  snapshotSavedAt: number | null;
  refetch: () => Promise<unknown>;
}

/**
 * Today's rooms with an offline-first twist:
 *  - live data from /rooms/my is cached as a snapshot for offline use
 *  - when offline (or the request fails) the snapshot is shown
 *  - queued local scans immediately flip their room to "done" with a "Pending sync" badge
 */
export function useTodayRooms(): TodayRoomsState {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.session?.accessToken ?? null);
  const queueItems = useQueueStore((state) => state.items);
  const isOnline = useNetworkStore((state) => state.isOnline);

  const [snapshot, setSnapshot] = useState<RoomsSnapshot | null>(null);
  const [snapshotLoadedFor, setSnapshotLoadedFor] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    void loadRoomsSnapshot(user.id).then((loaded) => {
      if (cancelled) return;
      setSnapshot(loaded);
      setSnapshotLoadedFor(user.id);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const query = useQuery<MyRoomsResponseDTO>({
    queryKey: ['myRooms', user?.id],
    queryFn: async () => {
      const data = await api.myRooms(token as string);
      if (user?.id) await saveRoomsSnapshot(user.id, data);
      return data;
    },
    enabled: Boolean(token && user?.id),
    staleTime: 20_000,
    retry: 1,
  });

  useEffect(() => {
    if (query.data && user?.id) {
      setSnapshot({ ...query.data, savedAt: Date.now(), userId: user.id });
    }
  }, [query.data, user?.id]);

  const snapshotReady = snapshotLoadedFor === (user?.id ?? null);
  const live = query.data ?? null;
  // Prefer live data; otherwise show the saved snapshot immediately (offline-first).
  const useSnapshot = !live && snapshot !== null && snapshotReady;
  const base: MyRoomsResponseDTO | null = live ?? (useSnapshot ? snapshot : null);
  const isFromSnapshot = useSnapshot && (query.isError || !isOnline);

  const date = base?.date ?? zonedDateString(new Date());
  const timezone = base?.timezone ?? 'Africa/Cairo';

  const rooms = useMemo<RoomView[]>(() => {
    if (!base) return [];
    const pendingByRoom = new Map<string, QueuedScan>();
    for (const item of queueItems) {
      if (!user?.id || item.ownerId !== user.id) continue;
      if (item.state !== 'pending') continue;
      if (zonedDateString(new Date(item.scannedAt), base.timezone) !== base.date) continue;
      pendingByRoom.set(item.room.id, item);
    }
    return base.rooms.map((room) => {
      const pendingScan = pendingByRoom.get(room.room.id);
      if (pendingScan && room.status !== 'done') {
        return { ...room, status: 'done' as const, scan: null, pendingScan };
      }
      return room;
    });
  }, [base, queueItems, user?.id]);

  const isInitialLoading = !base && (query.isLoading || query.isFetching) && !query.isError;
  const isError = !base && query.isError && snapshotReady;

  return {
    date,
    timezone,
    rooms,
    isInitialLoading,
    isError,
    errorMessage: query.error instanceof Error ? query.error.message : null,
    isRefetching: query.isRefetching,
    isFromSnapshot,
    snapshotSavedAt: snapshot?.savedAt ?? null,
    refetch: () => query.refetch(),
  };
}
