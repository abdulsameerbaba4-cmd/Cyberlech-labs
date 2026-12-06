import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpenCheck,
  Check,
  ClipboardCopy,
  Download,
  RotateCcw,
  Search,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import {
  buildStudentActivityFeed,
  mergeLiveStudentEvents,
  StudentActivityView,
} from './StudentActivityView';
import { AdminDailyLabsView } from './AdminDailyLabsView';
import type {
  AdminActiveLabSession,
  AuditLogEntry,
  Batch,
  Challenge,
  Course,
  DailyLabAssignment,
  InvestigationCase,
  LabTemplate,
  LearningTrack,
  PlatformSettings,
  PublicUser,
  Submission,
  UserRole,
} from '../../types/domain';
import { useAuth } from '../../context/AuthContext';
import { useRealtime } from '../../context/RealtimeContext';
import { ApiError, apiRequest } from '../../lib/api';
import {
  FeedbackBanner,
  InlineMeta,
  LoadingBlock,
  Panel,
  SectionHeader,
  StatStrip,
  roleLabel,
} from '../ui/Primitives';

export type AdminSection =
  | 'dashboard'
  | 'student_activity'
  | 'daily_labs'
  | 'case_answers'
  | 'users'
  | 'instructors'
  | 'batches'
  | 'courses'
  | 'lab_templates'
  | 'cases'
  | 'reports'
  | 'audit_logs'
  | 'settings';

interface AdminWorkspacePayload {
  users: PublicUser[];
  tracks: LearningTrack[];
  batches: Batch[];
  courses: Course[];
  labTemplates: LabTemplate[];
  cases: InvestigationCase[];
  challenges: Challenge[];
  dailyLabs?: DailyLabAssignment[];
  submissions: Submission[];
  auditLogs: AuditLogEntry[];
  activeLabSessions?: AdminActiveLabSession[];
  settings: PlatformSettings;
  reports: {
    totalUsers: number;
    studentCount: number;
    instructorCount: number;
    activeBatches: number;
    publishedCourses: number;
    gradedSubmissions: number;
    pendingSubmissions: number;
    certificatesIssued: number;
  };
}

