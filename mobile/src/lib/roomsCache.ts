import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MyRoomsResponseDTO } from './types';

export interface RoomsSnapshot extends MyRoomsResponseDTO {
  savedAt: number;
  userId: string;
}

function cacheKey(userId: string): string {
  return `cleaningplan.rooms.v1.${userId}`;
}

/** Persists the last successful "today's rooms" response for offline use. */
export async function saveRoomsSnapshot(userId: string, data: MyRoomsResponseDTO): Promise<void> {
  const snapshot: RoomsSnapshot = { ...data, savedAt: Date.now(), userId };
  try {
    await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(snapshot));
  } catch {
    // A full or unavailable disk should never break the online experience.
  }
}

export async function loadRoomsSnapshot(userId: string): Promise<RoomsSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RoomsSnapshot;
    if (!parsed || !Array.isArray(parsed.rooms) || typeof parsed.date !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}
