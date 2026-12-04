import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthBootstrapState, PublicUser } from '../types/domain';
import { apiRequest, setAuthToken } from '../lib/api';

interface AuthContextValue {
  user: PublicUser | null;
  bootstrap: AuthBootstrapState | null;
  loadingBootstrap: boolean;
  setSession: (user: PublicUser, token: string) => void;
  updateUserState: (user: PublicUser) => void;
  signOut: () => void;
  refreshBootstrap: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [bootstrap, setBootstrap] = useState<AuthBootstrapState | null>(null);
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);

  const refreshBootstrap = useCallback(async () => {
    try {
      const [state, meResult] = await Promise.allSettled([
        apiRequest<AuthBootstrapState>('/api/auth/bootstrap'),
        apiRequest<{ user: PublicUser }>('/api/auth/me'),
      ]);
      if (state.status === 'fulfilled') {
        setBootstrap(state.value);
      }
      if (meResult.status === 'fulfilled' && meResult.value?.user) {
        setUser(meResult.value.user);
      }
    } catch {
      // Keep previous state on transient network failure
    } finally {
      setLoadingBootstrap(false);
    }
  }, []);

  useEffect(() => {
    void refreshBootstrap();
  }, [refreshBootstrap]);

  const setSession = useCallback((nextUser: PublicUser, token: string) => {
    setAuthToken(token);
    setUser(nextUser);
  }, []);

  const updateUserState = useCallback((nextUser: PublicUser) => {
    setUser(nextUser);
  }, []);

  const signOut = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    void apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {
      // Ignore logout cleanup failure
    });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        bootstrap,
        loadingBootstrap,
        setSession,
        updateUserState,
        signOut,
        refreshBootstrap,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
