import React, { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Cpu,
  KeyRound,
  Lock,
  Phone,
  Shield,
  ShieldAlert,
  Terminal,
  UserCheck,
} from 'lucide-react';
import type { PublicUser, UserRole } from '../../types/domain';
import { useAuth } from '../../context/AuthContext';
import { ApiError, apiRequest } from '../../lib/api';
import { FeedbackBanner, InlineMeta, Panel } from '../ui/Primitives';

export interface DemoAccountSummary {
  id: string;
  name: string;
  role: UserRole;
  organization: string;
  isDemo: boolean;
}

export function AuthPortalView({
  initialTab = 'student',
  demoAccounts,
  onBack,
}: {
  initialTab?: 'student' | 'admin';
  demoAccounts: DemoAccountSummary[];
  onBack: () => void;
}) {
  const { setSession, bootstrap } = useAuth();
  const isRestrictedAdminRoute = initialTab === 'admin';

  // Student login state (Name & Phone Number)
  const [studentName, setStudentName] = useState('');
  const [studentPhone, setStudentPhone] = useState('');

  // Restricted Administrator login state (only rendered on /#admin or /?portal=admin)
  const [adminName, setAdminName] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const studentDemo = demoAccounts.find((a) => a.role === 'student');
  const needsAdminSetup =
    bootstrap !== null &&
    !bootstrap.adminPasscodeRequired &&
    !bootstrap.adminAccountPasswordConfigured;

  const handleStudentLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: PublicUser; token: string }>('/api/auth/checkin', {
        method: 'POST',
        body: JSON.stringify({ name: studentName, phoneNumber: studentPhone }),
      });
      setSession(res.user, res.token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to enter student portal.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const endpoint = needsAdminSetup ? '/api/auth/admin-setup' : '/api/auth/admin-login';
      const res = await apiRequest<{ user: PublicUser; token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ name: adminName, password: adminPassword }),
      });
      setSession(res.user, res.token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to enter administrator console.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoStudent = async (accountId: string) => {
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: PublicUser; token: string }>('/api/auth/demo-session', {
        method: 'POST',
        body: JSON.stringify({ userId: accountId }),
      });
      setSession(res.user, res.token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start sample student session.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060B14] text-slate-100 flex flex-col relative overflow-hidden">
      {/* Subtle tactical cybersecurity backdrop grid & radial accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-30"
        style={{
          backgroundImage:
            'radial-gradient(circle at 18% 18%, rgba(6, 182, 212, 0.16), transparent 42%), radial-gradient(circle at 82% 80%, rgba(16, 185, 129, 0.12), transparent 40%), linear-gradient(to right, rgba(30, 41, 59, 0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(30, 41, 59, 0.35) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 100% 100%, 48px 48px, 48px 48px',
        }}
      />

      <header className="relative z-10 border-b border-slate-800/80 bg-[#060B14]/90 backdrop-blur-sm">
        <div className="px-6 py-4 flex items-center justify-between gap-6 max-w-6xl w-full mx-auto">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Academy Overview
          </button>
          <div className="flex items-center gap-2 text-sm sm:text-base font-display font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            <Shield className="w-4 h-4 text-cyan-400" />
            <span>TGMSC &amp; CCC Cybersecurity Labs</span>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-5xl w-full mx-auto px-6 py-10 sm:py-14 flex items-center">
        {!isRestrictedAdminRoute ? (
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            {/* Left Cybersecurity Readiness Context */}
            <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-8 rounded-xl border border-slate-800/80 bg-[#0B1220]/90 space-y-6">
              <div className="space-y-4">
                <InlineMeta items={['Cyber Defense Academy', 'Student Access Portal']} />
                <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-100 leading-tight">
                  Learn. Practice. Investigate. Defend.
                </h1>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Enter your training workspace to solve simulated cyber incidents, practice live CLI workflows, and track your domain progress across your cohort.
                </p>
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-800/80">
                <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-400">
                  Active Simulation Environments
                </div>
                <div className="grid grid-cols-1 gap-2.5 text-xs text-slate-300">
                  <div className="flex items-center gap-2.5 p-2.5 rounded-md bg-[#060B14] border border-slate-800/80">
                    <ShieldAlert className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>CrowdStrike Falcon EDR &amp; Sophos XDR Labs</span>
                  </div>
                  <div className="flex items-center gap-2.5 p-2.5 rounded-md bg-[#060B14] border border-slate-800/80">
                    <Cpu className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Next-Gen Firewall, Zero Trust &amp; Malware Analysis</span>
                  </div>
                  <div className="flex items-center gap-2.5 p-2.5 rounded-md bg-[#060B14] border border-slate-800/80">
                    <Activity className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>Cisco Packet Network, SOC SIEM &amp; DFIR Cases</span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono text-slate-500">
                <span>AI Lab Mentor Enabled</span>
                <span>Auto-Saved Case Drafts</span>
              </div>
            </div>

            {/* Right Clean Student Sign-In Form (No Admin Login shown) */}
            <Panel className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-6 bg-[#0F172A]/95 border-slate-800">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-cyan-400">
                  <BookOpen className="w-4 h-4" />
                  <span>Student Check-In</span>
                </div>
                <h2 className="text-2xl font-display font-semibold text-slate-100">
                  Open Your Student Workspace
                </h2>
                <p className="text-sm text-slate-400">
                  Sign in with your full name and phone number. Your case answers, hint progress, and completed labs auto-save automatically.
                </p>
              </div>

              {error ? (
                <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />
              ) : null}

              <form onSubmit={handleStudentLogin} className="space-y-4">
                <div>
                  <label
                    htmlFor="student-login-name"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Student Full Name
                  </label>
                  <input
                    id="student-login-name"
                    type="text"
                    required
                    minLength={2}
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#060B14] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label
                    htmlFor="student-login-phone"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Phone Number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="student-login-phone"
                      type="tel"
                      required
                      value={studentPhone}
                      onChange={(e) => setStudentPhone(e.target.value)}
                      placeholder="+1 555 019 4820"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono rounded-md bg-[#060B14] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Used to identify your cohort workspace across sessions.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <UserCheck className="w-4 h-4" />
                    {busy ? 'Entering Student Portal...' : 'Enter Student Portal'}
                  </button>

                  {studentDemo ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDemoStudent(studentDemo.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-slate-200 hover:border-cyan-500/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                      Try Sample Student
                    </button>
                  ) : null}
                </div>
              </form>
            </Panel>
          </div>
        ) : (
          /* Direct /#admin restricted console view — never linked or surfaced on the public student login page */
          <div className="max-w-lg w-full mx-auto">
            <Panel className="p-6 sm:p-8 space-y-6 bg-[#0F172A]/95 border-emerald-500/30">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400">
                  <Lock className="w-4 h-4" />
                  <span>Restricted Operations Console</span>
                </div>
                <h1 className="text-2xl font-display font-semibold text-slate-100">
                  Administrator Sign-In
                </h1>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {needsAdminSetup
                    ? 'First-Run Admin Setup: Create an administrator username and strong password to secure the console.'
                    : 'Sign in with verified administrator credentials to review student submissions, answer keys, and lab templates.'}
                </p>
              </div>

              {error ? (
                <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />
              ) : null}

              <form onSubmit={handleAdminLogin} className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-login-name"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Administrator Username
                  </label>
                  <input
                    id="admin-login-name"
                    type="text"
                    required
                    minLength={2}
                    autoComplete="username"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Enter administrator username"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#060B14] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-login-code"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    {bootstrap?.adminPasscodeRequired && !bootstrap?.adminAccountPasswordConfigured
                      ? 'Administrator Access Code'
                      : 'Password'}
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="admin-login-code"
                      type="password"
                      required
                      minLength={needsAdminSetup ? 8 : 1}
                      autoComplete={needsAdminSetup ? 'new-password' : 'current-password'}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder={
                        needsAdminSetup
                          ? 'Choose a strong password (8+ chars, upper/lower + number or symbol)'
                          : 'Enter administrator password'
                      }
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono rounded-md bg-[#060B14] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-md bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Shield className="w-4 h-4" />
                    {busy
                      ? 'Verifying Credentials...'
                      : needsAdminSetup
                        ? 'Create & Enter Admin Console'
                        : 'Sign In as Administrator'}
                  </button>
                </div>
              </form>
            </Panel>
          </div>
        )}
      </main>
    </div>
  );
}
