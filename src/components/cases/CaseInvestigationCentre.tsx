import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  HelpCircle,
  Lock,
  RotateCcw,
  Save,
  Search,
  Send,
  Sparkles,
  Terminal,
  Unlock,
} from 'lucide-react';
import type {
  InvestigationCase,
  LabEnvironmentKey,
  LearningTrack,
  Submission,
} from '../../types/domain';
import { ApiError, apiRequest } from '../../lib/api';
import {
  DifficultyText,
  EmptyState,
  FeedbackBanner,
  InlineMeta,
  Panel,
} from '../ui/Primitives';

const SAMPLE_MOCK_WALKTHROUGH: Record<
  string,
  { answers: Record<string, string>; report: string }
> = {
  'case-1': {
    answers: {
      q1: '10.24.18.42',
      q2: 'cdn-metrics-edge.example',
      q3: 'TelemetrySync',
    },
    report:
      'Initial Access & Execution: Inbound spoofed invoice Freight_Adjustment_8841.zip bypassed mail policy to j.hartman on FIN-WKSTN-08 (10.24.18.42). Explorer launched hidden PowerShell and created scheduled task TelemetrySync beaconing every 120s to cdn-metrics-edge.example (198.51.100.44:443). Containment: Isolate FIN-WKSTN-08 via EDR, block C2 domain/IP at perimeter proxy, remove TelemetrySync task, and rotate j.hartman credentials.',
  },
  'case-2': {
    answers: {
      q1: '/backup/deploy_notes.txt',
      q2: 'svc_deploy',
      q3: '/opt/scripts/sync_ledger.py',
    },
    report:
      'Timeline Reconstruction: External IP 203.0.113.77 retrieved exposed /backup/deploy_notes.txt at 23:04:11Z, authenticated via SSH as svc_deploy at 23:08:19Z, and ran sudo python3 /opt/scripts/sync_ledger.py at 23:10:02Z, altering /var/www/ledger/export.csv at 23:10:45Z. Containment: Remove exposed backup directory, restrict sudoers for svc_deploy, rotate SSH keys/passwords, and restore export.csv from verified hash snapshot.',
  },
  'case-3': {
    answers: {
      q1: 'CORP\\svc_backup_ops',
      q2: 'WinDefendSvcAux',
      q3: 'lsass.exe',
    },
    report:
      'Lateral Movement Scope: Compromised account CORP\\svc_backup_ops pivoted from JMP-01 (10.10.4.15) to FS-FIN-02 (10.10.8.20) over TCP 445 (SMB), installing remote service WinDefendSvcAux (EventID 7045). Memory analysis on JMP-01 confirmed PID 3104 (rundll32.exe) opened PROCESS_VM_READ on lsass.exe. Containment: Isolate JMP-01 and FS-FIN-02 VLAN segments, capture volatile memory before reboot, disable svc_backup_ops, and rotate privileged credentials.',
  },
  'case-4': {
    answers: {
      q1: 'Gi0/2',
      q2: '192.0.2.88',
      q3: '23',
    },
    report:
      'Network & Cisco Audit: Switchport Gi0/2 on SW-CORE-01 was assigned to unauthorized VLAN 40 (ROGUE_TEMP_TRUNK). Meanwhile, perimeter firewall log and Cisco Extended ACL 101 line 20 permitted external IP 192.0.2.88 on insecure Telnet port 23. Containment: Shut down or reassign Gi0/2 to isolated access VLAN, replace `permit tcp any any eq 23` with explicit deny in ACL 101, and block 192.0.2.88 at perimeter firewall.',
  },
  'case-5': {
    answers: {
      q1: 'GigabitEthernet0/1',
      q2: '172.16.99.2',
      q3: '198.51.100.99',
    },
    report:
      'Routing & Firewall Egress Findings: Interface GigabitEthernet0/1 on RTR-DIST-02 is administratively down and static route 10.50.0.0/16 points to rogue next-hop 172.16.99.2. Firewall NAT logs confirm internal host 10.50.4.19 is bypassing internal DNS (10.10.0.10) to external IP 198.51.100.99 over UDP port 53. Containment: Remove rogue static route, bring GigabitEthernet0/1 up after verification, and restrict outbound UDP/53 exclusively to 10.10.0.10.',
  },
  'case-6': {
    answers: {
      q1: 'cs-aid-7841-99a0',
      q2: 'comsvcs.dll',
      q3: 'sync-cloud-cdn.example',
    },
    report:
      'CrowdStrike Falcon EDR Findings: On EXEC-WIN11-04 (AID cs-aid-7841-99a0), winword.exe spawned mshta.exe and PowerShell, followed by rundll32.exe invoking comsvcs.dll,MiniDump against LSASS (blocked by Falcon IOA). FQL telemetry showed HTTPS connections to sync-cloud-cdn.example (198.51.100.77:443). Containment: Apply Falcon network containment, block C2 domain/IP, quarantine mem.dmp artifacts, and rotate cfo.exec credentials.',
  },
  'case-7': {
    answers: {
      q1: 'RED',
      q2: 'svchost_upd.exe',
      q3: '203.0.113.190',
    },
    report:
      'Sophos Intercept X & XG Firewall Findings: Sophos CryptoGuard terminated unsigned executable svchost_upd.exe on SRV-ERP-03 (10.30.12.25) and rolled back canary files while broadcasting a RED Security Heartbeat. Sophos XG Firewall automatically dropped lateral SMB (TCP 445) across VLAN 30 and blocked outbound C2 IP 203.0.113.190 via ATP. Containment: Keep SRV-ERP-03 isolated in Sophos Central, audit persistence keys, and verify clean backup recovery.',
  },
  'case-8': {
    answers: {
      q1: 'ssh-over-tls',
      q2: '10.18.5.44',
      q3: 'AdminDevopsTemp',
    },
    report:
      'Next-Gen Firewall & Zero Trust Findings: NGFW-PA-01 Layer-7 App-ID uncovered ssh-over-tls disguised over TCP port 443 from unmanaged host 10.18.5.44 (tunnel-relay-x.example), alongside a ZTNA posture failure (MFA bypassed). Cloud IAM telemetry confirmed unauthenticated AssumeRoleWithWebIdentity into AdminDevopsTemp. Containment: Block ssh-over-tls at App-ID policy, revoke temporary IAM credentials, enforce FIDO2 MFA on role trust policies, and quarantine 10.18.5.44.',
  },
  'case-9': {
    answers: {
      q1: 'eslint-telemetry-helper@1.4.2',
      q2: '/var/run/docker.sock',
      q3: 'registry-mirror-ci.example',
    },
    report:
      'Next-Gen DevSecOps Findings: CI/CD pipeline installed poisoned package eslint-telemetry-helper@1.4.2, exfiltrating GITHUB_TOKEN_SIM to registry-mirror-ci.example. Runtime telemetry flagged pod api-worker-7d9f mounting /var/run/docker.sock for potential container escape. Containment: Pin/remove compromised package, revoke CI tokens, block egress domain, and enforce Kubernetes Admission policy denying privileged hostPath socket mounts.',
  },
  'case-10': {
    answers: {
      q1: 'UPX1',
      q2: 'Win32_Dropper_Hollowing_Gen2',
      q3: 'Global\\Cyber_Mtx_9914',
    },
    report:
      'Malware Analysis Findings: Quarantined sample invoice_viewer.exe contains packed section UPX1 (entropy 7.92) and imports VirtualAllocEx, WriteProcessMemory, and CreateRemoteThread, matching YARA rule Win32_Dropper_Hollowing_Gen2. Dynamic detonation confirmed process hollowing into svchost.exe, mutex Global\\Cyber_Mtx_9914, dropped DLL svcupd.dll, and HTTPS C2 callback to 203.0.113.222 (payload-stage2.bad-telemetry.example). Containment: Block SHA-256 hash and C2 IP/domain across EDR & firewall, hunt mutex/DLL across endpoints.',
  },
  'case-11': {
    answers: {
      q1: '10.24.18.55',
      q2: 'svc_portal',
      q3: 'covert-c2.example',
    },
    report:
      'Wireshark PCAP Triage: Packet inspection confirmed host 10.24.18.55 transmitted plaintext HTTP POST credentials for svc_portal over TCP stream 12 to 198.51.100.84, followed by hex-encoded TXT DNS tunneling queries to covert-c2.example. Containment: Reset svc_portal credentials, isolate 10.24.18.55, enforce HTTPS, and block covert-c2.example at DNS resolver and perimeter firewall.',
  },
  'case-12': {
    answers: {
      q1: '198.51.100.74',
      q2: 'tcp.flags.syn==1 && tcp.flags.ack==0',
      q3: 'admin$',
    },
    report:
      'Wireshark SYN Scan & SMB Analysis: Frame inspection identified external IP 198.51.100.74 sending rapid half-open TCP SYN probes isolatable via display filter tcp.flags.syn==1 && tcp.flags.ack==0. Internal host 10.24.18.55 then opened SMB2 Tree Connect to \\\\fs-fin-02\\admin$ over port 445. Containment: Block 198.51.100.74 at perimeter firewall, restrict internal SMB TCP 445, and audit administrative share access.',
  },
  'case-13': {
    answers: {
      q1: '-sV',
      q2: '3306',
      q3: '2.4.49',
    },
    report:
      'Nmap Service Discovery Audit: Version detection (-sV) on 10.24.0.25 exposed an unencrypted MySQL instance listening on port 3306/tcp alongside Apache httpd 2.4.49 on port 80/tcp (vulnerable to path traversal CVE-2021-41773). Remediation: Upgrade Apache beyond 2.4.49 immediately and bind MySQL 3306 exclusively to localhost or private DB subnet.',
  },
  'case-14': {
    answers: {
      q1: 'filtered',
      q2: '-sS',
      q3: '9001',
    },
    report:
      'Nmap Stealth Scan & Firewall Audit: Stealth TCP SYN (-sS) probing against DMZ gateway 10.24.0.30 showed SSH/22 as filtered (firewall packet drop), while full-range -p- scanning uncovered an unauthorized debug listener on 9001/tcp (port-9001-debug). Remediation: Terminate the unauthorized listener on 9001/tcp and remove its firewall permit rule.',
  },
};

