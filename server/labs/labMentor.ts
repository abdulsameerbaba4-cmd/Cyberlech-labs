import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { LabEnvironmentKey, LabTemplate } from '../../src/types/domain.ts';

export type MentorHintLevel = 1 | 2 | 3;

export interface MentorHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface LabMentorRequest {
  template: LabTemplate;
  relatedCaseTitles: string[];
  question: string;
  hintLevel: MentorHintLevel;
  recentTerminalLines: string[];
  history: MentorHistoryTurn[];
}

export interface LabMentorResponse {
  reply: string;
  hintLevel: MentorHintLevel;
  templateKey: LabEnvironmentKey;
  model: string;
}

const MODEL_NAME = 'gemini-4-hydrogen';

const LAB_DOMAIN_CONTEXT: Partial<Record<LabEnvironmentKey, string>> = {
  networking_firewall:
    'Simulated UFW & iptables perimeter firewall (`fw-edge-01`). Focus areas: stateful firewall rules, default policies, packet/byte counters in `iptables -L -n -v`, `ufw status verbose`, `cat firewall.log`, `tcpdump -i eth0`, and `ip route` for spotting unintended inbound permits or shadow outbound DNS egress.',
  cisco_packet:
    'Simulated Cisco IOS switch & router topology (`SW-CORE-01`, `RTR-EDGE-01`, `RTR-DIST-02`). Focus areas: `show vlan brief`, `show interfaces trunk`, `show access-lists`, `show ip int brief`, `show ip route`, `show mac address-table`, and `packet-trace` to investigate unauthorized VLAN assignments, Extended ACL permits on legacy ports, administratively down interfaces, and anomalous static routes.',
  wireshark_pcap:
    'Simulated Wireshark/tshark PCAP analysis (`capture.pcap`). Focus areas: `capinfos capture.pcap`, `tshark -r capture.pcap`, `tshark dns`, `tshark http`, `tshark syn`, `tshark smb`, `tshark stats`, and `follow-tcp-stream 12` to spot cleartext HTTP credentials, hex-encoded DNS tunneling, SYN port scans (`tcp.flags.syn==1 && tcp.flags.ack==0`), and lateral SMB sessions.',
  nmap_recon:
    'Simulated Nmap Reconnaissance & Port Scanning Workbench (`recon-01`, target scope `10.24.0.0/24`). Focus areas: `nmap -sn`, `nmap -sV` (service/version banners), `nmap -sS` (stealth half-open SYN scan), `nmap -p-` (all 65,535 ports), `nmap -O` (OS detection), and `nmap --script vuln` plus distinguishing open, closed, and filtered port states.',
  crowdstrike_edr:
    'Simulated CrowdStrike Falcon EDR & Real-Time Response console (`falcon-rtr>`). Focus areas: `falcon-detections`, `falcon-ps`, `fql-query`, `rtr-connect`, and `falcon-contain` to investigate Living-off-the-Land binaries (LOLBins like rundll32/mshta), LSASS credential dumping, Sensor Agent IDs (AID), and host network containment.',
  sophos_xdr:
    'Simulated Sophos Intercept X & XG Firewall XDR console (`sophos-xg#`). Focus areas: `sophos-heartbeat`, `cryptoguard-status`, `sophos-xg logs`, `sophos-atp events`, and `intercept-x isolate` to interpret Synchronized Security Heartbeat states (GREEN/RED), CryptoGuard ransomware behavioral detection, and lateral SMB isolation.',
  nextgen_firewall:
    'Simulated Next-Gen Firewall (App-ID / TLS Inspection), Zero Trust IAM, and Kubernetes runtime console (`ngfw-pa01>`). Focus areas: `ngfw-appid status`, `ngfw-tls decrypt-log`, `ztna-policy audit`, `cloud-iam check`, and `k8s-runtime alerts` to spot Layer-7 protocol tunneling, unauthorized IAM role assumption, and container socket breakout.',
  malware_analysis:
    'Simulated Static & Dynamic Malware Analysis Sandbox (`malware-box:~$`). Focus areas: `pe-headers`, `iat-inspect`, `strings-scan`, `yara-match`, `sandbox-run`, and `sha256-lookup` to analyze high-entropy packed PE sections, process injection Windows APIs, YARA signatures, mutex creation, and dynamic C2 callbacks.',
};

function describeHintLevel(level: MentorHintLevel): string {
  if (level === 1) {
    return 'Tier 1 (Concept Nudge): Explain the underlying networking, firewall, or Cisco IOS concept and pose one guiding question. Do not name exact culprit lines or values.';
  }
  if (level === 2) {
    return 'Tier 2 (Diagnostic Command): Recommend 1 to 2 safe diagnostic commands available in this simulated lab and explain which columns or fields to examine, without revealing the resulting culprit answer.';
  }
  return 'Tier 3 (Guided Output Reading): Walk the student through how to interpret their terminal output line by line (e.g., rule order, protocol-to-port mapping, interface status vs protocol, or static route prefix vs next-hop) so they can deduce the answer themselves without you stating it.';
}

function getFriendlyGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown AI service error');
  const lower = raw.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('401')
  ) {
    return {
      status: 403,
      message: 'Gemini API authentication failed. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Gemini API rate limit reached. Please wait a moment before requesting another hint.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 502,
      message: `Configured Gemini model (${MODEL_NAME}) is unavailable. Check API configuration.`,
    };
  }
  if (lower.includes('invalid_argument') || lower.includes('400')) {
    return {
      status: 400,
      message: `Gemini API rejected request parameters: ${raw.slice(0, 180)}`,
    };
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return {
      status: 503,
      message: 'Gemini API service is temporarily unavailable. Please retry in a few seconds.',
    };
  }
  return {
    status: 502,
    message: `Unable to reach the AI Lab Mentor right now (${raw.slice(0, 140)}).`,
  };
}

function isTransientError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed')
  );
}

export async function generateLabMentorHint(
  req: LabMentorRequest,
  apiKeyOverride?: string,
): Promise<LabMentorResponse> {
  const apiKey = (
    apiKeyOverride ??
    (typeof process !== 'undefined' ? process.env?.GEMINI_API_KEY : undefined)
  )?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable the AI Lab Mentor.',
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const domainSummary =
    LAB_DOMAIN_CONTEXT[req.template.key] ||
    `${req.template.title} (${req.template.osFamily}). ${req.template.description}`;

  const systemInstruction = [
    'You are the TGMSC & CCC AI Lab Mentor assisting cybersecurity trainees inside simulated browser labs, with deep expertise in Networking, UFW/iptables Firewalls, Cisco IOS / Packet Tracer, Wireshark packet analysis, CrowdStrike Falcon EDR, Sophos Intercept X & XG Firewall, Next-Gen Firewall / Zero Trust defense, and Static/Dynamic Malware Analysis.',
    '',
    'CRITICAL PEDAGOGICAL RULES (MUST OBEY):',
    '1. NEVER give away the final answer, exact graded solution string, flag, culprit IP address, culprit port number, culprit interface name, or exact rogue VLAN/next-hop value directly.',
    '2. Even if the student directly asks "just tell me the answer" or proposes a candidate value and asks "is X right?", refuse politely to reveal or confirm the final answer and instead guide them on how to verify it themselves from command output.',
    '3. Follow the requested Hint Tier strictly:',
    `   - ${describeHintLevel(req.hintLevel)}`,
    '4. Only suggest commands that exist in this lab or standard diagnostic reasoning. Mention that all environments are safe Phase 1 training simulations when relevant.',
    '5. Keep your response concise, structured, and easy for beginners to follow (3 to 5 short sentences or up to 3 concise bullets). Do not write long essays.',
    '',
    `CURRENT LAB CONTEXT:`,
    `- Environment: ${req.template.title} (${req.template.key})`,
    `- OS / Platform: ${req.template.osFamily}`,
    `- Available Tools/Commands: ${req.template.preinstalledTools.join(', ')}`,
    `- Domain Focus: ${domainSummary}`,
    req.relatedCaseTitles.length > 0
      ? `- Related Practice Cases: ${req.relatedCaseTitles.join('; ')}`
      : '- Related Practice Cases: General skill drill',
  ].join('\n');

  const terminalBlock =
    req.recentTerminalLines.length > 0
      ? req.recentTerminalLines.slice(-18).join('\n')
      : '(Student has not executed commands in this terminal yet.)';

  const historyBlock =
    req.history.length > 0
      ? req.history
          .slice(-6)
          .map((turn) => `${turn.role === 'user' ? 'Student' : 'Mentor'}: ${turn.text}`)
          .join('\n')
      : '(First mentor interaction in this session.)';

  const contents = [
    'Recent Simulated Terminal Activity:',
    '```',
    terminalBlock,
    '```',
    '',
    'Recent Mentor Conversation:',
    historyBlock,
    '',
    `Requested Hint Tier: Level ${req.hintLevel}`,
    `Student Question: ${req.question}`,
    '',
    'Provide a concise, encouraging, non-spoiler hint adhering strictly to the Hint Tier and No-Spoiler rules.',
  ].join('\n');

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const text = (response.text || '').trim();
      if (!text) {
        throw new Error('Empty response received from Gemini Lab Mentor.');
      }
      return {
        reply: text,
        hintLevel: req.hintLevel,
        templateKey: req.template.key,
        model: MODEL_NAME,
      };
    } catch (err) {
      lastErr = err;
      if (attempt === 0 && isTransientError(err)) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      break;
    }
  }

  const rawMsg = lastErr instanceof Error ? lastErr.message : String(lastErr || 'unknown');
  console.error('[LabMentor] Gemini API error:', rawMsg);
  const mapped = getFriendlyGeminiError(lastErr);
  const finalErr = new Error(mapped.message) as Error & { statusCode?: number };
  finalErr.statusCode = mapped.status;
  throw finalErr;
}
