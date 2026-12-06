import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { UserRole } from '../../src/types/domain.ts';

export type RealtimeEventType =
  | 'presence:update'
  | 'submission:created'
  | 'submission:graded'
  | 'lab:updated'
  | 'curriculum:updated'
  | 'user:updated'
  | 'notification:updated'
  | 'student:activity';

export interface RealtimeEnvelope {
  type: RealtimeEventType;
  payload: Record<string, unknown>;
  timestamp: string;
}

interface ClientSessionMeta {
  ws: WebSocket;
  userId: string;
  role: UserRole;
  name: string;
  isAlive: boolean;
}

export interface RealtimeBroadcastTarget {
  userId?: string;
  roles?: UserRole[];
}

function parseCookieToken(cookieHeader: string | undefined): string {
  if (!cookieHeader) return '';
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === 'cyberlabs_session') {
      const val = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return '';
}

function extractUpgradeToken(req: IncomingMessage): string {
  try {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const queryToken = parsedUrl.searchParams.get('token');
    if (queryToken && queryToken.trim().length > 0) {
      return queryToken.trim();
    }
  } catch {
    // Ignore malformed URL
  }
  return parseCookieToken(req.headers.cookie);
}

const clients = new Set<ClientSessionMeta>();
let wss: WebSocketServer | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;

function getPresenceSnapshot(): {
  onlineCount: number;
  byRole: Record<UserRole, number>;
} {
  const uniqueUsers = new Map<string, UserRole>();
  for (const client of clients) {
    if (client.ws.readyState === WebSocket.OPEN) {
      uniqueUsers.set(client.userId, client.role);
    }
  }
  const byRole: Record<UserRole, number> = {
    student: 0,
    instructor: 0,
    admin: 0,
    super_admin: 0,
  };
  for (const role of uniqueUsers.values()) {
    byRole[role] += 1;
  }
  return {
    onlineCount: uniqueUsers.size,
    byRole,
  };
}

function sendEnvelope(ws: WebSocket, envelope: RealtimeEnvelope): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(envelope));
  }
}

export function broadcastRealtimeEvent(
  type: RealtimeEventType,
  payload: Record<string, unknown>,
  target?: RealtimeBroadcastTarget,
): void {
  const envelope: RealtimeEnvelope = {
    type,
    payload,
    timestamp: new Date().toISOString(),
  };

  for (const client of clients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (target) {
      const matchesUser = Boolean(target.userId && client.userId === target.userId);
      const matchesRole = Boolean(target.roles && target.roles.includes(client.role));
      if (!matchesUser && !matchesRole) continue;
    }
    sendEnvelope(client.ws, envelope);
  }
}

function broadcastPresence(): void {
  broadcastRealtimeEvent('presence:update', getPresenceSnapshot());
}

export function attachRealtimeServer(
  httpServer: HttpServer,
  deps: {
    verifyToken: (token: string) => { uid: string; role: UserRole; exp: number } | null;
    getActiveUser: (
      userId: string,
    ) => { id: string; role: UserRole; name: string; status: string } | null;
  },
): void {
  if (wss) return;

  wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
  });

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const token = extractUpgradeToken(req);
    const decoded = token ? deps.verifyToken(token) : null;
    const activeUser = decoded ? deps.getActiveUser(decoded.uid) : null;

    if (!activeUser || activeUser.status !== 'active') {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const meta: ClientSessionMeta = {
      ws,
      userId: activeUser.id,
      role: activeUser.role,
      name: activeUser.name,
      isAlive: true,
    };
    clients.add(meta);

    ws.on('pong', () => {
      meta.isAlive = true;
    });

    ws.on('close', () => {
      clients.delete(meta);
      broadcastPresence();
    });

    ws.on('error', () => {
      clients.delete(meta);
      broadcastPresence();
    });

    // Send immediate presence snapshot on connect and notify other sessions
    broadcastPresence();
  });

  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = setInterval(() => {
    let removed = false;
    for (const client of clients) {
      if (!client.isAlive) {
        clients.delete(client);
        client.ws.terminate();
        removed = true;
        continue;
      }
      client.isAlive = false;
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.ping();
      }
    }
    if (removed) {
      broadcastPresence();
    }
  }, 25000);

  wss.on('close', () => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    clients.clear();
    wss = null;
  });
}