const LAB_DISPLAY_NAMES: Record<LabEnvironmentKey, string> = {
  terminal: 'Browser Terminal',
  networking_firewall: 'Networking & Firewall Lab',
  cisco_packet: 'Cisco Packet Network Lab',
  wireshark_pcap: 'Packet Capture & Wireshark Lab',
  nmap_recon: 'Nmap Recon & Port Scanning Lab',
  crowdstrike_edr: 'CrowdStrike Falcon EDR Lab',
  sophos_xdr: 'Sophos XDR & Intercept X Lab',
  nextgen_firewall: 'Next-Gen Firewall & Zero Trust Lab',
  malware_analysis: 'Malware Analysis Lab',
  kali: 'Kali Linux Lab',
  ubuntu: 'Ubuntu Hardening Lab',
  windows: 'Windows Endpoint Lab',
  web_api: 'Web & API Security Lab',
  soc: 'SOC SIEM Lab',
  forensics: 'Digital Forensics Lab',
};

interface PersistedCaseState {
  selectedCaseId: string;
  selectedEvidenceId: string;
  revealedHints: Record<string, number>;
  answers: Record<string, Record<string, string>>;
  reportDrafts: Record<string, string>;
  practiceResults: Record<string, Record<string, boolean>>;
  updatedAt: string | null;
}

