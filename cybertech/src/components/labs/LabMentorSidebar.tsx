import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  HelpCircle,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import type { LabEnvironmentKey, LabTemplate } from '../../types/domain';
import { ApiError, apiRequest } from '../../lib/api';
import { FeedbackBanner, InlineMeta, Panel } from '../ui/Primitives';

export type MentorHintLevel = 1 | 2 | 3;

interface MentorMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  hintLevel?: MentorHintLevel;
}

const HINT_TIERS: Array<{ level: MentorHintLevel; label: string; summary: string }> = [
  { level: 1, label: '1 · Concept', summary: 'Conceptual nudge without commands' },
  { level: 2, label: '2 · Command', summary: 'Which diagnostic command to run next' },
  { level: 3, label: '3 · Interpret', summary: 'How to read your terminal output' },
];

const LAB_SUGGESTED_PROMPTS: Partial<Record<LabEnvironmentKey, string[]>> = {
  networking_firewall: [
    'How do I spot an overly permissive firewall rule in UFW or iptables?',
    'What should I look for in firewall.log to trace shadow DNS egress?',
    'Explain how to interpret my recent firewall terminal output.',
  ],
  cisco_packet: [
    'How can I tell if a switchport is assigned to an unauthorized VLAN?',
    'How do I read Extended ACL line rules vs. packet-trace output?',
    'Explain what "administratively down" vs "down" means in Cisco IOS.',
  ],
  wireshark_pcap: [
    'How do DNS tunneling queries look different from normal lookups?',
    'Which Wireshark display filter isolates TCP SYN scan packets without ACK?',
    'Explain how to interpret the tshark packets or stream output in my terminal.',
  ],
  nmap_recon: [
    'What is the difference between a filtered, open, and closed port in Nmap?',
    'Why do defenders or auditors run -p- instead of Nmap default top 1000 ports?',
    'Explain how to interpret the service versions and NSE results in my terminal.',
  ],
  crowdstrike_edr: [
    'How do CrowdStrike IOA behavioral alerts differ from signature antivirus?',
    'What should I inspect in the Falcon ProcessRollup2 tree for LOLBin abuse?',
    'When should an analyst execute Falcon Real-Time Response containment?',
  ],
  sophos_xdr: [
    'How does Sophos Synchronized Security Heartbeat link Intercept X with XG Firewall?',
    'What does a CryptoGuard behavioral rollback alert indicate?',
    'How do I read Sophos ATP and lateral guard blocks in the XG logs?',
  ],
  nextgen_firewall: [
    'Why can a Layer-7 Next-Gen Firewall detect tunnels that slip past TCP 443 rules?',
    'What Zero Trust posture gaps look dangerous alongside Cloud IAM logs?',
    'Explain how to interpret the Kubernetes runtime or NGFW output in my console.',
  ],
  malware_analysis: [
    'Why does high section entropy (near 8.0) indicate packed or encrypted malware?',
    'How do VirtualAllocEx, WriteProcessMemory, and CreateRemoteThread work together?',
    'Explain how to read static YARA vs dynamic sandbox behavior output safely.',
  ],
};

const DEFAULT_PROMPTS = [
  'Which command should I run first in this lab?',
  'How do I inspect the anomalies in my recent terminal output?',
  'What security principle applies to this environment?',
];

