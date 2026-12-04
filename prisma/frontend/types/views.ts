import type {
  Company,
  ContactRequest,
  Department,
  Field,
  ID,
  Meeting,
  Phase,
  ProgressHealth,
  Project,
  ProjectStatus,
  Readiness,
  SessionUser,
  TeamDetail,
  User,
} from '.';

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProjectQuery {
  q?: string;
  field?: Field;
  readiness?: Readiness;
  page?: number;
  pageSize?: number;
}

export interface ContactRequestView extends ContactRequest {
  projectName: string;
  companyName: string;
  companyVerified: boolean;
  teamName: string;
}

export interface TeamSummary {
  teamId: ID;
  teamName: string;
  projectId: ID;
  projectName: string;
  projectStatus: ProjectStatus;
  supervisorId: ID;
  supervisorName: string;
  memberCount: number;
  progress: number;
  health: ProgressHealth;
  overdue: number;
  currentPhase: Phase;
  lastReportAt: string | null;
  unreadReports: number;
}

/** What a student sees about "my project". `team` is null when the student has none. */
export interface Workspace {
  membership: 'none' | 'pending' | 'active';
  isLeader: boolean;
  team: TeamDetail | null;
  project: Project | null;
  pendingTeamName?: string;
}

export interface ReviewItem {
  projectId: ID;
  projectName: string;
  teamName: string;
  field: Field;
  department: Department;
  status: ProjectStatus;
  submittedAt?: string;
  reviewDecision: 'pending' | 'approved' | 'rejected';
  reason?: string;
}

export interface AdminProjectRow {
  id: ID;
  name: string;
  teamName: string;
  supervisorName: string;
  department: Department;
  status: ProjectStatus;
  privacy: Project['privacy'];
  field: Field;
}

export interface CompanyRow extends Company {
  contactName: string;
}

export interface UserRow extends User {
  department?: Department;
  companyName?: string;
}

export interface TaskInput {
  phase: Phase;
  title: string;
  description?: string;
  startDate?: string;
  dueDate: string;
  assigneeId?: ID | null;
}

export interface MeetingInput {
  day: number;
  time: string;
  location: string;
  repeatWeekly: boolean;
  reminder: Meeting['reminder'];
}

export interface AuthResult {
  user: SessionUser;
}
