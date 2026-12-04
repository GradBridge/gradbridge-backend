// Loads the frontend demo story (prisma/frontend/seed.ts, the unmodified mock seed) into the database.
// Run: npm run seed        (needs the tables first: `npx prisma db push` or `npm run db:init`)
import 'dotenv/config';
import { Prisma, PrismaClient } from '../src/generated/prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { buildSeed } from './frontend/seed';

const d = (v: string) => new Date(v);
const dOpt = (v?: string | null) => (v ? new Date(v) : null);
/** TypeScript interfaces have no index signature, so Prisma's Json type needs an explicit cast. */
const json = (v: unknown) => v as Prisma.InputJsonValue;

export async function seedDatabase(prisma: PrismaClient) {
  const db = buildSeed();
  const dept = new Map([...db.students, ...db.doctors].map((x) => [x.id, x.department]));
  const companyOf = new Map(db.companyUsers.map((x) => [x.id, x.companyId]));

  // Start clean (children first), so the script can be re-run.
  for (const t of ['answer', 'question', 'chatMessage', 'weeklyReport', 'task', 'meeting', 'defenseResult', 'wizardDraft', 'supervisionRequest',
    'membership', 'team', 'eventProject', 'jobFairSlot', 'appEvent', 'proposal', 'challenge', 'savedProject', 'contactRequest', 'notification',
    'auditEntry', 'session', 'otpChallenge', 'project', 'user', 'company'] as const) {
    await (prisma[t] as unknown as { deleteMany: () => Promise<unknown> }).deleteMany();
  }

  await prisma.company.createMany({
    data: db.companies.map((c) => ({ ...c, verifiedAt: dOpt(c.verifiedAt) })),
  });
  await prisma.user.createMany({
    data: db.users.map((u) => ({
      id: u.id, name: u.name, email: u.email.toLowerCase(), role: u.role, status: u.status, createdAt: d(u.createdAt),
      department: dept.get(u.id) ?? null, companyId: companyOf.get(u.id) ?? null,
    })),
  });
  // Preferences saved per user in the mock (empty in the seed, but kept for when the frontend adds some).
  for (const [userId, prefs] of Object.entries(db.preferences)) await prisma.user.update({ where: { id: userId }, data: { preferences: json(prefs) } });

  await prisma.project.createMany({
    data: db.projects.map((p) => ({
      id: p.id, name: p.name, field: p.field, readiness: p.readiness, status: p.status, privacy: p.privacy, department: p.department,
      description: p.description ?? null, problem: p.problem, solution: p.solution, results: json(p.results), technologies: json(p.technologies),
      supervisorId: p.supervisorId, evidence: json(p.evidence), academicYear: p.academicYear, createdAt: d(p.createdAt),
      finalSubmittedAt: dOpt(p.finalSubmittedAt), defendedAt: dOpt(p.defendedAt), publishedAt: dOpt(p.publishedAt),
      review: p.review ? json(p.review) : undefined,
    })),
  });
  await prisma.team.createMany({
    data: db.teams.map((t) => ({
      id: t.id, name: t.name, projectId: t.projectId, joinCode: t.joinCode.code, joinCodeExpiresAt: d(t.joinCode.expiresAt),
      joinCodeDisabled: t.joinCode.disabled, maxSize: t.joinCode.maxSize, startDate: d(t.startDate), endDate: d(t.endDate),
    })),
  });
  await prisma.membership.createMany({ data: db.memberships.map((m) => ({ ...m, joinedAt: d(m.joinedAt) })) });
  await prisma.supervisionRequest.createMany({ data: db.supervision.map((s) => ({ ...s, createdAt: d(s.createdAt) })) });
  await prisma.meeting.createMany({ data: db.meetings });
  await prisma.defenseResult.createMany({ data: db.defenses.map((x) => ({ ...x, date: d(x.date) })) });
  await prisma.task.createMany({
    data: db.tasks.map((t) => ({
      id: t.id, teamId: t.teamId, phase: t.phase, title: t.title, description: t.description, startDate: d(t.startDate), dueDate: d(t.dueDate),
      status: t.status, isLate: t.isLate, assigneeId: t.assigneeId, completionNote: t.completionNote ?? null, completedAt: dOpt(t.completedAt),
    })),
  });
  await prisma.weeklyReport.createMany({ data: db.reports.map((r) => ({ ...r, weekOf: d(r.weekOf), sentAt: d(r.sentAt) })) });
  await prisma.chatMessage.createMany({ data: db.chat.map((m) => ({ ...m, sentAt: d(m.sentAt) })) });
  await prisma.question.createMany({
    data: db.questions.map(({ answers: _a, ...q }) => ({ ...q, createdAt: d(q.createdAt) })),
  });
  await prisma.answer.createMany({
    data: db.questions.flatMap((q) => q.answers.map((a) => ({ id: a.id, questionId: q.id, authorId: a.authorId, authorName: a.authorName, body: a.body, at: d(a.at) }))),
  });
  await prisma.contactRequest.createMany({
    data: db.contactRequests.map((c) => ({ ...c, createdAt: d(c.createdAt), studentRespondedAt: dOpt(c.studentRespondedAt), decidedAt: dOpt(c.decidedAt) })),
  });
  await prisma.savedProject.createMany({ data: db.savedProjects });
  await prisma.challenge.createMany({ data: db.challenges.map((c) => ({ ...c, deadline: d(c.deadline), createdAt: d(c.createdAt) })) });
  await prisma.proposal.createMany({ data: db.proposals.map((p) => ({ ...p, projectId: p.projectId ?? null, createdAt: d(p.createdAt) })) });
  await prisma.appEvent.createMany({
    data: db.events.map((e) => ({ id: e.id, type: e.type, title: e.title, date: d(e.date), location: e.location, openToCompanies: e.openToCompanies, active: e.active })),
  });
  await prisma.jobFairSlot.createMany({ data: db.events.flatMap((e) => e.slots.map((s) => ({ id: s.id, eventId: e.id, time: s.time, companyId: s.companyId }))) });
  await prisma.eventProject.createMany({ data: db.events.flatMap((e) => e.projects.map((p, position) => ({ eventId: e.id, projectId: p.projectId, qrToken: p.qrToken, attended: p.attended, position }))) });
  await prisma.notification.createMany({ data: db.notifications.map((n) => ({ ...n, createdAt: d(n.createdAt) })) });
  await prisma.auditEntry.createMany({ data: db.audit.map((a) => ({ ...a, at: d(a.at) })) });
  await prisma.wizardDraft.createMany({
    data: db.drafts.map((w) => {
      const { projectId, step, savedAt, ...data } = w;
      return { projectId, step, savedAt: d(savedAt), data: json(data) };
    }),
  });

  return {
    users: db.users.length, projects: db.projects.length, teams: db.teams.length, tasks: db.tasks.length, reports: db.reports.length,
    events: db.events.length, notifications: db.notifications.length,
  };
}

if (require.main === module) {
  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL ?? 'file:./dev.db' }) });
  seedDatabase(prisma)
    .then((n) => console.log('Seeded:', n))
    .catch((e) => {
      const msg = String(e?.message ?? e);
      console.error(/no such table/i.test(msg) ? 'The tables do not exist yet. Run `npx prisma db push` (or `npm run db:init`) first.' : msg);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
