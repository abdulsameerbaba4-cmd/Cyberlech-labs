import { createInitialSeedState, type DatabaseState } from './seedData.ts';

export interface SupabaseConfig {
  url: string;
  serviceRoleKeyConfigured: boolean;
  databaseUrlConfigured: boolean;
}

export interface SupabaseCredentials {
  url: string;
  serviceRoleKey: string;
}

function validateSupabaseUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return null;
  }
  return parsed.origin;
}

export function resolveSupabaseCredentials(envOverride?: {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}): SupabaseCredentials | null {
  const rawUrl =
    envOverride?.SUPABASE_URL ??
    (typeof process !== 'undefined' ? process.env?.SUPABASE_URL : undefined);
  const rawKey =
    envOverride?.SUPABASE_SERVICE_ROLE_KEY ??
    (typeof process !== 'undefined' ? process.env?.SUPABASE_SERVICE_ROLE_KEY : undefined);

  const validUrl = validateSupabaseUrl(rawUrl);
  const key = rawKey?.trim() || '';
  if (!validUrl || !key) return null;
  return { url: validUrl, serviceRoleKey: key };
}

export function getSupabaseIntegrationStatus(): SupabaseConfig {
  const envUrl = typeof process !== 'undefined' ? process.env?.SUPABASE_URL || '' : '';
  const hasKey = Boolean(
    typeof process !== 'undefined' && process.env?.SUPABASE_SERVICE_ROLE_KEY,
  );
  const hasDbUrl = Boolean(typeof process !== 'undefined' && process.env?.DATABASE_URL);
  return {
    url: envUrl,
    serviceRoleKeyConfigured: hasKey,
    databaseUrlConfigured: hasDbUrl,
  };
}

export function reconcileDatabaseStateWithSeed(
  parsed: DatabaseState,
  supabaseConfigured: boolean,
): { state: DatabaseState; changed: boolean } {
  let changed = false;
  const seed = createInitialSeedState();

  const nextDriver = supabaseConfigured ? 'supabase-postgres' : 'local-file-repository';
  if (
    parsed.settings.supabaseConfigured !== supabaseConfigured ||
    parsed.settings.databaseDriver !== nextDriver
  ) {
    parsed.settings.supabaseConfigured = supabaseConfigured;
    parsed.settings.databaseDriver = nextDriver;
    changed = true;
  }

  if (/tgmsc/i.test(parsed.settings.platformName || '')) {
    parsed.settings.platformName = seed.settings.platformName;
    changed = true;
  }

  const existingTemplateKeys = new Set(parsed.labTemplates.map((t) => t.key));
  for (const tpl of seed.labTemplates) {
    const existingTpl = parsed.labTemplates.find((t) => t.key === tpl.key);
    if (!existingTemplateKeys.has(tpl.key)) {
      parsed.labTemplates.push(tpl);
      changed = true;
    } else if (
      existingTpl &&
      tpl.key === 'wireshark_pcap' &&
      !existingTpl.preinstalledTools.includes('follow-tcp-stream 12')
    ) {
      existingTpl.preinstalledTools = tpl.preinstalledTools;
      existingTpl.description = tpl.description;
      changed = true;
    }
  }

  const existingCaseIds = new Set(parsed.cases.map((c) => c.id));
  for (const seedCase of seed.cases) {
    const existing = parsed.cases.find((c) => c.id === seedCase.id);
    if (!existing) {
      parsed.cases.push(seedCase);
      changed = true;
    } else {
      if (JSON.stringify(existing).toLowerCase().includes('tgmsc')) {
        Object.assign(existing, seedCase);
        changed = true;
      }
      if (!existing.solvingGuide && seedCase.solvingGuide) {
        existing.solvingGuide = seedCase.solvingGuide;
        changed = true;
      }
      if (!existing.recommendedLab && seedCase.recommendedLab) {
        existing.recommendedLab = seedCase.recommendedLab;
        changed = true;
      }
      if (!existing.answerExplanations && seedCase.answerExplanations) {
        existing.answerExplanations = seedCase.answerExplanations;
        changed = true;
      }
    }
  }

  const existingChallengeIds = new Set(parsed.challenges.map((c) => c.id));
  for (const ch of seed.challenges) {
    const existingCh = parsed.challenges.find((c) => c.id === ch.id);
    if (!existingChallengeIds.has(ch.id)) {
      parsed.challenges.push(ch);
      changed = true;
    } else if (existingCh) {
      if (JSON.stringify(existingCh).toLowerCase().includes('tgmsc')) {
        Object.assign(existingCh, ch);
        changed = true;
      }
      if (!existingCh.solutionGuide && ch.solutionGuide) {
        existingCh.solutionGuide = ch.solutionGuide;
        changed = true;
      }
    }
  }

  if (!Array.isArray(parsed.dailyLabs)) {
    parsed.dailyLabs = seed.dailyLabs;
    changed = true;
  } else {
    const existingDailyIds = new Set(parsed.dailyLabs.map((d) => d.id));
    for (const seedDay of seed.dailyLabs) {
      if (!existingDailyIds.has(seedDay.id)) {
        parsed.dailyLabs.push(seedDay);
        changed = true;
      }
    }
  }

  for (const existingUser of parsed.users) {
    if (!Array.isArray(existingUser.completedLabKeys)) {
      const seedMatch = seed.users.find((su) => su.id === existingUser.id);
      existingUser.completedLabKeys = seedMatch?.completedLabKeys || [];
      changed = true;
    }
    if (!Array.isArray(existingUser.completedDailyLabIds)) {
      const seedMatch = seed.users.find((su) => su.id === existingUser.id);
      existingUser.completedDailyLabIds = seedMatch?.completedDailyLabIds || [];
      changed = true;
    }
    if (existingUser.isDemo) {
      const seedMatch = seed.users.find((su) => su.id === existingUser.id);
      if (
        seedMatch &&
        (/tgmsc/i.test(existingUser.email || '') || /tgmsc/i.test(existingUser.organization || ''))
      ) {
        existingUser.email = seedMatch.email;
        existingUser.organization = seedMatch.organization;
        changed = true;
      }
    } else if (/tgmsc/i.test(existingUser.organization || '')) {
      existingUser.organization = 'Cyber Defense Cohort';
      changed = true;
    }
  }

  return { state: parsed, changed };
}

export async function loadStateFromSupabase(
  creds: SupabaseCredentials,
): Promise<DatabaseState | null> {
  try {
    const endpoint = `${creds.url}/rest/v1/platform_state?id=eq.primary&select=state&limit=1`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        apikey: creds.serviceRoleKey,
        Authorization: `Bearer ${creds.serviceRoleKey}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ state?: DatabaseState }>;
    const candidate = rows?.[0]?.state;
    if (candidate && Array.isArray(candidate.users) && Array.isArray(candidate.tracks)) {
      return reconcileDatabaseStateWithSeed(candidate, true).state;
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveStateToSupabase(
  state: DatabaseState,
  creds: SupabaseCredentials,
): Promise<boolean> {
  try {
    const endpoint = `${creds.url}/rest/v1/platform_state?on_conflict=id`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: creds.serviceRoleKey,
        Authorization: `Bearer ${creds.serviceRoleKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        id: 'primary',
        state,
        updated_at: new Date().toISOString(),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
