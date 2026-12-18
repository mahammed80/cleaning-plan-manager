import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ChecklistItem } from '../lib/types';

export type QueueItemState = 'pending' | 'failed';

export interface QueuedScan {
  /** Client-generated UUID sent as scan_id. */
  scanId: string;
  ownerId: string;
  qrToken: string;
  room: { id: string; name: string; floor: number };
  scannedAt: string;
  checklist: ChecklistItem[];
  /** Permanent local file URI of the proof photo, if one was attached. */
  photoUri: string | null;
  state: QueueItemState;
  /** True once the scan itself is stored on the server (only a photo may remain). */
  serverConfirmed: boolean;
  errorMessage?: string;
  createdAt: string;
}

interface QueueStoreState {
  items: QueuedScan[];
  lastSyncedAt: number | null;
  hasHydrated: boolean;
  isSyncing: boolean;
  addItem: (item: QueuedScan) => void;
  updateItem: (scanId: string, patch: Partial<QueuedScan>) => void;
  removeItem: (scanId: string) => QueuedScan | undefined;
  retryItem: (scanId: string) => void;
  setSyncing: (value: boolean) => void;
  setLastSyncedAt: (at: number) => void;
  setHasHydrated: (value: boolean) => void;
}

export const useQueueStore = create<QueueStoreState>()(
  persist(
    (set, get) => ({
      items: [],
      lastSyncedAt: null,
      hasHydrated: false,
      isSyncing: false,

      addItem: (item) => set((state) => ({ items: [...state.items.filter((entry) => entry.scanId !== item.scanId), item] })),

      updateItem: (scanId, patch) =>
        set((state) => ({
          items: state.items.map((entry) => (entry.scanId === scanId ? { ...entry, ...patch } : entry)),
        })),

      removeItem: (scanId) => {
        const removed = get().items.find((entry) => entry.scanId === scanId);
        set((state) => ({ items: state.items.filter((entry) => entry.scanId !== scanId) }));
        return removed;
      },

      retryItem: (scanId) =>
        set((state) => ({
          items: state.items.map((entry) =>
            entry.scanId === scanId ? { ...entry, state: 'pending', errorMessage: undefined } : entry,
          ),
        })),

      setSyncing: (value) => set({ isSyncing: value }),
      setLastSyncedAt: (at) => set({ lastSyncedAt: at }),
      setHasHydrated: (value) => set({ hasHydrated: value }),
    }),
    {
      name: 'cleaningplan.queue.v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        items: state.items,
        lastSyncedAt: state.lastSyncedAt,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    },
  ),
);
