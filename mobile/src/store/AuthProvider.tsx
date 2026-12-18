import { useEffect, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { setUnauthorizedHandler } from '../lib/api';
import { useAuthStore } from './authStore';

/**
 * Owns session side effects:
 *  - captures 401 responses from the API client and signs out
 *  - hydrates the session from SecureStore on launch
 *  - auto-logout when the JWT expires, even if the app stays open or returns from background
 */
export function AuthProvider({ children }: PropsWithChildren) {
  const status = useAuthStore((state) => state.status);
  const expiresAt = useAuthStore((state) => state.session?.expiresAt ?? null);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void useAuthStore.getState().signOut('expired');
    });
    void useAuthStore.getState().hydrate();
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    if (status !== 'signedIn' || !expiresAt) return;

    const checkExpiry = () => {
      const current = useAuthStore.getState();
      if (current.status === 'signedIn' && current.session && current.session.expiresAt * 1000 <= Date.now()) {
        void current.signOut('expired');
      }
    };

    checkExpiry();
    const delay = expiresAt * 1000 - Date.now();
    const timer = setTimeout(checkExpiry, Math.max(0, Math.min(delay + 300, 2_000_000_000)));
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') checkExpiry();
    });

    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [status, expiresAt]);

  return children;
}
