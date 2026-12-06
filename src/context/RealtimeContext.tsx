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
  | 'notification:updated'
  | 'student:activity';

export interface LiveStudentAction {
  id: string;
  studentId: string;
  studentName: string;
  studentPhone?: string;
  isDemo?: boolean;
  category: 'labs' | 'cases_challenges' | 'checkin_lessons';
  action: string;
  label: string;
  detail: string;
  templateKey?: string;
  labTitle?: string;
  command?: string;
  outcomeText?: string;
  outcomeTone?: 'emerald' | 'amber' | 'cyan' | 'red';
  timestamp: string;
}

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
  liveStudentActions: LiveStudentAction[];
  clearLiveStudentActions: () => void;
  subscribe: (listener: RealtimeListener) => () => void;
}

const EMPTY_ROLES: Record<UserRole, number> = {
  student: 0,
  instructor: 0,
  admin: 0,
  super_admin: 0,
};

function parseLiveStudentAction(event: RealtimeEvent): LiveStudentAction | null {
  if (event.type !== 'student:activity' || !event.payload) return null;
  const p = event.payload;
  const studentId = typeof p.studentId === 'string' ? p.studentId : '';
  const studentName = typeof p.studentName === 'string' ? p.studentName : '';
  const action = typeof p.action === 'string' ? p.action : '';
  const label = typeof p.label === 'string' ? p.label : '';
  const detail = typeof p.detail === 'string' ? p.detail : '';
  if (!studentId || !studentName || !action || !label) return null;

  const rawCategory = p.category;
  const category: LiveStudentAction['category'] =
    rawCategory === 'labs' || rawCategory === 'cases_challenges' || rawCategory === 'checkin_lessons'
      ? rawCategory
      : 'labs';

  const rawTone = p.outcomeTone;
  const outcomeTone: LiveStudentAction['outcomeTone'] =
    rawTone === 'emerald' || rawTone === 'amber' || rawTone === 'cyan' || rawTone === 'red'
      ? rawTone
      : undefined;

  return {
    id: typeof p.id === 'string' && p.id ? p.id : `rt-${action}-${studentId}-${event.timestamp}`,
    studentId,
    studentName,
    studentPhone: typeof p.studentPhone === 'string' ? p.studentPhone : undefined,
    isDemo: typeof p.isDemo === 'boolean' ? p.isDemo : undefined,
    category,
    action,
    label,
    detail,
    templateKey: typeof p.templateKey === 'string' ? p.templateKey : undefined,
    labTitle: typeof p.labTitle === 'string' ? p.labTitle : undefined,
    command: typeof p.command === 'string' ? p.command : undefined,
    outcomeText: typeof p.outcomeText === 'string' ? p.outcomeText : undefined,
    outcomeTone,
    timestamp: typeof p.timestamp === 'string' && p.timestamp ? p.timestamp : event.timestamp,
  };
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [connected, setConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(0);
  const [byRole, setByRole] = useState<Record<UserRole, number>>(EMPTY_ROLES);
  const [lastEvent, setLastEvent] = useState<RealtimeEvent | null>(null);
  const [liveStudentActions, setLiveStudentActions] = useState<LiveStudentAction[]>([]);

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

  const clearLiveStudentActions = useCallback(() => {
    setLiveStudentActions([]);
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
      setLiveStudentActions([]);
      return;
    }

    if (user.role !== 'admin' && user.role !== 'super_admin') {
      setLiveStudentActions([]);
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
          } else if (event.type === 'student:activity') {
            const parsedAction = parseLiveStudentAction(event);
            if (parsedAction) {
              setLiveStudentActions((prev) => {
                if (prev.some((item) => item.id === parsedAction.id)) {
                  return prev;
                }
                return [parsedAction, ...prev].slice(0, 100);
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
        liveStudentActions,
        clearLiveStudentActions,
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
