import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, FolderPlus, HelpCircle, Layers, Plus, Users } from 'lucide-react';
import type {
  Batch,
  Challenge,
  Course,
  CourseModule,
  DifficultyLevel,
  InvestigationCase,
  LearningTrack,
  Lesson,
  PublicUser,
  Submission,
} from '../../types/domain';
import { ApiError, apiRequest } from '../../lib/api';
import { useRealtime } from '../../context/RealtimeContext';
import {
  EmptyState,
  FeedbackBanner,
  InlineMeta,
  LoadingBlock,
  Panel,
  SectionHeader,
  StatStrip,
} from '../ui/Primitives';

export type InstructorSection =
  | 'dashboard'
  | 'batches'
  | 'course_builder'
  | 'lesson_builder'
  | 'challenge_builder'
  | 'case_builder'
  | 'hints'
  | 'evaluations'
  | 'reports';

interface InstructorWorkspacePayload {
  tracks: LearningTrack[];
  batches: Batch[];
  students: PublicUser[];
  courses: Course[];
  modules: CourseModule[];
  lessons: Lesson[];
  challenges: Challenge[];
  cases: InvestigationCase[];
  submissions: Submission[];
}

export function InstructorPortal({
  section,
  onNavigate,
}: {
  section: InstructorSection;
  onNavigate: (s: InstructorSection) => void;
}) {
  const { subscribe } = useRealtime();
  const [data, setData] = useState<InstructorWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Course Builder form
  const [courseTrackId, setCourseTrackId] = useState('track-1');
  const [courseTitle, setCourseTitle] = useState('');
  const [courseDesc, setCourseDesc] = useState('');
  const [courseDifficulty, setCourseDifficulty] = useState<DifficultyLevel>('Beginner');
  const [courseHours, setCourseHours] = useState(6);

  // Lesson Builder form
  const [lessonCourseId, setLessonCourseId] = useState('course-1');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonDuration, setLessonDuration] = useState(20);
  const [lessonContent, setLessonContent] = useState('');
  const [lessonTakeaways, setLessonTakeaways] = useState('');

  // Challenge Builder form
  const [chalTrackId, setChalTrackId] = useState('track-1');
  const [chalTitle, setChalTitle] = useState('');
  const [chalCategory, setChalCategory] = useState('SOC Triage');
  const [chalDifficulty, setChalDifficulty] = useState<DifficultyLevel>('Intermediate');
  const [chalPoints, setChalPoints] = useState(120);
  const [chalPrompt, setChalPrompt] = useState('');
  const [chalFormat, setChalFormat] = useState('cyber-xxx');
  const [chalAnswer, setChalAnswer] = useState('');
  const [chalHint1, setChalHint1] = useState('');
  const [chalHint2, setChalHint2] = useState('');
  const [chalHint3, setChalHint3] = useState('');

  // Case-Study Builder form
  const [caseTrackId, setCaseTrackId] = useState('track-4');
  const [caseCode, setCaseCode] = useState('CASE-SOC-410');
  const [caseTitle, setCaseTitle] = useState('');
  const [caseDifficulty, setCaseDifficulty] = useState<DifficultyLevel>('Intermediate');
  const [caseBg, setCaseBg] = useState('');
  const [caseObj, setCaseObj] = useState('');
  const [caseEvLabel, setCaseEvLabel] = useState('Synthetic Proxy Log');
  const [caseEvContent, setCaseEvContent] = useState('');
  const [caseQPrompt, setCaseQPrompt] = useState('');
  const [caseQAnswer, setCaseQAnswer] = useState('');
  const [caseHint1, setCaseHint1] = useState('');
  const [caseHint2, setCaseHint2] = useState('');
  const [caseHint3, setCaseHint3] = useState('');

  // Hint Management
  const [hintTargetType, setHintTargetType] = useState<'case' | 'challenge'>('case');
  const [hintTargetId, setHintTargetId] = useState('');
  const [hintEdits, setHintEdits] = useState<[string, string, string]>(['', '', '']);

  // Evaluation state
  const [evalScores, setEvalScores] = useState<Record<string, number>>({});
  const [evalFeedback, setEvalFeedback] = useState<Record<string, string>>({});
  const [evalCert, setEvalCert] = useState<Record<string, boolean>>({});

  // Batch enrollment selection
  const [selectedBatchId, setSelectedBatchId] = useState('batch-alpha');

  const loadWorkspace = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await apiRequest<InstructorWorkspacePayload>('/api/instructor/workspace');
        setData(res);
        if (res.cases[0] && !hintTargetId) {
          setHintTargetId(res.cases[0].id);
          setHintEdits([...res.cases[0].progressiveHints]);
        }
      } catch (err) {
        if (!silent) {
          setError(err instanceof ApiError ? err.message : 'Unable to load instructor workspace.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [hintTargetId],
  );

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    return subscribe((event) => {
      if (
        event.type === 'submission:created' ||
        event.type === 'submission:graded' ||
        event.type === 'curriculum:updated' ||
        event.type === 'user:updated' ||
        event.type === 'lab:updated'
      ) {
        void loadWorkspace(true);
      }
    });
  }, [subscribe, loadWorkspace]);

  const handleSelectHintTarget = (type: 'case' | 'challenge', id: string) => {
    setHintTargetType(type);
    setHintTargetId(id);
    if (!data) return;
    if (type === 'case') {
      const c = data.cases.find((item) => item.id === id);
      if (c) setHintEdits([...c.progressiveHints]);
    } else {
      const ch = data.challenges.find((item) => item.id === id);
      if (ch) setHintEdits([ch.hints[0] || '', ch.hints[1] || '', ch.hints[2] || '']);
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/instructor/courses', {
        method: 'POST',
        body: JSON.stringify({
          trackId: courseTrackId,
          title: courseTitle,
          description: courseDesc,
          difficulty: courseDifficulty,
          estimatedHours: courseHours,
        }),
      });
      setCourseTitle('');
      setCourseDesc('');
      setNotice('Course published to curriculum.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create course.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/instructor/lessons', {
        method: 'POST',
        body: JSON.stringify({
          courseId: lessonCourseId,
          title: lessonTitle,
          durationMinutes: lessonDuration,
          content: lessonContent,
          takeaways: lessonTakeaways,
        }),
      });
      setLessonTitle('');
      setLessonContent('');
      setLessonTakeaways('');
      setNotice('Lesson added to course.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create lesson.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/instructor/challenges', {
        method: 'POST',
        body: JSON.stringify({
          trackId: chalTrackId,
          title: chalTitle,
          category: chalCategory,
          difficulty: chalDifficulty,
          points: chalPoints,
          prompt: chalPrompt,
          flagFormat: chalFormat,
          expectedAnswer: chalAnswer,
          hint1: chalHint1,
          hint2: chalHint2,
          hint3: chalHint3,
        }),
      });
      setChalTitle('');
      setChalPrompt('');
      setChalAnswer('');
      setChalHint1('');
      setChalHint2('');
      setChalHint3('');
      setNotice('Practical challenge published.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create challenge.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/instructor/cases', {
        method: 'POST',
        body: JSON.stringify({
          trackId: caseTrackId,
          caseCode,
          title: caseTitle,
          difficulty: caseDifficulty,
          background: caseBg,
          objective: caseObj,
          evidenceLabel: caseEvLabel,
          evidenceContent: caseEvContent,
          questionPrompt: caseQPrompt,
          questionAnswer: caseQAnswer,
          hint1: caseHint1,
          hint2: caseHint2,
          hint3: caseHint3,
        }),
      });
      setCaseTitle('');
      setCaseBg('');
      setCaseEvContent('');
      setCaseQPrompt('');
      setCaseQAnswer('');
      setNotice('Synthetic investigation case published to Case Investigation Centre.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create case study.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveHints = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/instructor/hints', {
        method: 'PATCH',
        body: JSON.stringify({
          targetType: hintTargetType,
          targetId: hintTargetId,
          hints: hintEdits,
        }),
      });
      setNotice('Progressive hints updated.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save hints.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBatchEnrollment = async (studentId: string) => {
    setError(null);
    try {
      const res = await apiRequest<{ student: PublicUser; enrolled: boolean }>(
        `/api/instructor/batches/${selectedBatchId}/enroll`,
        {
          method: 'POST',
          body: JSON.stringify({ studentId }),
        },
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              students: prev.students.map((s) => (s.id === studentId ? res.student : s)),
            }
          : prev,
      );
      setNotice(
        `${res.student.name} ${res.enrolled ? 'enrolled in' : 'removed from'} selected batch.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update batch enrollment.');
    }
  };

  const handleEvaluateSubmission = async (sub: Submission) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const scoreAwarded = evalScores[sub.id] ?? Math.max(80, sub.scoreAwarded);
      const feedback = evalFeedback[sub.id] || 'Solid forensic methodology and containment plan.';
      const issueCertificate = Boolean(evalCert[sub.id]);
      const res = await apiRequest<{ submission: Submission }>(
        `/api/instructor/submissions/${sub.id}/evaluate`,
        {
          method: 'POST',
          body: JSON.stringify({ scoreAwarded, feedback, issueCertificate }),
        },
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              submissions: prev.submissions.map((s) => (s.id === sub.id ? res.submission : s)),
            }
          : prev,
      );
      setNotice(`Evaluated ${sub.userName}'s submission (${scoreAwarded}/${sub.maxScore}).`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Evaluation failed.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <LoadingBlock rows={5} />;
  if (!data) return null;

  const pendingSubmissions = data.submissions.filter((s) => s.status === 'pending_review');

  return (
    <div className="space-y-6">
      {error ? <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} /> : null}
      {notice ? <FeedbackBanner type="success" message={notice} onDismiss={() => setNotice(null)} /> : null}

      {/* INSTRUCTOR DASHBOARD */}
      {section === 'dashboard' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Instructor Operations Dashboard"
            subtitle="Manage student cohorts, author curriculum and synthetic cases, and evaluate investigation submissions."
            action={
              <button
                type="button"
                onClick={() => onNavigate('evaluations')}
                className="px-4 py-2 text-xs sm:text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Evaluation Queue ({pendingSubmissions.length})
              </button>
            }
          />

          <StatStrip
            stats={[
              { label: 'Enrolled Students', value: data.students.length, hint: `${data.batches.length} active cohorts`, tone: 'cyan' },
              { label: 'Pending Evaluations', value: pendingSubmissions.length, hint: 'Case reports awaiting grading', tone: 'green' },
              { label: 'Published Courses', value: data.courses.length, hint: `${data.lessons.length} total lessons` },
              { label: 'Challenges & Cases', value: data.challenges.length + data.cases.length, hint: `${data.cases.length} investigation cases` },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-100">Pending Case Evaluations</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('evaluations')}
                  className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
                >
                  Open Queue
                </button>
              </div>
              {pendingSubmissions.length === 0 ? (
                <p className="text-xs text-slate-400">All student submissions have been evaluated.</p>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {pendingSubmissions.map((sub) => (
                    <div key={sub.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">{sub.targetTitle}</div>
                        <div className="text-xs text-slate-400">
                          {sub.userName} · Preliminary {sub.scoreAwarded}/{sub.maxScore}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('evaluations')}
                        className="px-3 py-1.5 text-xs font-medium rounded bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Grade
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel className="p-6 space-y-4">
              <h2 className="text-base font-semibold text-slate-100">Authoring &amp; Cohort Shortcuts</h2>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Course Builder', target: 'course_builder' as const, icon: Layers },
                  { label: 'Lesson Builder', target: 'lesson_builder' as const, icon: Plus },
                  { label: 'Challenge Builder', target: 'challenge_builder' as const, icon: FolderPlus },
                  { label: 'Case-Study Builder', target: 'case_builder' as const, icon: ClipboardCheck },
                  { label: 'Student & Batch Roster', target: 'batches' as const, icon: Users },
                  { label: 'Hint Management', target: 'hints' as const, icon: HelpCircle },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.target}
                      type="button"
                      onClick={() => onNavigate(item.target)}
                      className="p-3.5 rounded-lg bg-[#080E1A] border border-slate-800 hover:border-cyan-500/50 text-left transition-colors cursor-pointer"
                    >
                      <Icon className="w-4 h-4 text-cyan-400" />
                      <div className="mt-2 text-xs font-medium text-slate-200">{item.label}</div>
                    </button>
                  );
                })}
              </div>
            </Panel>
          </div>
        </div>
      ) : null}

      {/* STUDENT & BATCH MANAGEMENT */}
      {section === 'batches' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Student & Batch Management"
            subtitle="Manage cohort enrollments and track learner assignment across active training batches."
            action={
              <select
                aria-label="Select batch"
                value={selectedBatchId}
                onChange={(e) => setSelectedBatchId(e.target.value)}
                className="px-3 py-2 text-xs rounded-md bg-[#0F172A] border border-slate-700 text-slate-200 focus:outline-none focus:border-cyan-400"
              >
                {data.batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.cohortCode} — {b.name}
                  </option>
                ))}
              </select>
            }
          />
          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800/80 text-slate-400 bg-[#080E1A]">
                  <tr>
                    <th className="py-3 px-6 font-medium">Student</th>
                    <th className="py-3 px-4 font-medium">Cohort / Org</th>
                    <th className="py-3 px-4 font-medium">Type</th>
                    <th className="py-3 px-4 font-medium text-right">Score</th>
                    <th className="py-3 px-6 font-medium text-right">Batch Enrollment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.students.map((st) => {
                    const inBatch = st.batchIds.includes(selectedBatchId);
                    return (
                      <tr key={st.id} className="hover:bg-slate-900/40">
                        <td className="py-3 px-6 font-medium text-slate-100">{st.name}</td>
                        <td className="py-3 px-4 text-slate-400">{st.organization}</td>
                        <td className="py-3 px-4 text-slate-400">
                          {st.isDemo ? 'Demo profile' : 'Checked-in learner'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-cyan-400">
                          {st.totalScore}
                        </td>
                        <td className="py-3 px-6 text-right">
                          <button
                            type="button"
                            onClick={() => handleToggleBatchEnrollment(st.id)}
                            className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                              inBatch
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-red-500/15 hover:border-red-500/40 hover:text-red-300'
                                : 'bg-slate-800 border-slate-700 text-slate-200 hover:border-cyan-500/50'
                            }`}
                          >
                            {inBatch ? 'Enrolled (Remove)' : 'Enroll in Batch'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      ) : null}

      {/* COURSE BUILDER */}
      {section === 'course_builder' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Panel className="lg:col-span-5 p-6">
            <h2 className="text-lg font-semibold text-slate-100">Course Builder</h2>
            <p className="mt-1 text-xs text-slate-400">Publish a new structured course into any of the six learning tracks.</p>
            <form onSubmit={handleCreateCourse} className="mt-4 space-y-4">
              <div>
                <label htmlFor="cb-track" className="block text-xs font-medium text-slate-300 mb-1.5">Learning Track</label>
                <select
                  id="cb-track"
                  value={courseTrackId}
                  onChange={(e) => setCourseTrackId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                >
                  {data.tracks.map((t) => (
                    <option key={t.id} value={t.id}>0{t.order}. {t.title}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cb-title" className="block text-xs font-medium text-slate-300 mb-1.5">Course Title</label>
                <input
                  id="cb-title"
                  type="text"
                  required
                  value={courseTitle}
                  onChange={(e) => setCourseTitle(e.target.value)}
                  placeholder="e.g. Threat Hunting with Sysmon"
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cb-diff" className="block text-xs font-medium text-slate-300 mb-1.5">Difficulty</label>
                  <select
                    id="cb-diff"
                    value={courseDifficulty}
                    onChange={(e) => setCourseDifficulty(e.target.value as DifficultyLevel)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cb-hrs" className="block text-xs font-medium text-slate-300 mb-1.5">Estimated Hours</label>
                  <input
                    id="cb-hrs"
                    type="number"
                    min={1}
                    max={80}
                    value={courseHours}
                    onChange={(e) => setCourseHours(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="cb-desc" className="block text-xs font-medium text-slate-300 mb-1.5">Course Description</label>
                <textarea
                  id="cb-desc"
                  required
                  rows={3}
                  value={courseDesc}
                  onChange={(e) => setCourseDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
              >
                {busy ? 'Publishing...' : 'Publish Course'}
              </button>
            </form>
          </Panel>

          <Panel className="lg:col-span-7 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-100">Existing Catalog ({data.courses.length})</h2>
            <div className="divide-y divide-slate-800/80">
              {data.courses.map((c) => {
                const track = data.tracks.find((t) => t.id === c.trackId);
                return (
                  <div key={c.id} className="py-3.5">
                    <InlineMeta items={[track?.shortTitle || 'Track', c.difficulty, `${c.estimatedHours} hrs`, c.isDemo ? 'Demo seed' : 'Instructor created']} />
                    <div className="mt-1 text-sm font-medium text-slate-100">{c.title}</div>
                    <div className="mt-1 text-xs text-slate-400">{c.description}</div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      ) : null}

      {/* LESSON BUILDER */}
      {section === 'lesson_builder' ? (
        <div className="max-w-3xl space-y-6">
          <SectionHeader
            title="Lesson Builder"
            subtitle="Author structured modules and reading units with actionable security takeaways."
          />
          <Panel className="p-6">
            <form onSubmit={handleCreateLesson} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="lb-course" className="block text-xs font-medium text-slate-300 mb-1.5">Target Course</label>
                  <select
                    id="lb-course"
                    value={lessonCourseId}
                    onChange={(e) => setLessonCourseId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  >
                    {data.courses.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="lb-dur" className="block text-xs font-medium text-slate-300 mb-1.5">Duration (Minutes)</label>
                  <input
                    id="lb-dur"
                    type="number"
                    min={5}
                    max={180}
                    value={lessonDuration}
                    onChange={(e) => setLessonDuration(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="lb-title" className="block text-xs font-medium text-slate-300 mb-1.5">Lesson Title</label>
                <input
                  id="lb-title"
                  type="text"
                  required
                  value={lessonTitle}
                  onChange={(e) => setLessonTitle(e.target.value)}
                  placeholder="e.g. Inspecting Sysmon Event ID 1 Process Creation"
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="lb-content" className="block text-xs font-medium text-slate-300 mb-1.5">Lesson Body</label>
                <textarea
                  id="lb-content"
                  required
                  rows={5}
                  value={lessonContent}
                  onChange={(e) => setLessonContent(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="lb-takeaways" className="block text-xs font-medium text-slate-300 mb-1.5">Key Takeaways (one per line)</label>
                <textarea
                  id="lb-takeaways"
                  rows={3}
                  value={lessonTakeaways}
                  onChange={(e) => setLessonTakeaways(e.target.value)}
                  placeholder="Verify parent process image paths&#10;Flag encoded PowerShell parameters"
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
              >
                {busy ? 'Saving...' : 'Add Lesson to Course'}
              </button>
            </form>
          </Panel>
        </div>
      ) : null}

      {/* CHALLENGE BUILDER */}
      {section === 'challenge_builder' ? (
        <div className="max-w-3xl space-y-6">
          <SectionHeader
            title="Practical Challenge Builder"
            subtitle="Create verifiable cybersecurity challenges with automated backend answer checking."
          />
          <Panel className="p-6">
            <form onSubmit={handleCreateChallenge} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="ch-track" className="block text-xs font-medium text-slate-300 mb-1.5">Track</label>
                  <select
                    id="ch-track"
                    value={chalTrackId}
                    onChange={(e) => setChalTrackId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  >
                    {data.tracks.map((t) => (
                      <option key={t.id} value={t.id}>{t.shortTitle}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ch-diff" className="block text-xs font-medium text-slate-300 mb-1.5">Difficulty</label>
                  <select
                    id="ch-diff"
                    value={chalDifficulty}
                    onChange={(e) => setChalDifficulty(e.target.value as DifficultyLevel)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ch-pts" className="block text-xs font-medium text-slate-300 mb-1.5">Points</label>
                  <input
                    id="ch-pts"
                    type="number"
                    min={25}
                    max={500}
                    value={chalPoints}
                    onChange={(e) => setChalPoints(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ch-title" className="block text-xs font-medium text-slate-300 mb-1.5">Challenge Title</label>
                  <input
                    id="ch-title"
                    type="text"
                    required
                    value={chalTitle}
                    onChange={(e) => setChalTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="ch-cat" className="block text-xs font-medium text-slate-300 mb-1.5">Category</label>
                  <input
                    id="ch-cat"
                    type="text"
                    required
                    value={chalCategory}
                    onChange={(e) => setChalCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="ch-prompt" className="block text-xs font-medium text-slate-300 mb-1.5">Scenario &amp; Prompt</label>
                <textarea
                  id="ch-prompt"
                  required
                  rows={3}
                  value={chalPrompt}
                  onChange={(e) => setChalPrompt(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ch-fmt" className="block text-xs font-medium text-slate-300 mb-1.5">Flag Format Hint</label>
                  <input
                    id="ch-fmt"
                    type="text"
                    value={chalFormat}
                    onChange={(e) => setChalFormat(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="ch-ans" className="block text-xs font-medium text-slate-300 mb-1.5">Expected Answer (Server-Only)</label>
                  <input
                    id="ch-ans"
                    type="text"
                    required
                    value={chalAnswer}
                    onChange={(e) => setChalAnswer(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  aria-label="Hint 1"
                  value={chalHint1}
                  onChange={(e) => setChalHint1(e.target.value)}
                  placeholder="Optional Hint 1"
                  className="px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
                <input
                  type="text"
                  aria-label="Hint 2"
                  value={chalHint2}
                  onChange={(e) => setChalHint2(e.target.value)}
                  placeholder="Optional Hint 2"
                  className="px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
                <input
                  type="text"
                  aria-label="Hint 3"
                  value={chalHint3}
                  onChange={(e) => setChalHint3(e.target.value)}
                  placeholder="Optional Hint 3"
                  className="px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
              >
                {busy ? 'Publishing...' : 'Publish Challenge'}
              </button>
            </form>
          </Panel>
        </div>
      ) : null}

      {/* CASE-STUDY BUILDER */}
      {section === 'case_builder' ? (
        <div className="max-w-3xl space-y-6">
          <SectionHeader
            title="Case-Study Builder"
            subtitle="Publish new fictional investigation cases with synthetic evidence and three progressive hints."
          />
          <Panel className="p-6">
            <form onSubmit={handleCreateCase} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="cs-track" className="block text-xs font-medium text-slate-300 mb-1.5">Track</label>
                  <select
                    id="cs-track"
                    value={caseTrackId}
                    onChange={(e) => setCaseTrackId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  >
                    {data.tracks.map((t) => (
                      <option key={t.id} value={t.id}>{t.shortTitle}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="cs-code" className="block text-xs font-medium text-slate-300 mb-1.5">Case Code</label>
                  <input
                    id="cs-code"
                    type="text"
                    required
                    value={caseCode}
                    onChange={(e) => setCaseCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="cs-diff" className="block text-xs font-medium text-slate-300 mb-1.5">Difficulty</label>
                  <select
                    id="cs-diff"
                    value={caseDifficulty}
                    onChange={(e) => setCaseDifficulty(e.target.value as DifficultyLevel)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="cs-title" className="block text-xs font-medium text-slate-300 mb-1.5">Case Title</label>
                <input
                  id="cs-title"
                  type="text"
                  required
                  value={caseTitle}
                  onChange={(e) => setCaseTitle(e.target.value)}
                  placeholder="e.g. Suspicious OAuth Token Replay"
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="cs-bg" className="block text-xs font-medium text-slate-300 mb-1.5">Case Background</label>
                <textarea
                  id="cs-bg"
                  required
                  rows={3}
                  value={caseBg}
                  onChange={(e) => setCaseBg(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="cs-obj" className="block text-xs font-medium text-slate-300 mb-1.5">Primary Learning Objective</label>
                <input
                  id="cs-obj"
                  type="text"
                  value={caseObj}
                  onChange={(e) => setCaseObj(e.target.value)}
                  placeholder="Correlate synthetic OAuth audit entries and identify anomalous IP."
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cs-evl" className="block text-xs font-medium text-slate-300 mb-1.5">Evidence Label</label>
                  <input
                    id="cs-evl"
                    type="text"
                    required
                    value={caseEvLabel}
                    onChange={(e) => setCaseEvLabel(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="cs-qa" className="block text-xs font-medium text-slate-300 mb-1.5">Primary Question Answer</label>
                  <input
                    id="cs-qa"
                    type="text"
                    required
                    value={caseQAnswer}
                    onChange={(e) => setCaseQAnswer(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="cs-evc" className="block text-xs font-medium text-slate-300 mb-1.5">Synthetic Evidence Content (Logs/Telemetry)</label>
                <textarea
                  id="cs-evc"
                  required
                  rows={3}
                  value={caseEvContent}
                  onChange={(e) => setCaseEvContent(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="cs-qp" className="block text-xs font-medium text-slate-300 mb-1.5">Investigation Question</label>
                <input
                  id="cs-qp"
                  type="text"
                  required
                  value={caseQPrompt}
                  onChange={(e) => setCaseQPrompt(e.target.value)}
                  placeholder="Which external IP initiated the suspicious token replay?"
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  aria-label="Progressive Hint 1"
                  value={caseHint1}
                  onChange={(e) => setCaseHint1(e.target.value)}
                  placeholder="Progressive Hint 1"
                  className="px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
                <input
                  type="text"
                  aria-label="Progressive Hint 2"
                  value={caseHint2}
                  onChange={(e) => setCaseHint2(e.target.value)}
                  placeholder="Progressive Hint 2"
                  className="px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
                <input
                  type="text"
                  aria-label="Progressive Hint 3"
                  value={caseHint3}
                  onChange={(e) => setCaseHint3(e.target.value)}
                  placeholder="Progressive Hint 3"
                  className="px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
              >
                {busy ? 'Publishing...' : 'Publish Case Study'}
              </button>
            </form>
          </Panel>
        </div>
      ) : null}

      {/* HINT MANAGEMENT */}
      {section === 'hints' ? (
        <div className="max-w-3xl space-y-6">
          <SectionHeader
            title="Progressive Hint Management"
            subtitle="Refine the three-tier progressive hints for investigation cases and practical challenges."
          />
          <Panel className="p-6">
            <form onSubmit={handleSaveHints} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="hm-type" className="block text-xs font-medium text-slate-300 mb-1.5">Resource Type</label>
                  <select
                    id="hm-type"
                    value={hintTargetType}
                    onChange={(e) => {
                      const nextType = e.target.value as 'case' | 'challenge';
                      const firstId =
                        nextType === 'case' ? data.cases[0]?.id || '' : data.challenges[0]?.id || '';
                      handleSelectHintTarget(nextType, firstId);
                    }}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  >
                    <option value="case">Investigation Case (3 Progressive Hints)</option>
                    <option value="challenge">Practical Challenge</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="hm-item" className="block text-xs font-medium text-slate-300 mb-1.5">Select Item</label>
                  <select
                    id="hm-item"
                    value={hintTargetId}
                    onChange={(e) => handleSelectHintTarget(hintTargetType, e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  >
                    {hintTargetType === 'case'
                      ? data.cases.map((c) => (
                          <option key={c.id} value={c.id}>{c.caseCode} — {c.title}</option>
                        ))
                      : data.challenges.map((c) => (
                          <option key={c.id} value={c.id}>{c.title}</option>
                        ))}
                  </select>
                </div>
              </div>

              {[0, 1, 2].map((idx) => (
                <div key={idx}>
                  <label htmlFor={`hint-edit-${idx}`} className="block text-xs font-medium text-slate-300 mb-1.5">
                    Progressive Hint {idx + 1}
                  </label>
                  <input
                    id={`hint-edit-${idx}`}
                    type="text"
                    required={hintTargetType === 'case'}
                    value={hintEdits[idx] || ''}
                    onChange={(e) => {
                      const next: [string, string, string] = [...hintEdits];
                      next[idx] = e.target.value;
                      setHintEdits(next);
                    }}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                  />
                </div>
              ))}

              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save Hints'}
              </button>
            </form>
          </Panel>
        </div>
      ) : null}

      {/* SUBMISSION EVALUATION */}
      {section === 'evaluations' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Submission Evaluation Queue"
            subtitle="Grade student case investigation reports, award rubric scores, and optionally issue completion certificates."
          />
          {data.submissions.filter((s) => s.targetType === 'case').length === 0 ? (
            <EmptyState
              title="No Case Submissions Yet"
              description="Student investigation reports will appear here once submitted."
            />
          ) : (
            <div className="space-y-4">
              {data.submissions
                .filter((s) => s.targetType === 'case')
                .map((sub) => (
                  <Panel key={sub.id} className="p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-800/80">
                      <div>
                        <InlineMeta
                          items={[
                            sub.userName,
                            `Hints used: ${sub.hintsUsed}`,
                            new Date(sub.submittedAt).toLocaleString(),
                          ]}
                        />
                        <h3 className="mt-1.5 text-base font-semibold text-slate-100">
                          {sub.targetTitle}
                        </h3>
                      </div>
                      <span
                        className={`text-xs font-medium ${
                          sub.status === 'graded' ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {sub.status === 'graded'
                          ? `Graded: ${sub.scoreAwarded}/${sub.maxScore}`
                          : 'Pending Instructor Review'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                      <div className="lg:col-span-7 space-y-3">
                        <div className="text-xs font-medium text-slate-300">Submitted Answers</div>
                        <div className="p-3 rounded bg-[#080E1A] border border-slate-800 text-xs font-mono text-slate-300 space-y-1">
                          {Object.entries(sub.answerPayload).map(([k, v]) => (
                            <div key={k}>
                              {k}: <span className="text-cyan-300">{v}</span>
                            </div>
                          ))}
                        </div>
                        <div className="text-xs font-medium text-slate-300">Investigation Report</div>
                        <div className="p-3 rounded bg-[#080E1A] border border-slate-800 text-xs text-slate-200 leading-relaxed">
                          {sub.reportText}
                        </div>
                      </div>

                      <div className="lg:col-span-5 space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1">
                            Final Score (0–{sub.maxScore})
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={sub.maxScore}
                            value={evalScores[sub.id] ?? (sub.scoreAwarded || 85)}
                            onChange={(e) =>
                              setEvalScores((prev) => ({
                                ...prev,
                                [sub.id]: Number(e.target.value),
                              }))
                            }
                            className="w-full px-3 py-2 text-sm font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1">
                            Instructor Feedback
                          </label>
                          <textarea
                            rows={3}
                            value={evalFeedback[sub.id] ?? sub.feedback}
                            onChange={(e) =>
                              setEvalFeedback((prev) => ({
                                ...prev,
                                [sub.id]: e.target.value,
                              }))
                            }
                            placeholder="Provide rubric feedback on timeline accuracy and containment..."
                            className="w-full px-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100"
                          />
                        </div>
                        <label className="flex items-center gap-2 text-xs text-slate-300">
                          <input
                            type="checkbox"
                            checked={Boolean(evalCert[sub.id])}
                            onChange={(e) =>
                              setEvalCert((prev) => ({
                                ...prev,
                                [sub.id]: e.target.checked,
                              }))
                            }
                            className="rounded border-slate-600 bg-[#080E1A]"
                          />
                          Issue verified certificate (requires score 75+)
                        </label>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleEvaluateSubmission(sub)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Save Evaluation
                        </button>
                      </div>
                    </div>
                  </Panel>
                ))}
            </div>
          )}
        </div>
      ) : null}

      {/* STUDENT PROGRESS REPORTS */}
      {section === 'reports' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Student Progress Reports"
            subtitle="Cohort-wide completion, assessment scores, and active lesson coverage."
          />
          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800/80 text-slate-400 bg-[#080E1A]">
                  <tr>
                    <th className="py-3 px-6 font-medium">Student</th>
                    <th className="py-3 px-4 font-medium">Organization</th>
                    <th className="py-3 px-4 font-medium text-right">Lessons Done</th>
                    <th className="py-3 px-4 font-medium text-right">Submissions</th>
                    <th className="py-3 px-6 font-medium text-right">Total Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.students.map((st) => {
                    const subCount = data.submissions.filter((s) => s.userId === st.id).length;
                    return (
                      <tr key={st.id} className="hover:bg-slate-900/40">
                        <td className="py-3.5 px-6 font-medium text-slate-100">{st.name}</td>
                        <td className="py-3.5 px-4 text-slate-400">
                          {st.organization} {st.isDemo ? '· Demo' : ''}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                          {st.completedLessonIds.length}/{data.lessons.length}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                          {subCount}
                        </td>
                        <td className="py-3.5 px-6 text-right font-mono font-semibold tabular-nums text-cyan-400">
                          {st.totalScore}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      ) : null}
    </div>
  );
}
