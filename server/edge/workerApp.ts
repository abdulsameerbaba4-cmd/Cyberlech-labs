import type {
  AuthBootstrapState,
  Challenge,
  DailyLabAssignment,
  InvestigationCase,
  LabEnvironmentKey,
  PublicUser,
  UserRole,
} from '../../src/types/domain.ts';
import type { StoredDailyLabAssignment } from '../db/dailyLabsSeed.ts';
import {
  createInitialSeedState,
  type DatabaseState,
  type StoredCase,
  type StoredChallenge,
  type StoredUser,
} from '../db/seedData.ts';
import {
  loadStateFromSupabase,
  reconcileDatabaseStateWithSeed,
  resolveSupabaseCredentials,
  saveStateToSupabase,
} from '../db/supabaseAdapter.ts';
import { GoogleGenAI, ThinkingLevel } from '@google/genai/web';
import { labProvider } from '../labs/labProvider.ts';
import {
  buildMentorPrompts,
  MENTOR_MODEL_NAME,
  type MentorHintLevel,
  type MentorHistoryTurn,
} from '../labs/labMentorShared.ts';

export interface EdgeEnv {
  ASSETS?: { fetch(request: Request): Promise<Response> };
  BACKEND_ORIGIN?: string;
  SESSION_SECRET?: string;
  ADMIN_ACCESS_CODE?: string;
  ADMIN_BOOTSTRAP_SECRET?: string;
  GEMINI_API_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

interface CfWebSocket extends WebSocket {
  accept(): void;
}

declare const WebSocketPair: {
  new (): { 0: WebSocket; 1: CfWebSocket };
};

interface TokenPayload {
  uid: string;
  role: UserRole;
  exp: number;
}

interface SocketEntry {
  ws: CfWebSocket;
  userId: string;
  role: UserRole;
}

let edgeDb: DatabaseState | null = null;
const ephemeralKeyBytes = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(32)));
const socketClients = new Set<SocketEntry>();

async function ensureEdgeDb(env: EdgeEnv, forceRefresh = false): Promise<DatabaseState> {
  const creds = resolveSupabaseCredentials(env);
  if (creds) {
    if (!edgeDb || forceRefresh) {
      const remoteState = await loadStateFromSupabase(creds);
      if (remoteState) {
        edgeDb = remoteState;
      } else if (!edgeDb) {
        edgeDb = createInitialSeedState();
        reconcileDatabaseStateWithSeed(edgeDb, true);
        await saveStateToSupabase(edgeDb, creds);
      } else {
        reconcileDatabaseStateWithSeed(edgeDb, true);
      }
    }
    return edgeDb;
  }

  if (!edgeDb) {
    edgeDb = createInitialSeedState();
  }
  reconcileDatabaseStateWithSeed(edgeDb, false);
  return edgeDb;
}

function cleanText(input: unknown, maxLen = 500): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/[^\d]/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function sanitizeUser(user: StoredUser, includePhone = false): PublicUser {
  const { passwordHash: _pw, phoneNumber, ...rest } = user;
  const normalized = {
    ...rest,
    completedLabKeys: Array.isArray(rest.completedLabKeys) ? rest.completedLabKeys : [],
    completedDailyLabIds: Array.isArray(rest.completedDailyLabIds)
      ? rest.completedDailyLabIds
      : [],
  };
  return {
    ...normalized,
    ...(includePhone ? { phoneNumber } : {}),
  };
}

function stripChallengeAnswer(ch: StoredChallenge): Challenge {
  const { expectedAnswer: _hidden, ...safe } = ch;
  return safe;
}

function stripCaseAnswers(c: StoredCase): InvestigationCase {
  const { questionAnswers: _hidden, ...safe } = c;
  return safe;
}

function stripDailyLabForStudent(day: StoredDailyLabAssignment): DailyLabAssignment {
  const { acceptedAnswers: _answers, answerExplanation: _explanation, ...safe } = day;
  if (!day.enabled) {
    return {
      ...safe,
      steps: [],
      taskPrompt: 'Locked by Administrator — this day will unlock when enabled for your cohort.',
      hint: '',
    };
  }
  return safe;
}

function normalizeDailyAnswer(value: string): string {
  return value.trim().replace(/^['"`]+|['"`]+$/g, '').trim().toLowerCase();
}

function appendAuditLog(
  db: DatabaseState,
  actor: { id: string; name: string; role: UserRole | 'anonymous' },
  action: string,
  targetType: string,
  targetId: string,
  detail: string,
): void {
  db.auditLogs.unshift({
    id: `audit-${crypto.randomUUID().slice(0, 8)}`,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action,
    targetType,
    targetId,
    detail,
    timestamp: new Date().toISOString(),
  });
  if (db.auditLogs.length > 250) {
    db.auditLogs.length = 250;
  }
}

function validatePasswordStrength(password: string, requireStrong: boolean): string | null {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!requireStrong) return null;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigitOrSymbol = /[0-9!@#$%^&*(),.?":{}|<>_\-+=]/.test(password);
  if (!hasUpper || !hasLower || !hasDigitOrSymbol) {
    return 'Password must include uppercase, lowercase, and a number or symbol.';
  }
  return null;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function getHmacKey(env: EdgeEnv): Promise<CryptoKey> {
  const secretStr = env.SESSION_SECRET?.trim();
  const rawBytes =
    secretStr && secretStr.length >= 16
      ? new TextEncoder().encode(secretStr)
      : ephemeralKeyBytes;
  return crypto.subtle.importKey(
    'raw',
    rawBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

async function hashPasswordEdge(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return `pbkdf2:${bytesToHex(salt)}:${bytesToHex(new Uint8Array(derived))}`;
}

async function verifyPasswordEdge(password: string, storedHash: string | null): Promise<boolean> {
  if (!storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const [, saltHex, keyHex] = parts;
  if (!saltHex || !keyHex) return false;
  try {
    const salt = hexToBytes(saltHex);
    const expected = hexToBytes(keyHex);
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const derived = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt,
          iterations: 100_000,
          hash: 'SHA-256',
        },
        keyMaterial,
        expected.length * 8,
      ),
    );
    return timingSafeEqualBytes(expected, derived);
  } catch {
    return false;
  }
}

async function issueSessionTokenEdge(user: PublicUser, env: EdgeEnv): Promise<string> {
  const payload: TokenPayload = {
    uid: user.id,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await getHmacKey(env);
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded));
  return `${encoded}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

async function verifySessionTokenEdge(token: string, env: EdgeEnv): Promise<TokenPayload | null> {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  try {
    const key = await getHmacKey(env);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      fromBase64Url(sig),
      new TextEncoder().encode(encoded),
    );
    if (!valid) return null;
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded))) as TokenPayload;
    if (!parsed.uid || !parsed.role || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const out: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function makeSessionCookie(request: Request, token: string, maxAgeSeconds: number): string {
  const isHttps = new URL(request.url).protocol === 'https:';
  const parts = [
    `cyberlabs_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  return parts.join('; ');
}

async function getRequestUser(
  request: Request,
  env: EdgeEnv,
  db: DatabaseState,
): Promise<StoredUser | null> {
  const authHeader = request.headers.get('authorization');
  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(request.headers.get('cookie'));
    token = cookies.cyberlabs_session || '';
  }
  if (!token) return null;
  const payload = await verifySessionTokenEdge(token, env);
  if (!payload) return null;
  const user = db.users.find((u) => u.id === payload.uid);
  if (!user || user.status !== 'active') return null;
  return user;
}

function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}

async function parseJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await request.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function buildPresencePayload(): Record<string, unknown> {
  const byRole: Record<UserRole, number> = {
    student: 0,
    instructor: 0,
    admin: 0,
    super_admin: 0,
  };
  const uniqueUsers = new Set<string>();
  for (const client of socketClients) {
    if (!uniqueUsers.has(client.userId)) {
      uniqueUsers.add(client.userId);
      byRole[client.role] = (byRole[client.role] || 0) + 1;
    }
  }
  return {
    onlineCount: uniqueUsers.size,
    connectionCount: socketClients.size,
    byRole,
  };
}

