import React, { useCallback, useEffect, useState } from 'react';
import { Award, Bell, CheckCircle2, HelpCircle, Layers, Terminal, User } from 'lucide-react';
import type {
  Batch,
  CertificateRecord,
  Challenge,
  Course,
  CourseModule,
  DailyLabAssignment,
  InvestigationCase,
  LabEnvironmentKey,
  LabTemplate,
  LearningTrack,
  Lesson,
  NotificationItem,
  Submission,
} from '../../types/domain';
import { useAuth } from '../../context/AuthContext';
import { useRealtime } from '../../context/RealtimeContext';
import { ApiError, apiRequest } from '../../lib/api';
import {
  DifficultyText,
  EmptyState,
  FeedbackBanner,
  InlineMeta,
  LoadingBlock,
  Panel,
  SectionHeader,
} from '../ui/Primitives';
import { CaseInvestigationCentre } from '../cases/CaseInvestigationCentre';
import { LabLibrary } from '../labs/LabLibrary';
import { LabWorkspace } from '../labs/LabWorkspace';
import { DailyLabsView } from './DailyLabsView';
import { LearningDashboard } from './LearningDashboard';
import type { GlobalSearchTarget } from '../layout/GlobalSearchBar';

export type StudentSection =
  | 'dashboard'
  | 'daily_labs'
  | 'paths'
  | 'courses'
  | 'challenges'
  | 'cases'
  | 'lab_library'
  | 'labs'
  | 'progress'
  | 'leaderboard'
  | 'certificates'
  | 'notifications'
  | 'profile';

interface StudentWorkspacePayload {
  tracks: LearningTrack[];
  courses: Course[];
  modules: CourseModule[];
  lessons: Lesson[];
  challenges: Challenge[];
  cases: InvestigationCase[];
  submissions: Submission[];
  leaderboard: Array<{
    rank: number;
    id: string;
    name: string;
    organization: string;
    totalScore: number;
    completedLessons: number;
    isDemo: boolean;
  }>;
  certificates: CertificateRecord[];
  notifications: NotificationItem[];
  batches: Batch[];
  labTemplates: LabTemplate[];
  startedLabKeys?: LabEnvironmentKey[];
  dailyLabs?: DailyLabAssignment[];
}