export function LabMentorSidebar({
  template,
  recentTerminalLines,
  onClose,
}: {
  template: LabTemplate;
  recentTerminalLines: string[];
  onClose?: () => void;
}) {
  const [hintLevel, setHintLevel] = useState<MentorHintLevel>(1);
  const [questionInput, setQuestionInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messagesByLab, setMessagesByLab] = useState<Record<string, MentorMessage[]>>({});

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const activeMessages = messagesByLab[template.key] || [];
  const suggestedPrompts = LAB_SUGGESTED_PROMPTS[template.key] || DEFAULT_PROMPTS;
  const isNetworkSpecialty =
    template.key === 'networking_firewall' ||
    template.key === 'cisco_packet' ||
    template.key === 'wireshark_pcap' ||
    template.key === 'nmap_recon';
  const isNextGenSpecialty =
    template.key === 'crowdstrike_edr' ||
    template.key === 'sophos_xdr' ||
    template.key === 'nextgen_firewall' ||
    template.key === 'malware_analysis';

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, loading]);

  const askMentor = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (trimmed.length < 3 || loading) return;

    setError(null);
    setQuestionInput('');
    const labKey = template.key;

    const userMessage: MentorMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      hintLevel,
    };

    const priorMessages = messagesByLab[labKey] || [];
    setMessagesByLab((prev) => ({
      ...prev,
      [labKey]: [...(prev[labKey] || []), userMessage],
    }));

    setLoading(true);
    try {
      const res = await apiRequest<{
        reply: string;
        hintLevel: MentorHintLevel;
        templateKey: LabEnvironmentKey;
      }>('/api/labs/mentor', {
        method: 'POST',
        body: JSON.stringify({
          templateKey: labKey,
          question: trimmed,
          hintLevel,
          recentTerminalLines: recentTerminalLines.slice(-18),
          history: priorMessages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const mentorMessage: MentorMessage = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: res.reply,
        hintLevel: res.hintLevel,
      };
      setMessagesByLab((prev) => ({
        ...prev,
        [labKey]: [...(prev[labKey] || []), mentorMessage],
      }));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reach AI Lab Mentor right now.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleClearThread = () => {
    setError(null);
    setMessagesByLab((prev) => ({
      ...prev,
      [template.key]: [],
    }));
  };

  return (
    <Panel className="flex flex-col overflow-hidden">
      {/* Sidebar Header */}
      <div className="px-4 py-3.5 border-b border-slate-800/80 bg-[#080E1A] flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>AI Lab Mentor</span>
          </div>
          <InlineMeta
            items={[
              isNextGenSpecialty
                ? 'Next-Gen EDR / XDR Coach'
                : isNetworkSpecialty
                  ? 'Networking & Firewall Coach'
                  : 'Lab Coach',
              'No-Spoiler Mode',
            ]}
          />
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {activeMessages.length > 0 ? (
            <button
              type="button"
              onClick={handleClearThread}
              title="Clear mentor conversation"
              aria-label="Clear mentor conversation"
              className="p-1.5 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          ) : null}
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              title="Close Lab Mentor sidebar"
              aria-label="Close Lab Mentor sidebar"
              className="p-1.5 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Hint Depth Selector */}
      <div className="px-4 py-3 border-b border-slate-800/80 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="font-medium text-slate-300">Hint Depth</span>
          <span>Guides without spoiling answers</span>
        </div>
        <div
          className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-[#080E1A] border border-slate-800"
          role="radiogroup"
          aria-label="Select Lab Mentor hint depth"
        >
          {HINT_TIERS.map((tier) => {
            const active = hintLevel === tier.level;
            return (
              <button
                key={tier.level}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setHintLevel(tier.level)}
                className={`px-2 py-1.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {tier.label}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500">
          {HINT_TIERS.find((t) => t.level === hintLevel)?.summary}
        </p>
      </div>

      {/* Mentor Thread / Empty Prompts */}
      <div className="flex-1 min-h-[260px] max-h-[380px] overflow-y-auto p-4 space-y-3 bg-[#09101E]">
        {error ? (
          <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />
        ) : null}

        {activeMessages.length === 0 ? (
          <div className="space-y-3">
            <div className="p-3 rounded-md bg-[#0F172A] border border-slate-800/80 text-xs text-slate-300 leading-relaxed space-y-1.5">
              <div className="flex items-center gap-1.5 font-medium text-emerald-400">
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>Contextual Guidance Active</span>
              </div>
              <p className="text-slate-400">
                Ask about <span className="text-slate-200">{template.title}</span> commands, firewall rule logic, or your recent terminal output. Hints never reveal graded answers.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-400">
                Suggested Hint Prompts
              </div>
              {suggestedPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={loading}
                  onClick={() => void askMentor(prompt)}
                  className="w-full text-left px-3 py-2 rounded-md bg-[#0F172A] border border-slate-800/80 hover:border-cyan-500/50 text-xs text-slate-300 hover:text-cyan-200 transition-colors flex items-start gap-2 cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-cyan-400 mt-0.5 shrink-0" />
                  <span>{prompt}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {activeMessages.map((msg) => (
              <div
                key={msg.id}
                className={`p-3 rounded-md text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-cyan-950/35 border border-cyan-800/40 text-cyan-100 ml-4'
                    : 'bg-[#0F172A] border border-slate-800/80 text-slate-200 mr-2'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1 text-[11px] text-slate-400">
                  <span className="font-medium text-slate-300">
                    {msg.role === 'user' ? 'You' : 'Lab Mentor'}
                  </span>
                  {msg.hintLevel ? <span>Tier {msg.hintLevel}</span> : null}
                </div>
                <div className="whitespace-pre-wrap">{msg.text}</div>
              </div>
            ))}
            {loading ? (
              <div className="p-3 rounded-md bg-[#0F172A] border border-slate-800/80 text-xs text-slate-400 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                <span>Analyzing terminal context for a non-spoiler hint...</span>
              </div>
            ) : null}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Context Indicator & Question Form */}
      <div className="p-3 border-t border-slate-800/80 bg-[#080E1A] space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5 truncate">
            <Terminal className="w-3 h-3 text-cyan-400 shrink-0" />
            <span className="truncate">
              Reads last {Math.min(recentTerminalLines.length, 18)} console lines
            </span>
          </span>
          {activeMessages.length > 0 && recentTerminalLines.length > 1 ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => void askMentor('Explain what to check next based on my latest terminal output.')}
              className="text-cyan-400 hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Explain output
            </button>
          ) : null}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askMentor(questionInput);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={questionInput}
            onChange={(e) => setQuestionInput(e.target.value)}
            placeholder={`Ask about ${template.key.replace('_', ' ')}...`}
            aria-label="Ask Lab Mentor a question"
            className="flex-1 min-w-0 px-3 py-2 text-xs rounded-md bg-[#0F172A] border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={loading || questionInput.trim().length < 3}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Hint
          </button>
        </form>
      </div>
    </Panel>
  );
}
