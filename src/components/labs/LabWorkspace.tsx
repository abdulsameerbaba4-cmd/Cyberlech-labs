import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Info, Play, RotateCcw, ShieldCheck, Square, Terminal } from 'lucide-react';
import type { LabEnvironmentKey, LabSession, LabTemplate, PublicUser } from '../../types/domain';
import { useAuth } from '../../context/AuthContext';
import { useRealtime } from '../../context/RealtimeContext';
import { ApiError, apiRequest } from '../../lib/api';
import { FeedbackBanner, InlineMeta, Panel } from '../ui/Primitives';
import { LabMentorSidebar } from './LabMentorSidebar';

interface TerminalLine {
  id: string;
  kind: 'cmd' | 'out' | 'sys';
  text: string;
}

const LAB_QUICK_COMMANDS: Record<LabEnvironmentKey, string[]> = {
  terminal: ['help', 'ls', 'cat alerts.log', 'netstat', 'nmap', 'clear'],
  networking_firewall: [
    'help',
    'ufw status verbose',
    'iptables -L -n -v',
    'cat firewall.log',
    'tcpdump -i eth0',
    'ip route',
    'clear',
  ],
  cisco_packet: [
    'help',
    'show vlan brief',
    'show ip int brief',
    'show access-lists',
    'show ip route',
    'packet-trace',
    'clear',
  ],
  wireshark_pcap: [
    'help',
    'capinfos capture.pcap',
    'tshark -r capture.pcap',
    'tshark dns',
    'tshark http',
    'tshark syn',
    'tshark smb',
    'follow-tcp-stream 12',
    'tshark stats',
    'clear',
  ],
  nmap_recon: [
    'help',
    'nmap -sn 10.24.0.0/24',
    'nmap -sV 10.24.0.25',
    'nmap -sS 10.24.0.30',
    'nmap -p- 10.24.0.30',
    'nmap -O 10.24.0.25',
    'nmap --script vuln 10.24.0.25',
    'clear',
  ],
  crowdstrike_edr: [
    'help',
    'falcon-detections',
    'falcon-ps',
    'fql-query',
    'rtr-connect',
    'falcon-contain',
    'clear',
  ],
  sophos_xdr: [
    'help',
    'sophos-heartbeat',
    'cryptoguard-status',
    'sophos-xg logs',
    'sophos-atp events',
    'intercept-x isolate',
    'clear',
  ],
  nextgen_firewall: [
    'help',
    'ngfw-appid status',
    'ngfw-tls decrypt-log',
    'ztna-policy audit',
    'cloud-iam check',
    'k8s-runtime alerts',
    'clear',
  ],
  malware_analysis: [
    'help',
    'pe-headers',
    'iat-inspect',
    'strings-scan',
    'yara-match',
    'sandbox-run',
    'clear',
  ],
  kali: ['help', 'ls', 'nmap', 'netstat', 'whoami', 'clear'],
  ubuntu: ['help', 'ls', 'cat auth.log', 'ps', 'netstat', 'clear'],
  windows: ['help', 'ls', 'get-process', 'netstat', 'cat alerts.log', 'clear'],
  web_api: [
    'help',
    'curl -I https://portal.example',
    'jwt-decode token.txt',
    'test-idor /api/users/2',
    'headers-check',
    'clear',
  ],
  soc: ['help', 'ls', 'cat alerts.log', 'cat dns_queries.txt', 'netstat', 'clear'],
  forensics: ['help', 'ls', 'sha256sum', 'ps', 'netstat', 'clear'],
};

