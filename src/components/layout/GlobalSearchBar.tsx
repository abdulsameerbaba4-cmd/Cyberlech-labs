import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  FileText,
  Flag,
  FolderSearch,
  Search,
  Terminal,
  X,
} from 'lucide-react';
import type {
  Challenge,
  Course,
  InvestigationCase,
  LabEnvironmentKey,
  LabTemplate,
  LearningTrack,
  Lesson,
} from '../../types/domain';
import { apiRequest } from '../../lib/api';
import { useRealtime } from '../../context/RealtimeContext';

export type GlobalSearchTarget =
  | { kind: 'lab'; labKey: LabEnvironmentKey; seq: number }
  | { kind: 'case'; caseId: string; seq: number }
  | { kind: 'lesson'; courseId: string; lessonId: string; trackId?: string; seq: number }
  | { kind: 'course'; courseId: string; trackId?: string; seq: number }
  | { kind: 'track'; trackId: string; seq: number }
  | { kind: 'challenge'; challengeId: string; seq: number };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type GlobalSearchPayload = DistributiveOmit<GlobalSearchTarget, 'seq'>;

type SearchFilterTab = 'all' | 'labs' | 'cases' | 'docs';

interface SearchIndexPayload {
  tracks: LearningTrack[];
  courses: Course[];
  lessons: Lesson[];
  challenges: Challenge[];
  cases: InvestigationCase[];
  labTemplates: LabTemplate[];
}

interface SearchEntry {
  id: string;
  group: 'labs' | 'cases' | 'docs';
  typeLabel: string;
  title: string;
  subtitle: string;
  searchText: string;
  target: GlobalSearchPayload;
}

