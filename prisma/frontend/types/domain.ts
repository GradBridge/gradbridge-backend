import type {
  ChallengeStatus,
  CompanyStatus,
  ContactRequestStatus,
  Department,
  EventType,
  Field,
  MembershipState,
  Phase,
  PrivacyLevel,
  ProjectStatus,
  Readiness,
  ReviewDecision,
  Role,
  SupervisionRequestStatus,
  TaskStatus,
} from './enums';

export type ID = string;
/** ISO-8601 date-time string. */
export type ISODate = string;

// ---------- Accounts ----------
export interface User {
  id: ID;
  name: string;
  email: string;
  role: Role;
  status: 'active' | 'invited' | 'suspended';
  createdAt: ISODate;
}
export interface Student extends User {
  role: 'student';
  department: Department;
}
export interface Doctor extends User {
  role: 'doctor';
  department: Department;
}
export interface CompanyUser extends User {
  role: 'company';
  companyId: ID;
}
export interface Company {
  id: ID;
  name: string;
  domain: string;
  workEmail: string;
  registrationNumber: string;
  website: string;
  status: CompanyStatus;
  /** Job fairs the company says it attended (checked by the admin). */
  jobFairs: string[];
  about: string;
  verifiedAt?: ISODate;
}
export interface Preferences {
  textSize: 'normal' | 'large';
  highContrast: boolean;
  notifyEmail: boolean;
  notifyDigest: boolean;
  notifyDefense: boolean;
}
export interface SessionUser {
  id: ID;
  name: string;
  email: string;
  role: Exclude<Role, 'visitor'>;
  companyId?: ID;
  companyStatus?: CompanyStatus;
}

// ---------- Projects ----------
export interface ResultMetric {
  label: string;
  value: string;
}
export interface EvidenceLink {
  id: ID;
  kind: 'github' | 'report' | 'slides';
  label: string;
  url: string;
  /** The student allows this link to be shown publicly. */
  allowed: boolean;
}
export interface ReviewRecord {
  decision: ReviewDecision;
  reason?: string;
  decidedAt?: ISODate;
  decidedById?: ID;
  consentGiven: boolean;
  consentAt?: ISODate;
}
export interface Project {
  id: ID;
  name: string;
  field: Field;
  readiness: Readiness;
  status: ProjectStatus;
  privacy: PrivacyLevel;
  department: Department;
  description?: string;
  problem: string;
  solution: string;
  results: ResultMetric[];
  technologies: string[];
  supervisorId: ID;
  teamId: ID;
  evidence: EvidenceLink[];
  academicYear: string;
  createdAt: ISODate;
  finalSubmittedAt?: ISODate;
  defendedAt?: ISODate;
  publishedAt?: ISODate;
  review?: ReviewRecord;
}
/** What visitors and companies are allowed to see. Never contains student contact details. */
export interface PublicTeamMember {
  name: string;
  isLeader: boolean;
}
export interface PublicProject extends Omit<Project, 'evidence' | 'review' | 'teamId'> {
  evidence: EvidenceLink[]; // only `allowed` links
  supervisorName: string;
  team: PublicTeamMember[];
  verifiedBySupervisor: boolean;
}
export interface WizardDraft {
  projectId: ID;
  step: 1 | 2 | 3 | 4;
  savedAt: ISODate;
  problem: string;
  solution: string;
  results: ResultMetric[];
  technologies: string[];
  field: Field;
  readiness: Readiness;
  evidence: EvidenceLink[];
  privacy: PrivacyLevel | null;
  consent: boolean;
}

// ---------- Teams ----------
export interface JoinCode {
  code: string;
  expiresAt: ISODate;
  disabled: boolean;
  maxSize: number;
}
export interface Membership {
  id: ID;
  teamId: ID;
  studentId: ID;
  state: MembershipState;
  isLeader: boolean;
  joinedAt: ISODate;
}
export interface Team {
  id: ID;
  name: string;
  projectId: ID;
  joinCode: JoinCode;
  startDate: ISODate;
  endDate: ISODate;
}
export interface TeamMemberView extends Membership {
  name: string;
  email: string; // visible to the team and doctor only
}
export interface TeamDetail extends Team {
  members: TeamMemberView[];
  projectName: string;
  supervisorId: ID;
  supervisorName: string;
}

