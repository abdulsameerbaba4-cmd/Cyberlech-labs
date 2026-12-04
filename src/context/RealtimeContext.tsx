import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { UserRole } from '../types/domain';
import { useAuth } from './AuthContext';
import { API_BASE_URL, getAuthToken } from '../lib/api';

function buildRealtimeWsUrl(token: string | null): string {
  const query = token ? `?token=${encodeURIComponent(token)}` : '';
  if (API_BASE_URL) {
    try {
      const parsed = new URL(API_BASE_URL);
      const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProtocol}//${parsed.host}/ws${query}`;
    } catch {
      // Fallback to current window host if VITE_API_BASE_URL is malformed
    }
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws${query}`;
}

export type RealtimeEventType =
  | 'presence:update'
  | 'submission:created'
  | 'submission:graded'
  | 'lab:updated'
  | 'curriculum:updated'
  | 'user:updated'
  | 'notification:updated';

export interface RealtimeEvent {
  type: RealtimeEventType;
  payload: Record<string, unknown>;
  timestamp: string;
}

type RealtimeListener = (event: RealtimeEvent) => void;

interface RealtimeContextValue {
  connected: boolean;
  onlineCount: number;
  byRole: Record<UserRole, number>;
  lastEvent: RealtimeEvent | null;
  subscribe: (listener: RealtimeListener) => () => void;
}

const EMPTY_ROLES: Record<UserRole, number> = {
  student: 0,
  instructor: 0,
  admin: 0,
  super_admin: 0,
};

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [connected, setConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(0);
  const [byRole, setByRole] = useState<Record<UserRole, number>>(EMPTY_ROLES);
  const [lastEvent, setLastEvent] = useState<RealtimeEvent | null>(null);

  const listenersRef = useRef<Set<RealtimeListener>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);

  const subscribe = useCallback((listener: RealtimeListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setConnected(false);
      setOnlineCount(0);
      setByRole(EMPTY_ROLES);
      return;
    }

    let cancelled = false;

    const connectSocket = () => {
      if (cancelled) return;
      const wsUrl = buildRealtimeWsUrl(getAuthToken());

      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (cancelled) {
          socket.close();
          return;
        }
        attemptRef.current = 0;
        setConnected(true);
      };

      socket.onmessage = (msg) => {
        try {
          const event = JSON.parse(String(msg.data)) as RealtimeEvent;
          if (!event || !event.type) return;

          if (event.type === 'presence:update') {
            const count = Number(event.payload?.onlineCount);
            if (!Number.isNaN(count)) setOnlineCount(count);
            const rolesPayload = event.payload?.byRole as Partial<Record<UserRole, number>> | undefined;
            if (rolesPayload) {
              setByRole({
                student: rolesPayload.student || 0,
                instructor: rolesPayload.instructor || 0,
                admin: rolesPayload.admin || 0,
                super_admin: rolesPayload.super_admin || 0,
              });
            }
          }

          setLastEvent(event);
          for (const listener of listenersRef.current) {
            listener(event);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        if (wsRef.current === socket) {
          wsRef.current = null;
        }
        setConnected(false);
        if (cancelled) return;

        const delayMs = Math.min(15000, 1000 * Math.pow(2, attemptRef.current));
        attemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(() => {
          connectSocket();
        }, delayMs);
      };

      socket.onerror = () => {
        // onclose handles reconnect backoff
      };
    };

    connectSocket();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setConnected(false);
    };
  }, [user?.id, user?.role]);

  return (
    <RealtimeContext.Provider
      value={{
        connected,
        onlineCount,
        byRole,
        lastEvent,
        subscribe,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) {
    throw new Error('useRealtime must be used inside RealtimeProvider');
  }
  return ctx;
}
