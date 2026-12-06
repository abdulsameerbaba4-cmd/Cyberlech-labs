import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  FileEdit,
  Flag,
  FolderSearch,
  Layers,
  Terminal,
} from 'lucide-react';
import type {
  Challenge,
  Course,
  InvestigationCase,
  LabEnvironmentKey,
  LabTemplate,
  LearningTrack,
  Lesson,
  NotificationItem,
  PublicUser,
  Submission,
} from '../../types/domain';
import { InlineMeta, Panel, SectionHeader } from '../ui/Primitives';
import type { StudentSection } from './StudentPortal';

interface DraftCaseSnapshot {
  answers?: Record<string, Record<string, string>>;
  reportDrafts?: Record<string, string>;
}

function readLocalCaseDrafts(userId: string): DraftCaseSnapshot {
  try {
    const key = `cyberlabs_case_investigation_v1_${userId}`;
    const raw = window.localStorage.getItem(key) || window.sessionStorage.getItem(key);
    if (!raw) return {};
    return JSON.parse(raw) as DraftCaseSnapshot;
  } catch {
    return {};
  }
}

const LAB_CATEGORY_MAP: Record<LabEnvironmentKey, string> = {
  crowdstrike_edr: 'CrowdStrike & Sophos XDR',
  sophos_xdr: 'CrowdStrike & Sophos XDR',
  nextgen_firewall: 'Next-Gen Security & NGFW',
  malware_analysis: 'DFIR & Malware Analysis',
  networking_firewall: 'Networking & Firewall',
  wireshark_pcap: 'Wireshark & Packet Analysis',
  nmap_recon: 'Nmap Recon & Scanning',
  cisco_packet: 'Cisco Packet Tracer',
  forensics: 'DFIR & Malware Analysis',
  ubuntu: 'DFIR & Malware Analysis',
  soc: 'SOC Dashboard',
  windows: 'SOC Dashboard',
  kali: 'Offensive & Core',
  web_api: 'Offensive & Core',
  terminal: 'Offensive & Core',
};

interface PieSlice {
  id: string;
  label: string;
  value: number;
  color: string;
  detail?: string;
}

