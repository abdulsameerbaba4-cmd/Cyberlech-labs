import React, { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Download,
  FolderSearch,
  Search,
  Terminal,
  UserCheck,
} from 'lucide-react';
import type {
  AdminActiveLabSession,
  AuditLogEntry,
  Batch,
  LabTemplate,
  PublicUser,
  Submission,
} from '../../types/domain';
import { useRealtime, type LiveStudentAction } from '../../context/RealtimeContext';
import { InlineMeta, Panel, SectionHeader, StatStrip } from '../ui/Primitives';

type ActivityCategory = 'all' | 'live' | 'cases_challenges' | 'labs' | 'checkin_lessons';
type AccountScope = 'all' | 'real' | 'demo';

export interface StudentActivityEvent {
  id: string;
  studentId: string;
  studentName: string;
  studentPhone: string;
  isDemo: boolean;
  category: 'cases_challenges' | 'labs' | 'checkin_lessons';
  label: string;
  detail: string;
  command?: string;
  isLive?: boolean;
  outcomeText?: string;
  outcomeTone?: 'emerald' | 'amber' | 'cyan' | 'red';
  timestamp: string;
}

function formatActionLabel(action: string): string {
  switch (action) {
    case 'LEARNER_CHECKIN':
      return 'Learner Check-In';
    case 'DEMO_LAB_STARTED':
      return 'Lab Session Started';
    case 'DEMO_LAB_COMPLETED':
      return 'Lab Completed';
    case 'DAILY_LAB_COMPLETED':
      return 'Daily Lab Solved';
    case 'LESSON_COMPLETED':
      return 'Lesson Completed';
    case 'CHALLENGE_SUBMITTED':
      return 'Challenge Submitted';
    case 'CASE_REPORT_SUBMITTED':
      return 'Case Report Submitted';
    case 'PROFILE_UPDATED':
      return 'Profile Updated';
    default:
      return action
        .toLowerCase()
        .split('_')
        .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
        .join(' ');
  }
}

function classifyAuditAction(action: string): 'cases_challenges' | 'labs' | 'checkin_lessons' {
  if (action === 'CHALLENGE_SUBMITTED' || action === 'CASE_REPORT_SUBMITTED') {
    return 'cases_challenges';
  }
  if (
    action === 'DEMO_LAB_STARTED' ||
    action === 'DEMO_LAB_COMPLETED' ||
    action === 'DAILY_LAB_COMPLETED'
  ) {
    return 'labs';
  }
  return 'checkin_lessons';
}

function formatSubmissionStatus(status: Submission['status']): {
  text: string;
  tone: 'emerald' | 'amber' | 'cyan' | 'red';
} {
  switch (status) {
    case 'passed':
      return { text: 'Passed', tone: 'emerald' };
    case 'graded':
      return { text: 'Graded', tone: 'emerald' };
    case 'pending_review':
      return { text: 'Pending Review', tone: 'amber' };
    case 'incorrect':
      return { text: 'Incorrect', tone: 'red' };
  }
}

function toneClass(tone?: 'emerald' | 'amber' | 'cyan' | 'red'): string {
  switch (tone) {
    case 'emerald':
      return 'text-emerald-400';
    case 'amber':
      return 'text-amber-400';
    case 'red':
      return 'text-red-400';
    default:
      return 'text-cyan-300';
  }
}