function broadcastEdgeEvent(
  type: string,
  payload: Record<string, unknown>,
  target?: { userId?: string; roles?: UserRole[] },
): void {
  const frame = JSON.stringify({
    type,
    payload,
    timestamp: new Date().toISOString(),
  });
  for (const client of socketClients) {
    if (target) {
      const userMatch = target.userId && client.userId === target.userId;
      const roleMatch = target.roles && target.roles.includes(client.role);
      if (!userMatch && !roleMatch) continue;
    }
    try {
      client.ws.send(frame);
    } catch {
      socketClients.delete(client);
    }
  }
}

function emitStudentActivityEdge(
  actor: StoredUser,
  params: {
    id?: string;
    category: 'labs' | 'cases_challenges' | 'checkin_lessons';
    action: string;
    label: string;
    detail: string;
    templateKey?: string;
    labTitle?: string;
    command?: string;
    outcomeText?: string;
    outcomeTone?: 'emerald' | 'amber' | 'cyan' | 'red';
  },
): void {
  if (actor.role !== 'student') return;
  const timestamp = new Date().toISOString();
  broadcastEdgeEvent(
    'student:activity',
    {
      id: params.id || `rt-${globalThis.crypto.randomUUID().slice(0, 12)}`,
      studentId: actor.id,
      studentName: actor.name,
      studentPhone: actor.phoneNumber || '',
      isDemo: actor.isDemo,
      category: params.category,
      action: params.action,
      label: params.label,
      detail: params.detail,
      templateKey: params.templateKey,
      labTitle: params.labTitle,
      command: params.command,
      outcomeText: params.outcomeText,
      outcomeTone: params.outcomeTone,
      timestamp,
    },
    { roles: ['admin', 'super_admin'] },
  );
}

async function handleWebSocketUpgrade(
  request: Request,
  env: EdgeEnv,
  db: DatabaseState,
): Promise<Response> {
  if (typeof WebSocketPair === 'undefined') {
    return jsonResponse(
      { error: 'WebSocket upgrades require the Node.js HTTP/WS host or Cloudflare Workers.' },
      426,
    );
  }
  const url = new URL(request.url);
  const queryToken = url.searchParams.get('token') || '';
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = queryToken || cookies.cyberlabs_session || '';
  const payload = token ? await verifySessionTokenEdge(token, env) : null;
  const user = payload ? db.users.find((u) => u.id === payload.uid) : undefined;

  const pair = new WebSocketPair();
  const clientWs = pair[0];
  const serverWs = pair[1];
  serverWs.accept();

  if (!user || user.status !== 'active') {
    serverWs.close(4001, 'Authentication required');
    return new Response(null, { status: 101, webSocket: clientWs } as ResponseInit);
  }

  const entry: SocketEntry = { ws: serverWs, userId: user.id, role: user.role };
  socketClients.add(entry);
  broadcastEdgeEvent('presence:update', buildPresencePayload());

  serverWs.addEventListener('message', (evt) => {
    try {
      const raw = String(evt.data || '');
      if (raw === 'ping') {
        serverWs.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
      }
    } catch {
      // ignore malformed frame
    }
  });

  serverWs.addEventListener('close', () => {
    socketClients.delete(entry);
    broadcastEdgeEvent('presence:update', buildPresencePayload());
  });

  return new Response(null, { status: 101, webSocket: clientWs } as ResponseInit);
}

const READONLY_POST_PATHS = new Set([
  '/api/auth/logout',
  '/api/labs/command',
  '/api/labs/mentor',
]);

export async function handleWorkerApi(request: Request, env: EdgeEnv): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  if (path === '/api/health' && method === 'GET') {
    return jsonResponse({ ok: true, service: 'HMA_CyberTech Labs API' });
  }

  const creds = resolveSupabaseCredentials(env);
  const db = await ensureEdgeDb(env, Boolean(creds));

  if (path === '/ws') {
    if (request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      return handleWebSocketUpgrade(request, env, db);
    }
    return jsonResponse({ error: 'Expected WebSocket upgrade.' }, 426);
  }

  const response = await routeWorkerApi(request, env, db, path, method);

  const isMutatingMethod = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method);
  const isReadonlyPost =
    method === 'POST' && (READONLY_POST_PATHS.has(path) || path.endsWith('/practice-check'));

  if (creds && isMutatingMethod && !isReadonlyPost && response.status < 400) {
    edgeDb = db;
    await saveStateToSupabase(db, creds);
  }

  return response;
}

