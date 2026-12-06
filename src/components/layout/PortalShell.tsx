import React, { useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck2,
  ClipboardCheck,
  Compass,
  FileText,
  Flag,
  FolderPlus,
  FolderSearch,
  HelpCircle,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ScrollText,
  Settings,
  Shield,
  Terminal,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import type { UserRole } from '../../types/domain';
import { useAuth } from '../../context/AuthContext';
import { useRealtime } from '../../context/RealtimeContext';
import { roleLabel } from '../ui/Primitives';
import { StudentPortal, type StudentSection } from '../student/StudentPortal';
import { InstructorPortal, type InstructorSection } from '../instructor/InstructorPortal';
import { AdminPortal, type AdminSection } from '../admin/AdminPortal';
import { GlobalSearchBar, type GlobalSearchTarget } from './GlobalSearchBar';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STUDENT_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Learning Dashboard', icon: LayoutDashboard },
  { id: 'daily_labs', label: '100 Days Labs', icon: CalendarCheck2 },
  { id: 'paths', label: 'Learning Paths', icon: Compass },
  { id: 'courses', label: 'Courses & Lessons', icon: BookOpen },
  { id: 'challenges', label: 'Practical Challenges', icon: Flag },
  { id: 'cases', label: 'Case Investigation', icon: FolderSearch },
  { id: 'lab_library', label: 'Lab Library', icon: Layers },
  { id: 'labs', label: 'Lab Workspace', icon: Terminal },
  { id: 'progress', label: 'Progress Tracking', icon: BarChart3 },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'certificates', label: 'Certificates', icon: Award },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'Profile', icon: User },
];

const INSTRUCTOR_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Instructor Dashboard', icon: LayoutDashboard },
  { id: 'batches', label: 'Students & Batches', icon: Users },
  { id: 'evaluations', label: 'Submission Evaluation', icon: ClipboardCheck },
  { id: 'reports', label: 'Progress Reports', icon: BarChart3 },
  { id: 'course_builder', label: 'Course Builder', icon: Layers },
  { id: 'lesson_builder', label: 'Lesson Builder', icon: Plus },
  { id: 'challenge_builder', label: 'Challenge Builder', icon: FolderPlus },
  { id: 'case_builder', label: 'Case-Study Builder', icon: FileText },
  { id: 'hints', label: 'Hint Management', icon: HelpCircle },
];

const ADMIN_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Admin Dashboard', icon: LayoutDashboard },
  { id: 'student_activity', label: 'Student Activity', icon: Activity },
  { id: 'daily_labs', label: '100 Days Labs & Keys', icon: CalendarCheck2 },
  { id: 'case_answers', label: 'Solutions & Problem Guide', icon: ClipboardCheck },
  { id: 'users', label: 'User Management', icon: Users },
  { id: 'instructors', label: 'Instructors', icon: Compass },
  { id: 'batches', label: 'Batch Management', icon: Layers },
  { id: 'courses', label: 'Course Management', icon: BookOpen },
  { id: 'lab_templates', label: 'Lab Templates', icon: Terminal },
  { id: 'cases', label: 'Case Management', icon: FolderSearch },
  { id: 'reports', label: 'Reports & Export', icon: BarChart3 },
  { id: 'audit_logs', label: 'Audit Logs', icon: ScrollText },
  { id: 'settings', label: 'Platform Settings', icon: Settings },
];

function readSavedSection<T extends string>(key: string, fallback: T): T {
  try {
    const val = window.sessionStorage.getItem(key);
    return (val as T) || fallback;
  } catch {
    return fallback;
  }
}

