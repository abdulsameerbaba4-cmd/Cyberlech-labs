import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  AuthBootstrapState,
  Challenge,
  DailyLabAssignment,
  InvestigationCase,
  LabEnvironmentKey,
  UserRole,
} from './src/types/domain.ts';
import { repository, sanitizeUser } from './server/db/localStore.ts';
import type { StoredDailyLabAssignment } from './server/db/dailyLabsSeed.ts';
import type { StoredCase, StoredChallenge, StoredUser } from './server/db/seedData.ts';
import {
  appendAuditLog,
  cleanText,
  hashPassword,
  issueSessionToken,
  validatePasswordStrength,
  verifyPassword,
  verifySessionToken,
} from './server/auth/security.ts';
import { labProvider } from './server/labs/labProvider.ts';
import {
  generateLabMentorHint,
  type MentorHintLevel,
  type MentorHistoryTurn,
} from './server/labs/labMentor.ts';
import { attachRealtimeServer, broadcastRealtimeEvent } from './server/realtime/wsHub.ts';

interface AuthenticatedRequest extends Request {
  currentUser?: StoredUser;
}

function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/[^\d]/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function emitStudentActivity(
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
  broadcastRealtimeEvent(
    'student:activity',
    {
      id: params.id || `rt-${crypto.randomUUID().slice(0, 12)}`,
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

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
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

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `cyberlabs_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=43200',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    'cyberlabs_session=',
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getBearerUser(req: Request): StoredUser | null {
  const header = req.headers.authorization;
  let token = '';
  if (header && header.startsWith('Bearer ')) {
    token = header.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies.cyberlabs_session || '';
  }
  if (!token) return null;
  const payload = verifySessionToken(token);
  if (!payload) return null;

  const db = repository.getState();
  const user = db.users.find((u) => u.id === payload.uid);
  if (!user || user.status !== 'active') return null;
  return user;
}

function getAllowedOrigins(): Set<string> {
  const raw = process.env.ALLOWED_ORIGINS || '';
  const origins = new Set<string>();
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    try {
      origins.add(new URL(trimmed).origin);
    } catch {
      // Ignore malformed origin entry
    }
  }
  return origins;
}

function getAllowedCorsOrigin(req: Request): string | null {
  const origin = req.headers.origin;
  if (!origin) return null;
  let parsedOrigin: string;
  try {
    parsedOrigin = new URL(origin).origin;
  } catch {
    return null;
  }
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (host) {
    try {
      if (new URL(parsedOrigin).host === host) {
        return parsedOrigin;
      }
    } catch {
      // Fall through to explicit allowlist
    }
  }
  const allowlist = getAllowedOrigins();
  return allowlist.has(parsedOrigin) ? parsedOrigin : null;
}

function hasValidCookieCsrfOrigin(req: Request): boolean {
  if (req.headers['x-requested-with']) return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin) {
    if (getAllowedCorsOrigin(req)) return true;
    if (host) {
      try {
        return new URL(origin).host === host;
      } catch {
        return false;
      }
    }
    return false;
  }
  return true;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (
    !hasBearer &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
    !hasValidCookieCsrfOrigin(req)
  ) {
    res.status(403).json({ error: 'Cross-origin cookie mutation rejected.' });
    return;
  }

  const user = getBearerUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.currentUser = user;
  next();
}

function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const user = req.currentUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(user.role)) {
      appendAuditLog(
        { id: user.id, name: user.name, role: user.role },
        'UNAUTHORIZED_ROUTE_ATTEMPT',
        'route',
        req.path,
        `Role ${user.role} attempted access to ${req.method} ${req.path}.`,
      );
      repository.save();
      res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

function getBootstrapSecret(): string {
  return (process.env.ADMIN_BOOTSTRAP_SECRET || '').trim();
}

async function startServer(): Promise<void> {
  await repository.hydrateFromSupabase();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', (req, res, next) => {
    res.setHeader('Vary', 'Origin');
    const allowedOrigin = getAllowedCorsOrigin(req);
    if (allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'HMA_CyberTech Labs API' });
  });

  // Public overview & tracks (expose only Student and Admin entry profiles)
  app.get('/api/public/overview', (_req, res) => {
    const db = repository.getState();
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

    res.json({
      tracks: db.tracks,
      coursesCount: db.courses.filter((c) => c.published).length,
      challengesCount: db.challenges.length,
      casesCount: db.cases.length,
      labTemplates: db.labTemplates.filter((l) => l.enabled),
      demoAccounts,
    });
  });

  // Auth bootstrap status
  app.get('/api/auth/bootstrap', (_req, res) => {
    const db = repository.getState();
    const adminAccountPasswordConfigured = db.users.some(
      (u) =>
        (u.role === 'admin' || u.role === 'super_admin') &&
        u.status === 'active' &&
        Boolean(u.passwordHash),
    );
    const state: AuthBootstrapState = {
      superAdminClaimed: db.superAdminClaimed,
      bootstrapSecretConfigured: getBootstrapSecret().length > 0,
      adminPasscodeRequired: Boolean(
        process.env.ADMIN_ACCESS_CODE && process.env.ADMIN_ACCESS_CODE.trim().length > 0,
      ),
      adminAccountPasswordConfigured,
      demoPreviewEnabled: db.settings.demoPreviewEnabled,
      allowSelfRegistration: db.settings.allowSelfRegistration,
      databaseDriver: db.settings.databaseDriver,
    };
    res.json(state);
  });

  // Name & Phone Number Check-In (No password sign-in system; phone numbers visible to Admin only)
  app.post('/api/auth/checkin', (req, res) => {
    const db = repository.getState();
    const name = cleanText(req.body?.name, 120);
    const phoneNumber = cleanText(req.body?.phoneNumber, 40);

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }

    if (!isValidPhone(phoneNumber)) {
      res.status(400).json({ error: 'Please enter a valid phone number (7 to 15 digits).' });
      return;
    }

    const normalizedDigits = phoneNumber.replace(/[^\d]/g, '');
    let user = db.users.find(
      (u) => !u.isDemo && (u.phoneNumber || '').replace(/[^\d]/g, '') === normalizedDigits,
    );

    if (user) {
      if (user.status !== 'active') {
        res.status(403).json({ error: 'This profile is currently suspended by an administrator.' });
        return;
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
      { id: user.id, name: user.name, role: user.role },
      'LEARNER_CHECKIN',
      'user',
      user.id,
      `Learner checked in (${user.name}). Phone number recorded for Admin visibility only.`,
    );
    repository.save();

    const publicUser = sanitizeUser(user, true);
    const token = issueSessionToken(publicUser);
    setSessionCookie(req, res, token);
    broadcastRealtimeEvent(
      'user:updated',
      { userId: user.id, action: 'checkin' },
      { roles: ['admin', 'super_admin', 'instructor'] },
    );
    emitStudentActivity(user, {
      category: 'checkin_lessons',
      action: 'checkin',
      label: 'Learner Check-In',
      detail: `Checked into portal (${user.name})`,
      outcomeText: 'Online',
      outcomeTone: 'emerald',
    });
    res.status(200).json({ user: publicUser, token });
  });

  // Administrator Portal Login (scrypt-verified per-account password or optional env ADMIN_ACCESS_CODE)
  app.post('/api/auth/admin-login', (req, res) => {
    const db = repository.getState();
    const adminName = cleanText(req.body?.name, 120);
    const secret = cleanText(req.body?.password || req.body?.passcode, 160);
    const configuredCode = (process.env.ADMIN_ACCESS_CODE || '').trim();

    if (adminName.length < 2) {
      res.status(400).json({ error: 'Enter your administrator username.' });
      return;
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
      if (!secret || !verifyPassword(secret, matchedAdmin.passwordHash)) {
        appendAuditLog(
          { id: 'anonymous', name: adminName, role: 'anonymous' },
          'ADMIN_LOGIN_REJECTED',
          'auth',
          matchedAdmin.id,
          `Rejected admin login for "${adminName}" due to invalid password.`,
        );
        repository.save();
        res.status(403).json({ error: 'Invalid administrator username or password.' });
        return;
      }
      authenticatedAdmin = matchedAdmin;
    } else if (configuredCode.length > 0) {
      const a = Buffer.from(secret);
      const b = Buffer.from(configuredCode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        appendAuditLog(
          { id: 'anonymous', name: adminName, role: 'anonymous' },
          'ADMIN_LOGIN_REJECTED',
          'auth',
          'admin',
          'Rejected admin login with invalid server access code.',
        );
        repository.save();
        res.status(403).json({ error: 'Invalid administrator access code.' });
        return;
      }
      authenticatedAdmin =
        matchedAdmin ||
        db.users.find((u) => u.id === 'demo-admin' && u.status === 'active') ||
        db.users.find((u) => (u.role === 'admin' || u.role === 'super_admin') && u.status === 'active') ||
        null;
    } else if (anyAdminHasPassword) {
      appendAuditLog(
        { id: 'anonymous', name: adminName, role: 'anonymous' },
        'ADMIN_LOGIN_REJECTED',
        'auth',
        'admin',
        `Rejected unknown or unverified admin login attempt for "${adminName}".`,
      );
      repository.save();
      res.status(403).json({ error: 'Invalid administrator username or password.' });
      return;
    } else {
      res.status(403).json({
        error: 'No administrator password configured yet. Use First-Run Admin Setup below to create one.',
      });
      return;
    }

    if (!authenticatedAdmin) {
      res.status(404).json({ error: 'No active administrator profile available.' });
      return;
    }

    appendAuditLog(
      { id: authenticatedAdmin.id, name: authenticatedAdmin.name, role: authenticatedAdmin.role },
      'ADMIN_LOGIN_SUCCESS',
      'session',
      authenticatedAdmin.id,
      `Administrator session opened (${authenticatedAdmin.name}).`,
    );
    repository.save();

    const publicUser = sanitizeUser(authenticatedAdmin, true);
    const token = issueSessionToken(publicUser);
    setSessionCookie(req, res, token);
    res.json({ user: publicUser, token });
  });

  // One-time First-Run Admin Setup (available only when no env passcode and no admin password hash exist yet)
  app.post('/api/auth/admin-setup', (req, res) => {
    const db = repository.getState();
    const configuredCode = (process.env.ADMIN_ACCESS_CODE || '').trim();
    const anyAdminHasPassword = db.users.some(
      (u) =>
        (u.role === 'admin' || u.role === 'super_admin') &&
        u.status === 'active' &&
        Boolean(u.passwordHash),
    );

    if (configuredCode.length > 0 || anyAdminHasPassword) {
      res.status(403).json({ error: 'Administrator credentials are already configured.' });
      return;
    }

    const name = cleanText(req.body?.name, 120);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (name.length < 2) {
      res.status(400).json({ error: 'Enter an administrator username (at least 2 characters).' });
      return;
    }
    const strengthErr = validatePasswordStrength(password, db.settings.requireStrongPasswords);
    if (strengthErr) {
      res.status(400).json({ error: strengthErr });
      return;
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
      passwordHash: hashPassword(password),
    };

    db.users.push(created);
    appendAuditLog(
      { id: created.id, name: created.name, role: created.role },
      'ADMIN_ACCOUNT_SETUP',
      'user',
      created.id,
      `Initialized password-protected administrator account "${created.name}".`,
    );
    repository.save();

    const publicUser = sanitizeUser(created, true);
    const token = issueSessionToken(publicUser);
    setSessionCookie(req, res, token);
    res.status(201).json({ user: publicUser, token });
  });

  // Isolated Demo Role Preview Sign-In (only permitted for synthetic isDemo student/admin accounts)
  app.post('/api/auth/demo-session', (req, res) => {
    const db = repository.getState();
    if (!db.settings.demoPreviewEnabled) {
      res.status(403).json({ error: 'Demonstration preview mode is disabled in platform settings.' });
      return;
    }

    const demoUserId = cleanText(req.body?.userId, 80);
    const user = db.users.find((u) => u.id === demoUserId && u.isDemo && u.status === 'active');
    if (!user) {
      res.status(404).json({ error: 'Demonstration profile not found.' });
      return;
    }

    appendAuditLog(
      { id: user.id, name: user.name, role: user.role },
      'DEMO_PREVIEW_STARTED',
      'session',
      user.id,
      `Started demonstration preview session as ${user.role}.`,
    );
    repository.save();

    const publicUser = sanitizeUser(user, user.role === 'admin' || user.role === 'super_admin');
    const token = issueSessionToken(publicUser);
    setSessionCookie(req, res, token);
    res.json({ user: publicUser, token });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Current user session & profile update
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const u = req.currentUser!;
    res.json({ user: sanitizeUser(u, true) });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const name = cleanText(req.body?.name, 120);
    const bio = cleanText(req.body?.bio, 500);
    const organization = cleanText(req.body?.organization, 120);
    const phoneNumber = cleanText(req.body?.phoneNumber, 40);

    if (name.length < 2) {
      res.status(400).json({ error: 'Name must be at least 2 characters.' });
      return;
    }

    user.name = name;
    user.bio = bio;
    user.organization = organization || user.organization;
    if (phoneNumber && isValidPhone(phoneNumber)) {
      user.phoneNumber = phoneNumber;
    }
    appendAuditLog(
      { id: user.id, name: user.name, role: user.role },
      'PROFILE_UPDATED',
      'user',
      user.id,
      'Updated profile details.',
    );
    repository.save();
    broadcastRealtimeEvent('user:updated', { userId: user.id, action: 'profile' });
    res.json({ user: sanitizeUser(user, true) });
  });

  // ========================
  // STUDENT PORTAL ENDPOINTS
  // ========================
  app.get('/api/student/workspace', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = repository.getState();
    const user = req.currentUser!;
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

    const mySubmissions = db.submissions.filter((s) => s.userId === user.id);
    const myCertificates = db.certificates.filter((c) => c.userId === user.id);
    const myNotifications = db.notifications.filter((n) => n.userId === user.id);
    const myBatches = db.batches.filter((b) => user.batchIds.includes(b.id));

    const startedSet = new Set<LabEnvironmentKey>();
    for (const log of db.auditLogs) {
      if (log.actorId === user.id && log.action === 'DEMO_LAB_STARTED') {
        startedSet.add(log.targetId as LabEnvironmentKey);
      }
    }
    const enabledTemplates = db.labTemplates.filter((t) => t.enabled);
    for (const tpl of enabledTemplates) {
      if (labProvider.getSession(user.id, tpl.key)) {
        startedSet.add(tpl.key);
      }
    }

    res.json({
      tracks: db.tracks,
      courses: publishedCourses,
      modules: db.modules.filter((m) => publishedCourseIds.has(m.courseId)),
      lessons: db.lessons.filter((l) => publishedCourseIds.has(l.courseId)),
      challenges: db.challenges.map(stripChallengeAnswer),
      cases: db.cases.map(stripCaseAnswers),
      submissions: mySubmissions,
      leaderboard,
      certificates: myCertificates,
      notifications: myNotifications,
      batches: myBatches,
      labTemplates: enabledTemplates,
      startedLabKeys: Array.from(startedSet),
      dailyLabs: (db.dailyLabs || [])
        .slice()
        .sort((a, b) => a.dayNumber - b.dayNumber)
        .map(stripDailyLabForStudent),
    });
  });

  app.post('/api/student/lessons/:id/toggle', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = repository.getState();
    const user = req.currentUser!;
    const lessonId = req.params.id;
    const lesson = db.lessons.find((l) => l.id === lessonId);
    if (!lesson) {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }

    const exists = user.completedLessonIds.includes(lessonId);
    if (exists) {
      user.completedLessonIds = user.completedLessonIds.filter((id) => id !== lessonId);
      user.totalScore = Math.max(0, user.totalScore - 20);
    } else {
      user.completedLessonIds.push(lessonId);
      user.totalScore += 20;
      appendAuditLog(
        { id: user.id, name: user.name, role: user.role },
        'LESSON_COMPLETED',
        'lesson',
        lesson.id,
        `Completed lesson "${lesson.title}" (+20 pts).`,
      );
    }

    repository.save();
    broadcastRealtimeEvent(
      'user:updated',
      { userId: user.id, action: 'lesson_toggled', lessonId },
      { userId: user.id, roles: ['instructor', 'admin', 'super_admin'] },
    );
    if (!exists) {
      emitStudentActivity(user, {
        category: 'checkin_lessons',
        action: 'lesson_completed',
        label: 'Lesson Completed',
        detail: `Completed lesson "${lesson.title}"`,
        outcomeText: '+20 pts',
        outcomeTone: 'emerald',
      });
    }
    res.json({
      completed: !exists,
      user: sanitizeUser(user),
    });
  });

  app.post('/api/student/labs/:templateKey/complete', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = repository.getState();
    const user = req.currentUser!;
    const templateKey = cleanText(req.params.templateKey, 40) as LabEnvironmentKey;
    const template = db.labTemplates.find((t) => t.key === templateKey && t.enabled);
    if (!template) {
      res.status(404).json({ error: 'Lab environment not found or disabled.' });
      return;
    }

    const current = Array.isArray(user.completedLabKeys) ? user.completedLabKeys : [];
    const exists = current.includes(templateKey);
    if (exists) {
      user.completedLabKeys = current.filter((key) => key !== templateKey);
      user.totalScore = Math.max(0, user.totalScore - 25);
    } else {
      user.completedLabKeys = [...current, templateKey];
      user.totalScore += 25;
      appendAuditLog(
        { id: user.id, name: user.name, role: user.role },
        'DEMO_LAB_COMPLETED',
        'lab',
        templateKey,
        `Marked simulated ${template.title} as completed (+25 pts).`,
      );
    }

    repository.save();
    broadcastRealtimeEvent(
      'lab:updated',
      { userId: user.id, templateKey, completed: !exists },
      { userId: user.id, roles: ['instructor', 'admin', 'super_admin'] },
    );
    emitStudentActivity(user, {
      category: 'labs',
      action: exists ? 'lab_reopened' : 'lab_completed',
      label: exists ? 'Lab Reopened' : 'Lab Completed',
      detail: exists ? `Unmarked ${template.title}` : `Completed ${template.title}`,
      templateKey,
      labTitle: template.title,
      outcomeText: exists ? 'Reopened' : '+25 pts',
      outcomeTone: exists ? 'amber' : 'emerald',
    });
    res.json({
      completed: !exists,
      user: sanitizeUser(user),
    });
  });

  app.post('/api/student/daily-labs/:id/submit', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = repository.getState();
    const user = req.currentUser!;
    const dayId = cleanText(req.params.id, 40);
    const day = (db.dailyLabs || []).find((d) => d.id === dayId);
    if (!day) {
      res.status(404).json({ error: 'Daily lab assignment not found.' });
      return;
    }
    if (!day.enabled) {
      res.status(403).json({
        error: `Day ${day.dayNumber} is currently locked by an administrator.`,
      });
      return;
    }

    const rawAnswer = cleanText(req.body?.answer, 200);
    if (!rawAnswer) {
      res.status(400).json({ error: 'Enter an answer before submitting.' });
      return;
    }

    const normalizedSubmission = normalizeDailyAnswer(rawAnswer);
    const isMatch = day.acceptedAnswers.some(
      (accepted) => normalizeDailyAnswer(accepted) === normalizedSubmission,
    );

    if (!isMatch) {
      res.json({
        correct: false,
        alreadyCompleted: false,
        pointsAwarded: 0,
        message: 'Answer did not match yet. Run the command in the steps or open the hint.',
      });
      return;
    }

    const completedIds = Array.isArray(user.completedDailyLabIds) ? user.completedDailyLabIds : [];
    const alreadyCompleted = completedIds.includes(day.id);

    if (!alreadyCompleted) {
      user.completedDailyLabIds = [...completedIds, day.id];
      user.totalScore += day.points;
      appendAuditLog(
        { id: user.id, name: user.name, role: user.role },
        'DAILY_LAB_COMPLETED',
        'daily_lab',
        day.id,
        `Solved Day ${day.dayNumber}: "${day.title}" (+${day.points} pts).`,
      );
      repository.save();
      broadcastRealtimeEvent(
        'user:updated',
        { userId: user.id, action: 'daily_lab_completed', dayId: day.id },
        { userId: user.id, roles: ['instructor', 'admin', 'super_admin'] },
      );
      emitStudentActivity(user, {
        category: 'labs',
        action: 'daily_lab_completed',
        label: 'Daily Lab Solved',
        detail: `Day ${day.dayNumber} · ${day.title}`,
        templateKey: day.recommendedLab,
        outcomeText: `+${day.points} pts`,
        outcomeTone: 'emerald',
      });
    }

    res.json({
      correct: true,
      alreadyCompleted,
      pointsAwarded: alreadyCompleted ? 0 : day.points,
      message: alreadyCompleted
        ? `Day ${day.dayNumber} answer verified (points previously awarded).`
        : `Correct! Day ${day.dayNumber} solved (+${day.points} pts).`,
      user: sanitizeUser(user),
    });
  });

  app.post('/api/student/challenges/:id/submit', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = repository.getState();
    const user = req.currentUser!;
    const challenge = db.challenges.find((c) => c.id === req.params.id);
    if (!challenge) {
      res.status(404).json({ error: 'Challenge not found.' });
      return;
    }

    const submittedFlag = cleanText(req.body?.answer, 200);
    const hintsUsed = Math.max(0, Math.min(3, Number(req.body?.hintsUsed) || 0));

    if (!submittedFlag) {
      res.status(400).json({ error: 'Enter an answer before submitting.' });
      return;
    }

    const alreadyPassed = db.submissions.some(
      (s) =>
        s.userId === user.id &&
        s.targetType === 'challenge' &&
        s.targetId === challenge.id &&
        s.status === 'passed',
    );

    const isMatch =
      submittedFlag.trim().toLowerCase() === challenge.expectedAnswer.trim().toLowerCase();
    const penalty = hintsUsed * 10;
    const scoreAwarded = isMatch ? Math.max(20, challenge.points - penalty) : 0;

    const submission = {
      id: `sub-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      userName: user.name,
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
      isDemo: user.isDemo,
    };

    db.submissions.unshift(submission);
    if (isMatch && !alreadyPassed) {
      user.totalScore += scoreAwarded;
    }

    appendAuditLog(
      { id: user.id, name: user.name, role: user.role },
      'CHALLENGE_SUBMITTED',
      'challenge',
      challenge.id,
      `Submitted challenge "${challenge.title}" -> ${submission.status}.`,
    );
    repository.save();
    broadcastRealtimeEvent(
      'submission:created',
      {
        submissionId: submission.id,
        targetType: 'challenge',
        targetId: challenge.id,
        targetTitle: challenge.title,
        userId: user.id,
        userName: user.name,
        status: submission.status,
      },
      { userId: user.id, roles: ['instructor', 'admin', 'super_admin'] },
    );
    emitStudentActivity(user, {
      id: `sub-${submission.id}`,
      category: 'cases_challenges',
      action: 'challenge_submitted',
      label: 'Challenge Submission',
      detail: challenge.title,
      outcomeText: `${submission.status === 'passed' ? 'Passed' : 'Incorrect'} · ${submission.scoreAwarded}/${submission.maxScore} pts`,
      outcomeTone: submission.status === 'passed' ? 'emerald' : 'red',
    });

    res.json({
      submission,
      user: sanitizeUser(user),
    });
  });

  app.post('/api/student/cases/:id/submit', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = repository.getState();
    const user = req.currentUser!;
    const targetCase = db.cases.find((c) => c.id === req.params.id);
    if (!targetCase) {
      res.status(404).json({ error: 'Investigation case not found.' });
      return;
    }

    const answers =
      req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const reportText = cleanText(req.body?.reportText, 5000);
    const hintsUsed = Math.max(0, Math.min(3, Number(req.body?.hintsUsed) || 0));

    if (reportText.length < 30) {
      res.status(400).json({
        error: 'Investigation report must be at least 30 characters summarizing findings and containment.',
      });
      return;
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
      userId: user.id,
      userName: user.name,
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
      isDemo: user.isDemo,
    };

    db.submissions.unshift(submission);

    // Notify instructors
    for (const inst of db.users.filter((u) => u.role === 'instructor')) {
      db.notifications.unshift({
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        userId: inst.id,
        title: 'New Case Report Submitted',
        message: `${user.name} submitted an investigation report for ${targetCase.caseCode}.`,
        category: 'evaluation',
        read: false,
        createdAt: new Date().toISOString(),
      });
    }

    appendAuditLog(
      { id: user.id, name: user.name, role: user.role },
      'CASE_REPORT_SUBMITTED',
      'case',
      targetCase.id,
      `Submitted investigation report for ${targetCase.caseCode}.`,
    );
    repository.save();
    broadcastRealtimeEvent(
      'submission:created',
      {
        submissionId: submission.id,
        targetType: 'case',
        targetId: targetCase.id,
        targetTitle: targetCase.title,
        caseCode: targetCase.caseCode,
        userId: user.id,
        userName: user.name,
      },
      { userId: user.id, roles: ['instructor', 'admin', 'super_admin'] },
    );
    emitStudentActivity(user, {
      id: `sub-${submission.id}`,
      category: 'cases_challenges',
      action: 'case_submitted',
      label: 'Case Submission',
      detail: targetCase.title,
      outcomeText: `Pending Review · ${submission.scoreAwarded}/${submission.maxScore} pts`,
      outcomeTone: 'amber',
    });

    res.status(201).json({ submission });
  });

  // Practice Check for Case Questions (returns match boolean only; never exposes answer key)
  app.post('/api/student/cases/:id/practice-check', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = repository.getState();
    const targetCase = db.cases.find((c) => c.id === req.params.id);
    if (!targetCase) {
      res.status(404).json({ error: 'Investigation case not found.' });
      return;
    }

    const answers =
      req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const results: Record<string, boolean> = {};
    let correctCount = 0;

    for (const q of targetCase.questions) {
      const userAns = cleanText(answers[q.id], 300).toLowerCase();
      const accepted = targetCase.questionAnswers[q.id] || [];
      const isCorrect = userAns.length > 0 && accepted.some((a) => a.toLowerCase() === userAns);
      results[q.id] = isCorrect;
      if (isCorrect) correctCount += 1;
    }

    res.json({
      results,
      correctCount,
      totalCount: targetCase.questions.length,
    });
  });

  app.post('/api/student/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = repository.getState();
    const notif = db.notifications.find(
      (n) => n.id === req.params.id && n.userId === req.currentUser!.id,
    );
    if (!notif) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    notif.read = true;
    repository.save();
    broadcastRealtimeEvent(
      'notification:updated',
      { notificationId: notif.id },
      { userId: req.currentUser!.id },
    );
    res.json({ notification: notif });
  });

  // ========================
  // LAB WORKSPACE ENDPOINTS
  // ========================
  app.get('/api/labs/session/:templateKey', requireAuth, (req: AuthenticatedRequest, res) => {
    const key = req.params.templateKey as LabEnvironmentKey;
    const session = labProvider.getSession(req.currentUser!.id, key);
    res.json({ session, mode: labProvider.mode });
  });

  app.post('/api/labs/session', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = repository.getState();
    const user = req.currentUser!;
    const templateKey = cleanText(req.body?.templateKey, 40) as LabEnvironmentKey;
    const action = cleanText(req.body?.action, 20);

    const template = db.labTemplates.find((t) => t.key === templateKey && t.enabled);
    if (!template) {
      res.status(404).json({ error: 'Lab template not found or disabled.' });
      return;
    }

    const duration = template.defaultDurationMinutes || db.settings.defaultLabMinutes;

    if (action === 'start') {
      const session = labProvider.startSession(user.id, template, duration);
      appendAuditLog(
        { id: user.id, name: user.name, role: user.role },
        'DEMO_LAB_STARTED',
        'lab',
        templateKey,
        `Started simulated ${template.title} session.`,
      );
      repository.save();
      broadcastRealtimeEvent(
        'lab:updated',
        { userId: user.id, templateKey, action: 'start' },
        { userId: user.id, roles: ['admin', 'super_admin'] },
      );
      emitStudentActivity(user, {
        category: 'labs',
        action: 'lab_start',
        label: 'Lab Session Started',
        detail: `Launched ${template.title}`,
        templateKey,
        labTitle: template.title,
        outcomeText: 'Running',
        outcomeTone: 'emerald',
      });
      res.json({ session });
      return;
    }
    if (action === 'stop') {
      const session = labProvider.stopSession(user.id, templateKey);
      broadcastRealtimeEvent(
        'lab:updated',
        { userId: user.id, templateKey, action: 'stop' },
        { userId: user.id, roles: ['admin', 'super_admin'] },
      );
      emitStudentActivity(user, {
        category: 'labs',
        action: 'lab_stop',
        label: 'Lab Session Stopped',
        detail: `Stopped ${template.title}`,
        templateKey,
        labTitle: template.title,
        outcomeText: 'Stopped',
        outcomeTone: 'amber',
      });
      res.json({ session });
      return;
    }
    if (action === 'reset') {
      const session = labProvider.resetSession(user.id, template, duration);
      broadcastRealtimeEvent(
        'lab:updated',
        { userId: user.id, templateKey, action: 'reset' },
        { userId: user.id, roles: ['admin', 'super_admin'] },
      );
      emitStudentActivity(user, {
        category: 'labs',
        action: 'lab_reset',
        label: 'Lab Workspace Reset',
        detail: `Reset ${template.title} session`,
        templateKey,
        labTitle: template.title,
        outcomeText: 'Reset',
        outcomeTone: 'cyan',
      });
      res.json({ session });
      return;
    }

    res.status(400).json({ error: 'Invalid lab action. Use start, stop, or reset.' });
  });

  app.post('/api/labs/command', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = repository.getState();
    const user = req.currentUser!;
    const templateKey = cleanText(req.body?.templateKey, 40) as LabEnvironmentKey;
    const command = cleanText(req.body?.command, 300);
    const result = labProvider.executeDemoCommand(user.id, templateKey, command);
    const template = db.labTemplates.find((t) => t.key === templateKey);
    const labTitle = template?.title || templateKey;
    if (command.trim().length > 0) {
      const firstLine = result.output[0] || '';
      const inactive = firstLine.includes('[Simulation Inactive]');
      emitStudentActivity(user, {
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
    res.json(result);
  });

  app.post('/api/labs/mentor', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = repository.getState();
    const user = req.currentUser!;
    const templateKey = cleanText(req.body?.templateKey, 40) as LabEnvironmentKey;
    const question = cleanText(req.body?.question, 500);
    const rawLevel = Number(req.body?.hintLevel);
    const hintLevel: MentorHintLevel = rawLevel === 2 ? 2 : rawLevel === 3 ? 3 : 1;

    const template = db.labTemplates.find((t) => t.key === templateKey && t.enabled);
    if (!template) {
      res.status(404).json({ error: 'Lab environment not found or disabled.' });
      return;
    }

    if (question.length < 3) {
      res.status(400).json({ error: 'Ask a specific question or choose a hint prompt (at least 3 characters).' });
      return;
    }

    const recentTerminalLines: string[] = Array.isArray(req.body?.recentTerminalLines)
      ? req.body.recentTerminalLines
          .slice(-20)
          .map((line: unknown) => cleanText(line, 240))
          .filter(Boolean)
      : [];

    const history: MentorHistoryTurn[] = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-6)
          .filter(
            (turn: unknown): turn is { role: 'user' | 'model'; text: string } =>
              Boolean(turn) &&
              typeof turn === 'object' &&
              ((turn as { role?: unknown }).role === 'user' ||
                (turn as { role?: unknown }).role === 'model') &&
              typeof (turn as { text?: unknown }).text === 'string',
          )
          .map((turn: { role: 'user' | 'model'; text: string }) => ({
            role: turn.role,
            text: cleanText(turn.text, 600),
          }))
      : [];

    const relatedCaseTitles = db.cases
      .filter((c) => c.recommendedLab === templateKey)
      .map((c) => `${c.caseCode}: ${c.title}`);

    try {
      const result = await generateLabMentorHint({
        template,
        relatedCaseTitles,
        question,
        hintLevel,
        recentTerminalLines,
        history,
      });
      emitStudentActivity(user, {
        category: 'labs',
        action: 'lab_mentor',
        label: 'Lab Mentor Hint',
        detail: `${template.title} · "${question.slice(0, 90)}"`,
        templateKey,
        labTitle: template.title,
        outcomeText: `Tier ${hintLevel} Hint`,
        outcomeTone: 'cyan',
      });
      res.json(result);
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
      const message =
        err instanceof Error ? err.message : 'Unable to generate Lab Mentor hint.';
      res.status(statusCode).json({ error: message });
    }
  });

  // ========================
  // INSTRUCTOR PORTAL ENDPOINTS
  // ========================
  app.get(
    '/api/instructor/workspace',
    requireAuth,
    requireRole('instructor', 'admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const students = db.users
        .filter((u) => u.role === 'student')
        .map((u) => sanitizeUser(u, false));

      res.json({
        tracks: db.tracks,
        batches: db.batches,
        students,
        courses: db.courses,
        modules: db.modules,
        lessons: db.lessons,
        challenges: db.challenges.map(stripChallengeAnswer),
        cases: db.cases.map(stripCaseAnswers),
        submissions: db.submissions,
        notifications: db.notifications.filter((n) => n.userId === req.currentUser!.id),
      });
    },
  );

  app.post(
    '/api/instructor/courses',
    requireAuth,
    requireRole('instructor', 'admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const user = req.currentUser!;
      const trackId = cleanText(req.body?.trackId, 40);
      const title = cleanText(req.body?.title, 160);
      const description = cleanText(req.body?.description, 800);
      const difficulty = cleanText(req.body?.difficulty, 20) as
        | 'Beginner'
        | 'Intermediate'
        | 'Advanced';
      const estimatedHours = Math.max(1, Math.min(100, Number(req.body?.estimatedHours) || 6));

      if (!db.tracks.some((t) => t.id === trackId) || title.length < 3 || description.length < 10) {
        res.status(400).json({ error: 'Provide a valid track, title, and course description.' });
        return;
      }

      const courseId = `course-${crypto.randomUUID().slice(0, 8)}`;
      const course = {
        id: courseId,
        trackId,
        title,
        description,
        difficulty: ['Beginner', 'Intermediate', 'Advanced'].includes(difficulty)
          ? difficulty
          : 'Beginner',
        estimatedHours,
        instructorId: user.id,
        published: true,
        isDemo: user.isDemo,
        createdAt: new Date().toISOString(),
      };
      const defaultModule = {
        id: `mod-${crypto.randomUUID().slice(0, 8)}`,
        courseId,
        title: 'Module 1: Core Foundations',
        order: 1,
        summary: 'Primary concepts and applied exercises.',
      };

      db.courses.push(course);
      db.modules.push(defaultModule);
      appendAuditLog(
        { id: user.id, name: user.name, role: user.role },
        'COURSE_CREATED',
        'course',
        course.id,
        `Created course "${course.title}".`,
      );
      repository.save();
      broadcastRealtimeEvent('curriculum:updated', { entity: 'course', id: course.id });
      res.status(201).json({ course, module: defaultModule });
    },
  );

  app.post(
    '/api/instructor/lessons',
    requireAuth,
    requireRole('instructor', 'admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const user = req.currentUser!;
      const courseId = cleanText(req.body?.courseId, 60);
      const title = cleanText(req.body?.title, 160);
      const content = cleanText(req.body?.content, 4000);
      const durationMinutes = Math.max(5, Math.min(180, Number(req.body?.durationMinutes) || 20));
      const takeawaysRaw = cleanText(req.body?.takeaways, 600);

      const course = db.courses.find((c) => c.id === courseId);
      if (!course || title.length < 3 || content.length < 20) {
        res.status(400).json({ error: 'Select a course and provide lesson title and content.' });
        return;
      }

      let moduleItem = db.modules.find((m) => m.courseId === courseId);
      if (!moduleItem) {
        moduleItem = {
          id: `mod-${crypto.randomUUID().slice(0, 8)}`,
          courseId,
          title: 'Module 1: Foundations',
          order: 1,
          summary: 'Core course module.',
        };
        db.modules.push(moduleItem);
      }

      const existingCount = db.lessons.filter((l) => l.courseId === courseId).length;
      const lesson = {
        id: `lesson-${crypto.randomUUID().slice(0, 8)}`,
        courseId,
        moduleId: moduleItem.id,
        title,
        order: existingCount + 1,
        durationMinutes,
        content,
        keyTakeaways: takeawaysRaw
          ? takeawaysRaw
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean)
          : ['Review the core operational takeaway before proceeding.'],
        isDemo: user.isDemo,
      };

      db.lessons.push(lesson);
      appendAuditLog(
        { id: user.id, name: user.name, role: user.role },
        'LESSON_CREATED',
        'lesson',
        lesson.id,
        `Added lesson "${lesson.title}" to course ${course.title}.`,
      );
      repository.save();
      broadcastRealtimeEvent('curriculum:updated', { entity: 'lesson', id: lesson.id });
      res.status(201).json({ lesson });
    },
  );

  app.post(
    '/api/instructor/challenges',
    requireAuth,
    requireRole('instructor', 'admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const user = req.currentUser!;
      const trackId = cleanText(req.body?.trackId, 40);
      const courseId = cleanText(req.body?.courseId, 60);
      const title = cleanText(req.body?.title, 160);
      const category = cleanText(req.body?.category, 60) || 'Practical Security';
      const difficulty = cleanText(req.body?.difficulty, 20) as
        | 'Beginner'
        | 'Intermediate'
        | 'Advanced';
      const points = Math.max(25, Math.min(500, Number(req.body?.points) || 100));
      const prompt = cleanText(req.body?.prompt, 2000);
      const flagFormat = cleanText(req.body?.flagFormat, 80) || 'plain text';
      const expectedAnswer = cleanText(req.body?.expectedAnswer, 200);
      const solutionGuide = cleanText(req.body?.solutionGuide, 1200);
      const hint1 = cleanText(req.body?.hint1, 300);
      const hint2 = cleanText(req.body?.hint2, 300);
      const hint3 = cleanText(req.body?.hint3, 300);

      if (!db.tracks.some((t) => t.id === trackId) || title.length < 3 || !prompt || !expectedAnswer) {
        res.status(400).json({
          error: 'Track, title, challenge prompt, and expected answer are required.',
        });
        return;
      }

      const challenge: StoredChallenge = {
        id: `chal-${crypto.randomUUID().slice(0, 8)}`,
        trackId,
        courseId: courseId || db.courses.find((c) => c.trackId === trackId)?.id || 'course-1',
        title,
        category,
        difficulty: ['Beginner', 'Intermediate', 'Advanced'].includes(difficulty)
          ? difficulty
          : 'Beginner',
        points,
        prompt,
        flagFormat,
        expectedAnswer,
        solutionGuide:
          solutionGuide ||
          `Verify prompt artifacts carefully and submit the exact value matching format "${flagFormat}".`,
        hints: [hint1, hint2, hint3].filter(Boolean),
        isDemo: user.isDemo,
        createdBy: user.id,
        createdAt: new Date().toISOString(),
      };

      db.challenges.push(challenge);
      appendAuditLog(
        { id: user.id, name: user.name, role: user.role },
        'CHALLENGE_CREATED',
        'challenge',
        challenge.id,
        `Created practical challenge "${challenge.title}".`,
      );
      repository.save();
      broadcastRealtimeEvent('curriculum:updated', { entity: 'challenge', id: challenge.id });
      res.status(201).json({ challenge: stripChallengeAnswer(challenge) });
    },
  );

  app.post(
    '/api/instructor/cases',
    requireAuth,
    requireRole('instructor', 'admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const user = req.currentUser!;
      const trackId = cleanText(req.body?.trackId, 40);
      const caseCode = cleanText(req.body?.caseCode, 30).toUpperCase();
      const title = cleanText(req.body?.title, 160);
      const difficulty = cleanText(req.body?.difficulty, 20) as
        | 'Beginner'
        | 'Intermediate'
        | 'Advanced';
      const background = cleanText(req.body?.background, 2500);
      const objective = cleanText(req.body?.objective, 300);
      const evidenceLabel = cleanText(req.body?.evidenceLabel, 120) || 'Synthetic Log Extract';
      const evidenceContent = cleanText(req.body?.evidenceContent, 2500);
      const questionPrompt = cleanText(req.body?.questionPrompt, 300);
      const questionAnswer = cleanText(req.body?.questionAnswer, 200);
      const hint1 = cleanText(req.body?.hint1, 300) || 'Review the primary timestamped log artifact.';
      const hint2 = cleanText(req.body?.hint2, 300) || 'Correlate source IP and process execution lines.';
      const hint3 = cleanText(req.body?.hint3, 300) || 'Verify exact identifier from the synthetic artifact.';

      if (!db.tracks.some((t) => t.id === trackId) || !caseCode || !title || !background || !evidenceContent || !questionPrompt || !questionAnswer) {
        res.status(400).json({
          error: 'Case code, title, track, background, synthetic evidence, question, and answer are required.',
        });
        return;
      }

      const newCase: StoredCase = {
        id: `case-${crypto.randomUUID().slice(0, 8)}`,
        trackId,
        caseCode,
        title,
        difficulty: ['Beginner', 'Intermediate', 'Advanced'].includes(difficulty)
          ? difficulty
          : 'Intermediate',
        estimatedMinutes: 45,
        maxScore: 100,
        background,
        learningObjectives: [
          objective || 'Analyze synthetic evidence and document containment recommendations.',
        ],
        evidence: [
          {
            id: `ev-${crypto.randomUUID().slice(0, 6)}`,
            label: evidenceLabel,
            type: 'Log',
            sourceHost: 'synthetic-host-01',
            timestamp: new Date().toISOString(),
            summary: 'Instructor-authored synthetic investigation artifact.',
            content: evidenceContent,
          },
        ],
        questions: [
          {
            id: 'q1',
            prompt: questionPrompt,
            placeholder: 'Enter finding',
            points: 60,
          },
        ],
        questionAnswers: {
          q1: [questionAnswer.toLowerCase()],
        },
        progressiveHints: [hint1, hint2, hint3],
        isDemo: user.isDemo,
        createdBy: user.id,
        createdAt: new Date().toISOString(),
      };

      db.cases.push(newCase);
      appendAuditLog(
        { id: user.id, name: user.name, role: user.role },
        'CASE_STUDY_CREATED',
        'case',
        newCase.id,
        `Published investigation case ${newCase.caseCode}: ${newCase.title}.`,
      );
      repository.save();
      broadcastRealtimeEvent('curriculum:updated', { entity: 'case', id: newCase.id });
      res.status(201).json({ caseItem: stripCaseAnswers(newCase) });
    },
  );

  app.patch(
    '/api/instructor/hints',
    requireAuth,
    requireRole('instructor', 'admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const user = req.currentUser!;
      const targetType = cleanText(req.body?.targetType, 20);
      const targetId = cleanText(req.body?.targetId, 60);
      const hintsInput = Array.isArray(req.body?.hints) ? req.body.hints : [];
      const cleanedHints = hintsInput.map((h: unknown) => cleanText(h, 400)).filter(Boolean);

      if (targetType === 'challenge') {
        const ch = db.challenges.find((c) => c.id === targetId);
        if (!ch) {
          res.status(404).json({ error: 'Challenge not found.' });
          return;
        }
        ch.hints = cleanedHints.slice(0, 5);
        appendAuditLog(
          { id: user.id, name: user.name, role: user.role },
          'HINTS_UPDATED',
          'challenge',
          ch.id,
          `Updated hints for challenge "${ch.title}".`,
        );
        repository.save();
        broadcastRealtimeEvent('curriculum:updated', { entity: 'hints', id: ch.id });
        res.json({ challenge: stripChallengeAnswer(ch) });
        return;
      }

      if (targetType === 'case') {
        const c = db.cases.find((item) => item.id === targetId);
        if (!c) {
          res.status(404).json({ error: 'Case study not found.' });
          return;
        }
        if (cleanedHints.length < 3) {
          res.status(400).json({ error: 'Case studies require 3 progressive hints.' });
          return;
        }
        c.progressiveHints = [cleanedHints[0], cleanedHints[1], cleanedHints[2]];
        appendAuditLog(
          { id: user.id, name: user.name, role: user.role },
          'HINTS_UPDATED',
          'case',
          c.id,
          `Updated 3 progressive hints for ${c.caseCode}.`,
        );
        repository.save();
        broadcastRealtimeEvent('curriculum:updated', { entity: 'hints', id: c.id });
        res.json({ caseItem: stripCaseAnswers(c) });
        return;
      }

      res.status(400).json({ error: 'Invalid targetType.' });
    },
  );

  app.post(
    '/api/instructor/batches/:batchId/enroll',
    requireAuth,
    requireRole('instructor', 'admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const user = req.currentUser!;
      const batch = db.batches.find((b) => b.id === req.params.batchId);
      const studentId = cleanText(req.body?.studentId, 60);
      const student = db.users.find((u) => u.id === studentId && u.role === 'student');

      if (!batch || !student) {
        res.status(404).json({ error: 'Batch or student not found.' });
        return;
      }

      const enrolled = student.batchIds.includes(batch.id);
      if (enrolled) {
        student.batchIds = student.batchIds.filter((id) => id !== batch.id);
      } else {
        student.batchIds.push(batch.id);
      }

      appendAuditLog(
        { id: user.id, name: user.name, role: user.role },
        enrolled ? 'STUDENT_REMOVED_FROM_BATCH' : 'STUDENT_ENROLLED_IN_BATCH',
        'batch',
        batch.id,
        `${student.name} ${enrolled ? 'removed from' : 'enrolled in'} ${batch.cohortCode}.`,
      );
      repository.save();
      broadcastRealtimeEvent(
        'user:updated',
        { userId: student.id, batchId: batch.id, action: 'batch_enrollment' },
        { userId: student.id, roles: ['instructor', 'admin', 'super_admin'] },
      );
      res.json({ student: sanitizeUser(student), enrolled: !enrolled });
    },
  );

  app.post(
    '/api/instructor/submissions/:id/evaluate',
    requireAuth,
    requireRole('instructor', 'admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const evaluator = req.currentUser!;
      const sub = db.submissions.find((s) => s.id === req.params.id);
      if (!sub) {
        res.status(404).json({ error: 'Submission not found.' });
        return;
      }

      const scoreAwarded = Math.max(0, Math.min(sub.maxScore, Number(req.body?.scoreAwarded) || 0));
      const feedback = cleanText(req.body?.feedback, 1500);
      const issueCertificate = Boolean(req.body?.issueCertificate);

      if (feedback.length < 5) {
        res.status(400).json({ error: 'Provide constructive evaluation feedback.' });
        return;
      }

      const previousAward = sub.status === 'graded' ? sub.scoreAwarded : 0;
      sub.scoreAwarded = scoreAwarded;
      sub.feedback = feedback;
      sub.status = 'graded';
      sub.evaluatedBy = evaluator.id;
      sub.evaluatedAt = new Date().toISOString();

      const student = db.users.find((u) => u.id === sub.userId);
      if (student) {
        student.totalScore = Math.max(0, student.totalScore - previousAward + scoreAwarded);
        db.notifications.unshift({
          id: `notif-${crypto.randomUUID().slice(0, 8)}`,
          userId: student.id,
          title: `Evaluation Completed: ${sub.targetTitle}`,
          message: `Score: ${scoreAwarded}/${sub.maxScore}. Instructor note: ${feedback.slice(0, 120)}`,
          category: 'evaluation',
          read: false,
          createdAt: new Date().toISOString(),
        });

        if (issueCertificate && scoreAwarded >= 75) {
          const caseItem = db.cases.find((c) => c.id === sub.targetId);
          const track = db.tracks.find((t) => t.id === caseItem?.trackId);
          db.certificates.unshift({
            id: `cert-${crypto.randomUUID().slice(0, 8)}`,
            userId: student.id,
            recipientName: student.name,
            trackTitle: track?.title || 'Cybersecurity Operations',
            courseTitle: sub.targetTitle,
            issuedAt: new Date().toISOString(),
            verificationCode: `CYBER-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            isDemo: student.isDemo,
          });
        }
      }

      appendAuditLog(
        { id: evaluator.id, name: evaluator.name, role: evaluator.role },
        'SUBMISSION_EVALUATED',
        'submission',
        sub.id,
        `Graded ${sub.targetTitle} for ${sub.userName}: ${scoreAwarded}/${sub.maxScore}.`,
      );
      repository.save();
      broadcastRealtimeEvent(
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
      res.json({ submission: sub });
    },
  );

  // ========================
  // ADMIN & SUPER ADMIN ENDPOINTS
  // ========================
  app.get(
    '/api/admin/workspace',
    requireAuth,
    requireRole('admin', 'super_admin'),
    (_req, res) => {
      const db = repository.getState();
      const totalUsers = db.users.length;
      const studentCount = db.users.filter((u) => u.role === 'student').length;
      const instructorCount = db.users.filter((u) => u.role === 'instructor').length;
      const gradedCount = db.submissions.filter(
        (s) => s.status === 'graded' || s.status === 'passed',
      ).length;
      const pendingCount = db.submissions.filter((s) => s.status === 'pending_review').length;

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

      res.json({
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
          totalUsers,
          studentCount,
          instructorCount,
          activeBatches: db.batches.filter((b) => b.status === 'active').length,
          publishedCourses: db.courses.filter((c) => c.published).length,
          gradedSubmissions: gradedCount,
          pendingSubmissions: pendingCount,
          certificatesIssued: db.certificates.length,
        },
      });
    },
  );

  app.post(
    '/api/admin/users',
    requireAuth,
    requireRole('admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const actor = req.currentUser!;
      const name = cleanText(req.body?.name, 120);
      const phoneNumber = cleanText(req.body?.phoneNumber, 40);
      const role = cleanText(req.body?.role, 20) as UserRole;
      const organization = cleanText(req.body?.organization, 120) || 'Cyber Defense Cohort';
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!['student', 'instructor', 'admin', 'super_admin'].includes(role)) {
        res.status(400).json({ error: 'Invalid role selected.' });
        return;
      }
      if ((role === 'admin' || role === 'super_admin') && actor.role !== 'super_admin') {
        res.status(403).json({ error: 'Only a Super Administrator may provision Administrator accounts.' });
        return;
      }
      if (name.length < 2 || !isValidPhone(phoneNumber)) {
        res.status(400).json({ error: 'Provide a valid full name and phone number.' });
        return;
      }

      let passwordHash: string | null = null;
      if (rawPassword.length > 0) {
        const strengthErr = validatePasswordStrength(rawPassword, db.settings.requireStrongPasswords);
        if (strengthErr) {
          res.status(400).json({ error: strengthErr });
          return;
        }
        passwordHash = hashPassword(rawPassword);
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
      appendAuditLog(
        { id: actor.id, name: actor.name, role: actor.role },
        'USER_PROVISIONED',
        'user',
        created.id,
        `Provisioned ${created.role} record for ${created.name}.`,
      );
      repository.save();
      broadcastRealtimeEvent(
        'user:updated',
        { userId: created.id, action: 'provisioned' },
        { roles: ['instructor', 'admin', 'super_admin'] },
      );
      res.status(201).json({ user: sanitizeUser(created, true) });
    },
  );

  app.patch(
    '/api/admin/users/:id',
    requireAuth,
    requireRole('admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const actor = req.currentUser!;
      const target = db.users.find((u) => u.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const nextStatus = cleanText(req.body?.status, 20);
      const nextRole = cleanText(req.body?.role, 20) as UserRole;

      if (nextRole && nextRole !== target.role) {
        if (!['student', 'instructor', 'admin', 'super_admin'].includes(nextRole)) {
          res.status(400).json({ error: 'Invalid target role.' });
          return;
        }
        if (
          (nextRole === 'admin' ||
            nextRole === 'super_admin' ||
            target.role === 'admin' ||
            target.role === 'super_admin') &&
          actor.role !== 'super_admin'
        ) {
          res.status(403).json({
            error: 'Only a Super Administrator may change Administrator or Super Administrator roles.',
          });
          return;
        }
        target.role = nextRole;
      }

      if (nextStatus === 'active' || nextStatus === 'suspended') {
        if (target.id === actor.id && nextStatus === 'suspended') {
          res.status(400).json({ error: 'You cannot suspend your own active session account.' });
          return;
        }
        target.status = nextStatus;
      }

      appendAuditLog(
        { id: actor.id, name: actor.name, role: actor.role },
        'USER_UPDATED',
        'user',
        target.id,
        `Updated ${target.name} (role=${target.role}, status=${target.status}).`,
      );
      repository.save();
      broadcastRealtimeEvent('user:updated', { userId: target.id, action: 'admin_updated' });
      res.json({ user: sanitizeUser(target) });
    },
  );

  app.post(
    '/api/admin/batches',
    requireAuth,
    requireRole('admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const actor = req.currentUser!;
      const name = cleanText(req.body?.name, 140);
      const cohortCode = cleanText(req.body?.cohortCode, 40).toUpperCase();
      const trackId = cleanText(req.body?.trackId, 40);
      const instructorId = cleanText(req.body?.instructorId, 60);
      const startDate = cleanText(req.body?.startDate, 20) || '2026-12-10';
      const endDate = cleanText(req.body?.endDate, 20) || '2027-03-10';

      if (name.length < 3 || !cohortCode || !db.tracks.some((t) => t.id === trackId)) {
        res.status(400).json({ error: 'Batch name, cohort code, and track are required.' });
        return;
      }
      if (db.batches.some((b) => b.cohortCode === cohortCode)) {
        res.status(409).json({ error: 'Cohort code already exists.' });
        return;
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
        isDemo: actor.isDemo,
      };
      db.batches.push(batch);
      appendAuditLog(
        { id: actor.id, name: actor.name, role: actor.role },
        'BATCH_CREATED',
        'batch',
        batch.id,
        `Created cohort ${batch.cohortCode} (${batch.name}).`,
      );
      repository.save();
      broadcastRealtimeEvent('curriculum:updated', { entity: 'batch', id: batch.id });
      res.status(201).json({ batch });
    },
  );

  app.patch(
    '/api/admin/courses/:id',
    requireAuth,
    requireRole('admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const actor = req.currentUser!;
      const course = db.courses.find((c) => c.id === req.params.id);
      if (!course) {
        res.status(404).json({ error: 'Course not found.' });
        return;
      }
      if (typeof req.body?.published === 'boolean') {
        course.published = req.body.published;
      }
      appendAuditLog(
        { id: actor.id, name: actor.name, role: actor.role },
        'COURSE_UPDATED',
        'course',
        course.id,
        `Set published=${course.published} for "${course.title}".`,
      );
      repository.save();
      broadcastRealtimeEvent('curriculum:updated', { entity: 'course', id: course.id });
      res.json({ course });
    },
  );

  app.patch(
    '/api/admin/lab-templates/:id',
    requireAuth,
    requireRole('admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const actor = req.currentUser!;
      const tpl = db.labTemplates.find((t) => t.id === req.params.id);
      if (!tpl) {
        res.status(404).json({ error: 'Lab template not found.' });
        return;
      }
      if (typeof req.body?.enabled === 'boolean') {
        tpl.enabled = req.body.enabled;
      }
      if (typeof req.body?.defaultDurationMinutes === 'number') {
        tpl.defaultDurationMinutes = Math.max(10, Math.min(180, req.body.defaultDurationMinutes));
      }
      appendAuditLog(
        { id: actor.id, name: actor.name, role: actor.role },
        'LAB_TEMPLATE_UPDATED',
        'lab_template',
        tpl.id,
        `Updated ${tpl.title} (enabled=${tpl.enabled}, duration=${tpl.defaultDurationMinutes}m).`,
      );
      repository.save();
      broadcastRealtimeEvent('curriculum:updated', { entity: 'lab_template', id: tpl.id });
      res.json({ labTemplate: tpl });
    },
  );

  app.post(
    '/api/admin/daily-labs/bulk-access',
    requireAuth,
    requireRole('admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const actor = req.currentUser!;
      if (typeof req.body?.enabled !== 'boolean') {
        res.status(400).json({ error: 'Specify enabled: true or false.' });
        return;
      }

      const enabled = req.body.enabled;
      const phase = cleanText(req.body?.phase, 140);
      const hasRange = req.body?.fromDay !== undefined || req.body?.toDay !== undefined;
      const rawFrom = Number(req.body?.fromDay ?? 1);
      const rawTo = Number(req.body?.toDay ?? 100);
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
        { id: actor.id, name: actor.name, role: actor.role },
        'DAILY_LAB_BULK_ACCESS_UPDATED',
        'daily_lab',
        phase || `${minDay}-${maxDay}`,
        `Set ${updatedCount} daily labs to ${enabled ? 'ON' : 'OFF'}${phase ? ` (${phase})` : ` (Days ${minDay}–${maxDay})`}.`,
      );
      repository.save();
      broadcastRealtimeEvent('curriculum:updated', {
        entity: 'daily_labs_bulk',
        enabled,
      });
      res.json({
        updatedCount,
        dailyLabs: allDays.slice().sort((a, b) => a.dayNumber - b.dayNumber),
      });
    },
  );

  app.patch(
    '/api/admin/daily-labs/:id',
    requireAuth,
    requireRole('admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const actor = req.currentUser!;
      const day = (db.dailyLabs || []).find((d) => d.id === req.params.id);
      if (!day) {
        res.status(404).json({ error: 'Daily lab assignment not found.' });
        return;
      }
      if (typeof req.body?.enabled === 'boolean') {
        day.enabled = req.body.enabled;
      }
      appendAuditLog(
        { id: actor.id, name: actor.name, role: actor.role },
        'DAILY_LAB_ACCESS_UPDATED',
        'daily_lab',
        day.id,
        `Set Day ${day.dayNumber} ("${day.title}") access=${day.enabled ? 'ON' : 'OFF'}.`,
      );
      repository.save();
      broadcastRealtimeEvent('curriculum:updated', {
        entity: 'daily_lab',
        id: day.id,
        enabled: day.enabled,
      });
      res.json({ dailyLab: day });
    },
  );

  app.delete(
    '/api/admin/cases/:id',
    requireAuth,
    requireRole('admin', 'super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const actor = req.currentUser!;
      const idx = db.cases.findIndex((c) => c.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Case study not found.' });
        return;
      }
      const [removed] = db.cases.splice(idx, 1);
      appendAuditLog(
        { id: actor.id, name: actor.name, role: actor.role },
        'CASE_DELETED',
        'case',
        removed.id,
        `Removed investigation case ${removed.caseCode}.`,
      );
      repository.save();
      broadcastRealtimeEvent('curriculum:updated', { entity: 'case_deleted', id: removed.id });
      res.json({ removedId: removed.id });
    },
  );

  app.patch(
    '/api/admin/settings',
    requireAuth,
    requireRole('super_admin'),
    (req: AuthenticatedRequest, res) => {
      const db = repository.getState();
      const actor = req.currentUser!;

      if (typeof req.body?.allowSelfRegistration === 'boolean') {
        db.settings.allowSelfRegistration = req.body.allowSelfRegistration;
      }
      if (typeof req.body?.demoPreviewEnabled === 'boolean') {
        db.settings.demoPreviewEnabled = req.body.demoPreviewEnabled;
      }
      if (typeof req.body?.requireStrongPasswords === 'boolean') {
        db.settings.requireStrongPasswords = req.body.requireStrongPasswords;
      }
      if (typeof req.body?.defaultLabMinutes === 'number') {
        db.settings.defaultLabMinutes = Math.max(15, Math.min(120, req.body.defaultLabMinutes));
      }

      appendAuditLog(
        { id: actor.id, name: actor.name, role: actor.role },
        'PLATFORM_SETTINGS_UPDATED',
        'settings',
        'platform',
        `Updated platform settings (selfReg=${db.settings.allowSelfRegistration}, demoPreview=${db.settings.demoPreviewEnabled}).`,
      );
      repository.save();
      broadcastRealtimeEvent('curriculum:updated', { entity: 'settings' });
      res.json({ settings: db.settings });
    },
  );

  app.post(
    '/api/admin/reset-demo',
    requireAuth,
    requireRole('super_admin'),
    (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      repository.resetDemoSeed();
      appendAuditLog(
        { id: actor.id, name: actor.name, role: actor.role },
        'DEMO_DATA_RESET',
        'database',
        'seed',
        'Restored initial demonstration seed records while preserving real accounts.',
      );
      repository.save();
      broadcastRealtimeEvent('curriculum:updated', { entity: 'demo_reset' });
      res.json({ ok: true });
    },
  );

  // ========================
  // VITE / STATIC SERVING & HTTP/WS SERVER
  // ========================
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  attachRealtimeServer(httpServer, {
    verifyToken: verifySessionToken,
    getActiveUser: (userId: string) => {
      const db = repository.getState();
      const found = db.users.find((u) => u.id === userId);
      if (!found) return null;
      return {
        id: found.id,
        role: found.role,
        name: found.name,
        status: found.status,
      };
    },
  });

  const PORT = Number(process.env.PORT) || 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`HMA_CyberTech Labs HTTP/WS listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