async function routeWorkerApi(
  request: Request,
  env: EdgeEnv,
  db: DatabaseState,
  path: string,
  method: string,
): Promise<Response> {

  if (path === '/api/public/overview' && method === 'GET') {
    const demoAccounts = db.settings.demoPreviewEnabled
      ? db.users
          .filter(
            (u) =>
              u.isDemo &&
              u.status === 'active' &&
              (u.role === 'student' || u.role === 'admin'),
          )
          .map((u) => ({
            id: u.id,
            name: u.name,
            role: u.role,
            organization: u.organization,
            isDemo: true,
          }))
      : [];

    return jsonResponse({
      tracks: db.tracks,
      coursesCount: db.courses.filter((c) => c.published).length,
      challengesCount: db.challenges.length,
      casesCount: db.cases.length,
      labTemplates: db.labTemplates.filter((l) => l.enabled),
      demoAccounts,
    });
  }

  if (path === '/api/auth/bootstrap' && method === 'GET') {
    const adminAccountPasswordConfigured = db.users.some(
      (u) =>
        (u.role === 'admin' || u.role === 'super_admin') &&
        u.status === 'active' &&
        Boolean(u.passwordHash),
    );
    const state: AuthBootstrapState = {
      superAdminClaimed: db.superAdminClaimed,
      bootstrapSecretConfigured: Boolean(env.ADMIN_BOOTSTRAP_SECRET?.trim()),
      adminPasscodeRequired: Boolean(env.ADMIN_ACCESS_CODE?.trim()),
      adminAccountPasswordConfigured,
      demoPreviewEnabled: db.settings.demoPreviewEnabled,
      allowSelfRegistration: db.settings.allowSelfRegistration,
      databaseDriver: db.settings.databaseDriver,
    };
    return jsonResponse(state);
  }

  if (path === '/api/auth/checkin' && method === 'POST') {
    const body = await parseJsonBody(request);
    const name = cleanText(body.name, 120);
    const phoneNumber = cleanText(body.phoneNumber, 40);

    if (name.length < 2) {
      return jsonResponse({ error: 'Please enter your full name (at least 2 characters).' }, 400);
    }
    if (!isValidPhone(phoneNumber)) {
      return jsonResponse({ error: 'Please enter a valid phone number (7 to 15 digits).' }, 400);
    }

    const normalizedDigits = phoneNumber.replace(/[^\d]/g, '');
    let user = db.users.find(
      (u) => !u.isDemo && (u.phoneNumber || '').replace(/[^\d]/g, '') === normalizedDigits,
    );

    if (user) {
      if (user.status !== 'active') {
        return jsonResponse({ error: 'This profile is currently suspended by an administrator.' }, 403);
      }
      user.name = name;
      user.phoneNumber = phoneNumber;
    } else {
      user = {
        id: `user-${crypto.randomUUID().slice(0, 8)}`,
        name,
        email: `learner-${normalizedDigits.slice(-4)}@cohort.local`,
        phoneNumber,
        role: 'student',
        status: 'active',
        isDemo: false,
        batchIds: ['batch-alpha'],
        bio: 'Cybersecurity learner checked in via Name & Phone verification.',
        organization: 'Cyber Defense Cohort',
        totalScore: 0,
        completedLessonIds: [],
        completedLabKeys: [],
        completedDailyLabIds: [],
        createdAt: new Date().toISOString(),
        passwordHash: null,
      };
      db.users.push(user);
      db.notifications.unshift({
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        userId: user.id,
        title: 'Welcome to HMA_CyberTech Labs',
        message: 'Explore the Case Investigation Centre or start with Track 1.',
        category: 'curriculum',
        read: false,
        createdAt: new Date().toISOString(),
      });
    }

    appendAuditLog(
      db,
      { id: user.id, name: user.name, role: user.role },
      'LEARNER_CHECKIN',
      'user',
      user.id,
      `Learner checked in (${user.name}). Phone number recorded for Admin visibility only.`,
    );

    const publicUser = sanitizeUser(user, true);
    const token = await issueSessionTokenEdge(publicUser, env);
    broadcastEdgeEvent(
      'user:updated',
      { userId: user.id, action: 'checkin' },
      { roles: ['admin', 'super_admin', 'instructor'] },
    );
    emitStudentActivityEdge(user, {
      category: 'checkin_lessons',
      action: 'checkin',
      label: 'Learner Check-In',
      detail: `Checked into portal (${user.name})`,
      outcomeText: 'Online',
      outcomeTone: 'emerald',
    });
    return jsonResponse(
      { user: publicUser, token },
      200,
      { 'set-cookie': makeSessionCookie(request, token, 43200) },
    );
  }

  if (path === '/api/auth/admin-login' && method === 'POST') {
    const body = await parseJsonBody(request);
    const adminName = cleanText(body.name, 120);
    const secret = cleanText(body.password || body.passcode, 160);
    const configuredCode = (env.ADMIN_ACCESS_CODE || '').trim();

    if (adminName.length < 2) {
      return jsonResponse({ error: 'Enter your administrator username.' }, 400);
    }

    const matchedAdmin = db.users.find(
      (u) =>
        (u.role === 'admin' || u.role === 'super_admin') &&
        u.status === 'active' &&
        (u.name.toLowerCase() === adminName.toLowerCase() ||
          u.email.toLowerCase() === adminName.toLowerCase()),
    );
    const anyAdminHasPassword = db.users.some(
      (u) =>
        (u.role === 'admin' || u.role === 'super_admin') &&
        u.status === 'active' &&
        Boolean(u.passwordHash),
    );

    let authenticatedAdmin: StoredUser | null = null;
    if (matchedAdmin?.passwordHash) {
      const ok = secret ? await verifyPasswordEdge(secret, matchedAdmin.passwordHash) : false;
      if (!ok) {
        return jsonResponse({ error: 'Invalid administrator username or password.' }, 403);
      }
      authenticatedAdmin = matchedAdmin;
    } else if (configuredCode.length > 0) {
      const a = new TextEncoder().encode(secret);
      const b = new TextEncoder().encode(configuredCode);
      if (!timingSafeEqualBytes(a, b)) {
        return jsonResponse({ error: 'Invalid administrator access code.' }, 403);
      }
      authenticatedAdmin =
        matchedAdmin ||
        db.users.find((u) => u.id === 'demo-admin' && u.status === 'active') ||
        db.users.find((u) => (u.role === 'admin' || u.role === 'super_admin') && u.status === 'active') ||
        null;
    } else if (anyAdminHasPassword) {
      return jsonResponse({ error: 'Invalid administrator username or password.' }, 403);
    } else {
      return jsonResponse(
        { error: 'No administrator password configured yet. Use First-Run Admin Setup below to create one.' },
        403,
      );
    }

    if (!authenticatedAdmin) {
      return jsonResponse({ error: 'No active administrator profile available.' }, 404);
    }

    const publicUser = sanitizeUser(authenticatedAdmin, true);
    const token = await issueSessionTokenEdge(publicUser, env);
    return jsonResponse(
      { user: publicUser, token },
      200,
      { 'set-cookie': makeSessionCookie(request, token, 43200) },
    );
  }

  if (path === '/api/auth/admin-setup' && method === 'POST') {
    const body = await parseJsonBody(request);
    const configuredCode = (env.ADMIN_ACCESS_CODE || '').trim();
    const anyAdminHasPassword = db.users.some(
      (u) =>
        (u.role === 'admin' || u.role === 'super_admin') &&
        u.status === 'active' &&
        Boolean(u.passwordHash),
    );

    if (configuredCode.length > 0 || anyAdminHasPassword) {
      return jsonResponse({ error: 'Administrator credentials are already configured.' }, 403);
    }

    const name = cleanText(body.name, 120);
    const password = typeof body.password === 'string' ? body.password : '';
    if (name.length < 2) {
      return jsonResponse({ error: 'Enter an administrator username (at least 2 characters).' }, 400);
    }
    const strengthErr = validatePasswordStrength(password, db.settings.requireStrongPasswords);
    if (strengthErr) {
      return jsonResponse({ error: strengthErr }, 400);
    }

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'admin';
    const created: StoredUser = {
      id: `admin-${slug}-${crypto.randomUUID().slice(0, 6)}`,
      name,
      email: `${slug}@cyberlabs.local`,
      phoneNumber: '',
      role: 'admin',
      status: 'active',
      isDemo: false,
      batchIds: [],
      bio: 'Platform Administrator provisioned via initial setup.',
      organization: 'CyberDefense Operations',
      totalScore: 0,
      completedLessonIds: [],
      completedLabKeys: [],
      completedDailyLabIds: [],
      createdAt: new Date().toISOString(),
      passwordHash: await hashPasswordEdge(password),
    };
    db.users.push(created);

    const publicUser = sanitizeUser(created, true);
    const token = await issueSessionTokenEdge(publicUser, env);
    return jsonResponse(
      { user: publicUser, token },
      201,
      { 'set-cookie': makeSessionCookie(request, token, 43200) },
    );
  }

  if (path === '/api/auth/demo-session' && method === 'POST') {
    if (!db.settings.demoPreviewEnabled) {
      return jsonResponse({ error: 'Demonstration preview mode is disabled in platform settings.' }, 403);
    }
    const body = await parseJsonBody(request);
    const demoUserId = cleanText(body.userId, 80);
    const user = db.users.find((u) => u.id === demoUserId && u.isDemo && u.status === 'active');
    if (!user) {
      return jsonResponse({ error: 'Demonstration profile not found.' }, 404);
    }
    const publicUser = sanitizeUser(user, user.role === 'admin' || user.role === 'super_admin');
    const token = await issueSessionTokenEdge(publicUser, env);
    return jsonResponse(
      { user: publicUser, token },
      200,
      { 'set-cookie': makeSessionCookie(request, token, 43200) },
    );
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    return jsonResponse(
      { ok: true },
      200,
      { 'set-cookie': makeSessionCookie(request, '', 0) },
    );
  }

  // Protected routes below require verified session
  const currentUser = await getRequestUser(request, env, db);
  if (!currentUser) {
    return jsonResponse({ error: 'Authentication required. Please sign in.' }, 401);
  }

  if (path === '/api/auth/me' && method === 'GET') {
    return jsonResponse({ user: sanitizeUser(currentUser, true) });
  }

  if (path === '/api/auth/profile' && method === 'PATCH') {
    const body = await parseJsonBody(request);
    const name = cleanText(body.name, 120);
    const bio = cleanText(body.bio, 500);
    const organization = cleanText(body.organization, 120);
    const phoneNumber = cleanText(body.phoneNumber, 40);
    if (name.length < 2) {
      return jsonResponse({ error: 'Name must be at least 2 characters.' }, 400);
    }
    currentUser.name = name;
    currentUser.bio = bio;
    currentUser.organization = organization || currentUser.organization;
    if (phoneNumber && isValidPhone(phoneNumber)) {
      currentUser.phoneNumber = phoneNumber;
    }
    broadcastEdgeEvent('user:updated', { userId: currentUser.id, action: 'profile' });
    return jsonResponse({ user: sanitizeUser(currentUser, true) });
  }

  // Student Workspace
  if (path === '/api/student/workspace' && method === 'GET') {
    const publishedCourses = db.courses.filter((c) => c.published);
    const publishedCourseIds = new Set(publishedCourses.map((c) => c.id));

    const leaderboard = db.users
      .filter((u) => u.role === 'student' && u.status === 'active')
      .sort((a, b) => b.totalScore - a.totalScore)
      .slice(0, 15)
      .map((u, idx) => ({
        rank: idx + 1,
        id: u.id,
        name: u.name,
        organization: u.organization,
        totalScore: u.totalScore,
        completedLessons: u.completedLessonIds.length,
        isDemo: u.isDemo,
      }));

    const startedSet = new Set<LabEnvironmentKey>();
    for (const log of db.auditLogs) {
      if (log.actorId === currentUser.id && log.action === 'DEMO_LAB_STARTED') {
        startedSet.add(log.targetId as LabEnvironmentKey);
      }
    }
    const enabledTemplates = db.labTemplates.filter((t) => t.enabled);
    for (const tpl of enabledTemplates) {
      if (labProvider.getSession(currentUser.id, tpl.key)) {
        startedSet.add(tpl.key);
      }
    }

    return jsonResponse({
      tracks: db.tracks,
      courses: publishedCourses,
      modules: db.modules.filter((m) => publishedCourseIds.has(m.courseId)),
      lessons: db.lessons.filter((l) => publishedCourseIds.has(l.courseId)),
      challenges: db.challenges.map(stripChallengeAnswer),
      cases: db.cases.map(stripCaseAnswers),
      submissions: db.submissions.filter((s) => s.userId === currentUser.id),
      leaderboard,
      certificates: db.certificates.filter((c) => c.userId === currentUser.id),
      notifications: db.notifications.filter((n) => n.userId === currentUser.id),
      batches: db.batches.filter((b) => currentUser.batchIds.includes(b.id)),
      labTemplates: enabledTemplates,
      startedLabKeys: Array.from(startedSet),
      dailyLabs: (db.dailyLabs || [])
        .slice()
        .sort((a, b) => a.dayNumber - b.dayNumber)
        .map(stripDailyLabForStudent),
    });
  }

  const lessonToggleMatch = path.match(/^\/api\/student\/lessons\/([^/]+)\/toggle$/);
  if (lessonToggleMatch && method === 'POST') {
    const lessonId = decodeURIComponent(lessonToggleMatch[1]);
    const lesson = db.lessons.find((l) => l.id === lessonId);
    if (!lesson) return jsonResponse({ error: 'Lesson not found.' }, 404);
    const exists = currentUser.completedLessonIds.includes(lessonId);
    if (exists) {
      currentUser.completedLessonIds = currentUser.completedLessonIds.filter((id) => id !== lessonId);
      currentUser.totalScore = Math.max(0, currentUser.totalScore - 20);
    } else {
      currentUser.completedLessonIds.push(lessonId);
      currentUser.totalScore += 20;
      appendAuditLog(
        db,
        { id: currentUser.id, name: currentUser.name, role: currentUser.role },
        'LESSON_COMPLETED',
        'lesson',
        lesson.id,
        `Completed lesson "${lesson.title}" (+20 pts).`,
      );
    }
    broadcastEdgeEvent(
      'user:updated',
      { userId: currentUser.id, action: 'lesson_toggled', lessonId },
      { userId: currentUser.id, roles: ['instructor', 'admin', 'super_admin'] },
    );
    if (!exists) {
      emitStudentActivityEdge(currentUser, {
        category: 'checkin_lessons',
        action: 'lesson_completed',
        label: 'Lesson Completed',
        detail: `Completed lesson "${lesson.title}"`,
        outcomeText: '+20 pts',
        outcomeTone: 'emerald',
      });
    }
    return jsonResponse({ completed: !exists, user: sanitizeUser(currentUser) });
  }

  const labCompleteMatch = path.match(/^\/api\/student\/labs\/([^/]+)\/complete$/);
  if (labCompleteMatch && method === 'POST') {
    const templateKey = cleanText(decodeURIComponent(labCompleteMatch[1]), 40) as LabEnvironmentKey;
    const template = db.labTemplates.find((t) => t.key === templateKey && t.enabled);
    if (!template) return jsonResponse({ error: 'Lab environment not found or disabled.' }, 404);
    const current = Array.isArray(currentUser.completedLabKeys) ? currentUser.completedLabKeys : [];
    const exists = current.includes(templateKey);
    if (exists) {
      currentUser.completedLabKeys = current.filter((k) => k !== templateKey);
      currentUser.totalScore = Math.max(0, currentUser.totalScore - 25);
    } else {
      currentUser.completedLabKeys = [...current, templateKey];
      currentUser.totalScore += 25;
      appendAuditLog(
        db,
        { id: currentUser.id, name: currentUser.name, role: currentUser.role },
        'DEMO_LAB_COMPLETED',
        'lab',
        templateKey,
        `Marked simulated ${template.title} as completed (+25 pts).`,
      );
    }
    broadcastEdgeEvent(
      'lab:updated',
      { userId: currentUser.id, templateKey, completed: !exists },
      { userId: currentUser.id, roles: ['instructor', 'admin', 'super_admin'] },
    );
    emitStudentActivityEdge(currentUser, {
      category: 'labs',
      action: exists ? 'lab_reopened' : 'lab_completed',
      label: exists ? 'Lab Reopened' : 'Lab Completed',
      detail: exists ? `Unmarked ${template.title}` : `Completed ${template.title}`,
      templateKey,
      labTitle: template.title,
      outcomeText: exists ? 'Reopened' : '+25 pts',
      outcomeTone: exists ? 'amber' : 'emerald',
    });
    return jsonResponse({ completed: !exists, user: sanitizeUser(currentUser) });
  }

  const dailyLabSubmitMatch = path.match(/^\/api\/student\/daily-labs\/([^/]+)\/submit$/);
  if (dailyLabSubmitMatch && method === 'POST') {
    const dayId = cleanText(decodeURIComponent(dailyLabSubmitMatch[1]), 40);
    const day = (db.dailyLabs || []).find((d) => d.id === dayId);
    if (!day) {
      return jsonResponse({ error: 'Daily lab assignment not found.' }, 404);
    }
    if (!day.enabled) {
      return jsonResponse(
        { error: `Day ${day.dayNumber} is currently locked by an administrator.` },
        403,
      );
    }

    const body = await parseJsonBody(request);
    const rawAnswer = cleanText(body.answer, 200);
    if (!rawAnswer) {
      return jsonResponse({ error: 'Enter an answer before submitting.' }, 400);
    }

    const normalizedSubmission = normalizeDailyAnswer(rawAnswer);
    const isMatch = day.acceptedAnswers.some(
      (accepted) => normalizeDailyAnswer(accepted) === normalizedSubmission,
    );

    if (!isMatch) {
      return jsonResponse({
        correct: false,
        alreadyCompleted: false,
        pointsAwarded: 0,
        message: 'Answer did not match yet. Run the command in the steps or open the hint.',
      });
    }

    const completedIds = Array.isArray(currentUser.completedDailyLabIds)
      ? currentUser.completedDailyLabIds
      : [];
    const alreadyCompleted = completedIds.includes(day.id);

    if (!alreadyCompleted) {
      currentUser.completedDailyLabIds = [...completedIds, day.id];
      currentUser.totalScore += day.points;
      appendAuditLog(
        db,
        { id: currentUser.id, name: currentUser.name, role: currentUser.role },
        'DAILY_LAB_COMPLETED',
        'daily_lab',
        day.id,
        `Solved Day ${day.dayNumber}: "${day.title}" (+${day.points} pts).`,
      );
      broadcastEdgeEvent(
        'user:updated',
        { userId: currentUser.id, action: 'daily_lab_completed', dayId: day.id },
        { userId: currentUser.id, roles: ['instructor', 'admin', 'super_admin'] },
      );
      emitStudentActivityEdge(currentUser, {
        category: 'labs',
        action: 'daily_lab_completed',
        label: 'Daily Lab Solved',
        detail: `Day ${day.dayNumber} · ${day.title}`,
        templateKey: day.recommendedLab,
        outcomeText: `+${day.points} pts`,
        outcomeTone: 'emerald',
      });
    }

    return jsonResponse({
      correct: true,
      alreadyCompleted,
      pointsAwarded: alreadyCompleted ? 0 : day.points,
      message: alreadyCompleted
        ? `Day ${day.dayNumber} answer verified (points previously awarded).`
        : `Correct! Day ${day.dayNumber} solved (+${day.points} pts).`,
      user: sanitizeUser(currentUser),
    });
  }

  const challengeSubmitMatch = path.match(/^\/api\/student\/challenges\/([^/]+)\/submit$/);
  if (challengeSubmitMatch && method === 'POST') {
    const challengeId = decodeURIComponent(challengeSubmitMatch[1]);
    const challenge = db.challenges.find((c) => c.id === challengeId);
    if (!challenge) return jsonResponse({ error: 'Challenge not found.' }, 404);
    const body = await parseJsonBody(request);
    const submittedFlag = cleanText(body.answer, 200);
    const hintsUsed = Math.max(0, Math.min(3, Number(body.hintsUsed) || 0));
    if (!submittedFlag) return jsonResponse({ error: 'Enter an answer before submitting.' }, 400);

    const alreadyPassed = db.submissions.some(
      (s) =>
        s.userId === currentUser.id &&
        s.targetType === 'challenge' &&
        s.targetId === challenge.id &&
        s.status === 'passed',
    );
    const isMatch = submittedFlag.trim().toLowerCase() === challenge.expectedAnswer.trim().toLowerCase();
    const penalty = hintsUsed * 10;
    const scoreAwarded = isMatch ? Math.max(20, challenge.points - penalty) : 0;

    const submission = {
      id: `sub-${crypto.randomUUID().slice(0, 8)}`,
      userId: currentUser.id,
      userName: currentUser.name,
      targetType: 'challenge' as const,
      targetId: challenge.id,
      targetTitle: challenge.title,
      answerPayload: { flag: submittedFlag },
      reportText: '',
      hintsUsed,
      scoreAwarded: isMatch && !alreadyPassed ? scoreAwarded : 0,
      maxScore: challenge.points,
      status: isMatch ? ('passed' as const) : ('incorrect' as const),
      feedback: isMatch
        ? alreadyPassed
          ? 'Correct answer verified (points previously awarded).'
          : `Correct answer verified. Awarded ${scoreAwarded} points.`
        : 'Answer does not match expected solution. Review the prompt or unlock a hint.',
      evaluatedBy: 'system',
      submittedAt: new Date().toISOString(),
      evaluatedAt: new Date().toISOString(),
      isDemo: currentUser.isDemo,
    };

    db.submissions.unshift(submission);
    if (isMatch && !alreadyPassed) currentUser.totalScore += scoreAwarded;
    appendAuditLog(
      db,
      { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      'CHALLENGE_SUBMITTED',
      'challenge',
      challenge.id,
      `Submitted challenge "${challenge.title}" -> ${submission.status}.`,
    );
    broadcastEdgeEvent(
      'submission:created',
      {
        submissionId: submission.id,
        targetType: 'challenge',
        targetId: challenge.id,
        targetTitle: challenge.title,
        userId: currentUser.id,
        userName: currentUser.name,
        status: submission.status,
      },
      { userId: currentUser.id, roles: ['instructor', 'admin', 'super_admin'] },
    );
    emitStudentActivityEdge(currentUser, {
      id: `sub-${submission.id}`,
      category: 'cases_challenges',
      action: 'challenge_submitted',
      label: 'Challenge Submission',
      detail: challenge.title,
      outcomeText: `${submission.status === 'passed' ? 'Passed' : 'Incorrect'} · ${submission.scoreAwarded}/${submission.maxScore} pts`,
      outcomeTone: submission.status === 'passed' ? 'emerald' : 'red',
    });
    return jsonResponse({ submission, user: sanitizeUser(currentUser) });
  }

  const caseSubmitMatch = path.match(/^\/api\/student\/cases\/([^/]+)\/submit$/);
  if (caseSubmitMatch && method === 'POST') {
    const caseId = decodeURIComponent(caseSubmitMatch[1]);
    const targetCase = db.cases.find((c) => c.id === caseId);
    if (!targetCase) return jsonResponse({ error: 'Investigation case not found.' }, 404);
    const body = await parseJsonBody(request);
    const answers = body.answers && typeof body.answers === 'object' ? (body.answers as Record<string, unknown>) : {};
    const reportText = cleanText(body.reportText, 5000);
    const hintsUsed = Math.max(0, Math.min(3, Number(body.hintsUsed) || 0));

    if (reportText.length < 30) {
      return jsonResponse(
        { error: 'Investigation report must be at least 30 characters summarizing findings and containment.' },
        400,
      );
    }

    let objectivePoints = 0;
    const sanitizedAnswers: Record<string, string> = {};
    for (const q of targetCase.questions) {
      const userAns = cleanText(answers[q.id], 300);
      sanitizedAnswers[q.id] = userAns;
      const accepted = targetCase.questionAnswers[q.id] || [];
      if (accepted.some((a) => a.toLowerCase() === userAns.toLowerCase())) {
        objectivePoints += q.points;
      }
    }
    const hintPenalty = hintsUsed * 5;
    const preliminaryScore = Math.max(0, objectivePoints - hintPenalty);

    const submission = {
      id: `sub-${crypto.randomUUID().slice(0, 8)}`,
      userId: currentUser.id,
      userName: currentUser.name,
      targetType: 'case' as const,
      targetId: targetCase.id,
      targetTitle: targetCase.title,
      answerPayload: sanitizedAnswers,
      reportText,
      hintsUsed,
      scoreAwarded: preliminaryScore,
      maxScore: targetCase.maxScore,
      status: 'pending_review' as const,
      feedback: `Objective questions auto-checked (${objectivePoints}/60 pts before hint penalty of ${hintPenalty}). Narrative report queued for instructor evaluation.`,
      evaluatedBy: null,
      submittedAt: new Date().toISOString(),
      evaluatedAt: null,
      isDemo: currentUser.isDemo,
    };
    db.submissions.unshift(submission);
    appendAuditLog(
      db,
      { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      'CASE_REPORT_SUBMITTED',
      'case',
      targetCase.id,
      `Submitted investigation report for ${targetCase.caseCode}.`,
    );
    broadcastEdgeEvent(
      'submission:created',
      {
        submissionId: submission.id,
        targetType: 'case',
        targetId: targetCase.id,
        targetTitle: targetCase.title,
        caseCode: targetCase.caseCode,
        userId: currentUser.id,
        userName: currentUser.name,
      },
      { userId: currentUser.id, roles: ['instructor', 'admin', 'super_admin'] },
    );
    emitStudentActivityEdge(currentUser, {
      id: `sub-${submission.id}`,
      category: 'cases_challenges',
      action: 'case_submitted',
      label: 'Case Submission',
      detail: targetCase.title,
      outcomeText: `Pending Review · ${submission.scoreAwarded}/${submission.maxScore} pts`,
      outcomeTone: 'amber',
    });
    return jsonResponse({ submission }, 201);
  }

  const casePracticeMatch = path.match(/^\/api\/student\/cases\/([^/]+)\/practice-check$/);
  if (casePracticeMatch && method === 'POST') {
    const caseId = decodeURIComponent(casePracticeMatch[1]);
    const targetCase = db.cases.find((c) => c.id === caseId);
    if (!targetCase) return jsonResponse({ error: 'Investigation case not found.' }, 404);
    const body = await parseJsonBody(request);
    const answers = body.answers && typeof body.answers === 'object' ? (body.answers as Record<string, unknown>) : {};
    const results: Record<string, boolean> = {};
    let correctCount = 0;

    for (const q of targetCase.questions) {
      const userAns = cleanText(answers[q.id], 300).toLowerCase();
      const accepted = targetCase.questionAnswers[q.id] || [];
      const isCorrect = userAns.length > 0 && accepted.some((a) => a.toLowerCase() === userAns);
      results[q.id] = isCorrect;
      if (isCorrect) correctCount += 1;
    }
    return jsonResponse({ results, correctCount, totalCount: targetCase.questions.length });
  }

  const notifReadMatch = path.match(/^\/api\/student\/notifications\/([^/]+)\/read$/);
  if (notifReadMatch && method === 'POST') {
    const notifId = decodeURIComponent(notifReadMatch[1]);
    const notif = db.notifications.find((n) => n.id === notifId && n.userId === currentUser.id);
    if (!notif) return jsonResponse({ error: 'Notification not found.' }, 404);
    notif.read = true;
    return jsonResponse({ notification: notif });
  }

  // Lab Workspace
  const labSessionGetMatch = path.match(/^\/api\/labs\/session\/([^/]+)$/);
  if (labSessionGetMatch && method === 'GET') {
    const key = decodeURIComponent(labSessionGetMatch[1]) as LabEnvironmentKey;
    return jsonResponse({ session: labProvider.getSession(currentUser.id, key), mode: labProvider.mode });
  }

  if (path === '/api/labs/session' && method === 'POST') {
    const body = await parseJsonBody(request);
    const templateKey = cleanText(body.templateKey, 40) as LabEnvironmentKey;
    const action = cleanText(body.action, 20);
    const template = db.labTemplates.find((t) => t.key === templateKey && t.enabled);
    if (!template) return jsonResponse({ error: 'Lab template not found or disabled.' }, 404);
    const duration = template.defaultDurationMinutes || db.settings.defaultLabMinutes;

    if (action === 'start') {
      const session = labProvider.startSession(currentUser.id, template, duration);
      appendAuditLog(
        db,
        { id: currentUser.id, name: currentUser.name, role: currentUser.role },
        'DEMO_LAB_STARTED',
        'lab',
        templateKey,
        `Started simulated ${template.title} session.`,
      );
      broadcastEdgeEvent(
        'lab:updated',
        { userId: currentUser.id, templateKey, action: 'start' },
        { userId: currentUser.id, roles: ['admin', 'super_admin'] },
      );
      emitStudentActivityEdge(currentUser, {
        category: 'labs',
        action: 'lab_start',
        label: 'Lab Session Started',
        detail: `Launched ${template.title}`,
        templateKey,
        labTitle: template.title,
        outcomeText: 'Running',
        outcomeTone: 'emerald',
      });
      return jsonResponse({ session });
    }
    if (action === 'stop') {
      const session = labProvider.stopSession(currentUser.id, templateKey);
      broadcastEdgeEvent(
        'lab:updated',
        { userId: currentUser.id, templateKey, action: 'stop' },
        { userId: currentUser.id, roles: ['admin', 'super_admin'] },
      );
      emitStudentActivityEdge(currentUser, {
        category: 'labs',
        action: 'lab_stop',
        label: 'Lab Session Stopped',
        detail: `Stopped ${template.title}`,
        templateKey,
        labTitle: template.title,
        outcomeText: 'Stopped',
        outcomeTone: 'amber',
      });
      return jsonResponse({ session });
    }
    if (action === 'reset') {
      const session = labProvider.resetSession(currentUser.id, template, duration);
      broadcastEdgeEvent(
        'lab:updated',
        { userId: currentUser.id, templateKey, action: 'reset' },
        { userId: currentUser.id, roles: ['admin', 'super_admin'] },
      );
      emitStudentActivityEdge(currentUser, {
        category: 'labs',
        action: 'lab_reset',
        label: 'Lab Workspace Reset',
        detail: `Reset ${template.title} session`,
        templateKey,
        labTitle: template.title,
        outcomeText: 'Reset',
        outcomeTone: 'cyan',
      });
      return jsonResponse({ session });
    }
    return jsonResponse({ error: 'Invalid lab action. Use start, stop, or reset.' }, 400);
  }

  if (path === '/api/labs/command' && method === 'POST') {
    const body = await parseJsonBody(request);
    const templateKey = cleanText(body.templateKey, 40) as LabEnvironmentKey;
    const command = cleanText(body.command, 300);
    const result = labProvider.executeDemoCommand(currentUser.id, templateKey, command);
    const template = db.labTemplates.find((t) => t.key === templateKey);
    const labTitle = template?.title || templateKey;
    if (command.trim().length > 0) {
      const firstLine = result.output[0] || '';
      const inactive = firstLine.includes('[Simulation Inactive]');
      emitStudentActivityEdge(currentUser, {
        category: 'labs',
        action: 'lab_command',
        label: 'Lab Command',
        detail: `${labTitle} · $ ${command}`,
        templateKey,
        labTitle,
        command,
        outcomeText: inactive
          ? 'Lab Idle'
          : result.clear
            ? 'Cleared'
            : `${result.output.length} lines`,
        outcomeTone: inactive ? 'amber' : 'cyan',
      });
    }
    return jsonResponse(result);
  }

  if (path === '/api/labs/mentor' && method === 'POST') {
    const body = await parseJsonBody(request);
    const templateKey = cleanText(body.templateKey, 40) as LabEnvironmentKey;
    const question = cleanText(body.question, 500);
    const rawLevel = Number(body.hintLevel);
    const hintLevel: MentorHintLevel = rawLevel === 2 ? 2 : rawLevel === 3 ? 3 : 1;

    const template = db.labTemplates.find((t) => t.key === templateKey && t.enabled);
    if (!template) return jsonResponse({ error: 'Lab environment not found or disabled.' }, 404);
    if (question.length < 3) {
      return jsonResponse({ error: 'Ask a specific question or choose a hint prompt (at least 3 characters).' }, 400);
    }

    const recentTerminalLines: string[] = Array.isArray(body.recentTerminalLines)
      ? body.recentTerminalLines.slice(-20).map((l) => cleanText(l, 240)).filter(Boolean)
      : [];
    const history: MentorHistoryTurn[] = Array.isArray(body.history)
      ? body.history
          .slice(-6)
          .filter(
            (t): t is MentorHistoryTurn =>
              Boolean(t) &&
              typeof t === 'object' &&
              ((t as { role?: unknown }).role === 'user' || (t as { role?: unknown }).role === 'model') &&
              typeof (t as { text?: unknown }).text === 'string',
          )
          .map((t) => ({ role: t.role, text: cleanText(t.text, 600) }))
      : [];

    const relatedCaseTitles = db.cases
      .filter((c) => {
        if (templateKey === 'cisco_packet') return c.caseCode.includes('NET');
        if (templateKey === 'networking_firewall') return c.caseCode.includes('PKT');
        if (templateKey === 'wireshark_pcap') return c.caseCode.includes('WSH') || c.recommendedLab === 'wireshark_pcap';
        if (templateKey === 'nmap_recon') return c.caseCode.includes('NMP') || c.recommendedLab === 'nmap_recon';
        return c.recommendedLab === templateKey;
      })
      .map((c) => `${c.caseCode}: ${c.title}`);

    if (env.GEMINI_API_KEY?.trim()) {
      try {
        const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY.trim() });
        const { systemInstruction, contents } = buildMentorPrompts({
          template,
          relatedCaseTitles,
          question,
          hintLevel,
          recentTerminalLines,
          history,
        });
        const response = await ai.models.generateContent({
          model: MENTOR_MODEL_NAME,
          contents,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        const text = (response.text || '').trim();
        if (text) {
          emitStudentActivityEdge(currentUser, {
            category: 'labs',
            action: 'lab_mentor',
            label: 'Lab Mentor Hint',
            detail: `${template.title} · "${question.slice(0, 90)}"`,
            templateKey,
            labTitle: template.title,
            outcomeText: `Tier ${hintLevel} Hint`,
            outcomeTone: 'cyan',
          });
          return jsonResponse({
            reply: text,
            hintLevel,
            templateKey,
            model: MENTOR_MODEL_NAME,
          });
        }
      } catch {
        // Fall through to deterministic guided hint if upstream AI is temporarily unavailable
      }
    }

    const toolsList = template.preinstalledTools.slice(0, 4).join('`, `');
    const levelGuidance =
      hintLevel === 1
        ? `Start by running \`help\` and inspecting baseline state with \`${template.preinstalledTools[0] || 'help'}\`.`
        : hintLevel === 2
          ? `Compare protocol, port, process, or policy rows across \`${toolsList}\` to isolate anomalies rather than guessing.`
          : `Focus on the specific output line showing unexpected access, cleartext traffic, or unauthorized state change from \`${toolsList}\`, then verify your finding in Practice Mode without skipping verification.`;

    emitStudentActivityEdge(currentUser, {
      category: 'labs',
      action: 'lab_mentor',
      label: 'Lab Mentor Hint',
      detail: `${template.title} · "${question.slice(0, 90)}"`,
      templateKey,
      labTitle: template.title,
      outcomeText: `Tier ${hintLevel} Hint`,
      outcomeTone: 'cyan',
    });
    return jsonResponse({
      reply: `Lab Mentor (${template.title} · Tier ${hintLevel} Guidance): ${levelGuidance}`,
      hintLevel,
      templateKey,
      model: 'guided-edge-mentor',
    });
  }

  // Instructor & Admin Endpoints
  const isStaff = ['instructor', 'admin', 'super_admin'].includes(currentUser.role);
  const isAdmin = currentUser.role === 'admin' || currentUser.role === 'super_admin';

  if (path === '/api/instructor/workspace' && method === 'GET') {
    if (!isStaff) return jsonResponse({ error: 'Access denied.' }, 403);
    return jsonResponse({
      tracks: db.tracks,
      batches: db.batches,
      students: db.users.filter((u) => u.role === 'student').map((u) => sanitizeUser(u, false)),
      courses: db.courses,
      modules: db.modules,
      lessons: db.lessons,
      challenges: db.challenges.map(stripChallengeAnswer),
      cases: db.cases.map(stripCaseAnswers),
      submissions: db.submissions,
      notifications: db.notifications.filter((n) => n.userId === currentUser.id),
    });
  }

  const evaluateMatch = path.match(/^\/api\/instructor\/submissions\/([^/]+)\/evaluate$/);
  if (evaluateMatch && method === 'POST') {
    if (!isStaff) return jsonResponse({ error: 'Access denied.' }, 403);
    const subId = decodeURIComponent(evaluateMatch[1]);
    const sub = db.submissions.find((s) => s.id === subId);
    if (!sub) return jsonResponse({ error: 'Submission not found.' }, 404);
    const body = await parseJsonBody(request);
    const scoreAwarded = Math.max(0, Math.min(sub.maxScore, Number(body.scoreAwarded) || 0));
    const feedback = cleanText(body.feedback, 1500);
    if (feedback.length < 5) return jsonResponse({ error: 'Provide constructive evaluation feedback.' }, 400);

    const prevScore = sub.status === 'graded' ? sub.scoreAwarded : 0;
    sub.scoreAwarded = scoreAwarded;
    sub.feedback = feedback;
    sub.status = 'graded';
    sub.evaluatedBy = currentUser.id;
    sub.evaluatedAt = new Date().toISOString();

    const student = db.users.find((u) => u.id === sub.userId);
    if (student) {
      student.totalScore = Math.max(0, student.totalScore - prevScore + scoreAwarded);
    }
    broadcastEdgeEvent(
      'submission:graded',
      {
        submissionId: sub.id,
        userId: sub.userId,
        targetTitle: sub.targetTitle,
        scoreAwarded,
        maxScore: sub.maxScore,
      },
      { userId: sub.userId, roles: ['instructor', 'admin', 'super_admin'] },
    );
    return jsonResponse({ submission: sub });
  }

  if (path === '/api/admin/workspace' && method === 'GET') {
    if (!isAdmin) return jsonResponse({ error: 'Access denied. Required role: admin or super_admin.' }, 403);
    const activeLabSessions = labProvider
      .listActiveSessions()
      .map((sess) => {
        const owner = db.users.find((u) => u.id === sess.userId);
        if (!owner || owner.role !== 'student') return null;
        return {
          id: sess.id,
          userId: sess.userId,
          studentName: owner.name,
          studentPhone: owner.phoneNumber || '',
          isDemo: owner.isDemo,
          templateKey: sess.templateKey,
          templateTitle: sess.templateTitle,
          startedAt: sess.startedAt,
          expiresAt: sess.expiresAt,
          remainingSeconds: sess.remainingSeconds,
        };
      })
      .filter(Boolean);

    return jsonResponse({
      users: db.users.map((u) => sanitizeUser(u, true)),
      tracks: db.tracks,
      batches: db.batches,
      courses: db.courses,
      labTemplates: db.labTemplates,
      cases: db.cases,
      challenges: db.challenges,
      dailyLabs: (db.dailyLabs || []).slice().sort((a, b) => a.dayNumber - b.dayNumber),
      submissions: db.submissions,
      auditLogs: db.auditLogs,
      activeLabSessions,
      settings: db.settings,
      reports: {
        totalUsers: db.users.length,
        studentCount: db.users.filter((u) => u.role === 'student').length,
        instructorCount: db.users.filter((u) => u.role === 'instructor').length,
        activeBatches: db.batches.filter((b) => b.status === 'active').length,
        publishedCourses: db.courses.filter((c) => c.published).length,
        gradedSubmissions: db.submissions.filter((s) => s.status === 'graded' || s.status === 'passed').length,
        pendingSubmissions: db.submissions.filter((s) => s.status === 'pending_review').length,
        certificatesIssued: db.certificates.length,
      },
    });
  }

  if (path === '/api/admin/users' && method === 'POST') {
    if (!isAdmin) return jsonResponse({ error: 'Access denied.' }, 403);
    const body = await parseJsonBody(request);
    const name = cleanText(body.name, 120);
    const phoneNumber = cleanText(body.phoneNumber, 40);
    const role = cleanText(body.role, 20) as UserRole;
    const organization = cleanText(body.organization, 120) || 'Cyber Defense Cohort';
    const rawPassword = typeof body.password === 'string' ? body.password : '';
    if (!['student', 'instructor', 'admin', 'super_admin'].includes(role)) {
      return jsonResponse({ error: 'Invalid role selected.' }, 400);
    }
    if ((role === 'admin' || role === 'super_admin') && currentUser.role !== 'super_admin') {
      return jsonResponse({ error: 'Only a Super Administrator may provision Administrator accounts.' }, 403);
    }
    if (name.length < 2 || !isValidPhone(phoneNumber)) {
      return jsonResponse({ error: 'Provide a valid full name and phone number.' }, 400);
    }
    let passwordHash: string | null = null;
    if (rawPassword.length > 0) {
      const strengthErr = validatePasswordStrength(rawPassword, db.settings.requireStrongPasswords);
      if (strengthErr) return jsonResponse({ error: strengthErr }, 400);
      passwordHash = await hashPasswordEdge(rawPassword);
    }
    const digits = phoneNumber.replace(/[^\d]/g, '');
    const created: StoredUser = {
      id: `user-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email: `${role}-${digits.slice(-4)}@cohort.local`,
      phoneNumber,
      role,
      status: 'active',
      isDemo: false,
      batchIds: role === 'student' ? ['batch-alpha'] : [],
      bio: `Provisioned as ${role.replace('_', ' ')} at HMA_CyberTech Labs.`,
      organization,
      totalScore: 0,
      completedLessonIds: [],
      completedLabKeys: [],
      completedDailyLabIds: [],
      createdAt: new Date().toISOString(),
      passwordHash,
    };
    db.users.push(created);
    return jsonResponse({ user: sanitizeUser(created, true) }, 201);
  }

  const adminUserPatchMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
  if (adminUserPatchMatch && method === 'PATCH') {
    if (!isAdmin) return jsonResponse({ error: 'Access denied.' }, 403);
    const target = db.users.find((u) => u.id === decodeURIComponent(adminUserPatchMatch[1]));
    if (!target) return jsonResponse({ error: 'User not found.' }, 404);
    const body = await parseJsonBody(request);
    const nextStatus = cleanText(body.status, 20);
    const nextRole = cleanText(body.role, 20) as UserRole;
    if (nextRole && nextRole !== target.role) {
      if (!['student', 'instructor', 'admin', 'super_admin'].includes(nextRole)) {
        return jsonResponse({ error: 'Invalid target role.' }, 400);
      }
      if (
        (nextRole === 'admin' || nextRole === 'super_admin' || target.role === 'admin' || target.role === 'super_admin') &&
        currentUser.role !== 'super_admin'
      ) {
        return jsonResponse({ error: 'Only a Super Administrator may change Administrator roles.' }, 403);
      }
      target.role = nextRole;
    }
    if (nextStatus === 'active' || nextStatus === 'suspended') {
      if (target.id === currentUser.id && nextStatus === 'suspended') {
        return jsonResponse({ error: 'You cannot suspend your own active session account.' }, 400);
      }
      target.status = nextStatus;
    }
    return jsonResponse({ user: sanitizeUser(target) });
  }

  if (path === '/api/admin/batches' && method === 'POST') {
    if (!isAdmin) return jsonResponse({ error: 'Access denied.' }, 403);
    const body = await parseJsonBody(request);
    const name = cleanText(body.name, 140);
    const cohortCode = cleanText(body.cohortCode, 40).toUpperCase();
    const trackId = cleanText(body.trackId, 40);
    const instructorId = cleanText(body.instructorId, 60);
    const startDate = cleanText(body.startDate, 20) || '2026-12-10';
    const endDate = cleanText(body.endDate, 20) || '2027-03-10';

    if (name.length < 3 || !cohortCode || !db.tracks.some((t) => t.id === trackId)) {
      return jsonResponse({ error: 'Batch name, cohort code, and track are required.' }, 400);
    }
    if (db.batches.some((b) => b.cohortCode === cohortCode)) {
      return jsonResponse({ error: 'Cohort code already exists.' }, 409);
    }

    const batch = {
      id: `batch-${crypto.randomUUID().slice(0, 8)}`,
      name,
      cohortCode,
      trackId,
      instructorId: instructorId || 'demo-instructor-1',
      startDate,
      endDate,
      status: 'active' as const,
      isDemo: currentUser.isDemo,
    };
    db.batches.push(batch);
    appendAuditLog(
      db,
      { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      'BATCH_CREATED',
      'batch',
      batch.id,
      `Created cohort ${batch.cohortCode} (${batch.name}).`,
    );
    broadcastEdgeEvent('curriculum:updated', { entity: 'batch', id: batch.id });
    return jsonResponse({ batch }, 201);
  }

  const adminCoursePatchMatch = path.match(/^\/api\/admin\/courses\/([^/]+)$/);
  if (adminCoursePatchMatch && method === 'PATCH') {
    if (!isAdmin) return jsonResponse({ error: 'Access denied.' }, 403);
    const course = db.courses.find((c) => c.id === decodeURIComponent(adminCoursePatchMatch[1]));
    if (!course) return jsonResponse({ error: 'Course not found.' }, 404);
    const body = await parseJsonBody(request);
    if (typeof body.published === 'boolean') {
      course.published = body.published;
    }
    appendAuditLog(
      db,
      { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      'COURSE_UPDATED',
      'course',
      course.id,
      `Set published=${course.published} for "${course.title}".`,
    );
    broadcastEdgeEvent('curriculum:updated', { entity: 'course', id: course.id });
    return jsonResponse({ course });
  }

  const adminLabPatchMatch = path.match(/^\/api\/admin\/lab-templates\/([^/]+)$/);
  if (adminLabPatchMatch && method === 'PATCH') {
    if (!isAdmin) return jsonResponse({ error: 'Access denied.' }, 403);
    const tpl = db.labTemplates.find((t) => t.id === decodeURIComponent(adminLabPatchMatch[1]));
    if (!tpl) return jsonResponse({ error: 'Lab template not found.' }, 404);
    const body = await parseJsonBody(request);
    if (typeof body.enabled === 'boolean') {
      tpl.enabled = body.enabled;
    }
    if (typeof body.defaultDurationMinutes === 'number') {
      tpl.defaultDurationMinutes = Math.max(10, Math.min(180, body.defaultDurationMinutes));
    }
    appendAuditLog(
      db,
      { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      'LAB_TEMPLATE_UPDATED',
      'lab_template',
      tpl.id,
      `Updated ${tpl.title} (enabled=${tpl.enabled}, duration=${tpl.defaultDurationMinutes}m).`,
    );
    broadcastEdgeEvent('curriculum:updated', { entity: 'lab_template', id: tpl.id });
    return jsonResponse({ labTemplate: tpl });
  }

  if (path === '/api/admin/daily-labs/bulk-access' && method === 'POST') {
    if (!isAdmin) return jsonResponse({ error: 'Access denied.' }, 403);
    const body = await parseJsonBody(request);
    if (typeof body.enabled !== 'boolean') {
      return jsonResponse({ error: 'Specify enabled: true or false.' }, 400);
    }

    const enabled = body.enabled;
    const phase = cleanText(body.phase, 140);
    const hasRange = body.fromDay !== undefined || body.toDay !== undefined;
    const rawFrom = Number(body.fromDay ?? 1);
    const rawTo = Number(body.toDay ?? 100);
    const minDay = Math.max(1, Math.min(100, Number.isFinite(rawFrom) ? Math.min(rawFrom, rawTo) : 1));
    const maxDay = Math.max(1, Math.min(100, Number.isFinite(rawTo) ? Math.max(rawFrom, rawTo) : 100));

    let updatedCount = 0;
    const allDays = db.dailyLabs || [];
    for (const day of allDays) {
      const matchesPhase = !phase || day.phase === phase;
      const matchesRange = !hasRange || (day.dayNumber >= minDay && day.dayNumber <= maxDay);
      if (matchesPhase && matchesRange) {
        day.enabled = enabled;
        updatedCount += 1;
      }
    }

    appendAuditLog(
      db,
      { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      'DAILY_LAB_BULK_ACCESS_UPDATED',
      'daily_lab',
      phase || `${minDay}-${maxDay}`,
      `Set ${updatedCount} daily labs to ${enabled ? 'ON' : 'OFF'}${phase ? ` (${phase})` : ` (Days ${minDay}–${maxDay})`}.`,
    );
    broadcastEdgeEvent('curriculum:updated', {
      entity: 'daily_labs_bulk',
      enabled,
    });
    return jsonResponse({
      updatedCount,
      dailyLabs: allDays.slice().sort((a, b) => a.dayNumber - b.dayNumber),
    });
  }

  const adminDailyLabPatchMatch = path.match(/^\/api\/admin\/daily-labs\/([^/]+)$/);
  if (adminDailyLabPatchMatch && method === 'PATCH') {
    if (!isAdmin) return jsonResponse({ error: 'Access denied.' }, 403);
    const day = (db.dailyLabs || []).find(
      (d) => d.id === decodeURIComponent(adminDailyLabPatchMatch[1]),
    );
    if (!day) return jsonResponse({ error: 'Daily lab assignment not found.' }, 404);
    const body = await parseJsonBody(request);
    if (typeof body.enabled === 'boolean') {
      day.enabled = body.enabled;
    }
    appendAuditLog(
      db,
      { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      'DAILY_LAB_ACCESS_UPDATED',
      'daily_lab',
      day.id,
      `Set Day ${day.dayNumber} ("${day.title}") access=${day.enabled ? 'ON' : 'OFF'}.`,
    );
    broadcastEdgeEvent('curriculum:updated', {
      entity: 'daily_lab',
      id: day.id,
      enabled: day.enabled,
    });
    return jsonResponse({ dailyLab: day });
  }

  const adminCaseDeleteMatch = path.match(/^\/api\/admin\/cases\/([^/]+)$/);
  if (adminCaseDeleteMatch && method === 'DELETE') {
    if (!isAdmin) return jsonResponse({ error: 'Access denied.' }, 403);
    const idx = db.cases.findIndex((c) => c.id === decodeURIComponent(adminCaseDeleteMatch[1]));
    if (idx === -1) return jsonResponse({ error: 'Case study not found.' }, 404);
    const [removed] = db.cases.splice(idx, 1);
    appendAuditLog(
      db,
      { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      'CASE_DELETED',
      'case',
      removed.id,
      `Removed investigation case ${removed.caseCode}.`,
    );
    broadcastEdgeEvent('curriculum:updated', { entity: 'case_deleted', id: removed.id });
    return jsonResponse({ removedId: removed.id });
  }

  if (path === '/api/admin/settings' && method === 'PATCH') {
    if (currentUser.role !== 'super_admin') {
      return jsonResponse({ error: 'Access denied. Required role: super_admin.' }, 403);
    }
    const body = await parseJsonBody(request);
    if (typeof body.allowSelfRegistration === 'boolean') {
      db.settings.allowSelfRegistration = body.allowSelfRegistration;
    }
    if (typeof body.demoPreviewEnabled === 'boolean') {
      db.settings.demoPreviewEnabled = body.demoPreviewEnabled;
    }
    if (typeof body.requireStrongPasswords === 'boolean') {
      db.settings.requireStrongPasswords = body.requireStrongPasswords;
    }
    if (typeof body.defaultLabMinutes === 'number') {
      db.settings.defaultLabMinutes = Math.max(15, Math.min(120, body.defaultLabMinutes));
    }
    appendAuditLog(
      db,
      { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      'PLATFORM_SETTINGS_UPDATED',
      'settings',
      'platform',
      `Updated platform settings (selfReg=${db.settings.allowSelfRegistration}, demoPreview=${db.settings.demoPreviewEnabled}).`,
    );
    broadcastEdgeEvent('curriculum:updated', { entity: 'settings' });
    return jsonResponse({ settings: db.settings });
  }

  if (path === '/api/admin/reset-demo' && method === 'POST') {
    if (currentUser.role !== 'super_admin') {
      return jsonResponse({ error: 'Access denied. Required role: super_admin.' }, 403);
    }
    const fresh = createInitialSeedState();
    const realUsers = db.users.filter((u) => !u.isDemo);
    fresh.superAdminClaimed = db.superAdminClaimed;
    fresh.users = [...fresh.users, ...realUsers];
    reconcileDatabaseStateWithSeed(fresh, Boolean(resolveSupabaseCredentials(env)));
    Object.assign(db, fresh);
    appendAuditLog(
      db,
      { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      'DEMO_DATA_RESET',
      'database',
      'seed',
      'Restored initial demonstration seed records while preserving real accounts.',
    );
    broadcastEdgeEvent('curriculum:updated', { entity: 'demo_reset' });
    return jsonResponse({ ok: true });
  }

  return jsonResponse({ error: `Endpoint not found: ${method} ${path}` }, 404);
}
