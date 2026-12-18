import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { runSync } from '../lib/sync';
import { useAuthStore } from './authStore';
import { useNetworkStore } from './networkStore';

/**
 * Keeps the offline queue moving without user action:
 *  - syncs on sign-in
 *  - syncs automatically when connectivity returns
 *  - syncs when the app comes back to the foreground
 */
export function SyncEngine() {
  const status = useAuthStore((state) => state.status);
  const userId = useAuthStore((state) => state.user?.id ?? null);

  useEffect(() => {
    if (status !== 'signedIn' || !userId) return;

    const setOnline = useNetworkStore.getState().setOnline;
    let wasOnline = true;

    const handleState = (state: NetInfoState) => {
      const online = state.isConnected === true && state.isInternetReachable !== false;
      setOnline(online);
      if (online && !wasOnline) {
        // Connectivity just returned: flush anything queued while offline.
        void runSync();
      }
      wasOnline = online;
    };

    const unsubscribeNetInfo = NetInfo.addEventListener(handleState);
    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void NetInfo.fetch().then(handleState);
        void runSync();
      }
    });

    void runSync();

    return () => {
      unsubscribeNetInfo();
      appStateSubscription.remove();
    };
  }, [status, userId]);

  return null;
}