export function StudentPortal({
  section,
  onNavigate,
  searchTarget,
}: {
  section: StudentSection;
  onNavigate: (s: StudentSection) => void;
  searchTarget?: GlobalSearchTarget | null;
}) {
  const { user, updateUserState, refreshBootstrap } = useAuth();
  const { subscribe } = useRealtime();
  const [data, setData] = useState<StudentWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Course & lesson selection
  const [selectedTrackFilter, setSelectedTrackFilter] = useState<string>('all');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');

  // Challenges & Lab selection state
  const [challengeInputs, setChallengeInputs] = useState<Record<string, string>>({});
  const [challengeHintsRevealed, setChallengeHintsRevealed] = useState<Record<string, number>>({});
  const [submittingChallengeId, setSubmittingChallengeId] = useState<string | null>(null);
  const [highlightedChallengeId, setHighlightedChallengeId] = useState<string | null>(null);
  const [activeLabKey, setActiveLabKey] = useState<LabEnvironmentKey | undefined>(undefined);
  const [activeCaseRequest, setActiveCaseRequest] = useState<{ caseId: string; seq: number } | null>(null);

  // Profile form state
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileOrg, setProfileOrg] = useState(user?.organization || '');
  const [profileBio, setProfileBio] = useState(user?.bio || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const loadWorkspace = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const payload = await apiRequest<StudentWorkspacePayload>('/api/student/workspace');
        setData(payload);
        if (!selectedCourseId && payload.courses[0]) {
          setSelectedCourseId(payload.courses[0].id);
          const firstLesson = payload.lessons.find((l) => l.courseId === payload.courses[0].id);
          if (firstLesson) setSelectedLessonId(firstLesson.id);
        }
      } catch (err) {
        if (!silent) {
          setError(err instanceof ApiError ? err.message : 'Unable to load student workspace.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [selectedCourseId],
  );

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    return subscribe((event) => {
      if (event.type === 'submission:graded') {
        const targetTitle = String(event.payload?.targetTitle || 'Case Report');
        const scoreAwarded = event.payload?.scoreAwarded;
        const maxScore = event.payload?.maxScore;
        setNotice(
          `Evaluation completed for ${targetTitle}${
            typeof scoreAwarded === 'number' && typeof maxScore === 'number'
              ? ` (${scoreAwarded}/${maxScore} pts)`
              : ''
          }.`,
        );
        void loadWorkspace(true);
        void refreshBootstrap();
      } else if (
        event.type === 'curriculum:updated' ||
        event.type === 'lab:updated' ||
        event.type === 'user:updated' ||
        event.type === 'notification:updated'
      ) {
        void loadWorkspace(true);
        if (event.type === 'user:updated' || event.type === 'lab:updated') {
          void refreshBootstrap();
        }
      }
    });
  }, [subscribe, loadWorkspace, refreshBootstrap]);

  useEffect(() => {
    if (user) {
      setProfileName(user.name);
      setProfileOrg(user.organization);
      setProfileBio(user.bio);
    }
  }, [user]);

  useEffect(() => {
    if (!searchTarget || !data) return;

    if (searchTarget.kind === 'lab') {
      setActiveLabKey(searchTarget.labKey);
    } else if (searchTarget.kind === 'case') {
      setActiveCaseRequest({ caseId: searchTarget.caseId, seq: searchTarget.seq });
    } else if (searchTarget.kind === 'lesson') {
      setSelectedTrackFilter('all');
      setSelectedCourseId(searchTarget.courseId);
      setSelectedLessonId(searchTarget.lessonId);
    } else if (searchTarget.kind === 'course') {
      setSelectedTrackFilter('all');
      setSelectedCourseId(searchTarget.courseId);
      const firstLesson = data.lessons.find((l) => l.courseId === searchTarget.courseId);
      if (firstLesson) setSelectedLessonId(firstLesson.id);
    } else if (searchTarget.kind === 'track') {
      setSelectedTrackFilter(searchTarget.trackId);
      const firstCourse = data.courses.find((c) => c.trackId === searchTarget.trackId);
      if (firstCourse) {
        setSelectedCourseId(firstCourse.id);
        const firstLesson = data.lessons.find((l) => l.courseId === firstCourse.id);
        if (firstLesson) setSelectedLessonId(firstLesson.id);
      }
    } else if (searchTarget.kind === 'challenge') {
      setHighlightedChallengeId(searchTarget.challengeId);
      window.setTimeout(() => {
        document
          .getElementById(`challenge-${searchTarget.challengeId}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
  }, [searchTarget, data]);

  const handleToggleLesson = async (lessonId: string) => {
    try {
      const res = await apiRequest<{ completed: boolean; user: NonNullable<typeof user> }>(
        `/api/student/lessons/${lessonId}/toggle`,
        { method: 'POST' },
      );
      updateUserState(res.user);
      setNotice(res.completed ? 'Lesson marked complete (+20 pts).' : 'Lesson unmarked.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update lesson status.');
    }
  };

  const handleChallengeSubmit = async (challenge: Challenge) => {
    setError(null);
    setNotice(null);
    setSubmittingChallengeId(challenge.id);
    try {
      const answer = challengeInputs[challenge.id] || '';
      const hintsUsed = challengeHintsRevealed[challenge.id] || 0;
      const res = await apiRequest<{ submission: Submission; user: NonNullable<typeof user> }>(
        `/api/student/challenges/${challenge.id}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answer, hintsUsed }),
        },
      );
      updateUserState(res.user);
      setData((prev) =>
        prev ? { ...prev, submissions: [res.submission, ...prev.submissions] } : prev,
      );
      if (res.submission.status === 'passed') {
        setNotice(res.submission.feedback);
      } else {
        setError(res.submission.feedback);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Challenge submission failed.');
    } finally {
      setSubmittingChallengeId(null);
    }
  };

  const handleMarkNotificationRead = async (notifId: string) => {
    try {
      await apiRequest(`/api/student/notifications/${notifId}/read`, { method: 'POST' });
      setData((prev) =>
        prev
          ? {
              ...prev,
              notifications: prev.notifications.map((n) =>
                n.id === notifId ? { ...n, read: true } : n,
              ),
            }
          : prev,
      );
    } catch {
      // ignore
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ user: NonNullable<typeof user> }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: profileName,
          organization: profileOrg,
          bio: profileBio,
        }),
      });
      updateUserState(res.user);
      setNotice('Profile saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  if (loading && !data) {
    return <LoadingBlock rows={5} />;
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        <FeedbackBanner type="error" message={error} />
        <button
          type="button"
          onClick={() => void loadWorkspace()}
          className="px-4 py-2 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
        >
          Retry Loading Workspace
        </button>
      </div>
    );
  }

  if (!data || !user) return null;

  const passedChallenges = new Set(
    data.submissions
      .filter((s) => s.targetType === 'challenge' && s.status === 'passed')
      .map((s) => s.targetId),
  );
  const myRank = data.leaderboard.find((entry) => entry.id === user.id)?.rank || null;

  return (
    <div className="space-y-6">
      {error ? <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} /> : null}
      {notice ? <FeedbackBanner type="success" message={notice} onDismiss={() => setNotice(null)} /> : null}

      {/* LEARNING DASHBOARD */}
      {section === 'dashboard' ? (
        <LearningDashboard
          user={user}
          tracks={data.tracks}
          courses={data.courses}
          lessons={data.lessons}
          challenges={data.challenges}
          cases={data.cases}
          submissions={data.submissions}
          labTemplates={data.labTemplates}
          startedLabKeys={data.startedLabKeys || []}
          certificatesCount={data.certificates.length}
          notifications={data.notifications}
          myRank={myRank}
          onNavigate={onNavigate}
          onOpenTrack={(trackId) => {
            setSelectedTrackFilter(trackId);
            const firstCourse = data.courses.find((c) => c.trackId === trackId);
            if (firstCourse) {
              setSelectedCourseId(firstCourse.id);
              const firstLesson = data.lessons.find((l) => l.courseId === firstCourse.id);
              if (firstLesson) setSelectedLessonId(firstLesson.id);
            }
            onNavigate('courses');
          }}
          onLaunchLab={(labKey) => {
            setActiveLabKey(labKey);
            onNavigate('labs');
          }}
          onOpenCase={(caseId) => {
            setActiveCaseRequest({ caseId, seq: Date.now() });
            onNavigate('cases');
          }}
        />
      ) : null}

      {/* 100 DAYS 100 LABS CURRICULUM */}
      {section === 'daily_labs' ? (
        <DailyLabsView
          dailyLabs={data.dailyLabs || []}
          completedDailyLabIds={user.completedDailyLabIds || []}
          labTemplates={data.labTemplates}
          onSolved={(updatedUser, message) => {
            updateUserState(updatedUser);
            setNotice(message);
          }}
          onOpenLab={(labKey) => {
            setActiveLabKey(labKey);
            onNavigate('labs');
          }}
        />
      ) : null}

      {/* LEARNING PATHS */}
      {section === 'paths' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Cybersecurity Learning Paths"
            subtitle="Six structured tracks progressing from foundational networking and OS hardening to SOC triage, forensics, and incident response."
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {data.tracks.map((track) => {
              const trackCourses = data.courses.filter((c) => c.trackId === track.id);
              const trackCourseIds = new Set(trackCourses.map((c) => c.id));
              const trackLessons = data.lessons.filter((l) => trackCourseIds.has(l.courseId));
              const doneLessons = trackLessons.filter((l) =>
                user.completedLessonIds.includes(l.id),
              ).length;
              const pct = trackLessons.length
                ? Math.round((doneLessons / trackLessons.length) * 100)
                : 0;

              return (
                <Panel key={track.id} className="p-6 flex flex-col justify-between space-y-4">
                  <div>
                    <InlineMeta
                      items={[
                        `Track 0${track.order}`,
                        `${trackCourses.length} courses`,
                        `${track.estimatedHours} hrs`,
                      ]}
                    />
                    <h2 className="mt-2 text-lg font-semibold text-slate-100">{track.title}</h2>
                    <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">{track.summary}</p>
                    <div className="mt-3 text-xs text-slate-500">
                      {track.focusAreas.join(' · ')}
                    </div>
                  </div>
                  <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex justify-between text-xs text-slate-400 tabular-nums mb-1">
                        <span>{doneLessons}/{trackLessons.length} lessons</span>
                        <span className="font-mono text-cyan-400">{pct}%</span>
                      </div>
                      <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div className="h-full bg-cyan-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTrackFilter(track.id);
                        if (trackCourses[0]) {
                          setSelectedCourseId(trackCourses[0].id);
                          const l = data.lessons.find((item) => item.courseId === trackCourses[0].id);
                          if (l) setSelectedLessonId(l.id);
                        }
                        onNavigate('courses');
                      }}
                      className="px-3.5 py-2 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Open Track Courses
                    </button>
                  </div>
                </Panel>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* COURSES, MODULES & LESSONS */}
      {section === 'courses' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Courses, Modules & Lessons"
            subtitle="Study structured cybersecurity modules and mark lessons complete to earn progress credits."
            action={
              <select
                aria-label="Filter courses by learning track"
                value={selectedTrackFilter}
                onChange={(e) => setSelectedTrackFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-md bg-[#0F172A] border border-slate-700 text-slate-200 focus:outline-none focus:border-cyan-400"
              >
                <option value="all">All 6 Learning Tracks</option>
                {data.tracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    0{t.order}. {t.title}
                  </option>
                ))}
              </select>
            }
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Course & Module List */}
            <div className="lg:col-span-5 space-y-4">
              {data.courses
                .filter((c) => selectedTrackFilter === 'all' || c.trackId === selectedTrackFilter)
                .map((course) => {
                  const courseModules = data.modules.filter((m) => m.courseId === course.id);
                  const courseLessons = data.lessons.filter((l) => l.courseId === course.id);
                  const track = data.tracks.find((t) => t.id === course.trackId);
                  const active = course.id === selectedCourseId;
                  return (
                    <Panel
                      key={course.id}
                      className={`p-5 space-y-3 ${active ? 'border-cyan-500/50' : ''}`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCourseId(course.id);
                          if (courseLessons[0]) setSelectedLessonId(courseLessons[0].id);
                        }}
                        className="w-full text-left cursor-pointer"
                      >
                        <InlineMeta
                          items={[
                            track?.shortTitle || 'Track',
                            course.difficulty,
                            `${course.estimatedHours} hrs`,
                            course.isDemo ? 'Demo Curriculum' : 'Live Course',
                          ]}
                        />
                        <h3 className="mt-1.5 text-base font-semibold text-slate-100">
                          {course.title}
                        </h3>
                        <p className="mt-1 text-xs text-slate-400">{course.description}</p>
                      </button>

                      <div className="pt-3 border-t border-slate-800/80 space-y-2">
                        {courseModules.map((mod) => (
                          <div key={mod.id} className="space-y-1">
                            <div className="text-xs font-medium text-slate-300">{mod.title}</div>
                            {courseLessons
                              .filter((l) => l.moduleId === mod.id)
                              .map((lesson) => {
                                const done = user.completedLessonIds.includes(lesson.id);
                                const isLessonActive = lesson.id === selectedLessonId;
                                return (
                                  <button
                                    key={lesson.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedCourseId(course.id);
                                      setSelectedLessonId(lesson.id);
                                    }}
                                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded text-left text-xs transition-colors cursor-pointer ${
                                      isLessonActive
                                        ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/30'
                                        : 'bg-[#080E1A] text-slate-300 hover:bg-slate-900'
                                    }`}
                                  >
                                    <span className="truncate">{lesson.title}</span>
                                    <span
                                      className={`shrink-0 ${done ? 'text-emerald-400' : 'text-slate-500'}`}
                                    >
                                      {done ? 'Completed' : `${lesson.durationMinutes}m`}
                                    </span>
                                  </button>
                                );
                              })}
                          </div>
                        ))}
                        {courseLessons.length === 0 ? (
                          <p className="text-xs text-slate-500">No lessons published yet in this course.</p>
                        ) : null}
                      </div>
                    </Panel>
                  );
                })}
            </div>

            {/* Active Lesson Reader */}
            <div className="lg:col-span-7">
              {(() => {
                const lesson =
                  data.lessons.find((l) => l.id === selectedLessonId) ||
                  data.lessons.find((l) => l.courseId === selectedCourseId);
                if (!lesson) {
                  return (
                    <EmptyState
                      title="Select a Lesson to Begin"
                      description="Choose any module lesson on the left to read the briefing and log completion."
                    />
                  );
                }
                const course = data.courses.find((c) => c.id === lesson.courseId);
                const isDone = user.completedLessonIds.includes(lesson.id);
                return (
                  <Panel className="p-6 sm:p-8 space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-slate-800/80">
                      <div>
                        <InlineMeta
                          items={[
                            course?.title || 'Course',
                            `${lesson.durationMinutes} min read`,
                            isDone ? 'Completed' : 'In Progress',
                          ]}
                        />
                        <h2 className="mt-2 text-2xl font-semibold text-slate-100">
                          {lesson.title}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleLesson(lesson.id)}
                        className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isDone
                            ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                            : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {isDone ? 'Completed (+20 pts)' : 'Mark Lesson Complete'}
                      </button>
                    </div>

                    <div className="text-sm text-slate-200 leading-relaxed space-y-4">
                      <p>{lesson.content}</p>
                    </div>

                    <div className="pt-5 border-t border-slate-800/80">
                      <h3 className="text-sm font-semibold text-slate-100">Key Security Takeaways</h3>
                      <ul className="mt-2.5 space-y-2 text-sm text-slate-300 list-disc list-inside">
                        {lesson.keyTakeaways.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </Panel>
                );
              })()}
            </div>
          </div>
        </div>
      ) : null}

      {/* PRACTICAL CHALLENGES */}
      {section === 'challenges' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Practical Cybersecurity Challenges"
            subtitle="Solve hands-on technical puzzles across all six tracks. Answers are verified on the backend."
          />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {data.challenges.map((ch) => {
              const solved = passedChallenges.has(ch.id);
              const unlockedHints = challengeHintsRevealed[ch.id] || 0;
              const track = data.tracks.find((t) => t.id === ch.trackId);
              const isHighlighted = highlightedChallengeId === ch.id;
              return (
                <Panel
                  key={ch.id}
                  id={`challenge-${ch.id}`}
                  className={`p-6 space-y-4 transition-colors ${
                    isHighlighted ? 'border-cyan-400 ring-1 ring-cyan-400/40' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <InlineMeta
                        items={[
                          track?.shortTitle || ch.category,
                          ch.category,
                          `${ch.points} pts`,
                          ch.isDemo ? 'Demo Challenge' : 'Instructor Challenge',
                        ]}
                      />
                      <h2 className="mt-1.5 text-lg font-semibold text-slate-100">{ch.title}</h2>
                    </div>
                    <div className="text-xs shrink-0">
                      {solved ? (
                        <span className="font-medium text-emerald-400">Solved</span>
                      ) : (
                        <DifficultyText level={ch.difficulty} />
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-slate-300 leading-relaxed">{ch.prompt}</p>
                  <div className="text-xs text-slate-400 font-mono">
                    Expected format: {ch.flagFormat}
                  </div>

                  {ch.hints.length > 0 ? (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={unlockedHints >= ch.hints.length}
                        onClick={() =>
                          setChallengeHintsRevealed((prev) => ({
                            ...prev,
                            [ch.id]: Math.min(ch.hints.length, (prev[ch.id] || 0) + 1),
                          }))
                        }
                        className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 disabled:text-slate-500 cursor-pointer"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        {unlockedHints >= ch.hints.length
                          ? `All ${ch.hints.length} hints revealed`
                          : `Reveal Hint (${unlockedHints}/${ch.hints.length})`}
                      </button>
                      {unlockedHints > 0 ? (
                        <div className="space-y-1.5">
                          {ch.hints.slice(0, unlockedHints).map((h, i) => (
                            <div
                              key={i}
                              className="px-3 py-2 rounded bg-[#080E1A] border border-slate-800 text-xs text-slate-300"
                            >
                              Hint {i + 1}: {h}
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleChallengeSubmit(ch);
                    }}
                    className="flex items-center gap-2 pt-2"
                  >
                    <input
                      type="text"
                      required
                      value={challengeInputs[ch.id] || ''}
                      onChange={(e) =>
                        setChallengeInputs((prev) => ({ ...prev, [ch.id]: e.target.value }))
                      }
                      placeholder="Enter answer or flag..."
                      className="flex-1 px-3 py-2 text-xs font-mono rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100 focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="submit"
                      disabled={submittingChallengeId === ch.id}
                      className="px-4 py-2 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {submittingChallengeId === ch.id ? 'Checking...' : 'Submit'}
                    </button>
                  </form>
                </Panel>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* CASE INVESTIGATION CENTRE */}
      {section === 'cases' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Case Investigation Centre"
            subtitle="Follow the step-by-step solving guide, verify answers in Practice Mode, reveal progressive hints, and submit findings. Progress auto-saves across refresh."
          />
          <CaseInvestigationCentre
            userId={user.id}
            cases={data.cases}
            tracks={data.tracks}
            submissions={data.submissions}
            initialCaseId={activeCaseRequest?.caseId}
            selectionKey={activeCaseRequest?.seq}
            onSubmissionCreated={(sub) =>
              setData((prev) => (prev ? { ...prev, submissions: [sub, ...prev.submissions] } : prev))
            }
            onOpenLab={(labKey) => {
              setActiveLabKey(labKey);
              onNavigate('labs');
            }}
          />
        </div>
      ) : null}

      {/* LAB LIBRARY */}
      {section === 'lab_library' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Centralized Lab Library"
            subtitle="Browse categorized Networking & Firewall, Cisco Packet Tracer, Digital Forensics, SOC Dashboard, and Offensive sandboxes with linked investigation cases."
            action={
              <button
                type="button"
                onClick={() => onNavigate('labs')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Terminal className="w-4 h-4" />
                Open Active Console
              </button>
            }
          />
          <LabLibrary
            templates={data.labTemplates}
            cases={data.cases}
            submissions={data.submissions}
            onLaunchLab={(labKey) => {
              setActiveLabKey(labKey);
              onNavigate('labs');
            }}
            onOpenCase={(caseId) => {
              setActiveCaseRequest({ caseId, seq: Date.now() });
              onNavigate('cases');
            }}
          />
        </div>
      ) : null}

      {/* LAB WORKSPACE */}
      {section === 'labs' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Demonstration Lab Workspace"
            subtitle="Interactive simulated sandboxes including Networking & Firewall, Cisco Packet Network, Wireshark PCAP, Web & API, Kali, Ubuntu, Windows, SOC, and Digital Forensics."
            action={
              <button
                type="button"
                onClick={() => onNavigate('lab_library')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Layers className="w-4 h-4" />
                Browse Lab Library
              </button>
            }
          />
          <LabWorkspace
            templates={data.labTemplates}
            initialLabKey={activeLabKey}
            onLabStarted={(labKey) =>
              setData((prev) =>
                prev
                  ? {
                      ...prev,
                      startedLabKeys: Array.from(
                        new Set([...(prev.startedLabKeys || []), labKey]),
                      ),
                    }
                  : prev,
              )
            }
          />
        </div>
      ) : null}

      {/* PROGRESS TRACKING */}
      {section === 'progress' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Progress & Submission History"
            subtitle="Review your track completion metrics, challenge verifications, and case report grades."
          />
          <Panel className="overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-100">Submission History</h2>
              <span className="text-xs text-slate-400 tabular-nums">
                {data.submissions.length} records
              </span>
            </div>
            {data.submissions.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No Submissions Yet"
                  description="Solve a practical challenge or submit a case investigation report to see your evaluation history."
                  actionLabel="Explore Challenges"
                  onAction={() => onNavigate('challenges')}
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800/80 text-slate-400 bg-[#080E1A]">
                    <tr>
                      <th className="py-3 px-6 font-medium">Assessment</th>
                      <th className="py-3 px-4 font-medium">Type</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Score</th>
                      <th className="py-3 px-6 font-medium">Feedback</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.submissions.map((sub) => (
                      <tr key={sub.id} className="hover:bg-slate-900/40">
                        <td className="py-3 px-6 font-medium text-slate-200">{sub.targetTitle}</td>
                        <td className="py-3 px-4 text-slate-400 capitalize">{sub.targetType}</td>
                        <td className="py-3 px-4">
                          <span
                            className={
                              sub.status === 'passed' || sub.status === 'graded'
                                ? 'text-emerald-400 font-medium'
                                : sub.status === 'pending_review'
                                  ? 'text-amber-400 font-medium'
                                  : 'text-red-400 font-medium'
                            }
                          >
                            {sub.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                          {sub.scoreAwarded}/{sub.maxScore}
                        </td>
                        <td className="py-3 px-6 text-slate-400 max-w-md">{sub.feedback}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      ) : null}

      {/* LEADERBOARD */}
      {section === 'leaderboard' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Scores & Cohort Leaderboard"
            subtitle="Standings across enrolled students and demonstration cohort profiles."
          />
          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800/80 text-slate-400 bg-[#080E1A]">
                  <tr>
                    <th className="py-3 px-6 font-medium">Rank</th>
                    <th className="py-3 px-4 font-medium">Learner</th>
                    <th className="py-3 px-4 font-medium">Cohort / Organization</th>
                    <th className="py-3 px-4 font-medium text-right">Lessons</th>
                    <th className="py-3 px-6 font-medium text-right">Total Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.leaderboard.map((row) => (
                    <tr
                      key={row.id}
                      className={row.id === user.id ? 'bg-cyan-500/10' : 'hover:bg-slate-900/40'}
                    >
                      <td className="py-3.5 px-6 font-mono font-semibold text-cyan-400 tabular-nums">
                        #{row.rank}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-100">
                        {row.name}{' '}
                        {row.id === user.id ? (
                          <span className="text-cyan-400 font-normal">(You)</span>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 text-slate-400">
                        {row.organization} {row.isDemo ? '· Demo data' : ''}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                        {row.completedLessons}
                      </td>
                      <td className="py-3.5 px-6 text-right font-mono font-semibold tabular-nums text-emerald-400">
                        {row.totalScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      ) : null}

      {/* CERTIFICATES */}
      {section === 'certificates' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Earned Certificates"
            subtitle="Verified completion credentials issued upon meeting course and investigation rubric standards."
          />
          {data.certificates.length === 0 ? (
            <EmptyState
              title="No Certificates Issued Yet"
              description="Complete an investigation case with an instructor evaluation of 75+ points to earn a verified certificate."
              actionLabel="Go to Case Investigation Centre"
              onAction={() => onNavigate('cases')}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {data.certificates.map((cert) => (
                <Panel key={cert.id} className="p-6 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
                      <Award className="w-4 h-4" />
                      <span>Verified Credential</span>
                    </div>
                    <span className="text-xs text-slate-400">
                      {cert.isDemo ? 'Demonstration Record' : 'Official Record'}
                    </span>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">{cert.trackTitle}</div>
                    <h3 className="mt-1 text-lg font-semibold text-slate-100">{cert.courseTitle}</h3>
                    <p className="mt-1 text-sm text-slate-300">Awarded to {cert.recipientName}</p>
                  </div>
                  <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                    <span>Issued {new Date(cert.issuedAt).toLocaleDateString()}</span>
                    <span className="font-mono text-cyan-300">{cert.verificationCode}</span>
                  </div>
                </Panel>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* NOTIFICATIONS */}
      {section === 'notifications' ? (
        <div className="space-y-6">
          <SectionHeader
            title="Notifications"
            subtitle="Evaluation updates, cohort announcements, and curriculum notices."
          />
          {data.notifications.length === 0 ? (
            <EmptyState
              title="All Caught Up"
              description="You have no notifications at this time."
            />
          ) : (
            <Panel className="divide-y divide-slate-800/80">
              {data.notifications.map((n) => (
                <div key={n.id} className="p-5 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-cyan-400" />
                      <span className="text-sm font-medium text-slate-100">{n.title}</span>
                      {!n.read ? (
                        <span className="text-xs font-medium text-cyan-400">· Unread</span>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-400">{n.message}</p>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {new Date(n.createdAt).toLocaleString()}
                    </div>
                  </div>
                  {!n.read ? (
                    <button
                      type="button"
                      onClick={() => handleMarkNotificationRead(n.id)}
                      className="px-3 py-1.5 text-xs font-medium rounded bg-slate-800 border border-slate-700 text-slate-200 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Mark Read
                    </button>
                  ) : null}
                </div>
              ))}
            </Panel>
          )}
        </div>
      ) : null}

      {/* PROFILE */}
      {section === 'profile' ? (
        <div className="space-y-6 max-w-2xl">
          <SectionHeader
            title="Student Profile"
            subtitle="Manage your display name, cohort organization, and bio."
          />
          <Panel className="p-6">
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="flex items-center gap-3 pb-4 border-b border-slate-800/80">
                <div className="w-10 h-10 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-100 font-mono">
                    {user.phoneNumber || user.name}
                  </div>
                  <InlineMeta
                    items={[
                      'Student Portal',
                      'Phone number visible only to Administrators',
                      user.isDemo ? 'Synthetic Demonstration Profile' : 'Checked-In Learner',
                    ]}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prof-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  id="prof-name"
                  type="text"
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label htmlFor="prof-org" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Cohort / Organization
                </label>
                <input
                  id="prof-org"
                  type="text"
                  value={profileOrg}
                  onChange={(e) => setProfileOrg(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label htmlFor="prof-bio" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Analyst Bio
                </label>
                <textarea
                  id="prof-bio"
                  rows={3}
                  value={profileBio}
                  onChange={(e) => setProfileBio(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          </Panel>
        </div>
      ) : null}
    </div>
  );
}