export function GlobalSearchBar({
  onSelectTarget,
}: {
  onSelectTarget: (target: GlobalSearchTarget) => void;
}) {
  const { subscribe } = useRealtime();
  const [indexData, setIndexData] = useState<SearchIndexPayload | null>(null);
  const [query, setQuery] = useState('');
  const [filterTab, setFilterTab] = useState<SearchFilterTab>('all');
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const fetchIndex = useCallback(async () => {
    try {
      const res = await apiRequest<SearchIndexPayload>('/api/student/workspace');
      setIndexData(res);
    } catch {
      // Keep existing index if offline/transiently unavailable
    }
  }, []);

  useEffect(() => {
    void fetchIndex();
  }, [fetchIndex]);

  useEffect(() => {
    return subscribe((event) => {
      if (event.type === 'curriculum:updated' || event.type === 'lab:updated') {
        void fetchIndex();
      }
    });
  }, [subscribe, fetchIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  const entries = useMemo<SearchEntry[]>(() => {
    if (!indexData) return [];

    const courseById = new Map(indexData.courses.map((c) => [c.id, c]));
    const trackById = new Map(indexData.tracks.map((t) => [t.id, t]));
    const out: SearchEntry[] = [];

    for (const lab of indexData.labTemplates || []) {
      if (lab.enabled === false) continue;
      out.push({
        id: `lab-${lab.key}`,
        group: 'labs',
        typeLabel: 'Lab Sandbox',
        title: lab.title,
        subtitle: `${lab.osFamily} · ${(lab.preinstalledTools || []).slice(0, 3).join(', ')}`,
        searchText: [
          lab.title,
          lab.key,
          lab.osFamily,
          lab.description,
          ...(lab.preinstalledTools || []),
        ]
          .join(' ')
          .toLowerCase(),
        target: { kind: 'lab', labKey: lab.key },
      });
    }

    for (const c of indexData.cases || []) {
      const track = trackById.get(c.trackId);
      out.push({
        id: `case-${c.id}`,
        group: 'cases',
        typeLabel: c.caseCode,
        title: c.title,
        subtitle: `${track?.shortTitle || 'Investigation'} · ${c.difficulty} · ${c.estimatedMinutes}m`,
        searchText: [
          c.caseCode,
          c.title,
          c.difficulty,
          c.background,
          c.recommendedLab || '',
          track?.title || '',
          ...(c.learningObjectives || []),
        ]
          .join(' ')
          .toLowerCase(),
        target: { kind: 'case', caseId: c.id },
      });
    }

    for (const lesson of indexData.lessons || []) {
      const course = courseById.get(lesson.courseId);
      const track = course ? trackById.get(course.trackId) : undefined;
      out.push({
        id: `lesson-${lesson.id}`,
        group: 'docs',
        typeLabel: 'Lesson Doc',
        title: lesson.title,
        subtitle: `${course?.title || 'Documentation'} · ${lesson.durationMinutes} min read`,
        searchText: [
          lesson.title,
          lesson.content,
          course?.title || '',
          track?.title || '',
          ...(lesson.keyTakeaways || []),
        ]
          .join(' ')
          .toLowerCase(),
        target: {
          kind: 'lesson',
          courseId: lesson.courseId,
          lessonId: lesson.id,
          trackId: course?.trackId,
        },
      });
    }

    for (const course of indexData.courses || []) {
      const track = trackById.get(course.trackId);
      out.push({
        id: `course-${course.id}`,
        group: 'docs',
        typeLabel: 'Course Guide',
        title: course.title,
        subtitle: `${track?.shortTitle || 'Course'} · ${course.difficulty} · ${course.estimatedHours} hrs`,
        searchText: [
          course.title,
          course.description,
          course.difficulty,
          track?.title || '',
        ]
          .join(' ')
          .toLowerCase(),
        target: {
          kind: 'course',
          courseId: course.id,
          trackId: course.trackId,
        },
      });
    }

    for (const track of indexData.tracks || []) {
      out.push({
        id: `track-${track.id}`,
        group: 'docs',
        typeLabel: `Track 0${track.order}`,
        title: track.title,
        subtitle: `${track.focusAreas.slice(0, 3).join(' · ')}`,
        searchText: [track.title, track.shortTitle, track.summary, ...track.focusAreas]
          .join(' ')
          .toLowerCase(),
        target: { kind: 'track', trackId: track.id },
      });
    }

    for (const ch of indexData.challenges || []) {
      out.push({
        id: `challenge-${ch.id}`,
        group: 'cases',
        typeLabel: 'Challenge',
        title: ch.title,
        subtitle: `${ch.category} · ${ch.difficulty} · ${ch.points} pts`,
        searchText: [ch.title, ch.category, ch.difficulty, ch.prompt].join(' ').toLowerCase(),
        target: { kind: 'challenge', challengeId: ch.id },
      });
    }

    return out;
  }, [indexData]);

  const results = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const tokens = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];

    const filtered = entries.filter((entry) => {
      if (filterTab !== 'all' && entry.group !== filterTab) return false;
      if (tokens.length === 0) return true;
      return tokens.every((tok) => entry.searchText.includes(tok));
    });

    if (tokens.length === 0) {
      // Show a balanced set of quick suggestions across labs, cases, and docs
      const labs = filtered.filter((e) => e.group === 'labs').slice(0, 3);
      const cases = filtered.filter((e) => e.group === 'cases').slice(0, 3);
      const docs = filtered.filter((e) => e.group === 'docs').slice(0, 3);
      return [...labs, ...cases, ...docs].slice(0, 9);
    }

    return filtered
      .sort((a, b) => {
        const aTitle = a.title.toLowerCase().includes(trimmed) ? 1 : 0;
        const bTitle = b.title.toLowerCase().includes(trimmed) ? 1 : 0;
        return bTitle - aTitle;
      })
      .slice(0, 12);
  }, [entries, filterTab, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, filterTab]);

  const handleChoose = (entry: SearchEntry) => {
    onSelectTarget({ ...entry.target, seq: Date.now() } as GlobalSearchTarget);
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!open) setOpen(true);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (results.length ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) =>
        results.length ? (prev - 1 + results.length) % results.length : 0,
      );
    } else if (e.key === 'Enter' && results[activeIdx]) {
      e.preventDefault();
      handleChoose(results[activeIdx]);
    }
  };

  const renderIcon = (entry: SearchEntry) => {
    if (entry.target.kind === 'lab') {
      return <Terminal className="w-3.5 h-3.5 text-cyan-400 shrink-0" />;
    }
    if (entry.target.kind === 'case') {
      return <FolderSearch className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
    }
    if (entry.target.kind === 'challenge') {
      return <Flag className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
    }
    if (entry.target.kind === 'track') {
      return <Compass className="w-3.5 h-3.5 text-cyan-300 shrink-0" />;
    }
    if (entry.target.kind === 'course') {
      return <BookOpen className="w-3.5 h-3.5 text-cyan-300 shrink-0" />;
    }
    return <FileText className="w-3.5 h-3.5 text-slate-300 shrink-0" />;
  };

  return (
    <div
      ref={containerRef}
      className="relative order-last md:order-none w-full md:w-auto md:flex-1 md:max-w-md min-w-0"
    >
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="Search labs, cases, or documentation"
          aria-expanded={open}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleInputKeyDown}
          placeholder="Search labs, cases, Wireshark, Nmap, docs..."
          className="w-full pl-8 pr-16 py-1.5 text-xs rounded-md bg-[#0B1220] border border-slate-800 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 transition-colors"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="absolute right-2 p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <kbd className="hidden sm:inline-block absolute right-2 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-slate-900 border border-slate-700/80 rounded">
            Ctrl+K
          </kbd>
        )}
      </div>

      {open ? (
        <div
          role="listbox"
          aria-label="Global search results"
          className="absolute left-0 right-0 mt-2 rounded-lg bg-[#0B1220] border border-slate-700/90 shadow-2xl overflow-hidden z-50"
        >
          <div className="px-3 py-2 border-b border-slate-800/80 flex items-center justify-between gap-2 bg-[#080E1A]">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'labs', label: 'Labs' },
                  { id: 'cases', label: 'Cases & Challenges' },
                  { id: 'docs', label: 'Docs & Lessons' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                    filterTab === tab.id
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-[10px] font-mono text-slate-500 hidden sm:inline">
              Enter to open
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/60">
            {results.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-400">
                No labs, cases, or documentation matched "{query.trim()}".
              </div>
            ) : (
              results.map((entry, idx) => {
                const isSelected = idx === activeIdx;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => handleChoose(entry)}
                    className={`w-full px-3.5 py-2.5 text-left flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-cyan-500/10' : 'hover:bg-slate-900/60'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="mt-0.5">{renderIcon(entry)}</div>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">
                          {entry.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
                          {entry.subtitle}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-cyan-300">
                      {entry.typeLabel}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