function PieDonutChart({
  title,
  subtitle,
  centerValue,
  centerLabel,
  slices,
  emptyMessage,
}: {
  title: string;
  subtitle: string;
  centerValue: string;
  centerLabel: string;
  slices: PieSlice[];
  emptyMessage: string;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const nonZero = slices.filter((s) => s.value > 0);
  const radius = 64;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const arcs = nonZero.map((slice) => {
    const fraction = total > 0 ? slice.value / total : 0;
    const dashLength = fraction * circumference;
    const dashOffset = -cumulativeOffset;
    cumulativeOffset += dashLength;
    return {
      ...slice,
      pct: total > 0 ? Math.round(fraction * 100) : 0,
      dashLength,
      dashOffset,
    };
  });

  const hoveredSlice = arcs.find((a) => a.id === hoveredId) || null;

  return (
    <Panel className="p-6 flex flex-col justify-between space-y-5">
      <div>
        <h2 className="text-base font-semibold text-slate-100">{title}</h2>
        <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
        <div className="sm:col-span-5 flex items-center justify-center">
          <div className="relative w-44 h-44 flex items-center justify-center">
            <svg
              viewBox="0 0 180 180"
              className="w-full h-full -rotate-90"
              role="img"
              aria-label={title}
            >
              <circle
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke="#1E293B"
                strokeWidth={strokeWidth}
              />
              {arcs.map((arc) => {
                const isDimmed = hoveredId !== null && hoveredId !== arc.id;
                return (
                  <circle
                    key={arc.id}
                    cx="90"
                    cy="90"
                    r={radius}
                    fill="none"
                    stroke={arc.color}
                    strokeWidth={hoveredId === arc.id ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${arc.dashLength} ${circumference}`}
                    strokeDashoffset={arc.dashOffset}
                    opacity={isDimmed ? 0.35 : 1}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setHoveredId(arc.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
              <span className="text-xl font-semibold font-mono tabular-nums text-slate-100">
                {hoveredSlice ? `${hoveredSlice.pct}%` : centerValue}
              </span>
              <span className="text-[11px] text-slate-400 leading-tight line-clamp-2">
                {hoveredSlice ? hoveredSlice.label : centerLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="sm:col-span-7 space-y-2.5">
          {total === 0 ? (
            <div className="p-3.5 rounded-md bg-[#080E1A] border border-slate-800/80 text-xs text-slate-400">
              {emptyMessage}
            </div>
          ) : (
            slices.map((slice) => {
              const pct = total > 0 ? Math.round((slice.value / total) * 100) : 0;
              const isHighlighted = hoveredId === slice.id;
              return (
                <div
                  key={slice.id}
                  onMouseEnter={() => setHoveredId(slice.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className={`px-3 py-2 rounded-md border transition-colors cursor-pointer ${
                    isHighlighted
                      ? 'bg-[#080E1A] border-cyan-500/45'
                      : 'bg-[#080E1A]/60 border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 min-w-0 font-medium text-slate-200">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: slice.color }}
                      />
                      <span className="truncate">{slice.label}</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-200 shrink-0">
                      {slice.value} ({pct}%)
                    </span>
                  </div>
                  {slice.detail ? (
                    <div className="mt-1 pl-4 text-[11px] text-slate-400 tabular-nums">
                      {slice.detail}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </div>
    </Panel>
  );
}

function ProgressBar({
  value,
  label,
  tone = 'cyan',
}: {
  value: number;
  label: string;
  tone?: 'cyan' | 'emerald' | 'amber' | 'slate';
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const fillClass =
    tone === 'emerald'
      ? 'bg-emerald-500'
      : tone === 'amber'
        ? 'bg-amber-500'
        : tone === 'slate'
          ? 'bg-slate-600'
          : 'bg-cyan-500';

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className="w-full h-2 rounded-full bg-slate-800/90 overflow-hidden"
    >
      <div
        className={`h-full rounded-full transition-all duration-300 ${fillClass}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

function StatusIndicator({
  variant,
  label,
}: {
  variant: 'completed' | 'in_progress' | 'pending' | 'warning' | 'not_started';
  label: string;
}) {
  if (variant === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (variant === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 whitespace-nowrap shrink-0">
        <Activity className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (variant === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 whitespace-nowrap shrink-0">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (variant === 'warning') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap shrink-0">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 whitespace-nowrap shrink-0">
      <Circle className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

export function LearningDashboard({
  user,
  tracks,
  courses,
  lessons,
  challenges,
  cases,
  submissions,
  labTemplates,
  startedLabKeys,
  certificatesCount,
  notifications,
  myRank,
  onNavigate,
  onOpenTrack,
  onLaunchLab,
  onOpenCase,
}: {
  user: PublicUser;
  tracks: LearningTrack[];
  courses: Course[];
  lessons: Lesson[];
  challenges: Challenge[];
  cases: InvestigationCase[];
  submissions: Submission[];
  labTemplates: LabTemplate[];
  startedLabKeys: LabEnvironmentKey[];
  certificatesCount: number;
  notifications: NotificationItem[];
  myRank: number | null;
  onNavigate: (section: StudentSection) => void;
  onOpenTrack: (trackId: string) => void;
  onLaunchLab: (labKey: LabEnvironmentKey) => void;
  onOpenCase: (caseId: string) => void;
}) {
  const [labFilter, setLabFilter] = useState<'all' | 'completed' | 'remaining'>('all');

  const completedLabSet = useMemo(
    () => new Set<LabEnvironmentKey>(user.completedLabKeys || []),
    [user.completedLabKeys],
  );
  const startedLabSet = useMemo(() => new Set<LabEnvironmentKey>(startedLabKeys), [startedLabKeys]);
  const completedLessonSet = useMemo(
    () => new Set<string>(user.completedLessonIds),
    [user.completedLessonIds],
  );
  const passedChallengeSet = useMemo(
    () =>
      new Set(
        submissions
          .filter((s) => s.targetType === 'challenge' && s.status === 'passed')
          .map((s) => s.targetId),
      ),
    [submissions],
  );

  const latestCaseSubmissionMap = useMemo(() => {
    const map = new Map<string, Submission>();
    for (const sub of submissions) {
      if (sub.targetType === 'case' && !map.has(sub.targetId)) {
        map.set(sub.targetId, sub);
      }
    }
    return map;
  }, [submissions]);

  const draftSnapshot = useMemo(() => readLocalCaseDrafts(user.id), [user.id]);

  // Case status evaluation
  const caseSummaries = useMemo(() => {
    return cases.map((c) => {
      const sub = latestCaseSubmissionMap.get(c.id);
      const draftAnswers = draftSnapshot.answers?.[c.id] || {};
      const answeredCount = c.questions.filter(
        (q) => (draftAnswers[q.id] || '').trim().length > 0,
      ).length;
      const hasReportDraft = (draftSnapshot.reportDrafts?.[c.id] || '').trim().length > 0;

      let status: 'completed' | 'pending' | 'warning' | 'in_progress' | 'not_started' =
        'not_started';
      let statusLabel = 'Not Started';
      let pct = 0;

      if (sub) {
        if (sub.status === 'graded' || sub.status === 'passed') {
          status = 'completed';
          statusLabel = `Solved (${sub.scoreAwarded}/${sub.maxScore})`;
          pct = sub.maxScore > 0 ? Math.round((sub.scoreAwarded / sub.maxScore) * 100) : 100;
        } else if (sub.status === 'pending_review') {
          status = 'pending';
          statusLabel = 'Pending Review';
          pct = 80;
        } else {
          status = 'warning';
          statusLabel = 'Needs Revision';
          pct = 35;
        }
      } else if (answeredCount > 0 || hasReportDraft) {
        status = 'in_progress';
        statusLabel = `In Draft (${answeredCount}/${c.questions.length} Qs)`;
        pct =
          c.questions.length > 0
            ? Math.min(75, Math.round((answeredCount / c.questions.length) * 70))
            : 25;
      }

      return {
        item: c,
        submission: sub,
        status,
        statusLabel,
        pct,
      };
    });
  }, [cases, latestCaseSubmissionMap, draftSnapshot]);

  const solvedCasesCount = caseSummaries.filter((c) => c.status === 'completed').length;
  const submittedOrSolvedCasesCount = caseSummaries.filter(
    (c) => c.status === 'completed' || c.status === 'pending',
  ).length;
  const pendingReviewCount = caseSummaries.filter((c) => c.status === 'pending').length;
  const draftCasesCount = caseSummaries.filter((c) => c.status === 'in_progress').length;
  const unstartedCasesCount = Math.max(
    0,
    cases.length - solvedCasesCount - pendingReviewCount - draftCasesCount,
  );
  const caseCompletionPct =
    cases.length > 0 ? Math.round((submittedOrSolvedCasesCount / cases.length) * 100) : 0;

  const casePieSlices: PieSlice[] = [
    {
      id: 'solved',
      label: 'Solved & Graded',
      value: solvedCasesCount,
      color: '#10B981',
      detail: 'Instructor graded or fully passed',
    },
    {
      id: 'pending',
      label: 'Submitted (Pending Review)',
      value: pendingReviewCount,
      color: '#F59E0B',
      detail: 'Submitted for instructor evaluation',
    },
    {
      id: 'draft',
      label: 'In Progress (Drafts)',
      value: draftCasesCount,
      color: '#06B6D4',
      detail: 'Auto-saved answers in progress',
    },
    {
      id: 'remaining',
      label: 'Not Started',
      value: unstartedCasesCount,
      color: '#334155',
      detail: 'Ready to investigate',
    },
  ];

  // Security Side / Domain Practice Focus Pie Chart
  const domainFocus = useMemo(() => {
    type SideId = 'xdr_nextgen' | 'network_cisco' | 'dfir_malware' | 'soc_endpoint' | 'web_core';
    const buckets: Record<
      SideId,
      { label: string; color: string; casesDone: number; labsDone: number; challengesDone: number }
    > = {
      xdr_nextgen: {
        label: 'CrowdStrike, Sophos & Next-Gen',
        color: '#06B6D4',
        casesDone: 0,
        labsDone: 0,
        challengesDone: 0,
      },
      network_cisco: {
        label: 'Networking, Wireshark, Nmap & Cisco',
        color: '#10B981',
        casesDone: 0,
        labsDone: 0,
        challengesDone: 0,
      },
      dfir_malware: {
        label: 'DFIR & Malware Analysis',
        color: '#8B5CF6',
        casesDone: 0,
        labsDone: 0,
        challengesDone: 0,
      },
      soc_endpoint: {
        label: 'SOC & Endpoint Defense',
        color: '#F59E0B',
        casesDone: 0,
        labsDone: 0,
        challengesDone: 0,
      },
      web_core: {
        label: 'Web, API & Core Systems',
        color: '#38BDF8',
        casesDone: 0,
        labsDone: 0,
        challengesDone: 0,
      },
    };

    const sideForLab = (key?: LabEnvironmentKey): SideId => {
      if (key === 'crowdstrike_edr' || key === 'sophos_xdr' || key === 'nextgen_firewall') {
        return 'xdr_nextgen';
      }
      if (
        key === 'networking_firewall' ||
        key === 'cisco_packet' ||
        key === 'wireshark_pcap' ||
        key === 'nmap_recon'
      ) {
        return 'network_cisco';
      }
      if (key === 'malware_analysis' || key === 'forensics' || key === 'ubuntu') {
        return 'dfir_malware';
      }
      if (key === 'soc' || key === 'windows') {
        return 'soc_endpoint';
      }
      return 'web_core';
    };

    const sideForTrack = (trackId: string, category?: string): SideId => {
      const cat = (category || '').toLowerCase();
      if (cat.includes('crowdstrike') || cat.includes('sophos') || cat.includes('next-gen')) {
        return 'xdr_nextgen';
      }
      if (cat.includes('malware') || trackId === 'track-5') {
        return 'dfir_malware';
      }
      if (
        trackId === 'track-1' ||
        cat.includes('network') ||
        cat.includes('cisco') ||
        cat.includes('wireshark') ||
        cat.includes('nmap')
      ) {
        return 'network_cisco';
      }
      if (trackId === 'track-4' || trackId === 'track-6' || cat.includes('soc')) {
        return 'soc_endpoint';
      }
      return 'web_core';
    };

    for (const cs of caseSummaries) {
      if (cs.status === 'completed' || cs.status === 'pending' || cs.status === 'in_progress') {
        const side = cs.item.recommendedLab
          ? sideForLab(cs.item.recommendedLab)
          : sideForTrack(cs.item.trackId);
        buckets[side].casesDone += 1;
      }
    }

    const practicedLabs = new Set<LabEnvironmentKey>([...completedLabSet, ...startedLabSet]);
    for (const labKey of practicedLabs) {
      buckets[sideForLab(labKey)].labsDone += 1;
    }

    for (const ch of challenges) {
      if (passedChallengeSet.has(ch.id)) {
        buckets[sideForTrack(ch.trackId, ch.category)].challengesDone += 1;
      }
    }

    const slices: PieSlice[] = (Object.entries(buckets) as Array<[SideId, (typeof buckets)[SideId]]>).map(
      ([id, data]) => {
        const totalActions = data.casesDone + data.labsDone + data.challengesDone;
        return {
          id,
          label: data.label,
          value: totalActions,
          color: data.color,
          detail: `${data.casesDone} cases · ${data.labsDone} labs · ${data.challengesDone} challenges`,
        };
      },
    );

    const sorted = [...slices].sort((a, b) => b.value - a.value);
    const topSide = sorted[0]?.value > 0 ? sorted[0] : null;
    const totalActivity = slices.reduce((sum, s) => sum + s.value, 0);

    return { slices, topSide, totalActivity };
  }, [caseSummaries, completedLabSet, startedLabSet, challenges, passedChallengeSet]);

  // Lab completion metrics
  const completedLabsCount = labTemplates.filter((t) => completedLabSet.has(t.key)).length;
  const activeOrStartedLabsCount = labTemplates.filter(
    (t) => !completedLabSet.has(t.key) && startedLabSet.has(t.key),
  ).length;
  const labCompletionPct =
    labTemplates.length > 0 ? Math.round((completedLabsCount / labTemplates.length) * 100) : 0;

  const filteredLabs = useMemo(() => {
    return labTemplates.filter((tpl) => {
      if (labFilter === 'completed') return completedLabSet.has(tpl.key);
      if (labFilter === 'remaining') return !completedLabSet.has(tpl.key);
      return true;
    });
  }, [labTemplates, labFilter, completedLabSet]);

  // Track completion metrics (combining lessons + cases + challenges inside each track)
  const trackSummaries = useMemo(() => {
    return tracks.map((track) => {
      const trackCourseIds = new Set(
        courses.filter((c) => c.trackId === track.id).map((c) => c.id),
      );
      const trackLessons = lessons.filter((l) => trackCourseIds.has(l.courseId));
      const doneLessons = trackLessons.filter((l) => completedLessonSet.has(l.id)).length;

      const trackCases = caseSummaries.filter((cs) => cs.item.trackId === track.id);
      const doneCases = trackCases.filter(
        (cs) => cs.status === 'completed' || cs.status === 'pending',
      ).length;

      const trackChallenges = challenges.filter((ch) => ch.trackId === track.id);
      const doneChallenges = trackChallenges.filter((ch) => passedChallengeSet.has(ch.id)).length;

      const totalUnits = trackLessons.length + trackCases.length + trackChallenges.length;
      const doneUnits = doneLessons + doneCases + doneChallenges;
      const pct = totalUnits > 0 ? Math.round((doneUnits / totalUnits) * 100) : 0;

      const status: 'completed' | 'in_progress' | 'not_started' =
        totalUnits > 0 && doneUnits === totalUnits
          ? 'completed'
          : doneUnits > 0
            ? 'in_progress'
            : 'not_started';

      return {
        track,
        doneLessons,
        totalLessons: trackLessons.length,
        doneCases,
        totalCases: trackCases.length,
        doneChallenges,
        totalChallenges: trackChallenges.length,
        doneUnits,
        totalUnits,
        pct,
        status,
      };
    });
  }, [tracks, courses, lessons, completedLessonSet, caseSummaries, challenges, passedChallengeSet]);

  const activeTracksCount = trackSummaries.filter((t) => t.status === 'in_progress').length;
  const completedTracksCount = trackSummaries.filter((t) => t.status === 'completed').length;
  const engagedTracksCount = activeTracksCount + completedTracksCount;
  const trackEngagementPct =
    tracks.length > 0
      ? Math.round(
          trackSummaries.reduce((sum, t) => sum + t.pct, 0) / tracks.length,
        )
      : 0;

  // Overall holistic curriculum readiness
  const totalMilestones =
    lessons.length + labTemplates.length + cases.length + challenges.length;
  const completedMilestones =
    completedLessonSet.size +
    completedLabsCount +
    submittedOrSolvedCasesCount +
    passedChallengeSet.size;
  const overallReadinessPct =
    totalMilestones > 0 ? Math.round((completedMilestones / totalMilestones) * 100) : 0;

  const unreadNotifications = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      <SectionHeader
        title={`Learning Dashboard · ${user.name}`}
        subtitle="Real-time overview of your completed simulated labs, solved investigation cases, and progress across all six cybersecurity learning tracks."
        action={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('lab_library')}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md bg-slate-800 border border-slate-700 text-slate-200 hover:border-cyan-500/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="w-4 h-4 text-cyan-400" />
              Lab Library
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cases')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Case Centre
            </button>
          </div>
        }
      />

      {/* Overall Mastery & 4-Domain Progress Strip */}
      <Panel className="p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-400">
              Overall Curriculum Readiness
            </div>
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-2xl font-semibold font-mono tabular-nums text-slate-100">
                {overallReadinessPct}%
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                {completedMilestones} of {totalMilestones} total milestones completed
              </span>
            </div>
          </div>
          <InlineMeta
            items={[
              `Score: ${user.totalScore} pts`,
              myRank ? `Cohort Rank #${myRank}` : 'Active Learner',
              `${certificatesCount} verified certificates`,
            ]}
          />
        </div>
        <ProgressBar
          value={overallReadinessPct}
          label="Overall curriculum readiness"
          tone={overallReadinessPct === 100 ? 'emerald' : 'cyan'}
        />

        <div className="pt-4 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* KPI 1: Completed Labs */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Completed Labs</span>
              <span className="font-mono tabular-nums text-cyan-400">{labCompletionPct}%</span>
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-100">
              {completedLabsCount}/{labTemplates.length}
            </div>
            <ProgressBar
              value={labCompletionPct}
              label="Completed labs progress"
              tone={labCompletionPct === 100 ? 'emerald' : 'cyan'}
            />
            <div className="text-[11px] text-slate-400 tabular-nums">
              {activeOrStartedLabsCount} started · {labTemplates.length - completedLabsCount} remaining
            </div>
          </div>

          {/* KPI 2: Solved Cases */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Solved Cases</span>
              <span className="font-mono tabular-nums text-emerald-400">{caseCompletionPct}%</span>
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-100">
              {solvedCasesCount}/{cases.length}
            </div>
            <ProgressBar
              value={caseCompletionPct}
              label="Solved cases progress"
              tone={solvedCasesCount === cases.length && cases.length > 0 ? 'emerald' : 'cyan'}
            />
            <div className="text-[11px] text-slate-400 tabular-nums">
              {pendingReviewCount} pending instructor grading
            </div>
          </div>

          {/* KPI 3: Active Learning Tracks */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Active Learning Tracks</span>
              <span className="font-mono tabular-nums text-cyan-400">{trackEngagementPct}%</span>
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-100">
              {engagedTracksCount}/{tracks.length}
            </div>
            <ProgressBar
              value={trackEngagementPct}
              label="Learning tracks average progress"
              tone={completedTracksCount === tracks.length && tracks.length > 0 ? 'emerald' : 'cyan'}
            />
            <div className="text-[11px] text-slate-400 tabular-nums">
              {completedLessonSet.size}/{lessons.length} lessons completed
            </div>
          </div>

          {/* KPI 4: Practical Challenges */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Practical Challenges</span>
              <span className="font-mono tabular-nums text-emerald-400">
                {challenges.length > 0
                  ? Math.round((passedChallengeSet.size / challenges.length) * 100)
                  : 0}
                %
              </span>
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-100">
              {passedChallengeSet.size}/{challenges.length}
            </div>
            <ProgressBar
              value={
                challenges.length > 0
                  ? (passedChallengeSet.size / challenges.length) * 100
                  : 0
              }
              label="Practical challenges solved"
              tone="emerald"
            />
            <div className="text-[11px] text-slate-400 tabular-nums">
              Total score: {user.totalScore} pts
            </div>
          </div>
        </div>
      </Panel>

      {/* Pie Charts: Case Solving Rate & Practice Side Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        <PieDonutChart
          title="Case Solving Distribution"
          subtitle="Breakdown of how many investigation cases you have solved, submitted, drafted, or left to explore."
          centerValue={`${submittedOrSolvedCasesCount}/${cases.length}`}
          centerLabel="Submitted / Solved"
          slices={casePieSlices}
          emptyMessage="No investigation cases are currently assigned."
        />

        <div className="flex flex-col space-y-3">
          <PieDonutChart
            title="Practice &amp; Case Side Breakdown"
            subtitle={
              domainFocus.topSide
                ? `Most practiced side: ${domainFocus.topSide.label} (${domainFocus.topSide.value} activities).`
                : 'Shows which cybersecurity domain you solve cases and practice labs in most.'
            }
            centerValue={String(domainFocus.totalActivity)}
            centerLabel={domainFocus.topSide ? 'Total Actions' : 'No Activity Yet'}
            slices={domainFocus.slices}
            emptyMessage="Launch a lab or solve a case in CrowdStrike, Sophos, Malware Analysis, Networking, or SOC to see your practice focus chart."
          />
        </div>
      </div>

      {/* Active Learning Tracks Breakdown (All 6 Tracks) */}
      <Panel className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-800/80">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Active Learning Tracks Progress
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Combined completion across lessons, investigation cases, and practical challenges in each track.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('paths')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5" />
            Explore All 6 Tracks
          </button>
        </div>

        <div className="divide-y divide-slate-800/80">
          {trackSummaries.map((item) => {
            const statusLabel =
              item.status === 'completed'
                ? 'Completed'
                : item.status === 'in_progress'
                  ? 'Active Track'
                  : 'Not Started';
            return (
              <div
                key={item.track.id}
                className="py-4 first:pt-1 last:pb-1 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center"
              >
                <div className="lg:col-span-5 min-w-0 space-y-1">
                  <div className="text-sm font-medium text-slate-100 truncate">
                    0{item.track.order}. {item.track.title}
                  </div>
                  <InlineMeta
                    items={[
                      `${item.doneLessons}/${item.totalLessons} lessons`,
                      `${item.doneCases}/${item.totalCases} cases`,
                      `${item.doneChallenges}/${item.totalChallenges} challenges`,
                      `${item.track.estimatedHours} hrs`,
                    ]}
                  />
                </div>

                <div className="lg:col-span-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <StatusIndicator variant={item.status} label={statusLabel} />
                    <span className="font-mono font-medium text-slate-200">{item.pct}%</span>
                  </div>
                  <ProgressBar
                    value={item.pct}
                    label={`${item.track.title} completion`}
                    tone={
                      item.status === 'completed'
                        ? 'emerald'
                        : item.status === 'in_progress'
                          ? 'cyan'
                          : 'slate'
                    }
                  />
                </div>

                <div className="lg:col-span-3 flex lg:justify-end">
                  <button
                    type="button"
                    onClick={() => onOpenTrack(item.track.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#080E1A] border border-slate-800 text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{item.status === 'not_started' ? 'Start Track' : 'Continue Track'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      {/* Completed Labs & Solved Cases Split View */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Completed Labs Status Matrix */}
        <Panel className="xl:col-span-6 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-800/80">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Simulated Labs Progress
              </h2>
              <div className="mt-0.5 text-xs text-slate-400 tabular-nums">
                {completedLabsCount} completed · {activeOrStartedLabsCount} started ·{' '}
                {labTemplates.length - completedLabsCount - activeOrStartedLabsCount} not started
              </div>
            </div>
            <div
              className="flex items-center gap-1 p-1 rounded-md bg-[#080E1A] border border-slate-800"
              role="tablist"
              aria-label="Filter labs by completion status"
            >
              {(['all', 'completed', 'remaining'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={labFilter === tab}
                  onClick={() => setLabFilter(tab)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors capitalize whitespace-nowrap cursor-pointer ${
                    labFilter === tab
                      ? 'bg-cyan-500/15 text-cyan-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-800/80">
            {filteredLabs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No labs match this filter. Launch a simulated lab from the Lab Library to mark it complete.
              </div>
            ) : (
              filteredLabs.map((tpl) => {
                const isCompleted = completedLabSet.has(tpl.key);
                const isStarted = startedLabSet.has(tpl.key);
                const statusVariant = isCompleted
                  ? 'completed'
                  : isStarted
                    ? 'in_progress'
                    : 'not_started';
                const statusText = isCompleted
                  ? 'Completed'
                  : isStarted
                    ? 'Practiced'
                    : 'Not Started';
                const pct = isCompleted ? 100 : isStarted ? 50 : 0;

                return (
                  <div key={tpl.id} className="py-3.5 first:pt-1 last:pb-1 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          {tpl.title}
                        </div>
                        <InlineMeta
                          items={[
                            LAB_CATEGORY_MAP[tpl.key] || 'Simulated Lab',
                            `${tpl.defaultDurationMinutes} min`,
                          ]}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => onLaunchLab(tpl.key)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#080E1A] border border-slate-800 text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Terminal className="w-3.5 h-3.5" />
                        {isCompleted ? 'Revisit' : 'Launch'}
                      </button>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex-1">
                        <ProgressBar
                          value={pct}
                          label={`${tpl.title} completion`}
                          tone={isCompleted ? 'emerald' : isStarted ? 'cyan' : 'slate'}
                        />
                      </div>
                      <StatusIndicator variant={statusVariant} label={statusText} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Panel>

        {/* Solved Cases Status Matrix */}
        <Panel className="xl:col-span-6 p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Case Investigations Status
              </h2>
              <div className="mt-0.5 text-xs text-slate-400 tabular-nums">
                {solvedCasesCount} graded · {pendingReviewCount} pending review ·{' '}
                {caseSummaries.filter((c) => c.status === 'in_progress').length} auto-saved drafts
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('cases')}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              All Cases
            </button>
          </div>

          <div className="divide-y divide-slate-800/80">
            {caseSummaries.map(({ item, status, statusLabel, pct }) => (
              <div key={item.id} className="py-3.5 first:pt-1 last:pb-1 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-100 truncate">
                      {item.caseCode}: {item.title}
                    </div>
                    <InlineMeta
                      items={[
                        item.difficulty,
                        `${item.questions.length} questions`,
                        `${item.maxScore} pts max`,
                      ]}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenCase(item.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#080E1A] border border-slate-800 text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {status === 'in_progress' ? (
                      <FileEdit className="w-3.5 h-3.5" />
                    ) : (
                      <FolderSearch className="w-3.5 h-3.5" />
                    )}
                    {status === 'completed' ? 'Review' : status === 'in_progress' ? 'Resume' : 'Investigate'}
                  </button>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <ProgressBar
                      value={pct}
                      label={`${item.caseCode} investigation progress`}
                      tone={
                        status === 'completed'
                          ? 'emerald'
                          : status === 'pending'
                            ? 'amber'
                            : status === 'in_progress'
                              ? 'cyan'
                              : 'slate'
                      }
                    />
                  </div>
                  <StatusIndicator variant={status} label={statusLabel} />
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Quick Actions & Recent Notifications */}
      <Panel className="p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">Quick Actions</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('courses')}
                className="p-3.5 rounded-lg bg-[#080E1A] border border-slate-800 hover:border-cyan-500/50 text-left transition-colors cursor-pointer"
              >
                <BookOpen className="w-4 h-4 text-cyan-400" />
                <div className="mt-2 text-xs font-medium text-slate-200">Courses &amp; Lessons</div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('lab_library')}
                className="p-3.5 rounded-lg bg-[#080E1A] border border-slate-800 hover:border-cyan-500/50 text-left transition-colors cursor-pointer"
              >
                <Layers className="w-4 h-4 text-emerald-400" />
                <div className="mt-2 text-xs font-medium text-slate-200">Lab Library</div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('challenges')}
                className="p-3.5 rounded-lg bg-[#080E1A] border border-slate-800 hover:border-cyan-500/50 text-left transition-colors cursor-pointer"
              >
                <Flag className="w-4 h-4 text-cyan-400" />
                <div className="mt-2 text-xs font-medium text-slate-200">Challenges</div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('certificates')}
                className="p-3.5 rounded-lg bg-[#080E1A] border border-slate-800 hover:border-cyan-500/50 text-left transition-colors cursor-pointer"
              >
                <Award className="w-4 h-4 text-emerald-400" />
                <div className="mt-2 text-xs font-medium text-slate-200">Certificates</div>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">Recent Notices</h2>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                View all ({unreadNotifications} unread)
              </button>
            </div>
            {notifications.length === 0 ? (
              <p className="text-xs text-slate-500">No new notifications.</p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {notifications.slice(0, 3).map((n) => (
                  <div key={n.id} className="py-2 first:pt-0 last:pb-0 text-xs text-slate-400">
                    <span className="font-medium text-slate-200">{n.title}:</span> {n.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
