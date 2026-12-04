import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Cpu,
  FolderSearch,
  HardDrive,
  Network,
  Router,
  Search,
  Shield,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import type {
  InvestigationCase,
  LabEnvironmentKey,
  LabTemplate,
  Submission,
} from '../../types/domain';
import { EmptyState, FeedbackBanner, InlineMeta, Panel } from '../ui/Primitives';

export type LabCategoryId =
  | 'all'
  | 'crowdstrike_sophos_xdr'
  | 'nextgen_security'
  | 'networking_firewall'
  | 'cisco_packet'
  | 'digital_forensics'
  | 'soc_dashboard';

interface CategoryDefinition {
  id: Exclude<LabCategoryId, 'all'>;
  title: string;
  shortTitle: string;
  description: string;
  labKeys: LabEnvironmentKey[];
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}

const LAB_CATEGORIES: CategoryDefinition[] = [
  {
    id: 'crowdstrike_sophos_xdr',
    title: 'CrowdStrike & Sophos XDR',
    shortTitle: 'CrowdStrike & Sophos',
    description:
      'Hunt CrowdStrike Falcon IOA process trees & Real-Time Response containment, alongside Sophos Intercept X CryptoGuard & XG Synchronized Heartbeat defense.',
    labKeys: ['crowdstrike_edr', 'sophos_xdr'],
    icon: ShieldAlert,
    accentClass: 'text-cyan-400',
  },
  {
    id: 'nextgen_security',
    title: 'Next-Gen Firewall & Cloud Security',
    shortTitle: 'Next-Gen & Cloud',
    description:
      'Inspect Layer-7 NGFW App-ID & TLS tunnels, audit Zero Trust IAM policies, triage Kubernetes runtime breakouts, and verify OWASP API/JWT controls.',
    labKeys: ['nextgen_firewall', 'web_api'],
    icon: Cpu,
    accentClass: 'text-emerald-400',
  },
  {
    id: 'networking_firewall',
    title: 'Networking, Firewall, Wireshark & Nmap',
    shortTitle: 'Network, Wireshark & Nmap',
    description:
      'Practice UFW/iptables rule auditing, DNS egress tracing, Wireshark/tshark PCAP packet filtering, and Nmap service & port discovery.',
    labKeys: ['networking_firewall', 'wireshark_pcap', 'nmap_recon'],
    icon: Network,
    accentClass: 'text-cyan-400',
  },
  {
    id: 'cisco_packet',
    title: 'Cisco Packet Tracer',
    shortTitle: 'Cisco Packet Tracer',
    description:
      'Inspect simulated Cisco IOS switch VLAN trunks, Extended ACL rules, routing tables, interface states, and end-to-end packet-trace paths.',
    labKeys: ['cisco_packet'],
    icon: Router,
    accentClass: 'text-emerald-400',
  },
  {
    id: 'digital_forensics',
    title: 'Digital Forensics & Malware Analysis',
    shortTitle: 'DFIR & Malware',
    description:
      'Analyze static/dynamic malware payloads (PE headers, IAT, YARA, sandboxes), reconstruct SSH/sudo timelines, and verify SHA-256 chain-of-custody hashes.',
    labKeys: ['malware_analysis', 'forensics', 'ubuntu'],
    icon: HardDrive,
    accentClass: 'text-cyan-400',
  },
  {
    id: 'soc_dashboard',
    title: 'SOC Dashboard & Core Labs',
    shortTitle: 'SOC & Core',
    description:
      'Triage SIEM alerts, correlate Windows PowerShell process trees, run Kali enumeration drills, and inspect Linux shell logs.',
    labKeys: ['soc', 'windows', 'kali', 'terminal'],
    icon: Activity,
    accentClass: 'text-emerald-400',
  },
];

function getCategoryForLabKey(key: LabEnvironmentKey): CategoryDefinition {
  return (
    LAB_CATEGORIES.find((cat) => cat.labKeys.includes(key)) ||
    LAB_CATEGORIES[LAB_CATEGORIES.length - 1]
  );
}

