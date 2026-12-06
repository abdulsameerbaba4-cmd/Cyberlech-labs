import fs from 'node:fs';
import path from 'node:path';
import type { PublicUser } from '../../src/types/domain.ts';
import { createInitialSeedState, type DatabaseState, type StoredUser } from './seedData.ts';
import {
  loadStateFromSupabase,
  reconcileDatabaseStateWithSeed,
  resolveSupabaseCredentials,
  saveStateToSupabase,
} from './supabaseAdapter.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

export function sanitizeUser(user: StoredUser, includePhone = false): PublicUser {
  const { passwordHash: _ignored, phoneNumber, ...rest } = user;
  const normalized = {
    ...rest,
    completedLabKeys: Array.isArray(rest.completedLabKeys) ? rest.completedLabKeys : [],
    completedDailyLabIds: Array.isArray(rest.completedDailyLabIds) ? rest.completedDailyLabIds : [],
  };
  if (includePhone) {
    return { ...normalized, phoneNumber };
  }
  return normalized;
}

export class LocalFileRepository {
  private state: DatabaseState;

  constructor() {
    this.state = this.loadOrInitialize();
  }

  private loadOrInitialize(): DatabaseState {
    const supabaseConfigured = Boolean(resolveSupabaseCredentials());
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.tracks)) {
          const reconciled = reconcileDatabaseStateWithSeed(parsed, supabaseConfigured);
          if (reconciled.changed) {
            this.persist(reconciled.state);
          }
          return reconciled.state;
        }
      }
    } catch {
      // Fall back to fresh seed if local file is missing or malformed
    }

    const seeded = createInitialSeedState();
    reconcileDatabaseStateWithSeed(seeded, supabaseConfigured);
    this.persist(seeded);
    return seeded;
  }

  async hydrateFromSupabase(): Promise<void> {
    const creds = resolveSupabaseCredentials();
    if (!creds) return;
    const remoteState = await loadStateFromSupabase(creds);
    if (remoteState) {
      this.state = remoteState;
      this.persist(this.state);
    } else {
      reconcileDatabaseStateWithSeed(this.state, true);
      this.persist(this.state);
      await saveStateToSupabase(this.state, creds);
    }
  }

  private persist(nextState: DatabaseState = this.state): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(nextState, null, 2), 'utf-8');
  }

  getState(): DatabaseState {
    return this.state;
  }

  save(): void {
    this.persist(this.state);
    const creds = resolveSupabaseCredentials();
    if (creds) {
      void saveStateToSupabase(this.state, creds);
    }
  }

  resetDemoSeed(): DatabaseState {
    const fresh = createInitialSeedState();
    const realUsers = this.state.users.filter((u) => !u.isDemo);
    fresh.superAdminClaimed = this.state.superAdminClaimed;
    fresh.users = [...fresh.users, ...realUsers];
    const supabaseConfigured = Boolean(resolveSupabaseCredentials());
    reconcileDatabaseStateWithSeed(fresh, supabaseConfigured);
    this.state = fresh;
    this.save();
    return this.state;
  }
}

export const repository = new LocalFileRepository();
