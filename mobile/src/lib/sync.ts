import { api, ApiError, buildScanPayload } from './api';
import { deletePhoto, photoExists } from './photos';
import { queryClient } from './queryClient';
import { useAuthStore } from '../store/authStore';
import { useQueueStore } from '../store/queueStore';

export interface SyncOutcome {
  ran: boolean;
  synced: number;
  duplicates: number;
  failed: number;
  photoFailed: number;
  remaining: number;
  networkError: boolean;
}

const EMPTY_OUTCOME: SyncOutcome = {
  ran: false,
  synced: 0,
  duplicates: 0,
  failed: 0,
  photoFailed: 0,
  remaining: 0,
  networkError: false,
};

let inflight: Promise<SyncOutcome> | null = null;

/**
 * Flushes the offline queue for the signed-in user:
 *   1. POST /scans/sync in one batch (idempotent on scan_id, safe to retry)
 *   2. uploads queued proof photos to /scans/:id/photo
 *   3. removes finished items and refreshes cached queries
 *
 * Concurrent callers share the same in-flight run. Terminal 4xx errors are kept
 * as "failed" items so the user can see why and retry or discard them.
 */
export function runSync(): Promise<SyncOutcome> {
  if (inflight) return inflight;
  inflight = performSync().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function performSync(): Promise<SyncOutcome> {
  const auth = useAuthStore.getState();
  if (auth.status !== 'signedIn' || !auth.session || !auth.user) {
    return { ...EMPTY_OUTCOME };
  }
  const token = auth.session.accessToken;
  const ownerId = auth.user.id;
  const queue = useQueueStore.getState();

  /** Pending items owned by the signed-in user. */
  const mine = () => useQueueStore.getState().items.filter((item) => item.ownerId === ownerId);

  const pendingAtStart = mine().filter((item) => item.state === 'pending');
  if (pendingAtStart.length === 0) {
    return { ...EMPTY_OUTCOME, remaining: mine().length };
  }

  queue.setSyncing(true);
  let ran = false;
  let synced = 0;
  let duplicates = 0;
  let failed = 0;
  let photoFailed = 0;
  let networkError = false;
  let touched = false;

  try {
    // ---- Phase 1: confirm scans that are not on the server yet ------------
    const toConfirm = pendingAtStart.filter((item) => !item.serverConfirmed);
    if (toConfirm.length > 0) {
      ran = true;
      try {
        const response = await api.syncScans(
          token,
          toConfirm.map((item) =>
            buildScanPayload({
              scanId: item.scanId,
              qrToken: item.qrToken,
              scannedAt: item.scannedAt,
              checklist: item.checklist,
            }),
          ),
        );
        touched = true;

        for (const result of response.results) {
          if (!result.scan_id) continue;
          const item = toConfirm.find((entry) => entry.scanId === result.scan_id);
          if (!item) continue;

          if (result.status === 'synced' || result.status === 'duplicate') {
            if (result.status === 'synced') synced += 1;
            else duplicates += 1;
            useQueueStore.getState().updateItem(item.scanId, { serverConfirmed: true, errorMessage: undefined });
          } else {
            const statusCode = result.error?.statusCode ?? 400;
            if (statusCode === 401) {
              await useAuthStore.getState().signOut('expired');
              return { ran, synced, duplicates, failed, photoFailed, remaining: mine().length, networkError: false };
            }
            if (statusCode >= 500 || statusCode === 0) {
              networkError = true;
              continue;
            }
            failed += 1;
            useQueueStore.getState().updateItem(item.scanId, {
              state: 'failed',
              errorMessage: result.error?.message ?? 'The server rejected this scan.',
            });
          }
        }
      } catch (error) {
        if (error instanceof ApiError && error.statusCode === 401) {
          await useAuthStore.getState().signOut('expired');
          return { ran, synced, duplicates, failed, photoFailed, remaining: mine().length, networkError: false };
        }
        // Network failure or 5xx: keep everything queued for the next attempt.
        networkError = true;
      }
    }

    // ---- Phase 2: upload proof photos for confirmed scans ------------------
    if (!networkError) {
      const withPhotos = mine().filter((item) => item.state === 'pending' && item.serverConfirmed && item.photoUri);
      for (const item of withPhotos) {
        const photoUri = item.photoUri;
        if (!photoUri) continue;
        ran = true;

        if (!photoExists(photoUri)) {
          // The local file vanished; keep the confirmed cleaning and drop the missing photo.
          useQueueStore.getState().updateItem(item.scanId, { photoUri: null });
          continue;
        }

        try {
          await api.uploadScanPhoto(token, item.scanId, photoUri);
          touched = true;
          useQueueStore.getState().removeItem(item.scanId);
          deletePhoto(photoUri);
        } catch (error) {
          if (error instanceof ApiError && error.statusCode === 401) {
            await useAuthStore.getState().signOut('expired');
            return { ran, synced, duplicates, failed, photoFailed, remaining: mine().length, networkError: false };
          }
          photoFailed += 1;
          if (!(error instanceof ApiError) || error.isNetworkError) {
            networkError = true;
            break;
          }
          // 4xx: the cleaning is stored, only the photo was rejected (e.g. too large).
          useQueueStore.getState().updateItem(item.scanId, {
            state: 'failed',
            errorMessage: `Cleaning saved, but the photo was rejected: ${error.message}`,
          });
        }
      }
    }

    // ---- Phase 3: finish confirmed scans that have no photo to upload ------
    if (!networkError) {
      const done = mine().filter((item) => item.state === 'pending' && item.serverConfirmed && !item.photoUri);
      for (const item of done) {
        useQueueStore.getState().removeItem(item.scanId);
        touched = true;
      }
    }

    if (touched) {
      useQueueStore.getState().setLastSyncedAt(Date.now());
      void queryClient.invalidateQueries();
    }

    return {
      ran,
      synced,
      duplicates,
      failed,
      photoFailed,
      remaining: mine().length,
      networkError,
    };
  } finally {
    useQueueStore.getState().setSyncing(false);
  }
}
