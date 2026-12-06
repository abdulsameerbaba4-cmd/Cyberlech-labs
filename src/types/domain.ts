export type UserRole = 'super_admin' | 'admin' | 'instructor' | 'student';

export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export type TrackSlug =
  | 'networking-fundamentals'
  | 'linux-windows-security'
  | 'ethical-hacking-web-security'
  | 'soc-analyst-threat-intel'
  | 'digital-forensics'
  | 'incident-response-advanced';

export type LabEnvironmentKey =
  | 'terminal'
  | 'networking_firewall'
  | 'cisco_packet'
  | 'wireshark_pcap'
  | 'nmap_recon'
  | 'crowdstrike_edr'
  | 'sophos_xdr'
  | 'nextgen_firewall'
  | 'malware_analysis'
  | 'kali'
  | 'ubuntu'
  | 'windows'
  | 'web_api'
  | 'soc'
  | 'forensics';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phoneNumber?: string;
  role: UserRole;
  status: 'active' | 'suspended';
  isDemo: boolean;
  batchIds: string[];
  bio: string;
  organization: string;
  totalScore: number;
  completedLessonIds: string[];
  completedLabKeys?: LabEnvironmentKey[];
  completedDailyLabIds?: string[];
  createdAt: string;
}

export interface LearningTrack {
  id: string;
  slug: TrackSlug;
  order: number;
  title: string;
  shortTitle: string;
  summary: string;
  focusAreas: string[];
  estimatedHours: number;
}

export interface Course {
  id: string;
  trackId: string;
  title: string;
  description: string;
  difficulty: DifficultyLevel;
  estimatedHours: number;
  instructorId: string;
  published: boolean;
  isDemo: boolean;
  createdAt: string;
}

export interface CourseModule {
  id: string;
  courseId: string;
  title: string;
  order: number;
  summary: string;
}

export interface Lesson {
  id: string;
  courseId: string;
  moduleId: string;
  title: string;
  order: number;
  durationMinutes: number;
  content: string;
  keyTakeaways: string[];
  isDemo: boolean;
}

export interface Challenge {
  id: string;
  trackId: string;
  courseId: string;
  title: string;
  category: string;
  difficulty: DifficultyLevel;
  points: number;
  prompt: string;
  flagFormat: string;
  hints: string[];
  expectedAnswer?: string;
  solutionGuide?: string;
  isDemo: boolean;
  createdBy: string;
  createdAt: string;
}

export interface EvidenceArtifact {
  id: string;
  label: string;
  type: 'Log' | 'Network' | 'Endpoint' | 'Memory' | 'Email';
  sourceHost: string;
  timestamp: string;
  summary: string;
  content: string;
}

export interface InvestigationQuestion {
  id: string;
  prompt: string;
  placeholder: string;
  points: number;
}

export interface InvestigationCase {
  id: string;
  trackId: string;
  title: string;
  caseCode: string;
  difficulty: DifficultyLevel;
  estimatedMinutes: number;
  maxScore: number;
  background: string;
  learningObjectives: string[];
  recommendedLab?: LabEnvironmentKey;
  solvingGuide?: string[];
  evidence: EvidenceArtifact[];
  questions: InvestigationQuestion[];
  progressiveHints: [string, string, string];
  questionAnswers?: Record<string, string[]>;
  answerExplanations?: Record<string, string>;
  isDemo: boolean;
  createdBy: string;
  createdAt: string;
}

export interface Submission {
  id: string;
  userId: string;
  userName: string;
  targetType: 'challenge' | 'case';
  targetId: string;
  targetTitle: string;
  answerPayload: Record<string, string>;
  reportText: string;
  hintsUsed: number;
  scoreAwarded: number;
  maxScore: number;
  status: 'pending_review' | 'graded' | 'passed' | 'incorrect';
  feedback: string;
  evaluatedBy: string | null;
  submittedAt: string;
  evaluatedAt: string | null;
  isDemo: boolean;
}

export interface Batch {
  id: string;
  name: string;
  cohortCode: string;
  trackId: string;
  instructorId: string;
  startDate: string;
  endDate: string;
  status: 'active' | 'upcoming' | 'archived';
  isDemo: boolean;
}

export interface LabTemplate {
  id: string;
  key: LabEnvironmentKey;
  title: string;
  osFamily: string;
  defaultDurationMinutes: number;
  description: string;
  preinstalledTools: string[];
  enabled: boolean;
  isDemo: boolean;
}

export interface LabSession {
  id: string;
  userId: string;
  templateKey: LabEnvironmentKey;
  templateTitle: string;
  state: 'idle' | 'running' | 'stopped';
  startedAt: string | null;
  expiresAt: string | null;
  remainingSeconds: number;
  isSimulated: true;
  providerNotice: string;
}

export interface AdminActiveLabSession {
  id: string;
  userId: string;
  studentName: string;
  studentPhone?: string;
  isDemo: boolean;
  templateKey: LabEnvironmentKey;
  templateTitle: string;
  startedAt: string | null;
  expiresAt: string | null;
  remainingSeconds: number;
}

export interface CertificateRecord {
  id: string;
  userId: string;
  recipientName: string;
  trackTitle: string;
  courseTitle: string;
  issuedAt: string;
  verificationCode: string;
  isDemo: boolean;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  category: 'evaluation' | 'curriculum' | 'security' | 'cohort';
  read: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole | 'anonymous';
  action: string;
  targetType: string;
  targetId: string;
  detail: string;
  timestamp: string;
}

export interface PlatformSettings {
  platformName: string;
  allowSelfRegistration: boolean;
  defaultLabMinutes: number;
  requireStrongPasswords: boolean;
  demoPreviewEnabled: boolean;
  databaseDriver: 'local-file-repository' | 'supabase-postgres';
  supabaseConfigured: boolean;
  labProviderMode: 'demo-simulated';
}

export interface AuthBootstrapState {
  superAdminClaimed: boolean;
  bootstrapSecretConfigured: boolean;
  adminPasscodeRequired: boolean;
  adminAccountPasswordConfigured?: boolean;
  demoPreviewEnabled: boolean;
  allowSelfRegistration: boolean;
  databaseDriver: 'local-file-repository' | 'supabase-postgres';
}

export type DailyLabDifficulty = 'Beginner' | 'Medium';

export interface DailyLabAssignment {
  id: string;
  dayNumber: number;
  title: string;
  phase: string;
  difficulty: DailyLabDifficulty;
  recommendedLab: LabEnvironmentKey;
  summary: string;
  steps: string[];
  taskPrompt: string;
  hint: string;
  points: number;
  enabled: boolean;
  acceptedAnswers?: string[];
  answerExplanation?: string;
}