export function LabLibrary({
  templates,
  cases,
  submissions,
  onLaunchLab,
  onOpenCase,
}: {
  templates: LabTemplate[];
  cases: InvestigationCase[];
  submissions: Submission[];
  onLaunchLab: (labKey: LabEnvironmentKey) => void;
  onOpenCase: (caseId: string) => void;
}) {
  const [selectedCategory, setSelectedCategory] = useState<LabCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const submissionByCaseId = useMemo(() => {
    const map = new Map<string, Submission>();
    for (const sub of submissions) {
      if (sub.targetType === 'case' && !map.has(sub.targetId)) {
        map.set(sub.targetId, sub);
      }
    }
    return map;
  }, [submissions]);

  const casesByLabKey = useMemo(() => {
    const map = new Map<LabEnvironmentKey, InvestigationCase[]>();
    for (const item of cases) {
      const key = item.recommendedLab || 'terminal';
      const existing = map.get(key) || [];
      existing.push(item);
      map.set(key, existing);
    }
    return map;
  }, [cases]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredCategories = useMemo(() => {
    return LAB_CATEGORIES.filter(
      (cat) => selectedCategory === 'all' || cat.id === selectedCategory,
    )
      .map((cat) => {
        const categoryTemplates = cat.labKeys
          .map((key) => templates.find((t) => t.key === key))
          .filter((t): t is LabTemplate => Boolean(t))
          .filter((tpl) => {
            if (!normalizedQuery) return true;
            const linkedCases = casesByLabKey.get(tpl.key) || [];
            const searchable = [
              cat.title,
              tpl.title,
              tpl.description,
              tpl.osFamily,
              tpl.key,
              ...tpl.preinstalledTools,
              ...linkedCases.flatMap((c) => [c.caseCode, c.title]),
            ]
              .join(' ')
              .toLowerCase();
            return searchable.includes(normalizedQuery);
          });

        return {
          ...cat,
          templates: categoryTemplates,
        };
      })
      .filter((group) => group.templates.length > 0);
  }, [selectedCategory, templates, normalizedQuery, casesByLabKey]);

  const nextGenCases = useMemo(
    () =>
      cases.filter(
        (c) =>
          c.recommendedLab === 'crowdstrike_edr' ||
          c.recommendedLab === 'sophos_xdr' ||
          c.recommendedLab === 'nextgen_firewall' ||
          c.caseCode.includes('EDR') ||
          c.caseCode.includes('SPH') ||
          c.caseCode.includes('NGFW') ||
          c.caseCode.includes('XDR'),
      ),
    [cases],
  );

  const socCases = useMemo(
    () =>
      cases.filter(
        (c) =>
          c.recommendedLab === 'soc' ||
          c.recommendedLab === 'windows' ||
          c.caseCode.includes('SOC'),
      ),
    [cases],
  );

  const forensicsCases = useMemo(
    () =>
      cases.filter(
        (c) =>
          c.recommendedLab === 'malware_analysis' ||
          c.recommendedLab === 'forensics' ||
          c.recommendedLab === 'ubuntu' ||
          c.caseCode.includes('MAL') ||
          c.caseCode.includes('DFIR') ||
          c.caseCode.includes('IR'),
      ),
    [cases],
  );

  const wiresharkNmapCases = useMemo(
    () =>
      cases.filter(
        (c) =>
          c.recommendedLab === 'wireshark_pcap' ||
          c.recommendedLab === 'nmap_recon' ||
          c.caseCode.includes('WSH') ||
          c.caseCode.includes('NMP'),
      ),
    [cases],
  );

  const totalEnabled = templates.filter((t) => t.enabled).length;

  return (
    <div className="space-y-6">
      <FeedbackBanner
        type="info"
        message="Phase 1 Simulation Notice: All CrowdStrike Falcon EDR, Sophos XDR & XG Firewall, Next-Gen Firewall, Wireshark PCAP, Nmap Recon, Networking, Cisco Packet Tracer, Digital Forensics, and SOC Dashboard labs are browser-simulated training environments."
      />

      {/* 6 Domain Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 border border-slate-800/80 rounded-lg bg-[#0F172A] divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80">
        {LAB_CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const labCount = cat.labKeys.filter((k) =>
            templates.some((t) => t.key === k),
          ).length;
          const caseCount = cat.labKeys.reduce(
            (sum, key) => sum + (casesByLabKey.get(key)?.length || 0),
            0,
          );
          const isSelected = selectedCategory === cat.id;

          return (
            <button
              key={cat.id}
              type="button"
              onClick={() =>
                setSelectedCategory((prev) => (prev === cat.id ? 'all' : cat.id))
              }
              className={`p-5 text-left transition-colors cursor-pointer border-b border-slate-800/80 last:border-b-0 ${
                isSelected ? 'bg-cyan-500/10' : 'hover:bg-slate-900/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-400">
                  {cat.shortTitle}
                </span>
                <Icon className={`w-4 h-4 shrink-0 ${cat.accentClass}`} />
              </div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-100">
                {labCount} {labCount === 1 ? 'Lab' : 'Labs'}
              </div>
              <div className="mt-1 text-xs text-slate-400 tabular-nums">
                {caseCount} linked {caseCount === 1 ? 'case' : 'cases'} ·{' '}
                <span className="text-cyan-400">
                  {isSelected ? 'Showing filter' : 'Filter category'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Category Filter Tabs + Search */}
      <Panel className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div
            className="flex flex-wrap items-center gap-2"
            role="tablist"
            aria-label="Filter labs by category"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === 'all'}
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200'
                  : 'bg-[#080E1A] border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              All Categories ({templates.length})
            </button>
            {LAB_CATEGORIES.map((cat) => {
              const count = cat.labKeys.filter((k) =>
                templates.some((t) => t.key === k),
              ).length;
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200'
                      : 'bg-[#080E1A] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {cat.shortTitle} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search labs, tools, or case codes"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Wireshark, Nmap, CrowdStrike, Sophos, VLAN..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-md bg-[#080E1A] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>
        <InlineMeta
          items={[
            `${totalEnabled} of ${templates.length} sandboxes active`,
            `${cases.length} synthetic investigation cases linked`,
            'Zero-install browser console',
          ]}
        />
      </Panel>

      {/* Next-Gen EDR/XDR, Wireshark/Nmap, SOC Dashboard & Digital Forensics Triage Queues */}
      {(selectedCategory === 'all' ||
        selectedCategory === 'crowdstrike_sophos_xdr' ||
        selectedCategory === 'nextgen_security' ||
        selectedCategory === 'networking_firewall' ||
        selectedCategory === 'soc_dashboard' ||
        selectedCategory === 'digital_forensics') &&
      !normalizedQuery ? (
        <div className="space-y-5">
          {(selectedCategory === 'all' || selectedCategory === 'networking_firewall') &&
          wiresharkNmapCases.length > 0 ? (
            <Panel className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-800/80">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-cyan-400">
                    <Network className="w-4 h-4" />
                    <span>Packet Inspection &amp; Reconnaissance Queue</span>
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-slate-100">
                    Wireshark PCAP Analysis &amp; Nmap Scanning Problems
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onLaunchLab('wireshark_pcap')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    Wireshark Lab
                  </button>
                  <button
                    type="button"
                    onClick={() => onLaunchLab('nmap_recon')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-emerald-300 hover:border-emerald-500/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    Nmap Recon Lab
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {wiresharkNmapCases.map((c) => {
                  const sub = submissionByCaseId.get(c.id);
                  return (
                    <div
                      key={c.id}
                      className="p-3.5 rounded-md bg-[#080E1A] border border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <InlineMeta
                          items={[
                            c.caseCode,
                            c.difficulty,
                            `${c.evidence.length} artifacts`,
                            sub
                              ? `Submitted (${sub.scoreAwarded}/${sub.maxScore})`
                              : 'Ready',
                          ]}
                        />
                        <div className="mt-1 text-sm font-medium text-slate-100 truncate">
                          {c.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenCase(c.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FolderSearch className="w-3.5 h-3.5" />
                        Investigate
                      </button>
                    </div>
                  );
                })}
              </div>
            </Panel>
          ) : null}

          {(selectedCategory === 'all' ||
            selectedCategory === 'crowdstrike_sophos_xdr' ||
            selectedCategory === 'nextgen_security') &&
          nextGenCases.length > 0 ? (
            <Panel className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-800/80">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-cyan-400">
                    <Shield className="w-4 h-4" />
                    <span>Next-Gen EDR / XDR &amp; Cloud Security Queue</span>
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-slate-100">
                    CrowdStrike Falcon, Sophos Intercept X/XG &amp; Next-Gen Cases
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onLaunchLab('crowdstrike_edr')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    CrowdStrike Lab
                  </button>
                  <button
                    type="button"
                    onClick={() => onLaunchLab('sophos_xdr')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-emerald-300 hover:border-emerald-500/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    Sophos XDR Lab
                  </button>
                  <button
                    type="button"
                    onClick={() => onLaunchLab('nextgen_firewall')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    Next-Gen FW Lab
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {nextGenCases.map((c) => {
                  const sub = submissionByCaseId.get(c.id);
                  return (
                    <div
                      key={c.id}
                      className="p-3.5 rounded-md bg-[#080E1A] border border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <InlineMeta
                          items={[
                            c.caseCode,
                            c.difficulty,
                            `${c.evidence.length} artifacts`,
                            sub
                              ? `Submitted (${sub.scoreAwarded}/${sub.maxScore})`
                              : 'Ready',
                          ]}
                        />
                        <div className="mt-1 text-sm font-medium text-slate-100 truncate">
                          {c.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenCase(c.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FolderSearch className="w-3.5 h-3.5" />
                        Investigate
                      </button>
                    </div>
                  );
                })}
              </div>
            </Panel>
          ) : null}

          {(selectedCategory === 'all' ||
            selectedCategory === 'soc_dashboard' ||
            selectedCategory === 'digital_forensics') ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {(selectedCategory === 'all' || selectedCategory === 'soc_dashboard') && (
            <Panel className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800/80">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
                    <Activity className="w-4 h-4" />
                    <span>SOC Dashboard Operations</span>
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-slate-100">
                    Alert Triage &amp; SIEM Practice Queue
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchLab('soc')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  Launch SOC Lab
                </button>
              </div>
              <div className="space-y-3">
                {socCases.map((c) => {
                  const sub = submissionByCaseId.get(c.id);
                  return (
                    <div
                      key={c.id}
                      className="p-3.5 rounded-md bg-[#080E1A] border border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <InlineMeta
                          items={[
                            c.caseCode,
                            c.difficulty,
                            `${c.evidence.length} artifacts`,
                            sub
                              ? `Submitted (${sub.scoreAwarded}/${sub.maxScore})`
                              : 'Not submitted',
                          ]}
                        />
                        <div className="mt-1 text-sm font-medium text-slate-100 truncate">
                          {c.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenCase(c.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FolderSearch className="w-3.5 h-3.5" />
                        Investigate
                      </button>
                    </div>
                  );
                })}
              </div>
            </Panel>
          )}

          {(selectedCategory === 'all' || selectedCategory === 'digital_forensics') && (
            <Panel className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800/80">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-cyan-400">
                    <HardDrive className="w-4 h-4" />
                    <span>Digital Forensics Workstation</span>
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-slate-100">
                    DFIR Timeline &amp; Memory Evidence Queue
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchLab('forensics')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  Launch DFIR Lab
                </button>
              </div>
              <div className="space-y-3">
                {forensicsCases.map((c) => {
                  const sub = submissionByCaseId.get(c.id);
                  return (
                    <div
                      key={c.id}
                      className="p-3.5 rounded-md bg-[#080E1A] border border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <InlineMeta
                          items={[
                            c.caseCode,
                            c.difficulty,
                            `${c.evidence.length} artifacts`,
                            sub
                              ? `Submitted (${sub.scoreAwarded}/${sub.maxScore})`
                              : 'Not submitted',
                          ]}
                        />
                        <div className="mt-1 text-sm font-medium text-slate-100 truncate">
                          {c.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenCase(c.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-800 border border-slate-700 text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FolderSearch className="w-3.5 h-3.5" />
                        Investigate
                      </button>
                    </div>
                  );
                })}
              </div>
            </Panel>
          )}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Categorized Lab Cards */}
      {filteredCategories.length === 0 ? (
        <EmptyState
          title="No Matching Labs Found"
          description="Try clearing your search filter or switching back to All Categories to browse every Networking, Cisco Packet, DFIR, and SOC sandbox."
          actionLabel="Reset Filters"
          onAction={() => {
            setSelectedCategory('all');
            setSearchQuery('');
          }}
        />
      ) : (
        <div className="space-y-8">
          {filteredCategories.map((category) => {
            const CatIcon = category.icon;
            return (
              <section key={category.id} className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 pb-3 border-b border-slate-800/80">
                  <div>
                    <div className="flex items-center gap-2">
                      <CatIcon className={`w-4 h-4 ${category.accentClass}`} />
                      <h2 className="text-lg font-semibold text-slate-100">
                        {category.title}
                      </h2>
                    </div>
                    <p className="mt-1 text-xs sm:text-sm text-slate-400 max-w-3xl">
                      {category.description}
                    </p>
                  </div>
                  <div className="text-xs text-slate-400 tabular-nums shrink-0">
                    {category.templates.length}{' '}
                    {category.templates.length === 1 ? 'environment' : 'environments'}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {category.templates.map((tpl) => {
                    const linkedCases = casesByLabKey.get(tpl.key) || [];
                    const catMeta = getCategoryForLabKey(tpl.key);

                    return (
                      <Panel
                        key={tpl.id}
                        className="p-6 flex flex-col justify-between space-y-5"
                      >
                        <div className="space-y-4">
                          <div>
                            <InlineMeta
                              items={[
                                catMeta.shortTitle,
                                tpl.osFamily,
                                `${tpl.defaultDurationMinutes} min session`,
                                tpl.enabled ? 'Simulated Sandbox Ready' : 'Disabled by Admin',
                              ]}
                            />
                            <h3 className="mt-2 text-lg font-semibold text-slate-100">
                              {tpl.title}
                            </h3>
                            <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
                              {tpl.description}
                            </p>
                          </div>

                          <div>
                            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                              Included Commands &amp; Tooling
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {tpl.preinstalledTools.map((tool) => (
                                <code
                                  key={tool}
                                  className="px-2 py-0.5 rounded bg-[#080E1A] border border-slate-800 text-[11px] font-mono text-cyan-300"
                                >
                                  {tool}
                                </code>
                              ))}
                            </div>
                          </div>

                          {linkedCases.length > 0 ? (
                            <div className="pt-3 border-t border-slate-800/80 space-y-2">
                              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                                Practice Cases Using This Lab
                              </div>
                              <div className="space-y-2">
                                {linkedCases.map((c) => (
                                  <div
                                    key={c.id}
                                    className="flex items-center justify-between gap-3 px-3 py-2 rounded bg-[#080E1A] border border-slate-800/80"
                                  >
                                    <div className="min-w-0">
                                      <div className="text-xs font-medium text-slate-200 truncate">
                                        {c.caseCode}: {c.title}
                                      </div>
                                      <div className="text-[11px] text-slate-500 tabular-nums">
                                        {c.difficulty} · {c.estimatedMinutes} min · {c.maxScore} pts
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onOpenCase(c.id)}
                                      className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
                                    >
                                      Open Case
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : null}
                        </div>

                        <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between gap-3">
                          <span className="text-xs text-slate-500 font-mono">
                            env://{tpl.key}
                          </span>
                          <button
                            type="button"
                            disabled={!tpl.enabled}
                            onClick={() => onLaunchLab(tpl.key)}
                            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Terminal className="w-3.5 h-3.5" />
                            {tpl.enabled ? 'Launch Lab Console' : 'Disabled'}
                          </button>
                        </div>
                      </Panel>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