export function PortalShell() {
  const { user, signOut } = useAuth();
  const { connected, onlineCount } = useRealtime();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Active portal section keyed cleanly per role and preserved across page refreshes
  const [studentSection, setStudentSection] = useState<StudentSection>(() =>
    readSavedSection<StudentSection>('cyberlabs_section_student', 'dashboard'),
  );
  const [instructorSection, setInstructorSection] = useState<InstructorSection>(() =>
    readSavedSection<InstructorSection>('cyberlabs_section_instructor', 'dashboard'),
  );
  const [adminSection, setAdminSection] = useState<AdminSection>(() =>
    readSavedSection<AdminSection>('cyberlabs_section_admin', 'dashboard'),
  );
  const [searchTarget, setSearchTarget] = useState<GlobalSearchTarget | null>(null);

  if (!user) return null;

  const navItems: NavItem[] =
    user.role === 'student'
      ? STUDENT_NAV
      : user.role === 'instructor'
        ? INSTRUCTOR_NAV
        : ADMIN_NAV;

  const activeSection =
    user.role === 'student'
      ? studentSection
      : user.role === 'instructor'
        ? instructorSection
        : adminSection;

  const handleSelectNav = (id: string) => {
    if (user.role === 'student') {
      setStudentSection(id as StudentSection);
      try { window.sessionStorage.setItem('cyberlabs_section_student', id); } catch { /* ignore */ }
    } else if (user.role === 'instructor') {
      setInstructorSection(id as InstructorSection);
      try { window.sessionStorage.setItem('cyberlabs_section_instructor', id); } catch { /* ignore */ }
    } else {
      setAdminSection(id as AdminSection);
      try { window.sessionStorage.setItem('cyberlabs_section_admin', id); } catch { /* ignore */ }
    }
    setMobileMenuOpen(false);
  };

  const handleGlobalSearchSelect = (target: GlobalSearchTarget) => {
    setSearchTarget(target);
    if (target.kind === 'lab') {
      handleSelectNav('labs');
    } else if (target.kind === 'case') {
      handleSelectNav('cases');
    } else if (target.kind === 'challenge') {
      handleSelectNav('challenges');
    } else {
      handleSelectNav('courses');
    }
  };

  const activeNavLabel = navItems.find((n) => n.id === activeSection)?.label || 'Workspace';

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#0B1220] border-r border-slate-800/80">
      <div className="px-5 py-4 border-b border-slate-800/80">
        <div className="text-sm font-display font-bold tracking-tight text-slate-100">
          Cybersecurity Labs
        </div>
        <div className="mt-0.5 text-[11px] text-cyan-400 font-medium">
          {roleLabel(user.role)} Portal
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Portal navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === activeSection;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/80 space-y-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-200 truncate">{user.name}</div>
          <div className="text-[11px] text-slate-500 truncate">
            {user.organization || roleLabel(user.role)}
          </div>
        </div>
        <button
          type="button"
          onClick={signOut}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md bg-slate-900 border border-slate-800 text-slate-300 hover:border-red-500/50 hover:text-red-300 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Exit / Switch Role
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#080E1A] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[260px] h-full relative z-10">{renderSidebarContent()}</div>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-black/70"
          />
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#080E1A]/95 backdrop-blur-sm px-6 py-3.5 flex flex-wrap md:flex-nowrap items-center justify-between gap-3 md:gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 rounded-md bg-slate-900 border border-slate-800 text-slate-300"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <div className="text-xs sm:text-sm text-slate-400 truncate">
              <span>{roleLabel(user.role)}</span>
              <span className="mx-2 text-slate-600">/</span>
              <span className="text-slate-100 font-medium">{activeNavLabel}</span>
            </div>
          </div>

          {user.role === 'student' ? (
            <GlobalSearchBar onSelectTarget={handleGlobalSearchSelect} />
          ) : null}

          <div className="flex items-center gap-3 sm:gap-4 shrink-0 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 font-medium tabular-nums ${
                connected ? 'text-emerald-400' : 'text-slate-400'
              }`}
              title={connected ? 'Real-time WebSocket connected' : 'Reconnecting real-time updates...'}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  connected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
              <span>
                {connected
                  ? `Live · ${Math.max(1, onlineCount)} online`
                  : 'Reconnecting...'}
              </span>
            </span>
            {user.isDemo ? (
              <span className="text-amber-300 font-medium hidden md:inline">
                Demonstration Preview Session
              </span>
            ) : (
              <span className="text-emerald-400 font-medium hidden md:inline">
                Verified Session
              </span>
            )}
            <button
              type="button"
              onClick={signOut}
              className="px-3 py-1.5 rounded-md bg-slate-900 border border-slate-800 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Switch / Sign Out
            </button>
          </div>
        </header>

        {user.isDemo ? (
          <div className="bg-amber-950/30 border-b border-amber-800/40 px-6 py-2 text-xs text-amber-200 flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              Viewing synthetic demonstration profile ({user.name}). Changes persist locally in Phase 1 demo mode; simulated labs do not connect to live VMs.
            </span>
          </div>
        ) : null}

        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8">
          <ProtectedPortalRouter
            role={user.role}
            studentSection={studentSection}
            onStudentNavigate={(s) => handleSelectNav(s)}
            studentSearchTarget={searchTarget}
            instructorSection={instructorSection}
            onInstructorNavigate={(s) => handleSelectNav(s)}
            adminSection={adminSection}
            onAdminNavigate={(s) => handleSelectNav(s)}
          />
        </main>
      </div>
    </div>
  );
}

function ProtectedPortalRouter({
  role,
  studentSection,
  onStudentNavigate,
  studentSearchTarget,
  instructorSection,
  onInstructorNavigate,
  adminSection,
  onAdminNavigate,
}: {
  role: UserRole;
  studentSection: StudentSection;
  onStudentNavigate: (s: StudentSection) => void;
  studentSearchTarget: GlobalSearchTarget | null;
  instructorSection: InstructorSection;
  onInstructorNavigate: (s: InstructorSection) => void;
  adminSection: AdminSection;
  onAdminNavigate: (s: AdminSection) => void;
}) {
  if (role === 'student') {
    return (
      <StudentPortal
        section={studentSection}
        onNavigate={onStudentNavigate}
        searchTarget={studentSearchTarget}
      />
    );
  }
  if (role === 'instructor') {
    return <InstructorPortal section={instructorSection} onNavigate={onInstructorNavigate} />;
  }
  if (role === 'admin' || role === 'super_admin') {
    return <AdminPortal section={adminSection} onNavigate={onAdminNavigate} />;
  }
  return (
    <div className="p-8 border border-red-800/60 bg-red-950/30 rounded-lg text-sm text-red-200">
      Access restricted. Your account role is not authorized for this portal.
    </div>
  );
}
