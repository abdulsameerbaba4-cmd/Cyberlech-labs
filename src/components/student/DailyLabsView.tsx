import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  HelpCircle,
  Lock,
  Search,
  Send,
  Terminal,
} from 'lucide-react';
import type {
  DailyLabAssignment,
  LabEnvironmentKey,
  LabTemplate,
  PublicUser,
} from '../../types/domain';
import { ApiError, apiRequest } from '../../lib/api';
import {
  EmptyState,
  FeedbackBanner,
  InlineMeta,
  Panel,
  SectionHeader,
  StatStrip,
} from '../ui/Primitives';

interface DailyLabsViewProps {
  dailyLabs: DailyLabAssignment[];
  completedDailyLabIds: string[];
  labTemplates: LabTemplate[];
  onSolved: (user: PublicUser, message: string) => void;
  onOpenLab: (labKey: LabEnvironmentKey) => void;
}

export function DailyLabsView({
  dailyLabs,
  completedDailyLabIds,
  labTemplates,
  onSolved,
  onOpenLab,
}: DailyLabsViewProps) {
  const [selectedDayId, setSelectedDayId] = useState<string>(
    () => dailyLabs.find((d) => d.enabled && !completedDailyLabIds.includes(d.id))?.id || dailyLabs[0]?.id || '',
  );
  const [phaseFilter, setPhaseFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unlocked' | 'completed' | 'locked'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [answersByDay, setAnswersByDay] = useState<Record<string, string>>({});
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<{
    dayId: string;
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const completedSet = useMemo(() => new Set(completedDailyLabIds), [completedDailyLabIds]);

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
    const map = new Map<LabEnvironmentKey, string>();
    for (const tpl of labTemplates) {
      map.set(tpl.key, tpl.title);
    }
    return map;
  }, [labTemplates]);

  const filteredDays = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dailyLabs.filter((day) => {
      if (phaseFilter !== 'all' && day.phase !== phaseFilter) return false;
      const isSolved = completedSet.has(day.id);
      if (statusFilter === 'unlocked' && !day.enabled) return false;
      if (statusFilter === 'locked' && day.enabled) return false;
      if (statusFilter === 'completed' && !isSolved) return false;
      if (!q) return true;
      const labName = labTitleMap.get(day.recommendedLab) || day.recommendedLab;
      const hay = [
        `day ${day.dayNumber}`,
        `day ${String(day.dayNumber).padStart(2, '0')}`,
        day.title,
        day.summary,
        day.difficulty,
        day.phase,
        labName,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [dailyLabs, phaseFilter, statusFilter, searchQuery, completedSet, labTitleMap]);

  useEffect(() => {
    if (filteredDays.length === 0) return;
    if (!filteredDays.some((d) => d.id === selectedDayId)) {
      setSelectedDayId(filteredDays[0].id);
    }
  }, [filteredDays, selectedDayId]);

  const selectedDay = useMemo(
    () => dailyLabs.find((d) => d.id === selectedDayId) || filteredDays[0] || dailyLabs[0] || null,
    [dailyLabs, filteredDays, selectedDayId],
  );

  const stats = useMemo(() => {
    const total = dailyLabs.length;
    const unlockedCount = dailyLabs.filter((d) => d.enabled).length;
    const beginnerDays = dailyLabs.filter((d) => d.difficulty === 'Beginner');
    const mediumDays = dailyLabs.filter((d) => d.difficulty === 'Medium');
    const beginnerSolved = beginnerDays.filter((d) => completedSet.has(d.id)).length;
    const mediumSolved = mediumDays.filter((d) => completedSet.has(d.id)).length;
    return {
      total,
      solvedCount: completedDailyLabIds.length,
      unlockedCount,
      beginnerSolved,
      beginnerTotal: beginnerDays.length,
      mediumSolved,
      mediumTotal: mediumDays.length,
    };
  }, [dailyLabs, completedDailyLabIds.length, completedSet]);

  const handleSubmitAnswer = async (day: DailyLabAssignment) => {
    const answer = (answersByDay[day.id] || '').trim();
    if (!answer) {
      setSubmitFeedback({
        dayId: day.id,
        type: 'error',
        message: 'Enter your answer from the lab before submitting.',
      });
      return;
    }

    setSubmitting(true);
    setSubmitFeedback(null);
    try {
      const res = await apiRequest<{
        correct: boolean;
        alreadyCompleted: boolean;
        pointsAwarded: number;
        message: string;
        user?: PublicUser;
      }>(`/api/student/daily-labs/${day.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answer }),
      });

      if (res.correct && res.user) {
        onSolved(res.user, res.message);
        setSubmitFeedback({ dayId: day.id, type: 'success', message: res.message });
      } else {
        setSubmitFeedback({ dayId: day.id, type: 'error', message: res.message });
      }
    } catch (err) {
      setSubmitFeedback({
        dayId: day.id,
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to verify daily lab answer.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (dailyLabs.length === 0) {
    return (
      <EmptyState
        title="100 Days Labs Not Loaded Yet"
        description="Daily lab assignments are initializing. Refresh your workspace in a moment."
      />
    );
  }

  const selectedIndex = selectedDay
    ? filteredDays.findIndex((d) => d.id === selectedDay.id)
    : -1;
  const prevDay = selectedIndex > 0 ? filteredDays[selectedIndex - 1] : null;
  const nextDay =
    selectedIndex >= 0 && selectedIndex < filteredDays.length - 1
      ? filteredDays[selectedIndex + 1]
      : null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="100 Days, 100 Labs Curriculum"
        subtitle="Beginner-friendly daily hands-on assignments progressing step by step to medium real-world SOC, Wireshark, Nmap, Cisco IOS, Firewall, and EDR tasks."
      />

      <StatStrip
        stats={[
          {
            label: 'Daily Labs Solved',
            value: `${stats.solvedCount}/${stats.total}`,
            hint: `${Math.round((stats.solvedCount / Math.max(1, stats.total)) * 100)}% complete`,
            tone: 'green',
          },
          {
            label: 'Unlocked by Admin',
            value: `${stats.unlockedCount}/${stats.total}`,
            hint: `${stats.total - stats.unlockedCount} locked by instructor/admin`,
            tone: 'cyan',
          },
          {
            label: 'Beginner (Days 1–50)',
            value: `${stats.beginnerSolved}/${stats.beginnerTotal}`,
            hint: 'Guided 25 pts each',
          },
          {
            label: 'Medium (Days 51–100)',
            value: `${stats.mediumSolved}/${stats.mediumTotal}`,
            hint: 'Applied 35 pts each',
          },
        ]}
      />

      {/* FILTER BAR */}
      <Panel className="p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${dailyLabs.length})` },
                { id: 'unlocked', label: `Unlocked (${stats.unlockedCount})` },
                { id: 'completed', label: `Solved (${stats.solvedCount})` },
                { id: 'locked', label: `Locked (${stats.total - stats.unlockedCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200'
                    : 'bg-[#080E1A] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <select
              aria-label="Filter daily labs by phase"
              value={phaseFilter}
              onChange={(e) => setPhaseFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-200 focus:outline-none focus:border-cyan-400"
            >
              <option value="all">All 5 Phases (Days 1–100)</option>
              {phases.map((phase) => (
                <option key={phase} value={phase}>
                  {phase}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-64 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search 100 days assignments"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search day #, command, lab..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>
        </div>
      </Panel>

      {/* MAIN 2-COLUMN WORKSPACE: DAY PICKER + ASSIGNMENT DETAILS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: 100-DAY GRID / LIST */}
        <Panel className="lg:col-span-5 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-400 px-1">
            <span className="font-medium text-slate-200">Select Assignment Day</span>
            <span className="font-mono tabular-nums">{filteredDays.length} shown</span>
          </div>

          {filteredDays.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No daily assignments match your current filter.
            </div>
          ) : (
            <div className="max-h-[560px] overflow-y-auto pr-1 space-y-1.5">
              {filteredDays.map((day) => {
                const isSelected = selectedDay?.id === day.id;
                const isSolved = completedSet.has(day.id);
                const labName = labTitleMap.get(day.recommendedLab) || day.recommendedLab;
                return (
                  <button
                    key={day.id}
                    type="button"
                    onClick={() => {
                      setSelectedDayId(day.id);
                      setSubmitFeedback(null);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-md border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-cyan-500/15 border-cyan-500/50'
                        : 'bg-[#080E1A] border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
                        <span className="text-cyan-400 font-semibold">
                          Day {String(day.dayNumber).padStart(2, '0')}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span
                          className={
                            day.difficulty === 'Beginner' ? 'text-emerald-400' : 'text-amber-300'
                          }
                        >
                          {day.difficulty}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-slate-500 truncate">{labName}</span>
                      </div>
                      <div
                        className={`mt-0.5 text-xs font-medium truncate ${
                          day.enabled ? 'text-slate-100' : 'text-slate-500'
                        }`}
                      >
                        {day.title}
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
                      {!day.enabled ? (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Lock className="w-3 h-3" />
                          OFF
                        </span>
                      ) : isSolved ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Solved
                        </span>
                      ) : (
                        <span className="text-slate-400">+{day.points}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Panel>

        {/* RIGHT: SELECTED ASSIGNMENT DETAIL & SUBMISSION */}
        <div className="lg:col-span-7 space-y-4">
          {selectedDay ? (
            <Panel className="p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-4 border-b border-slate-800/80">
                <div className="min-w-0">
                  <InlineMeta
                    items={[
                      `Day ${String(selectedDay.dayNumber).padStart(2, '0')} of 100`,
                      selectedDay.phase,
                      selectedDay.difficulty,
                      `${selectedDay.points} pts`,
                    ]}
                  />
                  <h2 className="mt-1.5 text-xl font-semibold text-slate-100">
                    {selectedDay.title}
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-slate-400 leading-relaxed">
                    {selectedDay.summary}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!prevDay}
                    onClick={() => {
                      if (prevDay) {
                        setSelectedDayId(prevDay.id);
                        setSubmitFeedback(null);
                      }
                    }}
                    aria-label="Previous day"
                    className="p-2 rounded-md bg-[#080E1A] border border-slate-800 text-slate-300 hover:border-cyan-500/50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={!nextDay}
                    onClick={() => {
                      if (nextDay) {
                        setSelectedDayId(nextDay.id);
                        setSubmitFeedback(null);
                      }
                    }}
                    aria-label="Next day"
                    className="p-2 rounded-md bg-[#080E1A] border border-slate-800 text-slate-300 hover:border-cyan-500/50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {!selectedDay.enabled ? (
                <div className="p-6 rounded-lg bg-[#080E1A] border border-amber-800/50 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
                    <Lock className="w-4 h-4" />
                    Day {selectedDay.dayNumber} Is Locked by Administrator
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {selectedDay.taskPrompt} Ask your instructor or administrator to turn Day{' '}
                    {selectedDay.dayNumber} ON when your cohort reaches this module.
                  </p>
                </div>
              ) : (
                <>
                  {/* STEP 1: LAUNCH RECOMMENDED LAB */}
                  <div className="p-4 rounded-lg bg-[#080E1A] border border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono text-cyan-400">
                        Recommended Lab Environment
                      </div>
                      <div className="mt-0.5 text-sm font-medium text-slate-100 flex items-center gap-2">
                        <Terminal className="w-4 h-4 text-cyan-400 shrink-0" />
                        <span className="truncate">
                          {labTitleMap.get(selectedDay.recommendedLab) || selectedDay.recommendedLab}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenLab(selectedDay.recommendedLab)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Lab Console
                    </button>
                  </div>

                  {/* STEP 2: EASY STEP-BY-STEP INSTRUCTIONS */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Easy Step-by-Step Instructions
                    </h3>
                    <ol className="space-y-2">
                      {selectedDay.steps.map((step, idx) => (
                        <li
                          key={idx}
                          className="p-3 rounded-md bg-[#080E1A] border border-slate-800/80 text-xs sm:text-sm text-slate-200 flex items-start gap-3"
                        >
                          <span className="font-mono text-xs font-semibold text-cyan-400 shrink-0 mt-0.5">
                            0{idx + 1}
                          </span>
                          <span className="leading-relaxed">{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  {/* STEP 3: QUESTION & HINT */}
                  <div className="p-4 rounded-lg bg-[#080E1A] border border-cyan-500/30 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-cyan-300">
                          Assignment Task Question
                        </div>
                        <p className="mt-1 text-sm text-slate-100 leading-relaxed">
                          {selectedDay.taskPrompt}
                        </p>
                      </div>
                      {completedSet.has(selectedDay.id) ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 shrink-0">
                          <CheckCircle2 className="w-4 h-4" />
                          Solved (+{selectedDay.points} pts)
                        </span>
                      ) : null}
                    </div>

                    {selectedDay.hint ? (
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedHints((prev) => ({
                              ...prev,
                              [selectedDay.id]: !prev[selectedDay.id],
                            }))
                          }
                          className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          {revealedHints[selectedDay.id] ? 'Hide Hint' : 'Need a Hint?'}
                        </button>
                        {revealedHints[selectedDay.id] ? (
                          <div className="mt-2 px-3 py-2 rounded bg-[#0F172A] border border-slate-800 text-xs text-slate-300">
                            {selectedDay.hint}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSubmitAnswer(selectedDay);
                      }}
                      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1"
                    >
                      <input
                        type="text"
                        aria-label={`Answer for Day ${selectedDay.dayNumber}`}
                        value={answersByDay[selectedDay.id] || ''}
                        onChange={(e) =>
                          setAnswersByDay((prev) => ({
                            ...prev,
                            [selectedDay.id]: e.target.value,
                          }))
                        }
                        placeholder="Paste or type your answer from the lab..."
                        className="flex-1 px-3.5 py-2 text-xs sm:text-sm font-mono rounded-md bg-[#0F172A] border border-slate-700/80 text-slate-100 focus:outline-none focus:border-cyan-400"
                      />
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-md bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {submitting ? 'Checking...' : 'Check & Submit'}
                      </button>
                    </form>

                    {submitFeedback && submitFeedback.dayId === selectedDay.id ? (
                      <FeedbackBanner
                        type={submitFeedback.type}
                        message={submitFeedback.message}
                        onDismiss={() => setSubmitFeedback(null)}
                      />
                    ) : null}
                  </div>
                </>
              )}
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}
