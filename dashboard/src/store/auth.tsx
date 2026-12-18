import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler } from '@/lib/api';
import type { UserDTO } from '@/lib/types';

const STORAGE_KEY = 'cleaning-plan-dashboard.session';
const EXPIRED_NOTICE = 'Your session expired. Sign in again.';

interface StoredSession {
  token: string;
  /** Unix epoch seconds at which the access token expires. */
  expiresAt: number;
  user: UserDTO;
}

interface AuthContextValue {
  status: 'authenticated' | 'unauthenticated';
  user: UserDTO | null;
  token: string | null;
  notice: string | null;
  clearNotice: () => void;
  login: (email: string, password: string) => Promise<void>;
  logout: (notice?: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredSession(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.token !== 'string' ||
      typeof parsed.expiresAt !== 'number' ||
      !parsed.user ||
      typeof parsed.user.id !== 'string' ||
      parsed.user.role !== 'admin'
    ) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (parsed.expiresAt * 1000 <= Date.now()) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return { token: parsed.token, expiresAt: parsed.expiresAt, user: parsed.user as UserDTO };
  } catch {
    window.localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

function writeStoredSession(session: StoredSession): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

function clearStoredSession(): void {
  window.localStorage.removeItem(STORAGE_KEY);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredSession | null>(() => readStoredSession());
  const [notice, setNotice] = useState<string | null>(null);

  const logout = useCallback((nextNotice?: string) => {
    clearStoredSession();
    setSession(null);
    if (nextNotice) setNotice(nextNotice);
  }, []);

  // Any 401 from an authenticated request ends the session.
  useEffect(() => {
    setUnauthorizedHandler(() => logout(EXPIRED_NOTICE));
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // Re-validate a restored session against the API; a 401 is handled above.
  const token = session?.token ?? null;
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .me(token)
      .then(({ user }) => {
        if (cancelled) return;
        if (user.role !== 'admin') {
          logout('This dashboard is for administrators only. Sign in with an admin account.');
          return;
        }
        setSession((current) => {
          if (!current || current.token !== token) return current;
          const next = { ...current, user };
          writeStoredSession(next);
          return next;
        });
      })
      .catch(() => {
        // 401s are handled by the global handler; transient network errors keep the local session.
      });
    return () => {
      cancelled = true;
    };
  }, [token, logout]);

  // Auto-logout exactly when the JWT expires.
  useEffect(() => {
    if (!session) return;
    const ms = session.expiresAt * 1000 - Date.now();
    if (ms <= 0) {
      logout(EXPIRED_NOTICE);
      return;
    }
    const timer = window.setTimeout(() => logout(EXPIRED_NOTICE), Math.min(ms, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [session, logout]);

  const login = useCallback(async (email: string, password: string) => {
    const result = await api.login(email, password);
    if (result.user.role !== 'admin') {
      throw new Error('This dashboard is for administrators only. Sign in with an admin account.');
    }
    const next: StoredSession = {
      token: result.session.access_token,
      expiresAt: result.session.expires_at,
      user: result.user,
    };
    writeStoredSession(next);
    setSession(next);
    setNotice(null);
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status: session ? 'authenticated' : 'unauthenticated',
      user: session?.user ?? null,
      token: session?.token ?? null,
      notice,
      clearNotice,
      login,
      logout,
    }),
    [session, notice, clearNotice, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