const LAB_PRACTICE_GUIDE: Record<LabEnvironmentKey, string[]> = {
  terminal: [
    '1. Click Start Lab to power on the simulated POSIX shell.',
    '2. Run `ls` and `cat alerts.log` to practice reading incident logs.',
    '3. Run `netstat` to inspect suspicious outbound connections.',
  ],
  networking_firewall: [
    '1. Run `ufw status verbose` or `iptables -L -n -v` to spot overly permissive ports.',
    '2. Run `cat firewall.log` to identify blocked vs allowed external IPs.',
    '3. Run `tcpdump -i eth0` and `ip route` to trace shadow DNS leaks (CASE-PKT-108).',
  ],
  cisco_packet: [
    '1. Run `show vlan brief` to find which port sits on unauthorized VLAN 40 (CASE-NET-101).',
    '2. Run `show access-lists` and `packet-trace` to see why Telnet port 23 is permitted.',
    '3. Run `show ip int brief` and `show ip route` to inspect disabled interfaces and static routes.',
  ],
  wireshark_pcap: [
    '1. Run `capinfos capture.pcap` and `tshark stats` to review packet counts and protocols.',
    '2. Run `tshark http` and `follow-tcp-stream 12` to spot exposed credentials (`svc_portal`).',
    '3. Run `tshark dns`, `tshark syn`, and `tshark smb` to investigate DNS tunneling and SMB lateral movement (CASE-WSH-215 & CASE-WSH-220).',
  ],
  nmap_recon: [
    '1. Run `nmap -sn 10.24.0.0/24` to sweep live hosts across the lab subnet.',
    '2. Run `nmap -sV 10.24.0.25` and `nmap --script vuln 10.24.0.25` to inspect exposed services & CVEs (CASE-NMP-230).',
    '3. Run `nmap -sS 10.24.0.30` and `nmap -p- 10.24.0.30` to detect filtered ports and high-port listeners (CASE-NMP-235).',
  ],
  crowdstrike_edr: [
    '1. Run `falcon-detections` to obtain the Sensor AID and high-severity IOA tactic (CASE-EDR-401).',
    '2. Run `falcon-ps` to trace the winword -> mshta -> rundll32 MiniDump tree.',
    '3. Run `fql-query` and `falcon-contain` to inspect C2 egress and isolate the host.',
  ],
  sophos_xdr: [
    '1. Run `sophos-heartbeat` to spot which server is broadcasting a RED Security Heartbeat (CASE-SPH-402).',
    '2. Run `cryptoguard-status` to identify the unsigned ransomware process stopped by Intercept X.',
    '3. Run `sophos-xg logs` and `sophos-atp events` to verify lateral SMB & C2 drops.',
  ],
  nextgen_firewall: [
    '1. Run `ngfw-appid status` to spot Layer-7 `ssh-over-tls` disguised inside port 443 (CASE-NGFW-405).',
    '2. Run `ztna-policy audit` and `cloud-iam check` to detect MFA-bypassed IAM role assumption.',
    '3. Run `k8s-runtime alerts` to inspect Kubernetes `/var/run/docker.sock` and CI/CD alerts (CASE-XDR-410).',
  ],
  malware_analysis: [
    '1. Run `pe-headers` and `yara-match` to identify packed sections and YARA hits (CASE-MAL-420).',
    '2. Run `iat-inspect` and `strings-scan` to spot injection APIs and embedded C2 strings.',
    '3. Run `sandbox-run` to observe process hollowing, mutex creation, and dynamic C2 callbacks.',
  ],
  kali: [
    '1. Run `nmap` to practice reading open TCP port discovery output.',
    '2. Run `ls` to view synthetic target scope and web header logs.',
  ],
  ubuntu: [
    '1. Run `cat auth.log` to trace SSH logins and sudo command execution (CASE-DFIR-209).',
    '2. Run `ps` and `netstat` to inspect active processes and listening sockets.',
  ],
  windows: [
    '1. Run `get-process` to spot suspicious PowerShell parent-child trees.',
    '2. Run `netstat` to locate active outbound C2 sockets (CASE-SOC-104).',
  ],
  web_api: [
    '1. Run `jwt-decode token.txt` to inspect an insecure `alg: none` JWT token.',
    '2. Run `curl -I https://portal.example` and `headers-check` to audit HTTP security headers.',
  ],
  soc: [
    '1. Run `cat alerts.log` to check periodic C2 beacons and source IPs (CASE-SOC-104).',
    '2. Run `cat dns_queries.txt` to inspect encoded TXT queries.',
  ],
  forensics: [
    '1. Run `sha256sum` to verify chain-of-custody evidence digests.',
    '2. Run `ps` and `netstat` to inspect volatile memory artifacts (CASE-IR-312).',
  ],
};

