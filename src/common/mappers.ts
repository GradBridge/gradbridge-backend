import type { Challenge, Company, Task, WeeklyReport, ChatMessage, Question, Answer, Notification, DefenseResult } from '../generated/prisma/client';
import { ProjectFull, TeamFull } from './access.service';

export const iso = (d: Date): string => d.toISOString();
export const isoOpt = (d: Date | null | undefined): string | undefined => (d ? d.toISOString() : undefined);

export interface EvidenceLink { id: string; kind: string; label: string; url: string; allowed: boolean }

export function toProject(p: ProjectFull) {
  return {
    id: p.id, name: p.name, field: p.field, readiness: p.readiness, status: p.status, privacy: p.privacy,
    department: p.department, description: p.description ?? undefined, problem: p.problem, solution: p.solution,
    results: p.results, technologies: p.technologies, supervisorId: p.supervisorId, teamId: p.team!.id,
    evidence: p.evidence, academicYear: p.academicYear, createdAt: iso(p.createdAt),
    finalSubmittedAt: isoOpt(p.finalSubmittedAt), defendedAt: isoOpt(p.defendedAt), publishedAt: isoOpt(p.publishedAt),
    review: p.review ?? undefined,
  };
}

/** Public shape. Names only for the team: no e-mail, no phone, no ids of students. */
export function toPublicProject(p: ProjectFull) {
  const { teamId: _t, review: _r, evidence: _e, ...rest } = toProject(p);
  const review = p.review as { decision?: string } | null;
  return {
    ...rest,
    evidence: (p.evidence as unknown as EvidenceLink[]).filter((e) => e.allowed),
    supervisorName: p.supervisor.name,
    team: p.team!.members
      .filter((m) => m.state === 'active')
      .sort((a, b) => Number(b.isLeader) - Number(a.isLeader) || a.joinedAt.getTime() - b.joinedAt.getTime())
      .map((m) => ({ name: m.student.name, isLeader: m.isLeader })),
    verifiedBySupervisor: p.status === 'published' && review?.decision === 'approved',
  };
}

export const toJoinCode = (t: { joinCode: string; joinCodeExpiresAt: Date; joinCodeDisabled: boolean; maxSize: number }) => ({
  code: t.joinCode, expiresAt: iso(t.joinCodeExpiresAt), disabled: t.joinCodeDisabled, maxSize: t.maxSize,
});

/** Includes member e-mails: only call for team members, the supervisor or admins. */
export function toTeamDetail(t: TeamFull) {
  return {
    id: t.id, name: t.name, projectId: t.projectId, joinCode: toJoinCode(t),
    startDate: iso(t.startDate), endDate: iso(t.endDate),
    members: t.members
      .filter((m) => m.state === 'active' || m.state === 'pending')
      .sort((a, b) => Number(b.isLeader) - Number(a.isLeader) || a.joinedAt.getTime() - b.joinedAt.getTime())
      .map((m) => ({
        id: m.id, teamId: m.teamId, studentId: m.studentId, state: m.state, isLeader: m.isLeader,
        joinedAt: iso(m.joinedAt), name: m.student.name, email: m.student.email,
      })),
    projectName: t.project.name, supervisorId: t.project.supervisorId, supervisorName: t.project.supervisor.name,
  };
}

export const toTask = (t: Task) => ({
  id: t.id, teamId: t.teamId, phase: t.phase, title: t.title, description: t.description,
  startDate: iso(t.startDate), dueDate: iso(t.dueDate), status: t.status, isLate: t.isLate,
  assigneeId: t.assigneeId, completionNote: t.completionNote ?? undefined, completedAt: isoOpt(t.completedAt),
});
export const toReport = (r: WeeklyReport) => ({
  id: r.id, teamId: r.teamId, authorId: r.authorId, weekOf: iso(r.weekOf), completed: r.completed,
  next: r.next, blockers: r.blockers, sentAt: iso(r.sentAt), readByDoctor: r.readByDoctor,
});
export const toChat = (m: ChatMessage) => ({
  id: m.id, teamId: m.teamId, authorId: m.authorId, authorName: m.authorName, body: m.body, sentAt: iso(m.sentAt),
});
export const toQuestion = (q: Question & { answers: Answer[] }) => ({
  id: q.id, teamId: q.teamId, authorId: q.authorId, authorName: q.authorName, title: q.title, body: q.body,
  status: q.status, createdAt: iso(q.createdAt),
  answers: [...q.answers].sort((a, b) => a.at.getTime() - b.at.getTime())
    .map((a) => ({ id: a.id, authorId: a.authorId, authorName: a.authorName, body: a.body, at: iso(a.at) })),
});
export const toNotification = (n: Notification) => ({
  id: n.id, userId: n.userId, type: n.type, title: n.title, body: n.body, link: n.link, read: n.read, createdAt: iso(n.createdAt),
});
export const toDefense = (d: DefenseResult) => ({
  id: d.id, projectId: d.projectId, date: iso(d.date), result: d.result, notes: d.notes, recordedById: d.recordedById,
});
export const toChallengeView = (c: Challenge & { company: Company; _count: { proposals: number } }) => ({
  id: c.id, companyId: c.companyId, title: c.title, description: c.description, deadline: iso(c.deadline),
  status: c.status, createdAt: iso(c.createdAt),
  companyName: c.company.name, companyVerified: c.company.status === 'verified', proposalCount: c._count.proposals,
});