// ---------- Workspace ----------
export interface Task {
  id: ID;
  teamId: ID;
  phase: Phase;
  title: string;
  description: string;
  startDate: ISODate;
  dueDate: ISODate;
  status: TaskStatus;
  isLate: boolean;
  assigneeId: ID | null;
  completionNote?: string;
  completedAt?: ISODate;
}
export interface WeeklyReport {
  id: ID;
  teamId: ID;
  authorId: ID;
  weekOf: ISODate;
  completed: string[];
  next: string;
  blockers: string;
  sentAt: ISODate;
  readByDoctor: boolean;
}
export interface Meeting {
  id: ID;
  teamId: ID;
  doctorId: ID;
  /** 0 = Sunday … 6 = Saturday */
  day: number;
  time: string; // "11:00"
  location: string;
  repeatWeekly: boolean;
  reminder: 'scheduled' | 'not_set';
}
export interface DefenseResult {
  id: ID;
  projectId: ID;
  date: ISODate;
  result: 'passed' | 'passed_with_notes' | 'failed';
  notes: string;
  recordedById: ID;
}
export interface ChatMessage {
  id: ID;
  teamId: ID;
  authorId: ID;
  authorName: string;
  body: string;
  sentAt: ISODate;
}
export interface Answer {
  id: ID;
  authorId: ID;
  authorName: string;
  body: string;
  at: ISODate;
}
export interface Question {
  id: ID;
  teamId: ID;
  authorId: ID;
  authorName: string;
  title: string;
  body: string;
  status: 'open' | 'answered';
  createdAt: ISODate;
  answers: Answer[];
}
export interface ParticipationRow {
  studentId: ID;
  name: string;
  percent: number;
  tasksDone: number;
  explainedSubmissions: number;
  messages: number;
}
export interface SupervisionRequest {
  id: ID;
  projectId: ID;
  teamId: ID;
  doctorId: ID;
  status: SupervisionRequestStatus;
  createdAt: ISODate;
}

// ---------- Companies, challenges, events ----------
export interface ContactRequest {
  id: ID;
  companyId: ID;
  projectId: ID;
  message: string;
  status: ContactRequestStatus;
  createdAt: ISODate;
  studentRespondedAt?: ISODate;
  decidedAt?: ISODate;
}
export interface Challenge {
  id: ID;
  companyId: ID;
  title: string;
  description: string;
  deadline: ISODate;
  status: ChallengeStatus;
  createdAt: ISODate;
}
export interface Proposal {
  id: ID;
  challengeId: ID;
  teamId: ID;
  studentId: ID;
  teamName: string;
  text: string;
  projectId?: ID;
  createdAt: ISODate;
}
export interface JobFairSlot {
  id: ID;
  time: string;
  companyId: ID | null;
}
export interface EventProject {
  projectId: ID;
  qrToken: string;
  attended: boolean;
}
export interface AppEvent {
  id: ID;
  type: EventType;
  title: string;
  date: ISODate;
  location: string;
  openToCompanies: boolean;
  active: boolean;
  slots: JobFairSlot[];
  projects: EventProject[];
}
export interface QrPreview {
  token: string;
  eventTitle: string;
  sessionActive: boolean;
  /** Limited info only: no code, no report, no contact details. */
  projectId: ID;
  title: string;
  problem: string;
  teamName: string;
  doctorName: string;
}

// ---------- Platform ----------
export interface Notification {
  id: ID;
  userId: ID;
  type: 'project' | 'team' | 'request' | 'report' | 'review' | 'event' | 'system';
  title: string;
  body: string;
  link: string;
  read: boolean;
  createdAt: ISODate;
}
export interface AuditEntry {
  id: ID;
  actorId: ID;
  actorName: string;
  action: string;
  target: string;
  at: ISODate;
}
export interface StatsSummary {
  projectsByDepartment: Array<{ department: Department; count: number }>;
  topTechnologies: Array<{ name: string; count: number }>;
  projectsByStatus: Record<ProjectStatus, number>;
  eventResults: Array<{ event: string; attended: number; interested: number }>;
  counts: {
    users: number;
    pendingCompanies: number;
    pendingContactRequests: number;
    pendingChallenges: number;
    pendingProjects: number;
  };
}
