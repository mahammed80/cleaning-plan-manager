import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { api, ApiError } from '../lib/api';
import { queryClient } from '../lib/queryClient';
import { deleteSecureItem, getSecureItem, setSecureItem } from '../lib/secureStorage';
import type { AuthResultDTO, UserDTO } from '../lib/types';

const SESSION_KEY = 'cleaningplan.session.v1';
const USER_KEY = 'cleaningplan.user.v1';

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  /** Unix epoch seconds at which the access token expires. */
  expiresAt: number;
}

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';
export type SignOutReason = 'manual' | 'expired';

interface AuthState {
  status: AuthStatus;
  user: UserDTO | null;
  session: StoredSession | null;
  /** Message shown on the sign-in screen after an automatic sign-out. */
  notice: string | null;
  hydrate: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signOut: (reason?: SignOutReason) => Promise<void>;
  validateSession: () => Promise<void>;
  clearNotice: () => void;
}

async function clearStoredAuth(): Promise<void> {
  await Promise.allSettled([deleteSecureItem(SESSION_KEY), AsyncStorage.removeItem(USER_KEY)]);
}

async function persistAuth(result: AuthResultDTO): Promise<StoredSession> {
  const session: StoredSession = {
    accessToken: result.session.access_token,
    refreshToken: result.session.refresh_token,
    expiresAt: result.session.expires_at,
  };
  await Promise.all([
    setSecureItem(SESSION_KEY, JSON.stringify(session)),
    AsyncStorage.setItem(USER_KEY, JSON.stringify(result.user)),
  ]);
  return session;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'loading',
  user: null,
  session: null,
  notice: null,

  hydrate: async () => {
    try {
      const [sessionRaw, userRaw] = await Promise.all([
        getSecureItem(SESSION_KEY),
        AsyncStorage.getItem(USER_KEY),
      ]);
      if (sessionRaw && userRaw) {
        const session = JSON.parse(sessionRaw) as StoredSession;
        const user = JSON.parse(userRaw) as UserDTO;
        // Auto-logout on expiry: an expired token is never restored, even offline.
        if (session.accessToken && session.expiresAt * 1000 > Date.now() + 1500) {
          set({ status: 'signedIn', session, user, notice: null });
          void get().validateSession();
          return;
        }
      }
    } catch {
      // Corrupt storage falls through to a clean sign-out.
    }
    await clearStoredAuth();
    const expired = get().session !== null;
    set({
      status: 'signedOut',
      session: null,
      user: null,
      notice: expired ? 'Your session expired. Sign in again.' : null,
    });
  },

  validateSession: async () => {
    const { status, session } = get();
    if (status !== 'signedIn' || !session) return;
    try {
      const { user } = await api.me(session.accessToken);
      if (get().session?.accessToken !== session.accessToken) return;
      set({ user });
      await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        await get().signOut('expired');
      }
      // Network failure or 5xx: the token has not expired yet, keep working offline.
    }
  },

  signIn: async (email, password) => {
    const result = await api.login(email, password);
    const session = await persistAuth(result);
    set({ status: 'signedIn', user: result.user, session, notice: null });
  },

  signUp: async (name, email, password) => {
    const result = await api.register(name, email, password);
    const session = await persistAuth(result);
    set({ status: 'signedIn', user: result.user, session, notice: null });
  },

  signOut: async (reason = 'manual') => {
    await clearStoredAuth();
    queryClient.clear();
    set({
      status: 'signedOut',
      user: null,
      session: null,
      notice: reason === 'expired' ? 'Your session expired. Sign in again.' : null,
    });
  },

  clearNotice: () => set({ notice: null }),
}));