export function buildStudentActivityFeed(
  users: PublicUser[],
  submissions: Submission[],
  auditLogs: AuditLogEntry[],
): StudentActivityEvent[] {
  const students = users.filter((u) => u.role === 'student');
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const events: StudentActivityEvent[] = [];

  for (const sub of submissions) {
    const student = studentMap.get(sub.userId);
    const statusInfo = formatSubmissionStatus(sub.status);
    events.push({
      id: `sub-${sub.id}`,
      studentId: sub.userId,
      studentName: student?.name || sub.userName,
      studentPhone: student?.phoneNumber || '',
      isDemo: student?.isDemo ?? sub.isDemo,
      category: 'cases_challenges',
      label: sub.targetType === 'case' ? 'Case Submission' : 'Challenge Submission',
      detail: sub.targetTitle,
      outcomeText: `${statusInfo.text} · ${sub.scoreAwarded}/${sub.maxScore} pts`,
      outcomeTone: statusInfo.tone,
      timestamp: sub.submittedAt,
    });
  }

  for (const log of auditLogs) {
    const student = studentMap.get(log.actorId);
    if (!student && log.actorRole !== 'student') continue;
    if (log.action === 'CHALLENGE_SUBMITTED' || log.action === 'CASE_REPORT_SUBMITTED') {
      continue;
    }

    events.push({
      id: `audit-${log.id}`,
      studentId: log.actorId,
      studentName: student?.name || log.actorName,
      studentPhone: student?.phoneNumber || '',
      isDemo: student?.isDemo ?? false,
      category: classifyAuditAction(log.action),
      label: formatActionLabel(log.action),
      detail: log.detail,
      outcomeTone:
        log.action === 'DEMO_LAB_COMPLETED' ||
        log.action === 'DAILY_LAB_COMPLETED' ||
        log.action === 'LESSON_COMPLETED'
          ? 'emerald'
          : 'cyan',
      timestamp: log.timestamp,
    });
  }

  events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return events;
}

export function mergeLiveStudentEvents(
  historicalEvents: StudentActivityEvent[],
  liveActions: LiveStudentAction[],
  users: PublicUser[],
): StudentActivityEvent[] {
  const studentMap = new Map(
    users.filter((u) => u.role === 'student').map((s) => [s.id, s]),
  );
  const merged = new Map<string, StudentActivityEvent>();

  for (const live of liveActions) {
    const student = studentMap.get(live.studentId);
    merged.set(live.id, {
      id: live.id,
      studentId: live.studentId,
      studentName: student?.name || live.studentName,
      studentPhone: student?.phoneNumber || live.studentPhone || '',
      isDemo: student?.isDemo ?? live.isDemo ?? false,
      category: live.category,
      label: live.label,
      detail: live.detail,
      command: live.command,
      isLive: true,
      outcomeText: live.outcomeText,
      outcomeTone: live.outcomeTone,
      timestamp: live.timestamp,
    });
  }

  for (const evt of historicalEvents) {
    if (merged.has(evt.id)) continue;
    const evtTs = new Date(evt.timestamp).getTime();
    const hasMatchingLive = liveActions.some(
      (live) =>
        live.studentId === evt.studentId &&
        live.label === evt.label &&
        Math.abs(new Date(live.timestamp).getTime() - evtTs) < 5000,
    );
    if (!hasMatchingLive) {
      merged.set(evt.id, evt);
    }
  }

  return Array.from(merged.values()).sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );
}

function formatRemainingDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function StudentActivityView({
  users,
  submissions,
  auditLogs,
  labTemplates,
  batches,
  activeLabSessions = [],
  onUpdateUserStatus,
  onOpenSubmissions,
}: {
  users: PublicUser[];
  submissions: Submission[];
  auditLogs: AuditLogEntry[];
  labTemplates: LabTemplate[];
  batches: Batch[];
  activeLabSessions?: AdminActiveLabSession[];
  onUpdateUserStatus: (userId: string, status: 'active' | 'suspended') => Promise<void>;
  onOpenSubmissions: () => void;
}) {
  const { connected, byRole, liveStudentActions, clearLiveStudentActions } = useRealtime();
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ActivityCategory>('all');
  const [accountScope, setAccountScope] = useState<AccountScope>('all');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const students = useMemo(
    () => users.filter((u) => u.role === 'student'),
    [users],
  );

  const historicalEvents = useMemo(
    () => buildStudentActivityFeed(users, submissions, auditLogs),
    [users, submissions, auditLogs],
  );

  const allEvents = useMemo(
    () => mergeLiveStudentEvents(historicalEvents, liveStudentActions, users),
    [historicalEvents, liveStudentActions, users],
  );

  const studentSummaries = useMemo(() => {
    const labTitleByKey = new Map(labTemplates.map((tpl) => [tpl.key, tpl.title]));
    return students
      .map((student) => {
        const studentSubs = submissions.filter((s) => s.userId === student.id);
        const studentEvents = allEvents.filter((e) => e.studentId === student.id);
        const passedCount = studentSubs.filter(
          (s) => s.status === 'passed' || s.status === 'graded',
        ).length;
        const pendingCount = studentSubs.filter((s) => s.status === 'pending_review').length;
        const completedLabKeys = Array.isArray(student.completedLabKeys)
          ? student.completedLabKeys
          : [];
        const startedLabCount = auditLogs.filter(
          (l) => l.actorId === student.id && l.action === 'DEMO_LAB_STARTED',
        ).length;
        const activeSession = activeLabSessions.find((sess) => sess.userId === student.id) || null;
        const lastEvent = studentEvents[0] || null;
        const batchNames = batches
          .filter((b) => student.batchIds.includes(b.id))
          .map((b) => b.cohortCode);

        return {
          student,
          studentSubs,
          studentEvents,
          passedCount,
          pendingCount,
          completedLabTitles: completedLabKeys.map((k) => labTitleByKey.get(k) || k),
          completedLabsCount: completedLabKeys.length,
          startedLabCount,
          activeSession,
          lessonsCount: student.completedLessonIds.length,
          batchNames,
          lastEvent,
          lastActiveAt: lastEvent?.timestamp || student.createdAt,
        };
      })
      .sort((a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime());
  }, [students, submissions, allEvents, auditLogs, labTemplates, batches, activeLabSessions]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allEvents.filter((evt) => {
      if (categoryFilter === 'live' && !evt.isLive) return false;
      if (categoryFilter !== 'all' && categoryFilter !== 'live' && evt.category !== categoryFilter) {
        return false;
      }
      if (accountScope === 'real' && evt.isDemo) return false;
      if (accountScope === 'demo' && !evt.isDemo) return false;
      if (selectedStudentId && evt.studentId !== selectedStudentId) return false;
      if (!q) return true;
      return (
        evt.studentName.toLowerCase().includes(q) ||
        evt.studentPhone.toLowerCase().includes(q) ||
        evt.label.toLowerCase().includes(q) ||
        evt.detail.toLowerCase().includes(q) ||
        (evt.command || '').toLowerCase().includes(q) ||
        (evt.outcomeText || '').toLowerCase().includes(q)
      );
    });
  }, [allEvents, categoryFilter, accountScope, selectedStudentId, searchQuery]);

  const filteredSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return studentSummaries.filter((item) => {
      if (accountScope === 'real' && item.student.isDemo) return false;
      if (accountScope === 'demo' && !item.student.isDemo) return false;
      if (!q) return true;
      return (
        item.student.name.toLowerCase().includes(q) ||
        (item.student.phoneNumber || '').toLowerCase().includes(q) ||
        item.student.organization.toLowerCase().includes(q) ||
        (item.activeSession?.templateTitle || '').toLowerCase().includes(q) ||
        (item.lastEvent?.detail || '').toLowerCase().includes(q)
      );
    });
  }, [studentSummaries, accountScope, searchQuery]);

  const activeSummary = useMemo(() => {
    if (selectedStudentId) {
      return studentSummaries.find((s) => s.student.id === selectedStudentId) || null;
    }
    return filteredSummaries[0] || null;
  }, [selectedStudentId, studentSummaries, filteredSummaries]);

  const liveLabActionsCount = useMemo(
    () => liveStudentActions.filter((a) => a.category === 'labs').length,
    [liveStudentActions],
  );

  const totalLabActions = useMemo(() => {
    const started = auditLogs.filter((l) => l.action === 'DEMO_LAB_STARTED').length;
    const completed = students.reduce(
      (sum, u) => sum + (Array.isArray(u.completedLabKeys) ? u.completedLabKeys.length : 0),
      0,
    );
    return started + completed + liveLabActionsCount;
  }, [auditLogs, students, liveLabActionsCount]);

  const totalLessonsCompleted = useMemo(
    () => students.reduce((sum, u) => sum + u.completedLessonIds.length, 0),
    [students],
  );

  const realStudentCount = students.filter((s) => !s.isDemo).length;
  const activeStudentCount = students.filter((s) => s.status === 'active').length;

  const handleExportActivityCsv = () => {
    const headers = [
      'Timestamp',
      'StudentName',
      'PhoneNumber',
      'ProfileType',
      'Category',
      'Activity',
      'Detail',
      'Outcome',
    ];
    const rows = filteredEvents.map((evt) => [
      `"${new Date(evt.timestamp).toISOString()}"`,
      `"${evt.studentName.replace(/"/g, '""')}"`,
      `"${(evt.studentPhone || 'Not provided').replace(/"/g, '""')}"`,
      evt.isDemo ? 'Demo' : 'Real',
      evt.category,
      `"${evt.label.replace(/"/g, '""')}"`,
      `"${evt.detail.replace(/"/g, '""')}"`,
      `"${(evt.outcomeText || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cyberlabs-student-activity.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Student Activity & Progress Monitor"
        subtitle="Track real-time learner check-ins, lab launches, lesson completions, challenge attempts, and investigation case submissions across cohorts."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportActivityCsv}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-slate-200 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Activity CSV
            </button>
            <button
              type="button"
              onClick={onOpenSubmissions}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderSearch className="w-3.5 h-3.5" />
              Review Student Answers
            </button>
          </div>
        }
      />

      <StatStrip
        stats={[
          {
            label: 'Active Students',
            value: activeStudentCount,
            hint: `${byRole.student} online now · ${realStudentCount} real check-ins`,
            tone: 'cyan',
          },
          {
            label: 'Running Lab Sessions',
            value: activeLabSessions.length,
            hint: `${liveLabActionsCount} live lab actions · ${totalLabActions} total`,
            tone: 'green',
          },
          {
            label: 'Case & Challenge Submissions',
            value: submissions.length,
            hint: `${submissions.filter((s) => s.status === 'pending_review').length} pending review`,
          },
          {
            label: 'Lessons Completed',
            value: totalLessonsCompleted,
            hint: connected ? 'Realtime stream active' : 'Stream reconnecting',
          },
        ]}
      />

      {/* Active Ongoing Lab Sessions */}
      {activeLabSessions.length > 0 ? (
        <Panel className="overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                Ongoing Lab Sessions ({activeLabSessions.length})
              </h2>
            </div>
            <span className="text-xs font-mono text-emerald-400 tabular-nums">
              {connected ? 'RealtimeProvider Connected' : 'Reconnecting'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800/80 text-slate-400 bg-[#080E1A]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Student</th>
                  <th className="py-2.5 px-4 font-medium">Lab Environment</th>
                  <th className="py-2.5 px-4 font-medium text-right">Started</th>
                  <th className="py-2.5 px-4 font-medium text-right">Time Left</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {activeLabSessions.map((sess) => (
                  <tr
                    key={sess.id}
                    onClick={() => setSelectedStudentId(sess.userId)}
                    className="hover:bg-slate-900/40 cursor-pointer"
                  >
                    <td className="py-2.5 px-4">
                      <span className="font-medium text-slate-100">{sess.studentName}</span>
                      {sess.studentPhone ? (
                        <span className="ml-2 font-mono text-[11px] text-slate-400 tabular-nums">
                          {sess.studentPhone}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-4 text-cyan-300 font-medium">{sess.templateTitle}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-400 tabular-nums whitespace-nowrap">
                      {sess.startedAt ? new Date(sess.startedAt).toLocaleTimeString() : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-emerald-400 tabular-nums whitespace-nowrap">
                      {formatRemainingDuration(sess.remainingSeconds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      {/* Filter Toolbar */}
      <Panel className="p-4 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#080E1A] border border-slate-800/80">
            {(
              [
                { id: 'all', label: 'All Activity' },
                { id: 'live', label: `Live Stream (${liveStudentActions.length})` },
                { id: 'labs', label: 'Lab Sessions' },
                { id: 'cases_challenges', label: 'Cases & Challenges' },
                { id: 'checkin_lessons', label: 'Check-Ins & Lessons' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === tab.id
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-300 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-md bg-[#080E1A] border border-slate-800/80">
            {(
              [
                { id: 'all', label: 'All Profiles' },
                { id: 'real', label: 'Real Learners' },
                { id: 'demo', label: 'Demo Profiles' },
              ] as const
            ).map((scope) => (
              <button
                key={scope.id}
                type="button"
                onClick={() => setAccountScope(scope.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  accountScope === scope.id
                    ? 'bg-slate-800 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {scope.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 w-full xl:w-80 shrink-0">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Filter student activity"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student, command, case, or lab..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
          {selectedStudentId ? (
            <button
              type="button"
              onClick={() => setSelectedStudentId(null)}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-slate-200 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Show All
            </button>
          ) : null}
        </div>
      </Panel>

      {/* Main Split: Activity Stream + Student Progress Drilldown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Panel className="lg:col-span-7 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                Live &amp; Historical Student Feed ({filteredEvents.length})
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs">
              {selectedStudentId ? (
                <span className="text-cyan-300 font-medium">
                  Filtered to {studentSummaries.find((s) => s.student.id === selectedStudentId)?.student.name}
                </span>
              ) : null}
              {liveStudentActions.length > 0 ? (
                <button
                  type="button"
                  onClick={clearLiveStudentActions}
                  className="text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Clear Live Buffer
                </button>
              ) : null}
              <span className={`font-mono ${connected ? 'text-emerald-400' : 'text-amber-400'}`}>
                {connected ? 'LIVE' : 'OFFLINE'}
              </span>
            </div>
          </div>

          {filteredEvents.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <div className="text-sm font-medium text-slate-200">
                {categoryFilter === 'live'
                  ? 'Waiting for incoming live student actions...'
                  : 'No student activity matches the current filter.'}
              </div>
              <p className="text-xs text-slate-400">
                {categoryFilter === 'live'
                  ? 'As learners launch labs, execute terminal commands, request mentor hints, or submit investigations, events stream here immediately.'
                  : 'Clear the search box or switch activity tabs to view all learner check-ins, lab runs, and submissions.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/70 max-h-[640px] overflow-y-auto">
              {filteredEvents.slice(0, 80).map((evt) => (
                <div
                  key={evt.id}
                  className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-slate-900/35 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {evt.isLive ? (
                        <span className="font-mono text-[11px] font-semibold text-emerald-400">
                          LIVE
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedStudentId((prev) =>
                            prev === evt.studentId ? null : evt.studentId,
                          )
                        }
                        className="font-semibold text-slate-100 hover:text-cyan-300 transition-colors cursor-pointer"
                      >
                        {evt.studentName}
                      </button>
                      {evt.studentPhone ? (
                        <>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="font-mono text-slate-400 tabular-nums">
                            {evt.studentPhone}
                          </span>
                        </>
                      ) : null}
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="font-medium text-cyan-300">{evt.label}</span>
                      {evt.outcomeText ? (
                        <>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className={`font-medium tabular-nums ${toneClass(evt.outcomeTone)}`}>
                            {evt.outcomeText}
                          </span>
                        </>
                      ) : null}
                    </div>
                    <div className="text-xs text-slate-300 leading-relaxed break-words">
                      {evt.command ? (
                        <span className="font-mono text-slate-200">{evt.detail}</span>
                      ) : (
                        evt.detail
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-0.5">
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums whitespace-nowrap">
                      {new Date(evt.timestamp).toLocaleDateString()}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <div className="lg:col-span-5 space-y-6">
          {/* Student Directory Table */}
          <Panel className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Student Roster &amp; Engagement ({filteredSummaries.length})
              </h2>
              <span className="text-[11px] text-slate-400">Select a student to inspect</span>
            </div>

            {filteredSummaries.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No student accounts match your filter.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800/80 text-slate-400 bg-[#080E1A] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Student</th>
                      <th className="py-2.5 px-3 font-medium text-right">Score</th>
                      <th className="py-2.5 px-3 font-medium text-right">Solved</th>
                      <th className="py-2.5 px-4 font-medium text-right">Labs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredSummaries.map((item) => {
                      const isSelected = activeSummary?.student.id === item.student.id;
                      return (
                        <tr
                          key={item.student.id}
                          onClick={() => setSelectedStudentId(item.student.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-cyan-500/10' : 'hover:bg-slate-900/40'
                          }`}
                        >
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-100">{item.student.name}</div>
                            <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                              {item.student.phoneNumber || 'No phone'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-cyan-300 tabular-nums">
                            {item.student.totalScore}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-emerald-400 tabular-nums">
                            {item.passedCount}/{item.studentSubs.length}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-slate-300 tabular-nums">
                            {item.completedLabsCount}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {/* Selected Student Drilldown */}
          {activeSummary ? (
            <Panel className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800/80">
                <div className="min-w-0">
                  <InlineMeta
                    items={[
                      activeSummary.student.isDemo ? 'Demo Profile' : 'Real Learner',
                      activeSummary.student.status === 'active' ? 'Active' : 'Suspended',
                      activeSummary.batchNames.join(', ') || 'Unassigned cohort',
                    ]}
                  />
                  <h3 className="mt-1 text-base font-semibold text-slate-100 truncate">
                    {activeSummary.student.name}
                  </h3>
                  <div className="text-xs font-mono text-cyan-300 tabular-nums">
                    {activeSummary.student.phoneNumber || 'No phone recorded'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void onUpdateUserStatus(
                      activeSummary.student.id,
                      activeSummary.student.status === 'active' ? 'suspended' : 'active',
                    )
                  }
                  className="px-3 py-1.5 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-slate-200 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {activeSummary.student.status === 'active' ? 'Suspend' : 'Activate'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="py-2 border-b border-slate-800/70">
                  <div className="text-slate-400">Total Score</div>
                  <div className="mt-0.5 text-sm font-mono font-semibold text-cyan-300 tabular-nums">
                    {activeSummary.student.totalScore} pts
                  </div>
                </div>
                <div className="py-2 border-b border-slate-800/70">
                  <div className="text-slate-400">Lessons Done</div>
                  <div className="mt-0.5 text-sm font-mono font-semibold text-slate-100 tabular-nums">
                    {activeSummary.lessonsCount}
                  </div>
                </div>
                <div className="py-2 border-b border-slate-800/70">
                  <div className="text-slate-400">Lab Starts / Done</div>
                  <div className="mt-0.5 text-sm font-mono font-semibold text-emerald-400 tabular-nums">
                    {activeSummary.startedLabCount} / {activeSummary.completedLabsCount}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="font-medium text-slate-200 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                  Completed Simulated Labs
                </div>
                <div className="text-slate-400 leading-relaxed">
                  {activeSummary.completedLabTitles.length > 0
                    ? activeSummary.completedLabTitles.join(' · ')
                    : 'No labs marked complete yet.'}
                </div>
              </div>

              <div className="space-y-2 text-xs pt-2 border-t border-slate-800/80">
                <div className="font-medium text-slate-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  Recent Submissions ({activeSummary.studentSubs.length})
                </div>
                {activeSummary.studentSubs.length === 0 ? (
                  <div className="text-slate-400">No case or challenge submissions recorded yet.</div>
                ) : (
                  <div className="divide-y divide-slate-800/70">
                    {activeSummary.studentSubs.slice(0, 4).map((sub) => {
                      const info = formatSubmissionStatus(sub.status);
                      return (
                        <div key={sub.id} className="py-2 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-slate-200 truncate">{sub.targetTitle}</div>
                            <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                              {new Date(sub.submittedAt).toLocaleString()}
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-mono tabular-nums">
                            <div className={toneClass(info.tone)}>{info.text}</div>
                            <div className="text-[11px] text-slate-400">
                              {sub.scoreAwarded}/{sub.maxScore}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                  Joined {new Date(activeSummary.student.createdAt).toLocaleDateString()}
                </span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  Last active {new Date(activeSummary.lastActiveAt).toLocaleDateString()}
                </span>
              </div>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}
