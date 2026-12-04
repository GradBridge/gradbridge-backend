// Types the shape checker validates responses against. Everything comes from the frontend's src/types (vendored in prisma/frontend/types),
// except Profile and ChallengeView, which the contract defines under "Extra view types" but the frontend types folder does not export.
import type { UserRow, CompanyRow, AdminProjectRow, AuditEntry, StatsSummary, AppEvent, QrPreview, ContactRequestView, Proposal, SupervisionRequest, Meeting, TeamSummary, ReviewItem, ProjectStatus, PrivacyLevel, Readiness, Field, TaskStatus, Phase, Role, ErrorCode, MembershipState, EvidenceLink, ChallengeStatus, ChatMessage, DefenseResult, Notification, Page, ParticipationRow, Preferences, Project, PublicProject, Question, SessionUser,
  Task, TeamDetail, WeeklyReport, WizardDraft, Workspace, Challenge, Department, ID, Company, CompanyStatus } from '../prisma/frontend/types';

export type SessionWithToken = SessionUser & { token: string };
export type PageOfPublicProject = Page<PublicProject>;
export type Profile = { id: ID; name: string; email: string; role: SessionUser['role']; department?: Department; companyName?: string };
export type ChallengeView = Challenge & { companyName: string; companyVerified: boolean; proposalCount: number };
export type Supervisor = { id: ID; name: string; department: Department };
export type CreateProjectResult = { project: Project; team: TeamDetail };
export type TeamArray = TeamDetail[];
export type TaskArray = Task[];
export type ReportArray = WeeklyReport[];
export type ParticipationArray = ParticipationRow[];
export type ChatArray = ChatMessage[];
export type QuestionArray = Question[];
export type NotificationArray = Notification[];
export type ChallengeViewArray = ChallengeView[];
export type SupervisorArray = Supervisor[];
export type { Task, WeeklyReport, ChatMessage, Question, Notification, Project, PublicProject, Workspace, TeamDetail, DefenseResult, WizardDraft, Preferences, SessionUser, Company, CompanyStatus, ChallengeStatus };

export type EvidenceKind = EvidenceLink['kind'];
export type TextSize = Preferences['textSize'];
export type { ProjectStatus, PrivacyLevel, Readiness, Field, TaskStatus, Phase, Department, Role, ErrorCode, MembershipState };

// ---- doctor ----
export type SupervisionRequestRow = SupervisionRequest & { projectName: string; teamName: string; leaderName: string; field: Field; description?: string };
export type MeetingRow = Meeting & { teamName: string; projectName: string };
export type DefenseRow = DefenseResult & { projectName: string; teamName: string };
export type DoctorReport = WeeklyReport & { teamName: string; projectName: string };
export type SupervisionRequestRowArray = SupervisionRequestRow[];
export type MeetingRowArray = MeetingRow[];
export type DefenseRowArray = DefenseRow[];
export type DoctorReportArray = DoctorReport[];
export type TeamSummaryArray = TeamSummary[];
export type ReviewItemArray = ReviewItem[];
export type { SupervisionRequest, Meeting, TeamSummary, ReviewItem };

// ---- company ----
export type VerificationResult = { company: Company; canShowInterest: boolean };
export type SavedToggle = { saved: boolean };
export type IdArray = string[];
export type ProposalRow = Proposal & { challengeTitle: string };
export type ContactRequestViewArray = ContactRequestView[];
export type ProposalArray = Proposal[];
export type ProposalRowArray = ProposalRow[];
export type { ContactRequestView, Proposal };

// ---- events ----
export type AppEventArray = AppEvent[];
export type { AppEvent, QrPreview };

// ---- admin ----
export type UserRowArray = UserRow[];
export type CompanyRowArray = CompanyRow[];
export type AdminProjectRowArray = AdminProjectRow[];
export type AuditEntryArray = AuditEntry[];
export type { UserRow, CompanyRow, AdminProjectRow, AuditEntry, StatsSummary };
