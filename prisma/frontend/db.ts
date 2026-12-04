// Stand-in for the frontend's mock './db' module (not provided): just what seed.ts needs to compile and run.
import type {
  AppEvent, AuditEntry, Challenge, ChatMessage, Company, ContactRequest, DefenseResult, Department, ID, Meeting, Membership,
  Notification, Preferences, Project, Proposal, Question, SupervisionRequest, Task, Team, User, WeeklyReport, WizardDraft,
} from './types';

export interface Db {
  users: User[];
  students: Array<{ id: ID; department: Department }>;
  doctors: Array<{ id: ID; department: Department }>;
  companyUsers: Array<{ id: ID; companyId: ID }>;
  companies: Company[];
  projects: Project[];
  teams: Team[];
  memberships: Membership[];
  supervision: SupervisionRequest[];
  tasks: Task[];
  reports: WeeklyReport[];
  meetings: Meeting[];
  defenses: DefenseResult[];
  chat: ChatMessage[];
  questions: Question[];
  contactRequests: ContactRequest[];
  savedProjects: Array<{ companyId: ID; projectId: ID }>;
  challenges: Challenge[];
  proposals: Proposal[];
  events: AppEvent[];
  notifications: Notification[];
  audit: AuditEntry[];
  drafts: WizardDraft[];
  preferences: Record<ID, Preferences>;
  otp: Record<string, unknown>;
  counter: number;
}

/** ISO date n days from `now` (negative = past). */
export const daysFrom = (n: number, now = new Date()): string => new Date(now.getTime() + n * 86_400_000).toISOString();

/** The mock registers its seeder here; the backend calls buildSeed() directly, so this is a no-op. */
export const registerSeeder = (_build: () => Db): void => undefined;
