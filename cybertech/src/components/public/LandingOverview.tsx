import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Cpu,
  FolderSearch,
  Phone,
  Shield,
  ShieldAlert,
  Terminal,
  UserCheck,
} from 'lucide-react';
import type { LabTemplate, LearningTrack, PublicUser } from '../../types/domain';
import { useAuth } from '../../context/AuthContext';
import { ApiError, apiRequest } from '../../lib/api';
import type { DemoAccountSummary } from '../auth/AuthPortalView';
import { FeedbackBanner, InlineMeta, Panel } from '../ui/Primitives';

export function LandingOverview({
  tracks,
  labTemplates,
  counts,
  demoAccounts,
  onOpenAuth,
  onStartDemo,
}: {
  tracks: LearningTrack[];
  labTemplates: LabTemplate[];
  counts: { courses: number; challenges: number; cases: number };
  demoAccounts: DemoAccountSummary[];
  onOpenAuth: (tab?: 'student' | 'admin') => void;
  onStartDemo: (userId: string) => void;
}) {
  const { setSession } = useAuth();
  const [name, setName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const studentDemo = demoAccounts.find((a) => a.role === 'student');

  const handleQuickStudentLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: PublicUser; token: string }>('/api/auth/checkin', {
        method: 'POST',
        body: JSON.stringify({ name, phoneNumber }),
      });
      setSession(res.user, res.token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to enter student portal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060B14] text-slate-100 relative overflow-hidden">
      {/* Subtle tactical cybersecurity grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(circle at 14% 12%, rgba(6, 182, 212, 0.16), transparent 38%), radial-gradient(circle at 86% 24%, rgba(16, 185, 129, 0.12), transparent 36%), linear-gradient(to right, rgba(30, 41, 59, 0.32) 1px, transparent 1px), linear-gradient(to bottom, rgba(30, 41, 59, 0.32) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 100% 100%, 56px 56px, 56px 56px',
        }}
      />

      {/* 3-Zone Top Bar Contract (Student Access Only) */}
      <header className="border-b border-slate-800/80 bg-[#060B14]/95 sticky top-0 z-30 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2 text-base sm:text-lg font-display font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            <Shield className="w-4 h-4 text-cyan-400" />
            <span>TGMSC &amp; CCC Cybersecurity Labs</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
            <a href="#tracks" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Tracks
            </a>
            <a href="#investigation" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Case Centre
            </a>
            <a href="#labs" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Lab Sandboxes
            </a>
            <a href="#practice" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Student Portal
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('student')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Student Sign In
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="relative z-10 max-w-7xl mx-auto px-6 py-10 space-y-16">
        {/* Hero Split with Cybersecurity Student Check-In */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <InlineMeta items={['TGMSC & CCC Cybersecurity Labs', 'Cyber Defense & XDR Academy']} />
              <h1 className="mt-4 text-4xl sm:text-5xl font-display font-bold tracking-tight text-slate-100 leading-tight text-balance">
                Learn. Practice. Investigate. Defend.
              </h1>
              <p className="mt-4 text-base text-slate-300 leading-relaxed max-w-xl">
                Master CrowdStrike Falcon EDR, Sophos XDR, Malware Analysis, Next-Gen Firewalls, Cisco Packet Networks, and SOC Forensics inside interactive browser labs.
              </p>

              {/* Dedicated Student Login Card */}
              <div className="mt-6 p-5 sm:p-6 rounded-xl bg-[#0F172A]/95 border border-cyan-500/25 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
                  <div className="flex items-center gap-2 text-xs font-semibold text-cyan-400">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Student Portal Access</span>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-400">
                    Auto-Saved Progress
                  </span>
                </div>

                {error ? (
                  <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />
                ) : null}

                <form onSubmit={handleQuickStudentLogin} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="hero-name" className="block text-xs font-medium text-slate-300 mb-1">
                        Student Full Name
                      </label>
                      <input
                        id="hero-name"
                        type="text"
                        required
                        minLength={2}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Enter your name"
                        className="w-full px-3 py-2 text-sm rounded-md bg-[#060B14] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                    <div>
                      <label htmlFor="hero-phone" className="block text-xs font-medium text-slate-300 mb-1">
                        Phone Number
                      </label>
                      <div className="relative">
                        <Phone className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          id="hero-phone"
                          type="tel"
                          required
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          placeholder="+1 555 019 4820"
                          className="w-full pl-8 pr-3 py-2 text-sm font-mono rounded-md bg-[#060B14] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    {studentDemo ? (
                      <button
                        type="button"
                        onClick={() => onStartDemo(studentDemo.id)}
                        className="text-xs text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
                      >
                        Try Sample Student ({studentDemo.name})
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">
                        Instant access to labs &amp; case studies.
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4" />
                      {busy ? 'Opening Portal...' : 'Enter Student Portal'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-800/80 grid grid-cols-3 gap-6 tabular-nums">
              <div>
                <div className="text-2xl font-mono font-semibold text-cyan-400">06</div>
                <div className="mt-1 text-xs text-slate-400">Learning Tracks</div>
              </div>
              <div>
                <div className="text-2xl font-mono font-semibold text-slate-100">{labTemplates.length}</div>
                <div className="mt-1 text-xs text-slate-400">Simulated Lab Sandboxes</div>
              </div>
              <div>
                <div className="text-2xl font-mono font-semibold text-emerald-400">
                  {counts.challenges + counts.cases}
                </div>
                <div className="mt-1 text-xs text-slate-400">Challenges &amp; Cases</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[280px] rounded-xl overflow-hidden border border-slate-800/80 bg-[#0F172A]">
              <img
                src="/src/assets/images/hero_cyber_operations_1796325336604.jpg"
                alt="Cybersecurity analysts collaborating at dual-monitor training workstations"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover lg:h-full"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#060B14]/95 via-[#060B14]/30 to-transparent flex items-end p-6">
                <div className="space-y-1">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-400">
                    Next-Gen SOC &amp; Lab Operations
                  </div>
                  <div className="text-xs text-slate-200">
                    CrowdStrike Falcon · Sophos Intercept X · Malware Analysis · Next-Gen Firewall · Cisco Packet Network · DFIR
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6 Learning Tracks */}
        <section id="tracks" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <h2 className="text-2xl font-display font-semibold text-slate-100">
                Six Core Learning Tracks
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Step-by-step cybersecurity curriculum from Cisco networking and firewalls to EDR, malware triage, and incident response.
              </p>
            </div>
            <InlineMeta items={['Beginner to Advanced', 'Guided Practice Mode']} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {tracks.map((track) => (
              <Panel key={track.id} className="p-6 flex flex-col justify-between hover:border-slate-700 transition-colors">
                <div>
                  <InlineMeta items={[`Track 0${track.order}`, `${track.estimatedHours} hrs`]} />
                  <h3 className="mt-2.5 text-lg font-semibold text-slate-100">
                    {track.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-400 leading-relaxed">
                    {track.summary}
                  </p>
                </div>
                <div className="mt-5 pt-4 border-t border-slate-800/80 text-xs text-slate-400">
                  {track.focusAreas.join(' · ')}
                </div>
              </Panel>
            ))}
          </div>
        </section>

        {/* Case Investigation & Lab Sandboxes Overview */}
        <section id="investigation" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <Panel className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-cyan-400">
                <FolderSearch className="w-4 h-4" />
                <span>Case Investigation Centre</span>
              </div>
              <h2 className="mt-3 text-2xl font-display font-semibold text-slate-100">
                Real-World Style EDR, Malware, Networking &amp; SOC Cases
              </h2>
              <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
                Analyze CrowdStrike Falcon IOA trees, Sophos CryptoGuard &amp; XG logs, Malware PE/YARA dumps, Cisco router configs, and firewall traffic. Every case includes a Step-by-Step Solving Guide, Practice Answer Check, Three-Tier Hints, and auto-saved drafts.
              </p>
            </div>
            <div className="mt-6 pt-5 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-400">
              <div>
                <div className="font-medium text-slate-200">Auto-Saved Progress</div>
                <div className="mt-1">Answers, hint unlocks &amp; reports persist across page refresh</div>
              </div>
              <div>
                <div className="font-medium text-slate-200">Practice Answer Check</div>
                <div className="mt-1">Verify your findings step-by-step before final submission</div>
              </div>
              <div>
                <div className="font-medium text-slate-200">Visual Progress Charts</div>
                <div className="mt-1">Track solved cases &amp; strongest practice domain with pie charts</div>
              </div>
            </div>
          </Panel>

          <div id="labs" className="lg:col-span-5 relative rounded-lg overflow-hidden border border-slate-800/80 bg-[#0F172A]">
            <img
              src="/src/assets/images/banner_forensic_lab_1796325338209.jpg"
              alt="Enterprise server hardware and optical fiber patch cables"
              referrerPolicy="no-referrer"
              className="w-full h-48 object-cover"
            />
            <div className="p-6">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
                <Terminal className="w-4 h-4" />
                <span>Demonstration Lab Sandboxes</span>
              </div>
              <h3 className="mt-2 text-lg font-semibold text-slate-100">
                {labTemplates.length} Simulated Training Environments
              </h3>
              <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                Includes CrowdStrike Falcon EDR, Sophos XDR, Next-Gen Firewall, Malware Analysis, Cisco Packet Network, Wireshark PCAP, Kali, Ubuntu, Windows, SOC, and Digital Forensics.
              </p>
              <div className="mt-4 text-xs text-slate-300">
                {labTemplates.map((l) => l.title).join(' · ')}
              </div>
            </div>
          </div>
        </section>

        {/* Student Practice Experience Highlight (Zero Admin Login Exposed) */}
        <section id="practice" className="space-y-6">
          <div>
            <h2 className="text-2xl font-display font-semibold text-slate-100">
              Your Guided Student Training Workspace
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Sign in above to launch simulated sandboxes, track solved cases by security domain, and get Socratic AI Lab Mentor hints.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <Panel className="p-6 space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-cyan-400">
                <ShieldAlert className="w-4 h-4" />
                <span>Next-Gen EDR &amp; XDR</span>
              </div>
              <h3 className="text-base font-semibold text-slate-100">
                CrowdStrike, Sophos &amp; NGFW Labs
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Practice Falcon Real-Time Response, Sophos Synchronized Security Heartbeat, and Layer-7 App-ID deep inspection scenarios.
              </p>
            </Panel>

            <Panel className="p-6 space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
                <Cpu className="w-4 h-4" />
                <span>Malware &amp; Forensics</span>
              </div>
              <h3 className="text-base font-semibold text-slate-100">
                Static &amp; Dynamic Malware Triage
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Inspect packed PE sections, suspicious injection APIs, YARA signatures, and sandbox detonation logs safely in-browser.
              </p>
            </Panel>

            <Panel className="p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium text-cyan-400">
                  <Activity className="w-4 h-4" />
                  <span>Visual Analytics</span>
                </div>
                <h3 className="text-base font-semibold text-slate-100">
                  Domain &amp; Case Pie Charts
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Visualize your case completion rate and see which cybersecurity discipline you practice most on your Learning Dashboard.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenAuth('student')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors cursor-pointer"
              >
                Open Student Sign In
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </Panel>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-slate-800/80 py-6 px-6 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
        <span>TGMSC &amp; CCC Cybersecurity Labs · Learn. Practice. Investigate. Defend.</span>
        <span>Student Portal · Auto-Saved Case Progress · Simulated Lab Sandboxes</span>
      </footer>
    </div>
  );
}