function readPersistedCaseState(storageKey: string): PersistedCaseState | null {
  try {
    const raw = window.localStorage.getItem(storageKey) || window.sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedCaseState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      selectedCaseId: typeof parsed.selectedCaseId === 'string' ? parsed.selectedCaseId : '',
      selectedEvidenceId: typeof parsed.selectedEvidenceId === 'string' ? parsed.selectedEvidenceId : '',
      revealedHints: parsed.revealedHints && typeof parsed.revealedHints === 'object' ? parsed.revealedHints : {},
      answers: parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {},
      reportDrafts: parsed.reportDrafts && typeof parsed.reportDrafts === 'object' ? parsed.reportDrafts : {},
      practiceResults: parsed.practiceResults && typeof parsed.practiceResults === 'object' ? parsed.practiceResults : {},
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    };
  } catch {
    return null;
  }
}

function writePersistedCaseState(storageKey: string, state: PersistedCaseState): void {
  const serialized = JSON.stringify(state);
  try {
    window.localStorage.setItem(storageKey, serialized);
  } catch {
    // Ignore storage quota errors
  }
  try {
    window.sessionStorage.setItem(storageKey, serialized);
  } catch {
    // Ignore sessionStorage errors
  }
}

export function CaseInvestigationCentre({
  userId,
  cases,
  tracks,
  submissions,
  onSubmissionCreated,
  onOpenLab,
  initialCaseId,
  selectionKey,
}: {
  userId?: string;
  cases: InvestigationCase[];
  tracks: LearningTrack[];
  submissions: Submission[];
  onSubmissionCreated: (sub: Submission) => void;
  onOpenLab?: (labKey: LabEnvironmentKey) => void;
  initialCaseId?: string;
  selectionKey?: number;
}) {
  const storageKey = `cyberlabs_case_investigation_v1_${userId || 'guest'}`;

  const [selectedCaseId, setSelectedCaseId] = useState<string>(() => {
    if (initialCaseId && cases.some((c) => c.id === initialCaseId)) {
      return initialCaseId;
    }
    const saved = readPersistedCaseState(storageKey);
    if (saved?.selectedCaseId && cases.some((c) => c.id === saved.selectedCaseId)) {
      return saved.selectedCaseId;
    }
    return cases[0]?.id || '';
  });

  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string>(() => {
    if (initialCaseId) {
      const requested = cases.find((c) => c.id === initialCaseId);
      if (requested?.evidence[0]) return requested.evidence[0].id;
    }
    const saved = readPersistedCaseState(storageKey);
    const caseObj = cases.find((c) => c.id === saved?.selectedCaseId) || cases[0];
    if (saved?.selectedEvidenceId && caseObj?.evidence.some((e) => e.id === saved.selectedEvidenceId)) {
      return saved.selectedEvidenceId;
    }
    return caseObj?.evidence[0]?.id || '';
  });

  const [revealedHints, setRevealedHints] = useState<Record<string, number>>(
    () => readPersistedCaseState(storageKey)?.revealedHints || {},
  );
  const [answers, setAnswers] = useState<Record<string, Record<string, string>>>(
    () => readPersistedCaseState(storageKey)?.answers || {},
  );
  const [reportDrafts, setReportDrafts] = useState<Record<string, string>>(
    () => readPersistedCaseState(storageKey)?.reportDrafts || {},
  );
  const [practiceResults, setPracticeResults] = useState<Record<string, Record<string, boolean>>>(
    () => readPersistedCaseState(storageKey)?.practiceResults || {},
  );
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    () => readPersistedCaseState(storageKey)?.updatedAt || null,
  );

  const [evidenceFilter, setEvidenceFilter] = useState('');
  const [caseCategoryFilter, setCaseCategoryFilter] = useState<
    'all' | 'nextgen' | 'wireshark_nmap' | 'network' | 'soc_dfir'
  >('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [checkingPractice, setCheckingPractice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!initialCaseId) return;
    const target = cases.find((c) => c.id === initialCaseId);
    if (!target) return;
    setSelectedCaseId(target.id);
    setSelectedEvidenceId(target.evidence[0]?.id || '');
    setEvidenceFilter('');
    setError(null);
    setSuccess(null);
  }, [initialCaseId, selectionKey, cases]);

  // Auto-save whenever any investigation state changes so page refresh never loses progress
  useEffect(() => {
    const nowIso = new Date().toISOString();
    writePersistedCaseState(storageKey, {
      selectedCaseId,
      selectedEvidenceId,
      revealedHints,
      answers,
      reportDrafts,
      practiceResults,
      updatedAt: nowIso,
    });
    setLastSavedAt(nowIso);
  }, [
    storageKey,
    selectedCaseId,
    selectedEvidenceId,
    revealedHints,
    answers,
    reportDrafts,
    practiceResults,
  ]);

  if (cases.length === 0) {
    return (
      <EmptyState
        title="No Investigation Cases Available"
        description="Instructors and administrators can publish synthetic SOC and DFIR investigation cases from their portals."
      />
    );
  }

  const activeCase = cases.find((c) => c.id === selectedCaseId) || cases[0];
  const activeEvidence =
    activeCase.evidence.find((ev) => ev.id === selectedEvidenceId) || activeCase.evidence[0];
  const hintsUsed = revealedHints[activeCase.id] || 0;
  const caseAnswers = answers[activeCase.id] || {};
  const casePractice = practiceResults[activeCase.id] || null;
  const reportText = reportDrafts[activeCase.id] || '';
  const trackName =
    tracks.find((t) => t.id === activeCase.trackId)?.shortTitle || 'Investigation';

  const latestSubmission = submissions.find(
    (s) => s.targetType === 'case' && s.targetId === activeCase.id,
  );

  const answeredCount = activeCase.questions.filter(
    (q) => (caseAnswers[q.id] || '').trim().length > 0,
  ).length;

  const filteredLines = useMemo(() => {
    if (!activeEvidence) return [];
    const lines = activeEvidence.content.split('\n');
    const q = evidenceFilter.trim().toLowerCase();
    if (!q) return lines.map((text, idx) => ({ lineNum: idx + 1, text }));
    return lines
      .map((text, idx) => ({ lineNum: idx + 1, text }))
      .filter((item) => item.text.toLowerCase().includes(q));
  }, [activeEvidence, evidenceFilter]);

  const handleSelectCase = (caseItem: InvestigationCase) => {
    setSelectedCaseId(caseItem.id);
    setSelectedEvidenceId(caseItem.evidence[0]?.id || '');
    setEvidenceFilter('');
    setError(null);
    setSuccess(null);
  };

  const revealTier = (tier: number) => {
    setRevealedHints((prev) => ({
      ...prev,
      [activeCase.id]: Math.max(prev[activeCase.id] || 0, tier),
    }));
  };

  const handleCopyArtifact = async () => {
    if (!activeEvidence || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(activeEvidence.content);
      setCopiedId(activeEvidence.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard permission denials
    }
  };

  const handleLoadMockDemo = () => {
    const sample = SAMPLE_MOCK_WALKTHROUGH[activeCase.id];
    if (!sample) return;
    setAnswers((prev) => ({
      ...prev,
      [activeCase.id]: { ...sample.answers },
    }));
    setReportDrafts((prev) => ({
      ...prev,
      [activeCase.id]: sample.report,
    }));
    setPracticeResults((prev) => {
      const copy = { ...prev };
      delete copy[activeCase.id];
      return copy;
    });
    setSuccess('Loaded example walkthrough answers. You can inspect, modify, or test Practice Check.');
    setError(null);
  };

  const handleResetCaseDraft = () => {
    setAnswers((prev) => {
      const next = { ...prev };
      delete next[activeCase.id];
      return next;
    });
    setReportDrafts((prev) => {
      const next = { ...prev };
      delete next[activeCase.id];
      return next;
    });
    setRevealedHints((prev) => {
      const next = { ...prev };
      delete next[activeCase.id];
      return next;
    });
    setPracticeResults((prev) => {
      const next = { ...prev };
      delete next[activeCase.id];
      return next;
    });
    setSuccess(`Cleared saved draft and hint progress for ${activeCase.caseCode}.`);
    setError(null);
  };

  const handlePracticeCheck = async () => {
    setCheckingPractice(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{
        results: Record<string, boolean>;
        correctCount: number;
        totalCount: number;
      }>(`/api/student/cases/${activeCase.id}/practice-check`, {
        method: 'POST',
        body: JSON.stringify({ answers: caseAnswers }),
      });
      setPracticeResults((prev) => ({
        ...prev,
        [activeCase.id]: res.results,
      }));
      setSuccess(
        `Practice check complete: ${res.correctCount} of ${res.totalCount} answers matched. Refine any unmatched fields or unlock a hint before final submission.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to check practice answers.');
    } finally {
      setCheckingPractice(false);
    }
  };

  const handleSubmitCase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ submission: Submission }>(
        `/api/student/cases/${activeCase.id}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({
            answers: caseAnswers,
            reportText,
            hintsUsed,
          }),
        },
      );
      onSubmissionCreated(res.submission);
      setSuccess(
        `Submitted ${activeCase.caseCode}. Objective findings checked (${res.submission.scoreAwarded} pts preliminary) and containment report queued for review.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit investigation.');
    } finally {
      setBusy(false);
    }
  };

  const hintTiers = [
    { tier: 1, title: 'Tier 1 · Initial Orientation', penalty: '-5 pts' },
    { tier: 2, title: 'Tier 2 · Artifact Correlation', penalty: '-5 pts' },
    { tier: 3, title: 'Tier 3 · Direct Extraction Guide', penalty: '-5 pts' },
  ];

  const visibleCases = useMemo(() => {
    if (caseCategoryFilter === 'all') return cases;
    if (caseCategoryFilter === 'nextgen') {
      return cases.filter(
        (c) =>
          c.recommendedLab === 'crowdstrike_edr' ||
          c.recommendedLab === 'sophos_xdr' ||
          c.recommendedLab === 'nextgen_firewall' ||
          c.caseCode.includes('EDR') ||
          c.caseCode.includes('SPH') ||
          c.caseCode.includes('NGFW') ||
          c.caseCode.includes('XDR'),
      );
    }
    if (caseCategoryFilter === 'wireshark_nmap') {
      return cases.filter(
        (c) =>
          c.recommendedLab === 'wireshark_pcap' ||
          c.recommendedLab === 'nmap_recon' ||
          c.caseCode.includes('WSH') ||
          c.caseCode.includes('NMP'),
      );
    }
    if (caseCategoryFilter === 'network') {
      return cases.filter(
        (c) =>
          c.recommendedLab === 'cisco_packet' ||
          c.recommendedLab === 'networking_firewall' ||
          c.recommendedLab === 'wireshark_pcap' ||
          c.recommendedLab === 'nmap_recon' ||
          c.caseCode.includes('NET') ||
          c.caseCode.includes('PKT') ||
          c.caseCode.includes('WSH') ||
          c.caseCode.includes('NMP'),
      );
    }
    return cases.filter(
      (c) =>
        c.recommendedLab === 'soc' ||
        c.recommendedLab === 'forensics' ||
        c.recommendedLab === 'malware_analysis' ||
        c.recommendedLab === 'ubuntu' ||
        c.caseCode.includes('SOC') ||
        c.caseCode.includes('DFIR') ||
        c.caseCode.includes('MAL') ||
        c.caseCode.includes('IR'),
    );
  }, [cases, caseCategoryFilter]);

  return (
    <div className="space-y-6">
      {/* Category Filter Tabs */}
      <div
        className="flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label="Filter investigation cases"
      >
        {(
          [
            { id: 'all', label: `All Cases (${cases.length})` },
            { id: 'wireshark_nmap', label: 'Wireshark & Nmap' },
            { id: 'nextgen', label: 'CrowdStrike, Sophos & Next-Gen' },
            { id: 'network', label: 'Networking & Cisco' },
            { id: 'soc_dfir', label: 'SOC, DFIR & Malware' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={caseCategoryFilter === tab.id}
            onClick={() => setCaseCategoryFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
              caseCategoryFilter === tab.id
                ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200'
                : 'bg-[#0F172A] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Synthetic Case Selector */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {visibleCases.map((c) => {
          const selected = c.id === activeCase.id;
          const sub = submissions.find(
            (s) => s.targetType === 'case' && s.targetId === c.id,
          );
          const draftAnswerCount = Object.values(answers[c.id] || {}).filter(
            (v) => v.trim().length > 0,
          ).length;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => handleSelectCase(c)}
              className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                selected
                  ? 'bg-cyan-500/12 border-cyan-500/50'
                  : 'bg-[#0F172A] border-slate-800/80 hover:border-slate-700'
              }`}
            >
              <InlineMeta
                items={[c.caseCode, c.difficulty, c.isDemo ? 'Synthetic Case' : 'Live Case']}
              />
              <div className="mt-1.5 text-sm font-semibold text-slate-100 line-clamp-1">
                {c.title}
              </div>
              <div className="mt-2 text-xs text-slate-400 tabular-nums">
                {sub
                  ? sub.status === 'graded'
                    ? `Graded: ${sub.scoreAwarded}/${sub.maxScore} pts`
                    : `Submitted · ${sub.scoreAwarded} pts preliminary`
                  : draftAnswerCount > 0
                    ? `Draft saved · ${draftAnswerCount}/${c.questions.length} answered`
                    : `${c.evidence.length} artifacts · ${c.questions.length} questions · ${c.maxScore} pts`}
              </div>
            </button>
          );
        })}
      </div>

      {error ? <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? (
        <FeedbackBanner type="success" message={success} onDismiss={() => setSuccess(null)} />
      ) : null}

      {/* Main Split: Sidebar for Investigation Questions + Primary Content Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* SIDEBAR: Investigation Questions + Auto-Save + Practice Check */}
        <aside className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
          <Panel className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-800/80">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">Investigation Questions</h2>
                <p className="text-xs text-slate-400 tabular-nums">
                  {answeredCount} of {activeCase.questions.length} answered
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {SAMPLE_MOCK_WALKTHROUGH[activeCase.id] ? (
                  <button
                    type="button"
                    onClick={handleLoadMockDemo}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    Fill Mock Demo
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={handleResetCaseDraft}
                  title="Clear saved draft for this case"
                  aria-label="Clear saved draft"
                  className="p-1.5 rounded bg-slate-800 border border-slate-700 text-slate-400 hover:text-red-300 hover:border-red-500/40 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Auto-Save Status Line */}
            <div className="px-3 py-2 rounded-md bg-[#080E1A] border border-slate-800/80 flex items-center justify-between gap-2 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                <Save className="w-3 h-3" />
                Auto-saved locally
              </span>
              <span className="font-mono tabular-nums">
                {lastSavedAt ? new Date(lastSavedAt).toLocaleTimeString() : 'Active'}
              </span>
            </div>

            <div className="space-y-4">
              {activeCase.questions.map((q, idx) => {
                const value = caseAnswers[q.id] || '';
                const hasValue = value.trim().length > 0;
                const practiceStatus = casePractice ? casePractice[q.id] : undefined;
                return (
                  <div
                    key={q.id}
                    className="p-3.5 rounded-lg bg-[#080E1A] border border-slate-800/80 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-medium text-cyan-400 tabular-nums">
                        Q{idx + 1} · {q.points} pts
                      </span>
                      <span
                        className={
                          practiceStatus === true
                            ? 'text-emerald-400 font-medium'
                            : practiceStatus === false
                              ? 'text-amber-400 font-medium'
                              : hasValue
                                ? 'text-cyan-300 font-medium'
                                : 'text-slate-500'
                        }
                      >
                        {practiceStatus === true
                          ? 'Practice: Matched'
                          : practiceStatus === false
                            ? 'Practice: Check artifact'
                            : hasValue
                              ? 'Saved'
                              : 'Pending'}
                      </span>
                    </div>
                    <label
                      htmlFor={`sidebar-q-${q.id}`}
                      className="block text-xs text-slate-200 leading-relaxed"
                    >
                      {q.prompt}
                    </label>
                    <input
                      id={`sidebar-q-${q.id}`}
                      type="text"
                      value={value}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setAnswers((prev) => ({
                          ...prev,
                          [activeCase.id]: {
                            ...(prev[activeCase.id] || {}),
                            [q.id]: nextVal,
                          },
                        }));
                        if (casePractice && q.id in casePractice) {
                          setPracticeResults((prev) => {
                            const cur = { ...(prev[activeCase.id] || {}) };
                            delete cur[q.id];
                            return { ...prev, [activeCase.id]: cur };
                          });
                        }
                      }}
                      placeholder={q.placeholder}
                      className="w-full px-3 py-2 text-xs font-mono rounded-md bg-[#0F172A] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={checkingPractice || answeredCount === 0}
              onClick={() => void handlePracticeCheck()}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/60 disabled:opacity-45 transition-colors cursor-pointer"
            >
              <BookOpenCheck className="w-3.5 h-3.5" />
              {checkingPractice ? 'Checking Practice Answers...' : 'Check Practice Answers'}
            </button>
          </Panel>

          {/* Latest Submission Status in Sidebar */}
          {latestSubmission ? (
            <Panel className="p-4 space-y-2 border-emerald-800/50">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {latestSubmission.status === 'graded'
                    ? 'Evaluation Complete'
                    : 'Submitted for Review'}
                </span>
                <span className="font-mono font-semibold text-slate-100 tabular-nums">
                  {latestSubmission.scoreAwarded}/{latestSubmission.maxScore} pts
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {latestSubmission.feedback}
              </p>
            </Panel>
          ) : null}
        </aside>

        {/* PRIMARY CONTENT AREA: Case Briefing, Step-by-Step Guide, Evidence Display, 3-Tier Hints & Submission */}
        <div className="lg:col-span-8 space-y-6">
          {/* Case Briefing, Learning Objectives & Beginner Step-by-Step Guide */}
          <Panel className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <InlineMeta
                items={[
                  activeCase.caseCode,
                  trackName,
                  `${activeCase.estimatedMinutes} min`,
                  `${activeCase.maxScore} pts max`,
                ]}
              />
              <DifficultyText level={activeCase.difficulty} />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-slate-100">{activeCase.title}</h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                {activeCase.background}
              </p>
            </div>

            {activeCase.solvingGuide && activeCase.solvingGuide.length > 0 ? (
              <div className="p-4 rounded-lg bg-[#080E1A] border border-cyan-500/25 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-cyan-300">
                    How to Solve &amp; Practice (Step-by-Step Guide)
                  </span>
                  {activeCase.recommendedLab && onOpenLab ? (
                    <button
                      type="button"
                      onClick={() => onOpenLab(activeCase.recommendedLab!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25 transition-colors cursor-pointer"
                    >
                      <Terminal className="w-3 h-3" />
                      Practice in {LAB_DISPLAY_NAMES[activeCase.recommendedLab]}
                    </button>
                  ) : null}
                </div>
                <ol className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                  {activeCase.solvingGuide.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </div>
            ) : null}

            <div className="pt-3 border-t border-slate-800/80">
              <div className="text-xs font-semibold text-slate-300">Learning Objectives</div>
              <ul className="mt-2 space-y-1 text-xs sm:text-sm text-slate-400 list-disc list-inside">
                {activeCase.learningObjectives.map((obj, idx) => (
                  <li key={idx}>{obj}</li>
                ))}
              </ul>
            </div>
          </Panel>

          {/* Primary Evidence Display */}
          <Panel className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Primary Evidence Display ({activeCase.evidence.length} Synthetic Artifacts)
                </h3>
                <p className="text-xs text-slate-400">
                  Switch artifacts below and inspect timestamped logs to answer the sidebar questions.
                </p>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label="Filter evidence lines"
                  value={evidenceFilter}
                  onChange={(e) => setEvidenceFilter(e.target.value)}
                  placeholder="Filter artifact lines..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {activeCase.evidence.map((ev) => {
                const active = ev.id === activeEvidence?.id;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      setSelectedEvidenceId(ev.id);
                      setEvidenceFilter('');
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                        : 'bg-[#080E1A] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {ev.type}: {ev.label}
                  </button>
                );
              })}
            </div>

            {activeEvidence ? (
              <div className="bg-[#060B14] border border-slate-800/80 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800/80 bg-[#080E1A] flex flex-wrap items-center justify-between gap-3">
                  <InlineMeta
                    items={[
                      `Host: ${activeEvidence.sourceHost}`,
                      `Artifact: ${activeEvidence.type}`,
                      activeEvidence.timestamp,
                    ]}
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyArtifact()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded bg-slate-900 border border-slate-700 text-slate-300 hover:border-cyan-500/50 cursor-pointer"
                  >
                    <ClipboardCopy className="w-3 h-3" />
                    {copiedId === activeEvidence.id ? 'Copied' : 'Copy Evidence'}
                  </button>
                </div>
                <div className="px-4 py-2.5 text-xs text-slate-400 border-b border-slate-800/60">
                  {activeEvidence.summary}
                </div>
                <div className="p-4 overflow-x-auto space-y-1 font-mono text-xs">
                  {filteredLines.length === 0 ? (
                    <div className="text-slate-500">No evidence lines match your filter.</div>
                  ) : (
                    filteredLines.map((row) => (
                      <div key={row.lineNum} className="flex gap-3 leading-relaxed">
                        <span className="text-slate-600 select-none w-6 text-right shrink-0 tabular-nums">
                          {row.lineNum}
                        </span>
                        <span className="text-slate-200 whitespace-pre-wrap break-all">
                          {row.text}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}
          </Panel>

          {/* Interactive Section: Three-Tier Hint System + Answer Submission */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Three-Tier Hint System */}
            <Panel className="xl:col-span-5 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <HelpCircle className="w-4 h-4 text-cyan-400" />
                  <span>Three-Tier Hint System</span>
                </div>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {hintsUsed}/3 unlocked
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Unlock progressive guidance one tier at a time. Unlocked hints auto-save across page refreshes.
              </p>

              <div className="space-y-3">
                {hintTiers.map(({ tier, title, penalty }) => {
                  const unlocked = hintsUsed >= tier;
                  const canUnlock = tier === hintsUsed + 1;
                  return (
                    <div
                      key={tier}
                      className={`p-3.5 rounded-lg border ${
                        unlocked
                          ? 'bg-[#080E1A] border-cyan-500/35'
                          : 'bg-[#080E1A]/60 border-slate-800/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                          {unlocked ? (
                            <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-slate-500" />
                          )}
                          <span>{title}</span>
                        </div>
                        {unlocked ? (
                          <span className="text-[11px] font-mono text-emerald-400">Unlocked</span>
                        ) : (
                          <button
                            type="button"
                            disabled={!canUnlock}
                            onClick={() => revealTier(tier)}
                            className="px-2.5 py-1 text-[11px] font-medium rounded bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/50 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Unlock ({penalty})
                          </button>
                        )}
                      </div>
                      {unlocked ? (
                        <p className="mt-2 text-xs text-slate-300 leading-relaxed">
                          {activeCase.progressiveHints[tier - 1]}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-[11px] text-slate-500">
                          {canUnlock
                            ? 'Click Unlock to reveal this tier.'
                            : `Unlock Tier ${tier - 1} first.`}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </Panel>

            {/* Answer & Report Submission */}
            <Panel className="xl:col-span-7 p-5">
              <form onSubmit={handleSubmitCase} className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                    <FileText className="w-4 h-4 text-cyan-400" />
                    <span>Answer &amp; Report Submission</span>
                  </div>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    Sidebar Qs: {answeredCount}/{activeCase.questions.length}
                  </span>
                </div>

                <div className="p-3 rounded-md bg-[#080E1A] border border-slate-800/80 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                  <span>Hint Deduction: -{hintsUsed * 5} pts</span>
                  <span>
                    Max Preliminary Objective: {Math.max(0, 60 - hintsUsed * 5)}/60 pts + 40 pts Report
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="case-report-text"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Investigation &amp; Containment Report
                  </label>
                  <textarea
                    id="case-report-text"
                    required
                    minLength={30}
                    rows={6}
                    value={reportText}
                    onChange={(e) =>
                      setReportDrafts((prev) => ({
                        ...prev,
                        [activeCase.id]: e.target.value,
                      }))
                    }
                    placeholder="Document initial vector, correlated evidence timeline, compromised host/user, and recommended containment actions..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100 focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy || answeredCount < activeCase.questions.length}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-45 transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  {busy
                    ? 'Submitting Investigation...'
                    : answeredCount < activeCase.questions.length
                      ? `Answer All ${activeCase.questions.length} Sidebar Questions to Submit`
                      : 'Submit Investigation Answers & Report'}
                </button>
              </form>
            </Panel>
          </div>
        </div>
      </div>
    </div>
  );
}
