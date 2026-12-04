import fs from 'node:fs';
import path from 'node:path';
import type { PublicUser } from '../../src/types/domain.ts';
import { createInitialSeedState, type DatabaseState, type StoredUser } from './seedData.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

export function sanitizeUser(user: StoredUser, includePhone = false): PublicUser {
  const { passwordHash: _ignored, phoneNumber, ...rest } = user;
  const normalized = {
    ...rest,
    completedLabKeys: Array.isArray(rest.completedLabKeys) ? rest.completedLabKeys : [],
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
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.tracks)) {
          parsed.settings.supabaseConfigured = Boolean(
            process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY,
          );
          const seed = createInitialSeedState();
          let changed = false;

          const existingTemplateKeys = new Set(parsed.labTemplates.map((t) => t.key));
          for (const tpl of seed.labTemplates) {
            const existingTpl = parsed.labTemplates.find((t) => t.key === tpl.key);
            if (!existingTemplateKeys.has(tpl.key)) {
              parsed.labTemplates.push(tpl);
              changed = true;
            } else if (existingTpl && tpl.key === 'wireshark_pcap' && !existingTpl.preinstalledTools.includes('follow-tcp-stream 12')) {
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
            } else if (existingCh && !existingCh.solutionGuide && ch.solutionGuide) {
              existingCh.solutionGuide = ch.solutionGuide;
              changed = true;
            }
          }

          for (const existingUser of parsed.users) {
            if (!Array.isArray(existingUser.completedLabKeys)) {
              const seedMatch = seed.users.find((su) => su.id === existingUser.id);
              existingUser.completedLabKeys = seedMatch?.completedLabKeys || [];
              changed = true;
            }
          }

          if (changed) {
            this.persist(parsed);
          }
          return parsed;
        }
      }
    } catch {
      // Fall back to fresh seed if local file is missing or malformed
    }

    const seeded = createInitialSeedState();
    this.persist(seeded);
    return seeded;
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
  }

  resetDemoSeed(): DatabaseState {
    const fresh = createInitialSeedState();
    // Preserve any real claimed Super Admin or real users if already created
    const realUsers = this.state.users.filter((u) => !u.isDemo);
    fresh.superAdminClaimed = this.state.superAdminClaimed;
    fresh.users = [...fresh.users, ...realUsers];
    this.state = fresh;
    this.persist(this.state);
    return this.state;
  }
}

export const repository = new LocalFileRepository();