export function AdminPortal({
  section,
  onNavigate,
}: {
  section: AdminSection;
  onNavigate: (s: AdminSection) => void;
}) {
  const { user, refreshBootstrap } = useAuth();
  const { connected, byRole, liveStudentActions, subscribe } = useRealtime();
  const [data, setData] = useState<AdminWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // User filter & creation
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('instructor');

  // Batch creation
  const [batchName, setBatchName] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [batchTrackId, setBatchTrackId] = useState('track-1');
  const [batchInstructorId, setBatchInstructorId] = useState('demo-instructor-1');

  // Audit filter
  const [auditFilter, setAuditFilter] = useState('');

  // Admin problem solutions guide & submission grading state
  const [answerTab, setAnswerTab] = useState<'cases_guide' | 'challenges_guide' | 'submissions'>(
    'cases_guide',
  );
  const [guideSearch, setGuideSearch] = useState('');
  const [guideDomain, setGuideDomain] = useState<
    'all' | 'wireshark_nmap' | 'nextgen' | 'network' | 'soc_dfir'
  >('all');
  const [copiedAnswerId, setCopiedAnswerId] = useState<string | null>(null);
  const [evalScores, setEvalScores] = useState<Record<string, number>>({});
  const [evalFeedback, setEvalFeedback] = useState<Record<string, string>>({});

  const isSuperAdmin = user?.role === 'super_admin';

  const loadWorkspace = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const res = await apiRequest<AdminWorkspacePayload>('/api/admin/workspace');
      setData(res);
    } catch (err) {
      if (!silent) {
        setError(err instanceof ApiError ? err.message : 'Unable to load admin console.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    return subscribe((event) => {
      if (
        event.type === 'submission:created' ||
        event.type === 'submission:graded' ||
        event.type === 'user:updated' ||
        event.type === 'lab:updated' ||
        event.type === 'curriculum:updated'
      ) {
        void loadWorkspace(true);
      }
    });
  }, [subscribe, loadWorkspace]);

  const handleCopyExpected = async (key: string, text: string) => {
    if (!navigator.clipboard || !text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAnswerId(key);
      window.setTimeout(() => setCopiedAnswerId(null), 1600);
    } catch {
      // Ignore clipboard denial
    }
  };

  const handleProvisionUser = async (e: React.FormEvent, forcedRole?: UserRole) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newUserName,
          phoneNumber: newUserPhone,
          role: forcedRole || newUserRole,
        }),
      });
      setNewUserName('');
      setNewUserPhone('');
      setNotice('User record provisioned.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'User provisioning failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateUser = async (
    targetId: string,
    payload: { status?: 'active' | 'suspended'; role?: UserRole },
  ) => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/users/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setNotice('User record updated.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update user.');
    }
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/admin/batches', {
        method: 'POST',
        body: JSON.stringify({
          name: batchName,
          cohortCode: batchCode,
          trackId: batchTrackId,
          instructorId: batchInstructorId,
        }),
      });
      setBatchName('');
      setBatchCode('');
      setNotice('Cohort batch created.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create batch.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCoursePublished = async (course: Course) => {
    setError(null);
    try {
      await apiRequest(`/api/admin/courses/${course.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ published: !course.published }),
      });
      setNotice(`Course "${course.title}" ${!course.published ? 'published' : 'unpublished'}.`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update course.');
    }
  };

  const handleToggleLabTemplate = async (tpl: LabTemplate) => {
    setError(null);
    try {
      await apiRequest(`/api/admin/lab-templates/${tpl.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !tpl.enabled }),
      });
      setNotice(`Lab template "${tpl.title}" ${!tpl.enabled ? 'enabled' : 'disabled'}.`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update lab template.');
    }
  };

  const handleToggleDailyLab = async (id: string, enabled: boolean) => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ dailyLab: DailyLabAssignment }>(`/api/admin/daily-labs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              dailyLabs: (prev.dailyLabs || []).map((d) => (d.id === id ? res.dailyLab : d)),
            }
          : prev,
      );
      setNotice(
        `Day ${res.dailyLab.dayNumber} ("${res.dailyLab.title}") access turned ${enabled ? 'ON' : 'OFF'}.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to toggle daily lab access.');
    }
  };

  const handleBulkDailyLabAccess = async (payload: {
    enabled: boolean;
    fromDay?: number;
    toDay?: number;
    phase?: string;
  }) => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ updatedCount: number; dailyLabs: DailyLabAssignment[] }>(
        '/api/admin/daily-labs/bulk-access',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      setData((prev) => (prev ? { ...prev, dailyLabs: res.dailyLabs } : prev));
      setNotice(
        `Updated ${res.updatedCount} daily lab assignments to Access ${payload.enabled ? 'ON' : 'OFF'}.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to bulk-update daily lab access.');
    }
  };

  const handleDeleteCase = async (caseId: string) => {
    setError(null);
    try {
      await apiRequest(`/api/admin/cases/${caseId}`, { method: 'DELETE' });
      setNotice('Case study removed.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete case.');
    }
  };

  const handleUpdateSettings = async (patch: Partial<PlatformSettings>) => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setNotice('Platform settings saved.');
      await refreshBootstrap();
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Settings update rejected.');
    }
  };

  const handleResetDemoSeed = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/admin/reset-demo', { method: 'POST' });
      setNotice('Demonstration seed records restored while preserving real accounts.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demo reset failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminEvaluateSubmission = async (sub: Submission) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const scoreAwarded = evalScores[sub.id] ?? Math.max(80, sub.scoreAwarded);
      const feedback =
        evalFeedback[sub.id] || 'Reviewed against official case investigation answer key.';
      await apiRequest(`/api/instructor/submissions/${sub.id}/evaluate`, {
        method: 'POST',
        body: JSON.stringify({ scoreAwarded, feedback, issueCertificate: scoreAwarded >= 75 }),
      });
      setNotice(`Evaluated submission for ${sub.userName} (${scoreAwarded}/${sub.maxScore} pts).`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save submission evaluation.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsvReport = () => {
    if (!data) return;
    const headers = ['Name', 'PhoneNumber', 'Role', 'Status', 'DemoRecord', 'TotalScore'];
    const rows = data.users.map((u) => [
      `"${u.name.replace(/"/g, '""')}"`,
      `"${(u.phoneNumber || 'Not provided').replace(/"/g, '""')}"`,
      u.role,
      u.status,
      String(u.isDemo),
      String(u.totalScore),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cyberlabs-cohort-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !data) return <LoadingBlock rows={5} />;
  if (!data) return null;

  const instructors = data.users.filter((u) => u.role === 'instructor');

  return (
    <div className="space-y-6">
      {error ? <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} /> : null}
      {notice ? <FeedbackBanner type="success" message={notice} onDismiss={() => setNotice(null)} /> : null}

      {/* ADMIN DASHBOARD */}
      {section === 'dashboard' ? (
        <div className="space-y-6">
          <SectionHeader
            title={isSuperAdmin ? 'Super Administrator Governance' : 'Administrator Operations'}
            subtitle="Monitor platform users, instructors, cohorts, lab templates, case studies, and server audit trails."
            action={
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('daily_labs')}
                  className="px-4 py-2 text-xs sm:text-sm font-medium rounded-md bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  100 Days Labs &amp; Keys ({(data.dailyLabs || []).length})
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('case_answers')}
                  className="px-4 py-2 text-xs sm:text-sm font-medium rounded-md bg-emerald-500 text-slate-950 hover:bg-emerald-400 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Solutions &amp; Problem Guide ({data.cases.length + data.challenges.length})
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('audit_logs')}
                  className="px-4 py-2 text-xs sm:text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Inspect Audit Logs
                </button>
              </div>
            }
          />

          <StatStrip
            stats={[
              { label: 'Total Accounts', value: data.reports.totalUsers, hint: `${data.reports.studentCount} students · ${data.reports.instructorCount} instructors`, tone: 'cyan' },
              { label: 'Active Batches', value: data.reports.activeBatches, hint: `${data.reports.publishedCourses} published courses`, tone: 'green' },
              { label: 'Assessments Graded', value: data.reports.gradedSubmissions, hint: `${data.reports.pendingSubmissions} pending review` },
              { label: 'Certificates Issued', value: data.reports.certificatesIssued, hint: 'Verified credentials' },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Panel className="lg:col-span-7 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-100">Recent Audit Activity</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('audit_logs')}
                  className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
                >
                  Full Log
                </button>
              </div>
              <div className="divide-y divide-slate-800/80">
                {data.auditLogs.slice(0, 5).map((log) => (
                  <div key={log.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <div className="font-mono text-cyan-300">{log.action}</div>
                      <div className="mt-0.5 text-slate-300">{log.detail}</div>
                    </div>
                    <div className="text-right text-slate-500 shrink-0 font-mono">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel className="lg:col-span-5 p-6 space-y-4">
              <h2 className="text-base font-semibold text-slate-100">Infrastructure &amp; Persistence Readiness</h2>
              <div className="space-y-3 text-xs">
                <div className="flex justify-between py-2 border-b border-slate-800/80">
                  <span className="text-slate-400">Active Repository Driver</span>
                  <span className="font-mono text-slate-200">{data.settings.databaseDriver}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-800/80">
                  <span className="text-slate-400">Supabase PostgreSQL Env</span>
                  <span className={data.settings.supabaseConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                    {data.settings.supabaseConfigured ? 'Configured' : 'Standby (Local Store Active)'}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-800/80">
                  <span className="text-slate-400">Lab Provisioning Mode</span>
                  <span className="font-mono text-cyan-300">{data.settings.labProviderMode}</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-400">Self-Registration</span>
                  <span className="text-slate-200">
                    {data.settings.allowSelfRegistration ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
              </div>
            </Panel>
          </div>

          {/* LIVE STUDENT ACTIVITY SNAPSHOT */}
          {(() => {
            const studentUsers = data.users.filter((u) => u.role === 'student');
            const activeSessions = data.activeLabSessions || [];
            const historicalFeed = buildStudentActivityFeed(
              data.users,
              data.submissions,
              data.auditLogs,
            );
            const feed = mergeLiveStudentEvents(
              historicalFeed,
              liveStudentActions,
              data.users,
            );
            const recentStudents = studentUsers
              .map((s) => {
                const subs = data.submissions.filter((sub) => sub.userId === s.id);
                const solved = subs.filter(
                  (sub) => sub.status === 'passed' || sub.status === 'graded',
                ).length;
                const labsDone = Array.isArray(s.completedLabKeys) ? s.completedLabKeys.length : 0;
                const activeLab = activeSessions.find((sess) => sess.userId === s.id) || null;
                const lastEvt = feed.find((e) => e.studentId === s.id) || null;
                return {
                  student: s,
                  solved,
                  totalSubs: subs.length,
                  labsDone,
                  activeLab,
                  lastEvt,
                  lastActiveAt: lastEvt?.timestamp || s.createdAt,
                };
              })
              .sort(
                (a, b) =>
                  new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime(),
              )
              .slice(0, 5);

            return (
              <Panel className="p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-800/80">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Activity className="w-4 h-4 text-cyan-400" />
                      <h2 className="text-base font-semibold text-slate-100">
                        Live Student Actions &amp; Lab Stream
                      </h2>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span
                        className={`text-xs font-mono ${
                          connected ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {connected ? 'LIVE' : 'RECONNECTING'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400 tabular-nums">
                      {byRole.student} students online · {activeSessions.length} active lab sessions ·{' '}
                      {liveStudentActions.length} live events streamed via RealtimeProvider
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('student_activity')}
                    className="px-4 py-2 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open Student Activity
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800/80 text-slate-400 bg-[#080E1A]">
                        <tr>
                          <th className="py-2.5 px-3 font-medium">Student</th>
                          <th className="py-2.5 px-3 font-medium">Phone</th>
                          <th className="py-2.5 px-3 font-medium text-right">Score</th>
                          <th className="py-2.5 px-3 font-medium text-right">Solved</th>
                          <th className="py-2.5 px-3 font-medium text-right">Labs</th>
                          <th className="py-2.5 px-3 font-medium text-right">Last Activity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {recentStudents.map((row) => (
                          <tr key={row.student.id} className="hover:bg-slate-900/40">
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-slate-100">{row.student.name}</div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                                {row.activeLab
                                  ? `Active Lab: ${row.activeLab.templateTitle}`
                                  : row.lastEvt
                                    ? row.lastEvt.label
                                    : 'Enrolled'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-300 tabular-nums whitespace-nowrap">
                              {row.student.phoneNumber || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-cyan-300 tabular-nums">
                              {row.student.totalScore}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-emerald-400 tabular-nums">
                              {row.solved}/{row.totalSubs}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-200 tabular-nums">
                              {row.labsDone}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-400 tabular-nums whitespace-nowrap">
                              {new Date(row.lastActiveAt).toLocaleTimeString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="lg:col-span-5 divide-y divide-slate-800/80 border-t lg:border-t-0 lg:border-l border-slate-800/80 lg:pl-6">
                    {feed.slice(0, 6).map((evt) => (
                      <div key={evt.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {evt.isLive ? (
                              <span className="font-mono text-[10px] font-semibold text-emerald-400">
                                LIVE
                              </span>
                            ) : null}
                            <span className="font-medium text-slate-100">{evt.studentName}</span>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-cyan-300 font-medium">{evt.label}</span>
                          </div>
                          <div className="mt-0.5 text-slate-400 truncate font-mono text-[11px]">
                            {evt.detail}
                          </div>
                        </div>
                        <div className="text-right text-[11px] font-mono text-slate-500 shrink-0 tabular-nums whitespace-nowrap">
                          {new Date(evt.timestamp).toLocaleTimeString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </Panel>
            );
          })()}
        </div>
      ) : null}

      {/* STUDENT ACTIVITY MONITOR */}
      {section === 'student_activity' ? (
        <StudentActivityView
          users={data.users}
          submissions={data.submissions}
          auditLogs={data.auditLogs}
          labTemplates={data.labTemplates}
          batches={data.batches}
          activeLabSessions={data.activeLabSessions || []}
          onUpdateUserStatus={async (id, status) => handleUpdateUser(id, { status })}
          onOpenSubmissions={() => {
            setAnswerTab('submissions');
            onNavigate('case_answers');
          }}
        />
      ) : null}

      {/* 100 DAYS LABS ANSWERS & DAY-BY-DAY ACCESS CONTROL */}
      {section === 'daily_labs' ? (
        <AdminDailyLabsView
          dailyLabs={data.dailyLabs || []}
          users={data.users}
          labTemplates={data.labTemplates}
          onToggleDay={handleToggleDailyLab}
          onBulkToggle={handleBulkDailyLabAccess}
        />
      ) : null}

      {/* SOLUTIONS & PROBLEM GUIDE + STUDENT SUBMISSIONS (ADMIN ONLY) */}
      {section === 'case_answers' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Admin Solutions &amp; Problem Guide"
            subtitle="Complete walkthrough guide, step-by-step solutions, expected flags, explanations, progressive hints, and live student submissions for every investigation case and practical challenge."
            action={
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-md bg-[#080E1A] border border-slate-800/80">
                <button
                  type="button"
                  onClick={() => setAnswerTab('cases_guide')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    answerTab === 'cases_guide'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:text-slate-100'
                  }`}
                >
                  Cases Guide ({data.cases.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAnswerTab('challenges_guide')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    answerTab === 'challenges_guide'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:text-slate-100'
                  }`}
                >
                  Challenges Guide ({data.challenges.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAnswerTab('submissions')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    answerTab === 'submissions'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-slate-100'
                  }`}
                >
                  Student Answers ({data.submissions.length})
                </button>
              </div>
            }
          />

          {answerTab !== 'submissions' ? (
            <Panel className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All Domains' },
                    { id: 'wireshark_nmap', label: 'Wireshark & Nmap' },
                    { id: 'nextgen', label: 'CrowdStrike, Sophos & Next-Gen' },
                    { id: 'network', label: 'Networking & Cisco' },
                    { id: 'soc_dfir', label: 'SOC, DFIR & Malware' },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setGuideDomain(d.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors cursor-pointer ${
                      guideDomain === d.id
                        ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200'
                        : 'bg-[#080E1A] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <div className="relative w-full lg:w-72 shrink-0">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Search problem guides and answers"
                  value={guideSearch}
                  onChange={(e) => setGuideSearch(e.target.value)}
                  placeholder="Search Wireshark, Nmap, case code..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </Panel>
          ) : null}

          {answerTab === 'cases_guide' ? (
            <div className="space-y-4">
              {(() => {
                const q = guideSearch.trim().toLowerCase();
                const filteredCases = data.cases.filter((c) => {
                  const matchesDomain =
                    guideDomain === 'all' ||
                    (guideDomain === 'wireshark_nmap' &&
                      (c.recommendedLab === 'wireshark_pcap' ||
                        c.recommendedLab === 'nmap_recon' ||
                        c.caseCode.includes('WSH') ||
                        c.caseCode.includes('NMP'))) ||
                    (guideDomain === 'nextgen' &&
                      (c.recommendedLab === 'crowdstrike_edr' ||
                        c.recommendedLab === 'sophos_xdr' ||
                        c.recommendedLab === 'nextgen_firewall' ||
                        c.caseCode.includes('EDR') ||
                        c.caseCode.includes('SPH') ||
                        c.caseCode.includes('NGFW') ||
                        c.caseCode.includes('XDR'))) ||
                    (guideDomain === 'network' &&
                      (c.recommendedLab === 'cisco_packet' ||
                        c.recommendedLab === 'networking_firewall' ||
                        c.recommendedLab === 'wireshark_pcap' ||
                        c.recommendedLab === 'nmap_recon' ||
                        c.caseCode.includes('NET') ||
                        c.caseCode.includes('PKT') ||
                        c.caseCode.includes('WSH') ||
                        c.caseCode.includes('NMP'))) ||
                    (guideDomain === 'soc_dfir' &&
                      (c.recommendedLab === 'soc' ||
                        c.recommendedLab === 'forensics' ||
                        c.recommendedLab === 'malware_analysis' ||
                        c.recommendedLab === 'ubuntu' ||
                        c.caseCode.includes('SOC') ||
                        c.caseCode.includes('DFIR') ||
                        c.caseCode.includes('MAL') ||
                        c.caseCode.includes('IR')));

                  if (!matchesDomain) return false;
                  if (!q) return true;
                  const hay = [
                    c.caseCode,
                    c.title,
                    c.background,
                    c.recommendedLab || '',
                    ...(c.solvingGuide || []),
                    ...c.questions.map((item) => item.prompt),
                    ...Object.values(c.questionAnswers || {}).flat(),
                  ]
                    .join(' ')
                    .toLowerCase();
                  return hay.includes(q);
                });

                if (filteredCases.length === 0) {
                  return (
                    <Panel className="p-8 text-center text-xs text-slate-400">
                      No case investigation guides match your filter. Clear search or switch domain tabs.
                    </Panel>
                  );
                }

                return filteredCases.map((c) => {
                  const track = data.tracks.find((t) => t.id === c.trackId);
                  return (
                    <Panel key={c.id} className="p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
                        <div>
                          <InlineMeta
                            items={[
                              c.caseCode,
                              track?.shortTitle || 'Investigation',
                              c.recommendedLab ? `Lab: ${c.recommendedLab}` : 'Log Analysis',
                              c.difficulty,
                              `${c.estimatedMinutes} min`,
                              `${c.maxScore} pts`,
                            ]}
                          />
                          <h3 className="mt-1 text-lg font-semibold text-slate-100">{c.title}</h3>
                          <p className="mt-1 text-xs text-slate-400 leading-relaxed">{c.background}</p>
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-400 shrink-0">
                          <BookOpenCheck className="w-4 h-4" />
                          Complete Solution Guide
                        </span>
                      </div>

                      {c.solvingGuide && c.solvingGuide.length > 0 ? (
                        <div className="p-4 rounded-lg bg-[#080E1A] border border-cyan-500/30 space-y-2">
                          <div className="text-xs font-semibold text-cyan-300">
                            Step-by-Step Admin Walkthrough &amp; Lab Commands
                          </div>
                          <ol className="space-y-1.5 text-xs text-slate-200 leading-relaxed">
                            {c.solvingGuide.map((step, i) => (
                              <li key={i}>{step}</li>
                            ))}
                          </ol>
                        </div>
                      ) : null}

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {c.questions.map((qItem, idx) => {
                          const accepted = c.questionAnswers?.[qItem.id] || [];
                          const primaryAnswer = accepted[0] || '';
                          const explanation = c.answerExplanations?.[qItem.id];
                          const copyKey = `${c.id}-${qItem.id}`;
                          return (
                            <div
                              key={qItem.id}
                              className="p-4 rounded-lg bg-[#080E1A] border border-slate-800/80 space-y-2.5 flex flex-col justify-between"
                            >
                              <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-mono text-cyan-400">
                                    Q{idx + 1} · {qItem.points} pts
                                  </span>
                                  {primaryAnswer ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleCopyExpected(copyKey, primaryAnswer)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded bg-slate-900 border border-slate-700 text-slate-300 hover:border-cyan-500/50 cursor-pointer"
                                    >
                                      {copiedAnswerId === copyKey ? (
                                        <Check className="w-3 h-3 text-emerald-400" />
                                      ) : (
                                        <ClipboardCopy className="w-3 h-3" />
                                      )}
                                      {copiedAnswerId === copyKey ? 'Copied' : 'Copy'}
                                    </button>
                                  ) : null}
                                </div>
                                <div className="text-xs text-slate-300 leading-relaxed">
                                  {qItem.prompt}
                                </div>
                                <div className="pt-2 border-t border-slate-800/70">
                                  <div className="text-[11px] text-slate-500">Accepted Answer(s)</div>
                                  <div className="mt-1 text-sm font-mono font-semibold text-emerald-400 break-all">
                                    {accepted.length > 0 ? accepted.join(' / ') : 'Not configured'}
                                  </div>
                                </div>
                              </div>
                              {explanation ? (
                                <div className="pt-2 border-t border-slate-800/60 text-[11px] text-slate-400 leading-relaxed">
                                  <span className="font-medium text-slate-300">Why: </span>
                                  {explanation}
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>

                      <div className="p-3.5 rounded-md bg-[#080E1A] border border-slate-800/80 text-xs text-slate-400 space-y-1">
                        <div className="font-medium text-slate-300">Progressive Hints (Tiers 1–3):</div>
                        {c.progressiveHints.map((h, i) => (
                          <div key={i}>
                            <span className="font-mono text-cyan-400">Tier {i + 1}:</span> {h}
                          </div>
                        ))}
                      </div>
                    </Panel>
                  );
                });
              })()}
            </div>
          ) : answerTab === 'challenges_guide' ? (
            <div className="space-y-4">
              {(() => {
                const q = guideSearch.trim().toLowerCase();
                const filteredChallenges = data.challenges.filter((ch) => {
                  const catLower = ch.category.toLowerCase();
                  const matchesDomain =
                    guideDomain === 'all' ||
                    (guideDomain === 'wireshark_nmap' &&
                      (catLower.includes('wireshark') || catLower.includes('nmap'))) ||
                    (guideDomain === 'nextgen' &&
                      (catLower.includes('crowdstrike') ||
                        catLower.includes('sophos') ||
                        catLower.includes('next-gen'))) ||
                    (guideDomain === 'network' &&
                      (ch.trackId === 'track-1' ||
                        catLower.includes('network') ||
                        catLower.includes('cisco') ||
                        catLower.includes('wireshark') ||
                        catLower.includes('nmap'))) ||
                    (guideDomain === 'soc_dfir' &&
                      (ch.trackId === 'track-4' ||
                        ch.trackId === 'track-5' ||
                        ch.trackId === 'track-6' ||
                        catLower.includes('malware') ||
                        catLower.includes('forensic') ||
                        catLower.includes('soc')));

                  if (!matchesDomain) return false;
                  if (!q) return true;
                  const hay = [
                    ch.title,
                    ch.category,
                    ch.prompt,
                    ch.expectedAnswer || '',
                    ch.solutionGuide || '',
                    ...ch.hints,
                  ]
                    .join(' ')
                    .toLowerCase();
                  return hay.includes(q);
                });

                if (filteredChallenges.length === 0) {
                  return (
                    <Panel className="p-8 text-center text-xs text-slate-400">
                      No practical challenge guides match your filter. Clear search or switch domain tabs.
                    </Panel>
                  );
                }

                return (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {filteredChallenges.map((ch) => {
                      const track = data.tracks.find((t) => t.id === ch.trackId);
                      const copyKey = `chal-${ch.id}`;
                      return (
                        <Panel key={ch.id} className="p-6 space-y-4 flex flex-col justify-between">
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800/80">
                              <div>
                                <InlineMeta
                                  items={[
                                    track?.shortTitle || ch.category,
                                    ch.category,
                                    ch.difficulty,
                                    `${ch.points} pts`,
                                  ]}
                                />
                                <h3 className="mt-1 text-base font-semibold text-slate-100">
                                  {ch.title}
                                </h3>
                              </div>
                            </div>

                            <div className="text-xs text-slate-300 leading-relaxed">{ch.prompt}</div>

                            <div className="p-3.5 rounded-lg bg-[#080E1A] border border-emerald-500/30 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="text-[11px] text-slate-400">
                                  Expected Answer / Flag ({ch.flagFormat})
                                </div>
                                <div className="mt-0.5 text-sm font-mono font-semibold text-emerald-400 break-all">
                                  {ch.expectedAnswer || '—'}
                                </div>
                              </div>
                              {ch.expectedAnswer ? (
                                <button
                                  type="button"
                                  onClick={() => void handleCopyExpected(copyKey, ch.expectedAnswer!)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded bg-slate-900 border border-slate-700 text-slate-300 hover:border-cyan-500/50 shrink-0 cursor-pointer"
                                >
                                  {copiedAnswerId === copyKey ? (
                                    <Check className="w-3 h-3 text-emerald-400" />
                                  ) : (
                                    <ClipboardCopy className="w-3 h-3" />
                                  )}
                                  {copiedAnswerId === copyKey ? 'Copied' : 'Copy'}
                                </button>
                              ) : null}
                            </div>

                            <div className="p-3.5 rounded-lg bg-[#080E1A] border border-cyan-500/25 space-y-1.5">
                              <div className="text-xs font-semibold text-cyan-300">
                                Solution Guide
                              </div>
                              <p className="text-xs text-slate-200 leading-relaxed">
                                {ch.solutionGuide ||
                                  'Inspect the challenge prompt artifacts and submit the exact expected token shown above.'}
                              </p>
                            </div>
                          </div>

                          {ch.hints.length > 0 ? (
                            <div className="pt-3 border-t border-slate-800/80 text-xs text-slate-400 space-y-1">
                              <div className="font-medium text-slate-300">Challenge Hints:</div>
                              {ch.hints.map((hint, idx) => (
                                <div key={idx}>
                                  <span className="font-mono text-cyan-400">Hint {idx + 1}:</span>{' '}
                                  {hint}
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </Panel>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="space-y-4">
              {data.submissions.map((sub) => {
                const studentUser = data.users.find((u) => u.id === sub.userId);
                const caseObj =
                  sub.targetType === 'case'
                    ? data.cases.find((c) => c.id === sub.targetId)
                    : undefined;
                const chalObj =
                  sub.targetType === 'challenge'
                    ? data.challenges.find((c) => c.id === sub.targetId)
                    : undefined;
                return (
                  <Panel key={sub.id} className="p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-slate-800/80">
                      <div>
                        <InlineMeta
                          items={[
                            sub.userName,
                            studentUser?.phoneNumber ? `Phone: ${studentUser.phoneNumber}` : 'No phone',
                            sub.targetType.toUpperCase(),
                            `Hints used: ${sub.hintsUsed}`,
                            sub.status.replace('_', ' '),
                          ]}
                        />
                        <h3 className="mt-1 text-base font-semibold text-slate-100">
                          {sub.targetTitle}
                        </h3>
                      </div>
                      <div className="text-sm font-mono font-semibold text-cyan-300 tabular-nums">
                        {sub.scoreAwarded}/{sub.maxScore} pts
                      </div>
                    </div>

                    {caseObj ? (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {caseObj.questions.map((q, idx) => {
                          const studentAns = sub.answerPayload[q.id] || '';
                          const accepted = caseObj.questionAnswers?.[q.id] || [];
                          const matched = accepted.some(
                            (a) => a.toLowerCase() === studentAns.trim().toLowerCase(),
                          );
                          return (
                            <div
                              key={q.id}
                              className="p-3 rounded-md bg-[#080E1A] border border-slate-800/80 text-xs space-y-1.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono text-cyan-400">Q{idx + 1}</span>
                                <span className={matched ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                                  {matched ? 'Matched Key' : 'Needs Review'}
                                </span>
                              </div>
                              <div className="text-slate-400">
                                Student: <span className="font-mono text-slate-100">{studentAns || '—'}</span>
                              </div>
                              <div className="text-slate-400">
                                Expected:{' '}
                                <span className="font-mono text-emerald-400">
                                  {accepted.join(' / ') || '—'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-3 rounded-md bg-[#080E1A] border border-slate-800/80 text-xs flex flex-wrap gap-6">
                        <div>
                          Student Answer:{' '}
                          <span className="font-mono text-slate-100">
                            {Object.values(sub.answerPayload).join(', ') || '—'}
                          </span>
                        </div>
                        {chalObj?.expectedAnswer ? (
                          <div>
                            Expected Answer:{' '}
                            <span className="font-mono text-emerald-400">
                              {chalObj.expectedAnswer}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    )}

                    {sub.reportText ? (
                      <div className="p-3.5 rounded-md bg-[#080E1A] border border-slate-800/80 text-xs text-slate-300 leading-relaxed">
                        <div className="text-[11px] font-medium text-slate-400 mb-1">
                          Student Investigation Report:
                        </div>
                        {sub.reportText}
                      </div>
                    ) : null}

                    {sub.targetType === 'case' ? (
                      <div className="pt-2 flex flex-wrap items-center gap-3">
                        <input
                          type="number"
                          min={0}
                          max={sub.maxScore}
                          aria-label={`Score for ${sub.userName}`}
                          value={evalScores[sub.id] ?? Math.max(80, sub.scoreAwarded)}
                          onChange={(e) =>
                            setEvalScores((prev) => ({
                              ...prev,
                              [sub.id]: Number(e.target.value),
                            }))
                          }
                          className="w-24 px-3 py-1.5 text-xs font-mono rounded bg-[#080E1A] border border-slate-700 text-slate-100"
                        />
                        <input
                          type="text"
                          aria-label={`Feedback for ${sub.userName}`}
                          value={evalFeedback[sub.id] ?? sub.feedback}
                          onChange={(e) =>
                            setEvalFeedback((prev) => ({
                              ...prev,
                              [sub.id]: e.target.value,
                            }))
                          }
                          placeholder="Enter admin evaluation feedback..."
                          className="flex-1 min-w-[200px] px-3 py-1.5 text-xs rounded bg-[#080E1A] border border-slate-700 text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAdminEvaluateSubmission(sub)}
                          className="px-3.5 py-1.5 text-xs font-medium rounded bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
                        >
                          Save Grade
                        </button>
                      </div>
                    ) : null}
                  </Panel>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* USER MANAGEMENT */}
      {section === 'users' ? (
        <div className="space-y-6">
          <SectionHeader
            title="User &amp; Check-In Directory (Admin Only)"
            subtitle="Only Administrators and Super Administrators can view submitted learner names and phone numbers."
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <Panel className="lg:col-span-4 p-5">
              <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-cyan-400" />
                Add User Record
              </h2>
              <form onSubmit={(e) => handleProvisionUser(e)} className="mt-4 space-y-3">
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
                <input
                  type="tel"
                  required
                  placeholder="Phone Number (e.g. +1 555 019 4820)"
                  value={newUserPhone}
                  onChange={(e) => setNewUserPhone(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
                <select
                  aria-label="Account role"
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                >
                  <option value="student">Student</option>
                  <option value="instructor">Instructor</option>
                  {isSuperAdmin ? <option value="admin">Administrator</option> : null}
                  {isSuperAdmin ? <option value="super_admin">Super Administrator</option> : null}
                </select>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full px-4 py-2 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
                >
                  Add User Record
                </button>
              </form>
            </Panel>

            <Panel className="lg:col-span-8 overflow-hidden">
              <div className="p-4 border-b border-slate-800/80 flex flex-wrap items-center gap-3">
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Filter by name or phone number..."
                  className="flex-1 min-w-[180px] px-3 py-1.5 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
                <select
                  aria-label="Filter role"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-200"
                >
                  <option value="all">All Roles</option>
                  <option value="student">Student</option>
                  <option value="instructor">Instructor</option>
                  <option value="admin">Administrator</option>
                  <option value="super_admin">Super Administrator</option>
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800/80 text-slate-400 bg-[#080E1A]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Name</th>
                      <th className="py-3 px-4 font-medium">Phone Number</th>
                      <th className="py-3 px-4 font-medium">Role</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.users
                      .filter((u) => {
                        const matchesRole = roleFilter === 'all' || u.role === roleFilter;
                        const q = userSearch.trim().toLowerCase();
                        const matchesQ =
                          !q ||
                          u.name.toLowerCase().includes(q) ||
                          (u.phoneNumber || '').toLowerCase().includes(q);
                        return matchesRole && matchesQ;
                      })
                      .map((u) => (
                        <tr key={u.id} className="hover:bg-slate-900/40">
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-100">{u.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {u.isDemo ? 'Demo seed' : 'Checked-in record'}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-cyan-300 tabular-nums">
                            {u.phoneNumber || '—'}
                          </td>
                          <td className="py-3 px-4 text-slate-300">{roleLabel(u.role)}</td>
                          <td className="py-3 px-4">
                            <span className={u.status === 'active' ? 'text-emerald-400' : 'text-red-400'}>
                              {u.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right space-x-2">
                            {isSuperAdmin && u.id !== user?.id ? (
                              <select
                                aria-label={`Change role for ${u.name}`}
                                value={u.role}
                                onChange={(e) =>
                                  handleUpdateUser(u.id, { role: e.target.value as UserRole })
                                }
                                className="px-2 py-1 text-[11px] rounded bg-[#080E1A] border border-slate-700 text-slate-200"
                              >
                                <option value="student">Student</option>
                                <option value="instructor">Instructor</option>
                                <option value="admin">Admin</option>
                                <option value="super_admin">Super Admin</option>
                              </select>
                            ) : null}
                            {u.id !== user?.id ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateUser(u.id, {
                                    status: u.status === 'active' ? 'suspended' : 'active',
                                  })
                                }
                                className="px-2.5 py-1 text-[11px] rounded bg-slate-800 border border-slate-700 text-slate-200 hover:border-cyan-500/50 cursor-pointer"
                              >
                                {u.status === 'active' ? 'Suspend' : 'Activate'}
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </div>
      ) : null}

      {/* INSTRUCTOR MANAGEMENT */}
      {section === 'instructors' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Instructor Management"
            subtitle="Review assigned faculty, phone contacts (Admin-only), and cohort allocations."
          />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <Panel className="lg:col-span-4 p-5">
              <h2 className="text-sm font-semibold text-slate-100">Add New Instructor</h2>
              <form onSubmit={(e) => handleProvisionUser(e, 'instructor')} className="mt-4 space-y-3">
                <input
                  type="text"
                  required
                  placeholder="Instructor Full Name"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
                <input
                  type="tel"
                  required
                  placeholder="Faculty Phone Number"
                  value={newUserPhone}
                  onChange={(e) => setNewUserPhone(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full px-4 py-2 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
                >
                  Provision Instructor
                </button>
              </form>
            </Panel>
            <div className="lg:col-span-8 space-y-4">
              {instructors.map((inst) => {
                const assignedBatches = data.batches.filter((b) => b.instructorId === inst.id);
                return (
                  <Panel key={inst.id} className="p-5 flex items-center justify-between gap-4">
                    <div>
                      <InlineMeta
                        items={[
                          inst.organization,
                          `${assignedBatches.length} cohorts`,
                          inst.isDemo ? 'Demo Faculty' : 'Provisioned Faculty',
                        ]}
                      />
                      <h3 className="mt-1 text-base font-semibold text-slate-100">{inst.name}</h3>
                      <div className="text-xs font-mono text-cyan-300">
                        {inst.phoneNumber || '—'}
                      </div>
                    </div>
                    <span className={inst.status === 'active' ? 'text-xs text-emerald-400' : 'text-xs text-red-400'}>
                      {inst.status}
                    </span>
                  </Panel>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* BATCH MANAGEMENT */}
      {section === 'batches' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Panel className="lg:col-span-4 p-5">
            <h2 className="text-base font-semibold text-slate-100">Create Training Batch</h2>
            <form onSubmit={handleCreateBatch} className="mt-4 space-y-3">
              <input
                type="text"
                required
                placeholder="Batch Name"
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
              />
              <input
                type="text"
                required
                placeholder="Cohort Code (e.g. COHORT-2027-IR)"
                value={batchCode}
                onChange={(e) => setBatchCode(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
              />
              <select
                aria-label="Primary track"
                value={batchTrackId}
                onChange={(e) => setBatchTrackId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
              >
                {data.tracks.map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
              <select
                aria-label="Lead instructor"
                value={batchInstructorId}
                onChange={(e) => setBatchInstructorId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
              >
                {instructors.map((i) => (
                  <option key={i.id} value={i.id}>{i.name}</option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy}
                className="w-full px-4 py-2 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
              >
                Create Cohort Batch
              </button>
            </form>
          </Panel>
          <Panel className="lg:col-span-8 p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-100">Active Cohorts ({data.batches.length})</h2>
            <div className="divide-y divide-slate-800/80">
              {data.batches.map((b) => {
                const track = data.tracks.find((t) => t.id === b.trackId);
                const inst = data.users.find((u) => u.id === b.instructorId);
                return (
                  <div key={b.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <InlineMeta items={[b.cohortCode, track?.shortTitle || 'General', `${b.startDate} to ${b.endDate}`]} />
                      <div className="mt-1 text-sm font-medium text-slate-100">{b.name}</div>
                      <div className="text-xs text-slate-400">Instructor: {inst?.name || 'Unassigned'}</div>
                    </div>
                    <span className="text-xs font-medium text-emerald-400">{b.status}</span>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      ) : null}

      {/* COURSE MANAGEMENT */}
      {section === 'courses' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Course Governance"
            subtitle="Approve, publish, or unpublish courses across the six learning tracks."
          />
          <Panel className="divide-y divide-slate-800/80">
            {data.courses.map((c) => {
              const track = data.tracks.find((t) => t.id === c.trackId);
              return (
                <div key={c.id} className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <InlineMeta items={[track?.title || 'Track', c.difficulty, `${c.estimatedHours} hrs`]} />
                    <h3 className="mt-1 text-base font-semibold text-slate-100">{c.title}</h3>
                    <p className="mt-1 text-xs text-slate-400">{c.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleCoursePublished(c)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 cursor-pointer ${
                      c.published
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-slate-800 hover:text-slate-200'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-cyan-500/50'
                    }`}
                  >
                    {c.published ? 'Published (Unpublish)' : 'Draft (Publish)'}
                  </button>
                </div>
              );
            })}
          </Panel>
        </div>
      ) : null}

      {/* LAB-TEMPLATE MANAGEMENT */}
      {section === 'lab_templates' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Lab-Template Management"
            subtitle="Configure availability for Phase 1 simulated lab environments (Browser Terminal, Kali, Ubuntu, Windows, SOC, Forensics)."
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {data.labTemplates.map((tpl) => (
              <Panel key={tpl.id} className="p-5 flex flex-col justify-between space-y-4">
                <div>
                  <InlineMeta items={[tpl.osFamily, `${tpl.defaultDurationMinutes} min session`, 'Simulated']} />
                  <h3 className="mt-1.5 text-base font-semibold text-slate-100">{tpl.title}</h3>
                  <p className="mt-1 text-xs text-slate-400">{tpl.description}</p>
                  <div className="mt-3 text-xs font-mono text-slate-500">
                    Tools: {tpl.preinstalledTools.join(', ')}
                  </div>
                </div>
                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between">
                  <span className={tpl.enabled ? 'text-xs text-emerald-400 font-medium' : 'text-xs text-slate-500'}>
                    {tpl.enabled ? 'Enabled for Learners' : 'Disabled'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleLabTemplate(tpl)}
                    className="px-3 py-1.5 text-xs font-medium rounded bg-slate-800 border border-slate-700 text-slate-200 hover:border-cyan-500/50 cursor-pointer"
                  >
                    {tpl.enabled ? 'Disable Template' : 'Enable Template'}
                  </button>
                </div>
              </Panel>
            ))}
          </div>
        </div>
      ) : null}

      {/* CASE-STUDY MANAGEMENT */}
      {section === 'cases' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Case-Study Management &amp; Answer Keys"
            subtitle="Audit synthetic SOC, Networking, Cisco, and DFIR case studies along with their official expected answers."
            action={
              <button
                type="button"
                onClick={() => onNavigate('case_answers')}
                className="px-4 py-2 text-xs font-medium rounded-md bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                Inspect All Answers &amp; Submissions
              </button>
            }
          />
          <Panel className="divide-y divide-slate-800/80">
            {data.cases.map((c) => (
              <div key={c.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <InlineMeta items={[c.caseCode, c.difficulty, `${c.evidence.length} artifacts`, `${c.maxScore} pts`]} />
                    <h3 className="mt-1 text-base font-semibold text-slate-100">{c.title}</h3>
                    <p className="mt-1 text-xs text-slate-400 line-clamp-2">{c.background}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCase(c.id)}
                    className="px-3 py-1.5 text-xs font-medium rounded bg-slate-800 border border-slate-700 text-red-300 hover:border-red-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Remove Case
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                  {c.questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="px-3 py-2 rounded bg-[#080E1A] border border-slate-800/80 text-xs"
                    >
                      <span className="text-slate-400">Q{idx + 1} Answer: </span>
                      <span className="font-mono text-emerald-400">
                        {(c.questionAnswers?.[q.id] || []).join(' / ') || '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </Panel>
        </div>
      ) : null}

      {/* REPORTS */}
      {section === 'reports' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Platform Reports & Exports"
            subtitle="Institutional summary metrics and CSV export for cohort tracking."
            action={
              <button
                type="button"
                onClick={handleExportCsvReport}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Export User CSV
              </button>
            }
          />
          <StatStrip
            stats={[
              { label: 'Students', value: data.reports.studentCount, tone: 'cyan' },
              { label: 'Instructors', value: data.reports.instructorCount },
              { label: 'Graded Submissions', value: data.reports.gradedSubmissions, tone: 'green' },
              { label: 'Certificates Issued', value: data.reports.certificatesIssued },
            ]}
          />
        </div>
      ) : null}

      {/* AUDIT-LOG VIEWER */}
      {section === 'audit_logs' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Security & Administrative Audit Logs"
            subtitle="Chronological server-recorded log of authentications, role mutations, content updates, and evaluations."
            action={
              <input
                type="search"
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                placeholder="Filter action or actor..."
                className="px-3 py-2 text-xs rounded-md bg-[#0F172A] border border-slate-700 text-slate-100"
              />
            }
          />
          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800/80 text-slate-400 bg-[#080E1A]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Timestamp</th>
                    <th className="py-3 px-4 font-medium">Actor</th>
                    <th className="py-3 px-4 font-medium">Action</th>
                    <th className="py-3 px-4 font-medium">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.auditLogs
                    .filter((log) => {
                      const q = auditFilter.trim().toLowerCase();
                      return (
                        !q ||
                        log.action.toLowerCase().includes(q) ||
                        log.actorName.toLowerCase().includes(q) ||
                        log.detail.toLowerCase().includes(q)
                      );
                    })
                    .map((log) => (
                      <tr key={log.id} className="hover:bg-slate-900/40">
                        <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap tabular-nums">
                          {new Date(log.timestamp).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-slate-200">
                          {log.actorName} ({log.actorRole})
                        </td>
                        <td className="py-3 px-4 font-mono text-cyan-300">{log.action}</td>
                        <td className="py-3 px-4 text-slate-300">{log.detail}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      ) : null}

      {/* PLATFORM SETTINGS */}
      {section === 'settings' ? (
        <div className="max-w-3xl space-y-6">
          <SectionHeader
            title="Platform Settings & Security Governance"
            subtitle="Configure registration policy, password standards, demonstration preview access, and database status."
          />

          {!isSuperAdmin ? (
            <FeedbackBanner
              type="info"
              message="Only a Super Administrator may modify global security and platform settings. You are viewing read-only settings."
            />
          ) : null}

          <Panel className="p-6 space-y-5">
            {[
              {
                key: 'allowSelfRegistration' as const,
                label: 'Allow Student Self-Registration',
                desc: 'Permit new learners to register Student accounts from the public sign-in portal.',
                value: data.settings.allowSelfRegistration,
              },
              {
                key: 'demoPreviewEnabled' as const,
                label: 'Enable Demonstration Role Preview',
                desc: 'Allow visitors to launch synthetic preview sessions for Student, Instructor, and Admin portals.',
                value: data.settings.demoPreviewEnabled,
              },
              {
                key: 'requireStrongPasswords' as const,
                label: 'Enforce Strong Password Policy',
                desc: 'Require uppercase, lowercase, and numeric characters on all registered passwords.',
                value: data.settings.requireStrongPasswords,
              },
            ].map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800/80 last:border-b-0 last:pb-0"
              >
                <div>
                  <div className="text-sm font-medium text-slate-100">{item.label}</div>
                  <div className="text-xs text-slate-400">{item.desc}</div>
                </div>
                <button
                  type="button"
                  disabled={!isSuperAdmin}
                  onClick={() => handleUpdateSettings({ [item.key]: !item.value })}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                    item.value
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                >
                  {item.value ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            ))}

            {isSuperAdmin ? (
              <div className="pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-100 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-400" />
                    Reset Demonstration Seed Data
                  </div>
                  <div className="text-xs text-slate-400">
                    Restores fictional demo students, courses, and cases while keeping real accounts intact.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleResetDemoSeed}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-slate-200 hover:border-amber-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restore Demo Seed
                </button>
              </div>
            ) : null}
          </Panel>
        </div>
      ) : null}
    </div>
  );
}