function formatTimer(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function LabWorkspace({
  templates,
  initialLabKey,
  onLabStarted,
}: {
  templates: LabTemplate[];
  initialLabKey?: LabEnvironmentKey;
  onLabStarted?: (labKey: LabEnvironmentKey) => void;
}) {
  const { user, updateUserState } = useAuth();
  const { subscribe } = useRealtime();
  const [selectedKey, setSelectedKey] = useState<LabEnvironmentKey>(
    initialLabKey && templates.some((t) => t.key === initialLabKey)
      ? initialLabKey
      : templates[0]?.key || 'terminal',
  );
  const [session, setSession] = useState<LabSession | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [togglingComplete, setTogglingComplete] = useState(false);
  const [mentorOpen, setMentorOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [commandInput, setCommandInput] = useState('');
  const [lines, setLines] = useState<TerminalLine[]>([
    {
      id: 'init-1',
      kind: 'sys',
      text: 'Demonstration Lab Simulation Shell ready. Select a lab and click Start Lab.',
    },
  ]);

  const terminalEndRef = useRef<HTMLDivElement | null>(null);
  const activeTemplate = templates.find((t) => t.key === selectedKey) || templates[0];

  useEffect(() => {
    if (initialLabKey && templates.some((t) => t.key === initialLabKey)) {
      setSelectedKey(initialLabKey);
    }
  }, [initialLabKey, templates]);

  useEffect(() => {
    let active = true;
    async function loadSession() {
      try {
        const res = await apiRequest<{ session: LabSession | null }>(
          `/api/labs/session/${selectedKey}`,
        );
        if (!active) return;
        setSession(res.session);
        setRemainingSeconds(res.session?.remainingSeconds || 0);
      } catch {
        // Ignore transient load error
      }
    }
    void loadSession();

    const unsubscribe = subscribe((event) => {
      if (
        event.type === 'lab:updated' &&
        event.payload?.templateKey === selectedKey &&
        event.payload?.userId === user?.id
      ) {
        void loadSession();
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [selectedKey, subscribe, user?.id]);

  useEffect(() => {
    if (!session || session.state !== 'running') return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setSession((cur) => (cur ? { ...cur, state: 'stopped', remainingSeconds: 0 } : cur));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session]);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines]);

  const handleLifecycle = async (action: 'start' | 'stop' | 'reset') => {
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ session: LabSession | null }>('/api/labs/session', {
        method: 'POST',
        body: JSON.stringify({ templateKey: selectedKey, action }),
      });
      setSession(res.session);
      setRemainingSeconds(res.session?.remainingSeconds || 0);

      const stamp = new Date().toLocaleTimeString();
      if (action === 'start' || action === 'reset') {
        if (action === 'start') {
          onLabStarted?.(selectedKey);
        }
        setLines((prev) => [
          ...(action === 'reset' ? [] : prev),
          {
            id: `${Date.now()}-sys`,
            kind: 'sys',
            text: `[${stamp}] Simulated ${activeTemplate?.title || selectedKey} ${action === 'reset' ? 'reset' : 'started'}. Click any quick command above or type "help".`,
          },
        ]);
      } else if (action === 'stop') {
        setLines((prev) => [
          ...prev,
          {
            id: `${Date.now()}-stop`,
            kind: 'sys',
            text: `[${stamp}] Simulated lab session stopped.`,
          },
        ]);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update lab session.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleComplete = async () => {
    setError(null);
    setTogglingComplete(true);
    try {
      const res = await apiRequest<{ completed: boolean; user: PublicUser }>(
        `/api/student/labs/${selectedKey}/complete`,
        { method: 'POST' },
      );
      updateUserState(res.user);
      const stamp = new Date().toLocaleTimeString();
      setLines((prev) => [
        ...prev,
        {
          id: `${Date.now()}-complete`,
          kind: 'sys',
          text: res.completed
            ? `[${stamp}] Marked ${activeTemplate?.title || selectedKey} complete (+25 pts). Progress updated on Learning Dashboard.`
            : `[${stamp}] Unmarked ${activeTemplate?.title || selectedKey} completion.`,
        },
      ]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update lab completion status.');
    } finally {
      setTogglingComplete(false);
    }
  };

  const runCommand = async (cmdText: string) => {
    const trimmed = cmdText.trim();
    if (!trimmed) return;
    setCommandInput('');
    const promptPrefix =
      selectedKey === 'cisco_packet'
        ? 'RTR-EDGE-01#'
        : selectedKey === 'nmap_recon'
          ? 'recon-01:~$'
          : selectedKey === 'wireshark_pcap'
            ? 'tshark@pcap:~$'
            : selectedKey === 'crowdstrike_edr'
              ? 'falcon-rtr>'
              : selectedKey === 'sophos_xdr'
                ? 'sophos-xg#'
                : selectedKey === 'nextgen_firewall'
                  ? 'ngfw-pa01>'
                  : selectedKey === 'malware_analysis'
                    ? 'malware-box:~$'
                    : `analyst-sim@${selectedKey}:~$`;

    setLines((prev) => [
      ...prev,
      { id: `${Date.now()}-cmd`, kind: 'cmd', text: `${promptPrefix} ${trimmed}` },
    ]);

    try {
      const res = await apiRequest<{ output: string[]; clear?: boolean }>('/api/labs/command', {
        method: 'POST',
        body: JSON.stringify({ templateKey: selectedKey, command: trimmed }),
      });
      if (res.clear) {
        setLines([]);
        return;
      }
      setLines((prev) => [
        ...prev,
        ...res.output.map((line, i) => ({
          id: `${Date.now()}-out-${i}`,
          kind: 'out' as const,
          text: line,
        })),
      ]);
    } catch (err) {
      setLines((prev) => [
        ...prev,
        {
          id: `${Date.now()}-err`,
          kind: 'sys',
          text: err instanceof ApiError ? err.message : 'Command execution failed.',
        },
      ]);
    }
  };

  const isRunning = session?.state === 'running';
  const isLabCompleted = Boolean(user?.completedLabKeys?.includes(selectedKey));
  const quickCommands = LAB_QUICK_COMMANDS[selectedKey] || LAB_QUICK_COMMANDS.terminal;
  const practiceSteps = LAB_PRACTICE_GUIDE[selectedKey] || LAB_PRACTICE_GUIDE.terminal;

  return (
    <div className="space-y-6">
      {/* Explicit Simulation Disclaimer */}
      <div className="border border-cyan-800/60 bg-cyan-950/25 rounded-lg px-4 py-3.5 flex items-start gap-3 text-xs sm:text-sm text-cyan-100">
        <Info className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
        <div>
          <span className="font-semibold">Demonstration Lab Simulation Mode:</span>{' '}
          These {templates.length} workspaces simulate Browser Terminal, Networking &amp; Firewall, Cisco Packet Network, Wireshark PCAP, Nmap Recon &amp; Scanning, CrowdStrike Falcon EDR, Sophos XDR &amp; XG Firewall, Next-Gen Firewall &amp; Zero Trust, Malware Analysis, Kali, Ubuntu, Windows, Web &amp; API, SOC, and Digital Forensics commands using synthetic outputs. No live container, malware sample, or external EDR tenant is connected.
        </div>
      </div>

      {error ? <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} /> : null}

      {/* Environment Selector Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {templates.map((tpl) => {
          const selected = tpl.key === selectedKey;
          return (
            <button
              key={tpl.key}
              type="button"
              onClick={() => setSelectedKey(tpl.key)}
              className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                selected
                  ? 'bg-cyan-500/12 border-cyan-500/50 text-slate-100'
                  : 'bg-[#0F172A] border-slate-800/80 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              <div className="text-xs font-medium truncate">{tpl.title}</div>
              <div className="mt-1 text-[11px] text-slate-500 truncate">{tpl.osFamily}</div>
            </button>
          );
        })}
      </div>

      {activeTemplate ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Control, Guided Practice & Specs Deck */}
          <Panel
            className={`${mentorOpen ? 'lg:col-span-4 xl:col-span-3' : 'lg:col-span-4'} p-5 space-y-5`}
          >
            <div>
              <InlineMeta items={[activeTemplate.osFamily, `${activeTemplate.defaultDurationMinutes} min default`]} />
              <h2 className="mt-2 text-lg font-semibold text-slate-100">{activeTemplate.title}</h2>
              <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
                {activeTemplate.description}
              </p>
            </div>

            <div className="pt-4 border-t border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Simulation State</span>
                <span className={`font-medium ${isRunning ? 'text-emerald-400' : 'text-slate-400'}`}>
                  {isRunning ? 'Running (Simulated)' : session?.state === 'stopped' ? 'Stopped' : 'Idle'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Session Timer
                </span>
                <span className="font-mono text-base font-semibold tabular-nums text-cyan-300">
                  {formatTimer(remainingSeconds)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2">
              <button
                type="button"
                disabled={busy || isRunning}
                onClick={() => handleLifecycle('start')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Start Lab
              </button>
              <button
                type="button"
                disabled={busy || !isRunning}
                onClick={() => handleLifecycle('stop')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-slate-200 hover:border-red-500/60 hover:text-red-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                Stop Lab
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleLifecycle('reset')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-slate-200 hover:border-cyan-500/60 hover:text-cyan-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Lab
              </button>
            </div>

            <button
              type="button"
              disabled={togglingComplete}
              onClick={() => void handleToggleComplete()}
              className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                isLabCompleted
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-[#080E1A] border-slate-700 text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {isLabCompleted ? 'Lab Completed (+25 pts)' : 'Mark Lab Complete (+25 pts)'}
            </button>

            {/* Beginner Guided Practice Steps */}
            <div className="p-3.5 rounded-lg bg-[#080E1A] border border-cyan-500/25 space-y-2">
              <div className="text-xs font-semibold text-cyan-300">Guided Practice Tasks</div>
              <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                {practiceSteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-slate-800/80">
              <div className="text-xs font-medium text-slate-300">Simulated Tooling Manifest</div>
              <div className="mt-2 text-xs font-mono text-slate-400 leading-relaxed">
                {activeTemplate.preinstalledTools.join(' · ')}
              </div>
            </div>
          </Panel>

          {/* Simulated Browser Terminal */}
          <Panel
            className={`${mentorOpen ? 'lg:col-span-8 xl:col-span-5' : 'lg:col-span-8'} overflow-hidden flex flex-col`}
          >
            <div className="px-4 py-3 border-b border-slate-800/80 bg-[#080E1A] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs font-mono text-slate-300">
                <Terminal className="w-4 h-4 text-cyan-400" />
                <span>{selectedKey}-sandbox (Simulated Console)</span>
              </div>
              <button
                type="button"
                onClick={() => setMentorOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mentorOpen
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {mentorOpen ? 'Lab Mentor Open' : 'Open Lab Mentor'}
              </button>
              <div className="w-full flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/60">
                {quickCommands.map((quickCmd) => (
                  <button
                    key={quickCmd}
                    type="button"
                    onClick={() => runCommand(quickCmd)}
                    className="px-2.5 py-1 text-[11px] font-mono rounded bg-slate-900 border border-slate-800 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {quickCmd}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-[380px] overflow-y-auto overflow-x-auto p-4 bg-[#060B14] font-mono text-xs space-y-1.5">
              {lines.map((line) => (
                <div
                  key={line.id}
                  className={
                    line.kind === 'cmd'
                      ? 'text-cyan-300 font-medium'
                      : line.kind === 'sys'
                        ? 'text-emerald-400'
                        : 'text-slate-300 whitespace-pre-wrap'
                  }
                >
                  {line.text}
                </div>
              ))}
              <div ref={terminalEndRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runCommand(commandInput);
              }}
              className="px-4 py-3 border-t border-slate-800/80 bg-[#080E1A] flex items-center gap-3"
            >
              <span className="font-mono text-xs text-cyan-400 shrink-0">
                {selectedKey === 'cisco_packet'
                  ? 'RTR-EDGE-01#'
                  : selectedKey === 'nmap_recon'
                    ? 'recon-01:~$'
                    : selectedKey === 'wireshark_pcap'
                      ? 'tshark@pcap:~$'
                      : selectedKey === 'crowdstrike_edr'
                        ? 'falcon-rtr>'
                        : selectedKey === 'sophos_xdr'
                          ? 'sophos-xg#'
                          : selectedKey === 'nextgen_firewall'
                            ? 'ngfw-pa01>'
                            : selectedKey === 'malware_analysis'
                              ? 'malware-box:~$'
                              : `analyst-sim@${selectedKey}:~$`}
              </span>
              <input
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder={
                  isRunning
                    ? `Type command or click quick chips above (e.g. ${quickCommands[1] || 'help'})...`
                    : 'Click Start Lab to activate the simulated console'
                }
                className="flex-1 bg-transparent text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium rounded bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Run
              </button>
            </form>
          </Panel>

          {/* AI-Powered Lab Mentor Sidebar */}
          {mentorOpen ? (
            <div className="lg:col-span-12 xl:col-span-4">
              <LabMentorSidebar
                template={activeTemplate}
                recentTerminalLines={lines.slice(-18).map((l) => l.text)}
                onClose={() => setMentorOpen(false)}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
