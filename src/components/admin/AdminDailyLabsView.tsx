import React, { useMemo, useState } from 'react';
import {
  Check,
  ClipboardCopy,
  Lock,
  Search,
  ToggleLeft,
  ToggleRight,
  Unlock,
} from 'lucide-react';
import type { DailyLabAssignment, LabTemplate, PublicUser } from '../../types/domain';
import { InlineMeta, Panel, SectionHeader, StatStrip } from '../ui/Primitives';

interface AdminDailyLabsViewProps {
  dailyLabs: DailyLabAssignment[];
  users: PublicUser[];
  labTemplates: LabTemplate[];
  onToggleDay: (id: string, enabled: boolean) => Promise<void>;
  onBulkToggle: (payload: {
    enabled: boolean;
    fromDay?: number;
    toDay?: number;
    phase?: string;
  }) => Promise<void>;
}

export function AdminDailyLabsView({
  dailyLabs,
  users,
  labTemplates,
  onToggleDay,
  onBulkToggle,
}: AdminDailyLabsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [phaseFilter, setPhaseFilter] = useState<string>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | 'Beginner' | 'Medium'>('all');
  const [accessFilter, setAccessFilter] = useState<'all' | 'on' | 'off'>('all');
  const [rangeFrom, setRangeFrom] = useState<number>(1);
  const [rangeTo, setRangeTo] = useState<number>(20);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const phases = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const day of dailyLabs) {
      if (!seen.has(day.phase)) {
        seen.add(day.phase);
        out.push(day.phase);
      }
    }
    return out;
  }, [dailyLabs]);

  const labTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const tpl of labTemplates) {
      map.set(tpl.key, tpl.title);
    }
    return map;
  }, [labTemplates]);

  const completionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const u of users) {
      if (u.role !== 'student') continue;
      for (const dayId of u.completedDailyLabIds || []) {
        counts[dayId] = (counts[dayId] || 0) + 1;
      }
    }
    return counts;
  }, [users]);

  const stats = useMemo(() => {
    const total = dailyLabs.length;
    const enabledCount = dailyLabs.filter((d) => d.enabled).length;
    const lockedCount = total - enabledCount;
    const totalCompletions = Object.values(completionCounts).reduce((sum, n) => sum + n, 0);
    return { total, enabledCount, lockedCount, totalCompletions };
  }, [dailyLabs, completionCounts]);

  const filteredDays = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dailyLabs.filter((day) => {
      if (phaseFilter !== 'all' && day.phase !== phaseFilter) return false;
      if (difficultyFilter !== 'all' && day.difficulty !== difficultyFilter) return false;
      if (accessFilter === 'on' && !day.enabled) return false;
      if (accessFilter === 'off' && day.enabled) return false;
      if (!q) return true;
      const labTitle = labTitleMap.get(day.recommendedLab) || day.recommendedLab;
      const hay = [
        `day ${day.dayNumber}`,
        `day ${String(day.dayNumber).padStart(2, '0')}`,
        day.title,
        day.taskPrompt,
        day.summary,
        labTitle,
        ...(day.acceptedAnswers || []),
        day.answerExplanation || '',
        ...day.steps,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [dailyLabs, phaseFilter, difficultyFilter, accessFilter, searchQuery, labTitleMap]);

  const handleCopy = async (key: string, value: string) => {
    if (!navigator.clipboard || !value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const runToggleDay = async (day: DailyLabAssignment) => {
    setBusyId(day.id);
    try {
      await onToggleDay(day.id, !day.enabled);
    } finally {
      setBusyId(null);
    }
  };

  const runBulk = async (
    key: string,
    payload: { enabled: boolean; fromDay?: number; toDay?: number; phase?: string },
  ) => {
    setBusyId(key);
    try {
      await onBulkToggle(payload);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="100 Days Labs · Answer Keys &amp; Day-by-Day Access Control"
        subtitle="Inspect all 100 beginner-to-medium lab solutions and walkthroughs, and switch individual days or entire ranges ON or OFF for students in real time."
      />

      <StatStrip
        stats={[
          { label: 'Total Daily Labs', value: stats.total, hint: 'Days 1–50 Beginner · 51–100 Medium' },
          {
            label: 'Access ON (Unlocked)',
            value: stats.enabledCount,
            hint: 'Visible & submittable for students',
            tone: 'green',
          },
          {
            label: 'Access OFF (Locked)',
            value: stats.lockedCount,
            hint: 'Steps & prompts hidden from students',
            tone: 'cyan',
          },
          {
            label: 'Student Completions',
            value: stats.totalCompletions,
            hint: 'Verified daily lab submissions',
          },
        ]}
      />

      {/* BULK DAY-BY-DAY ACCESS TOOLBAR */}
      <Panel className="p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-slate-800/80">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Bulk Day-by-Day Student Access Controls
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Toggle all 100 days, unlock a beginner cohort window (e.g., Days 1–20), or apply ON/OFF to a custom day range.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void runBulk('bulk-on-all', { enabled: true, fromDay: 1, toDay: 100 })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Unlock className="w-3.5 h-3.5" />
              Turn All 100 ON
            </button>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void runBulk('bulk-off-all', { enabled: false, fromDay: 1, toDay: 100 })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-800 border border-red-500/40 text-red-300 hover:bg-red-950/40 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Turn All 100 OFF
            </button>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={async () => {
                setBusyId('bulk-1-20');
                try {
                  await onBulkToggle({ enabled: false, fromDay: 21, toDay: 100 });
                  await onBulkToggle({ enabled: true, fromDay: 1, toDay: 20 });
                } finally {
                  setBusyId(null);
                }
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-md bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Days 1–20 ON Only
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="range-from" className="text-slate-400">
              Custom Range:
            </label>
            <input
              id="range-from"
              type="number"
              min={1}
              max={100}
              value={rangeFrom}
              onChange={(e) => setRangeFrom(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
              className="w-16 px-2.5 py-1.5 font-mono rounded bg-[#080E1A] border border-slate-700 text-slate-100 focus:outline-none focus:border-cyan-400"
            />
            <span className="text-slate-500">to</span>
            <input
              aria-label="To day number"
              type="number"
              min={1}
              max={100}
              value={rangeTo}
              onChange={(e) => setRangeTo(Math.max(1, Math.min(100, Number(e.target.value) || 100)))}
              className="w-16 px-2.5 py-1.5 font-mono rounded bg-[#080E1A] border border-slate-700 text-slate-100 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() =>
                void runBulk('bulk-range-on', {
                  enabled: true,
                  fromDay: Math.min(rangeFrom, rangeTo),
                  toDay: Math.max(rangeFrom, rangeTo),
                })
              }
              className="px-3 py-1.5 font-medium rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Set Range ON
            </button>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() =>
                void runBulk('bulk-range-off', {
                  enabled: false,
                  fromDay: Math.min(rangeFrom, rangeTo),
                  toDay: Math.max(rangeFrom, rangeTo),
                })
              }
              className="px-3 py-1.5 font-medium rounded bg-slate-900 border border-slate-700 text-slate-300 hover:border-red-500/50 hover:text-red-300 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Set Range OFF
            </button>
          </div>

          {phaseFilter !== 'all' ? (
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void runBulk('phase-on', { enabled: true, phase: phaseFilter })}
                className="px-3 py-1.5 font-medium rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Turn Filtered Phase ON
              </button>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void runBulk('phase-off', { enabled: false, phase: phaseFilter })}
                className="px-3 py-1.5 font-medium rounded bg-slate-900 border border-slate-700 text-slate-300 hover:text-red-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Turn Filtered Phase OFF
              </button>
            </div>
          ) : null}
        </div>
      </Panel>

      {/* SEARCH & FILTERS */}
      <Panel className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by phase"
            value={phaseFilter}
            onChange={(e) => setPhaseFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-200 focus:outline-none focus:border-cyan-400"
          >
            <option value="all">All Phases (100 Days)</option>
            {phases.map((phase) => (
              <option key={phase} value={phase}>
                {phase}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by difficulty"
            value={difficultyFilter}
            onChange={(e) =>
              setDifficultyFilter(e.target.value as 'all' | 'Beginner' | 'Medium')
            }
            className="px-3 py-1.5 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-200 focus:outline-none focus:border-cyan-400"
          >
            <option value="all">Beginner &amp; Medium</option>
            <option value="Beginner">Beginner (Days 1–50)</option>
            <option value="Medium">Medium (Days 51–100)</option>
          </select>

          <select
            aria-label="Filter by access state"
            value={accessFilter}
            onChange={(e) => setAccessFilter(e.target.value as 'all' | 'on' | 'off')}
            className="px-3 py-1.5 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-200 focus:outline-none focus:border-cyan-400"
          >
            <option value="all">All Access States</option>
            <option value="on">Access ON Only</option>
            <option value="off">Access OFF Only</option>
          </select>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-slate-400 tabular-nums whitespace-nowrap">
            {filteredDays.length} days
          </span>
          <div className="relative w-full lg:w-72">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search 100 daily labs and answer keys"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search day, command, or answer..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>
      </Panel>

      {/* FULL 100-DAY ANSWER KEY & TOGGLE LIST */}
      {filteredDays.length === 0 ? (
        <Panel className="p-8 text-center text-xs text-slate-400">
          No daily lab assignments match your search or filter.
        </Panel>
      ) : (
        <div className="space-y-3">
          {filteredDays.map((day) => {
            const answers = day.acceptedAnswers || [];
            const primaryAnswer = answers[0] || '';
            const solvedCount = completionCounts[day.id] || 0;
            const labName = labTitleMap.get(day.recommendedLab) || day.recommendedLab;

            return (
              <Panel
                key={day.id}
                className={`p-5 space-y-3 ${
                  day.enabled ? '' : 'border-slate-800/50 bg-[#0B1220]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-3 border-b border-slate-800/80">
                  <div className="min-w-0">
                    <InlineMeta
                      items={[
                        `Day ${String(day.dayNumber).padStart(2, '0')}`,
                        day.difficulty,
                        labName,
                        `${day.points} pts`,
                        `${solvedCount} student${solvedCount === 1 ? '' : 's'} solved`,
                      ]}
                    />
                    <h3 className="mt-1 text-base font-semibold text-slate-100">{day.title}</h3>
                    <p className="mt-1 text-xs text-slate-400">{day.taskPrompt}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === day.id}
                      onClick={() => void runToggleDay(day)}
                      aria-pressed={day.enabled}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        day.enabled
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-cyan-500/50 hover:text-slate-200'
                      }`}
                    >
                      {day.enabled ? (
                        <ToggleRight className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ToggleLeft className="w-4 h-4 text-slate-500" />
                      )}
                      {busyId === day.id
                        ? 'Saving...'
                        : day.enabled
                          ? 'Access: ON'
                          : 'Access: OFF'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  <div className="lg:col-span-6 p-3.5 rounded-md bg-[#080E1A] border border-emerald-500/30 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-400">
                        Accepted Answer Key(s)
                      </span>
                      {primaryAnswer ? (
                        <button
                          type="button"
                          onClick={() => void handleCopy(day.id, primaryAnswer)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded bg-slate-900 border border-slate-700 text-slate-300 hover:border-cyan-500/50 cursor-pointer"
                        >
                          {copiedId === day.id ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <ClipboardCopy className="w-3 h-3" />
                          )}
                          {copiedId === day.id ? 'Copied' : 'Copy Primary'}
                        </button>
                      ) : null}
                    </div>
                    <div className="text-sm font-mono font-semibold text-emerald-400 break-all">
                      {answers.length > 0 ? answers.join('  |  ') : 'Not configured'}
                    </div>
                    {day.answerExplanation ? (
                      <div className="pt-1.5 border-t border-slate-800/70 text-[11px] text-slate-400 leading-relaxed">
                        <span className="font-medium text-slate-300">Why: </span>
                        {day.answerExplanation}
                      </div>
                    ) : null}
                  </div>

                  <div className="lg:col-span-6 p-3.5 rounded-md bg-[#080E1A] border border-slate-800/80 space-y-1.5">
                    <div className="text-[11px] font-medium text-cyan-300">
                      Student Walkthrough Steps
                    </div>
                    <ol className="space-y-1 text-xs text-slate-300">
                      {day.steps.map((step, i) => (
                        <li key={i} className="leading-relaxed">
                          <span className="font-mono text-cyan-400 mr-1.5">{i + 1}.</span>
                          {step}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
