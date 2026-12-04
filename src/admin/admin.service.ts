import { Injectable } from '@nestjs/common';
import { AuthUser } from '../common/auth';
import { DEPARTMENTS, PROJECT_STATUSES, STUDENT_EMAIL_DOMAIN } from '../common/enums';
import { fail, invalid } from '../common/errors';
import { iso, isoOpt, toChallengeView } from '../common/mappers';
import { SupportService } from '../common/support.service';
import { PrismaService } from '../prisma/prisma.service';
import { CompanyDecisionDto, DoctorInviteDto, UserQueryDto } from './admin.dto';

const toUserRow = (u: { id: string; name: string; email: string; role: string; status: string; createdAt: Date; department: string | null; company?: { name: string } | null }) => ({
  id: u.id, name: u.name, email: u.email, role: u.role, status: u.status, createdAt: iso(u.createdAt),
  ...(u.department ? { department: u.department } : {}), ...(u.company ? { companyName: u.company.name } : {}),
});
const toCompanyRow = (c: { id: string; name: string; domain: string; workEmail: string; registrationNumber: string; website: string; status: string; jobFairs: unknown; about: string; verifiedAt: Date | null }, contactName: string) => ({
  id: c.id, name: c.name, domain: c.domain, workEmail: c.workEmail, registrationNumber: c.registrationNumber, website: c.website, status: c.status,
  jobFairs: c.jobFairs, about: c.about, ...(c.verifiedAt ? { verifiedAt: iso(c.verifiedAt) } : {}), contactName,
});

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService, private readonly support: SupportService) {}

  // ----- users -----
  async listUsers(q: UserQueryDto) {
    const needle = q.q?.trim().toLowerCase();
    const rows = await this.prisma.user.findMany({
      where: { ...(q.role ? { role: q.role } : {}), ...(q.status ? { status: q.status } : {}) }, include: { company: true }, orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
    return rows.filter((u) => !needle || `${u.name} ${u.email}`.toLowerCase().includes(needle)).map(toUserRow);
  }

  async setUserStatus(id: string, status: 'active' | 'suspended', admin: AuthUser) {
    const u = await this.prisma.user.findUnique({ where: { id }, include: { company: true } });
    if (!u) fail('NOT_FOUND', 'We could not find that user.');
    if (u!.id === admin.id && status === 'suspended') fail('INVALID_STATE', 'You cannot suspend your own account. Nothing was changed.');
    const updated = await this.prisma.user.update({ where: { id }, data: { status }, include: { company: true } });
    if (status === 'suspended') {
      // Signed-in sessions and any pending sign-in code stop working at once.
      await this.prisma.session.deleteMany({ where: { userId: id } });
      await this.prisma.otpChallenge.deleteMany({ where: { email: u!.email } });
    }
    await this.support.audit(admin, status === 'suspended' ? 'user.suspended' : 'user.activated', u!.email);
    return toUserRow(updated);
  }

  async inviteDoctor(dto: DoctorInviteDto, admin: AuthUser) {
    const email = dto.email.trim().toLowerCase();
    if (!email.endsWith(STUDENT_EMAIL_DOMAIN)) invalid('email', `Doctors must use a faculty e-mail ending in ${STUDENT_EMAIL_DOMAIN}.`);
    if (await this.prisma.user.findUnique({ where: { email } })) fail('CONFLICT', 'An account with this e-mail already exists. Nothing was changed.', { field: 'email' });
    const u = await this.prisma.user.create({ data: { name: dto.name.trim(), email, role: 'doctor', status: 'invited', department: dto.department } });
    await this.support.audit(admin, 'doctor.invited', email);
    return toUserRow(u);
  }

  // ----- companies -----
  private async contactNames(companyIds: string[]) {
    const users = await this.prisma.user.findMany({ where: { companyId: { in: companyIds }, role: 'company' }, orderBy: { createdAt: 'asc' } });
    const m = new Map<string, string>();
    for (const u of users) if (u.companyId && !m.has(u.companyId)) m.set(u.companyId, u.name);
    return m;
  }
  async listCompanies(status?: string) {
    const rows = await this.prisma.company.findMany({ where: status ? { status } : {}, orderBy: { name: 'asc' } });
    const names = await this.contactNames(rows.map((r) => r.id));
    return rows.map((c) => toCompanyRow(c, names.get(c.id) ?? ''));
  }
  async decideCompany(id: string, dto: CompanyDecisionDto, admin: AuthUser) {
    const c = await this.prisma.company.findUnique({ where: { id } });
    if (!c) fail('NOT_FOUND', 'We could not find that company.');
    const reason = dto.reason?.trim() ?? '';
    if (!dto.verify && !reason) invalid('reason', 'Please give the company a reason for rejecting it.');
    const next = dto.verify ? 'verified' : 'rejected';
    if (c!.status === next) fail('INVALID_STATE', `This company is already ${next}. Nothing was changed.`);
    const u = await this.prisma.company.update({ where: { id }, data: { status: next, verifiedAt: dto.verify ? new Date() : null } });
    const users = (await this.prisma.user.findMany({ where: { companyId: id, role: 'company' }, select: { id: true } })).map((x) => x.id);
    await this.support.notify(users, 'request', dto.verify ? 'Your company is verified' : 'Your company was not verified',
      dto.verify ? 'You can now show interest in projects, post challenges and reserve job fair slots.' : `The faculty could not verify your company: ${reason}`, '/company/verification');
    await this.support.audit(admin, dto.verify ? 'company.verified' : 'company.rejected', c!.name);
    return toCompanyRow(u, (await this.contactNames([id])).get(id) ?? '');
  }

  // ----- projects, audit, challenge review -----
  async listProjects() {
    const rows = await this.prisma.project.findMany({ include: { team: true, supervisor: true }, orderBy: { createdAt: 'desc' } });
    return rows.map((p) => ({ id: p.id, name: p.name, teamName: p.team?.name ?? '', supervisorName: p.supervisor.name, department: p.department, status: p.status, privacy: p.privacy, field: p.field }));
  }
  async listAudit() {
    const rows = await this.prisma.auditEntry.findMany({ orderBy: { at: 'desc' }, take: 1000 });
    return rows.map((a) => ({ id: a.id, actorId: a.actorId, actorName: a.actorName, action: a.action, target: a.target, at: iso(a.at) }));
  }
  async reviewChallenge(id: string, approve: boolean, rawReason: string | undefined, admin: AuthUser) {
    const c = await this.prisma.challenge.findUnique({ where: { id } });
    if (!c) fail('NOT_FOUND', 'We could not find that challenge.');
    if (c!.status !== 'pending_review') fail('INVALID_STATE', 'Only a challenge that is waiting for review can be approved or rejected. Nothing was changed.');
    const reason = rawReason?.trim() ?? '';
    if (!approve && !reason) invalid('reason', 'Please give the company a reason for rejecting the challenge.');
    const u = await this.prisma.challenge.update({
      where: { id }, data: { status: approve ? 'published' : 'rejected', reason: approve ? null : reason }, include: { company: true, _count: { select: { proposals: true } } },
    });
    const users = (await this.prisma.user.findMany({ where: { companyId: c!.companyId, role: 'company' }, select: { id: true } })).map((x) => x.id);
    await this.support.notify(users, 'request', approve ? 'Your challenge is published' : 'Your challenge was not approved',
      approve ? `"${c!.title}" is now visible to students.` : `"${c!.title}" was not approved: ${reason}`, '/company/challenges');
    await this.support.audit(admin, approve ? 'challenge.published' : 'challenge.rejected', c!.title);
    return toChallengeView(u);
  }

  // ----- stats (admin and doctor receive the same shape) -----
  async stats() {
    const [projects, users, companies, requests, challenges, events, eventProjects] = await Promise.all([
      this.prisma.project.findMany({ select: { id: true, department: true, status: true, technologies: true } }),
      this.prisma.user.count(), this.prisma.company.count({ where: { status: 'unverified' } }),
      this.prisma.contactRequest.findMany({ select: { projectId: true, status: true } }), this.prisma.challenge.count({ where: { status: 'pending_review' } }),
      this.prisma.appEvent.findMany({ orderBy: { date: 'asc' } }), this.prisma.eventProject.findMany(),
    ]);
    const byStatus = Object.fromEntries(PROJECT_STATUSES.map((s) => [s, 0])) as Record<string, number>;
    const byDept = new Map<string, number>(DEPARTMENTS.map((d) => [d, 0]));
    const tech = new Map<string, { name: string; count: number }>();
    for (const p of projects) {
      byStatus[p.status] = (byStatus[p.status] ?? 0) + 1;
      byDept.set(p.department, (byDept.get(p.department) ?? 0) + 1);
      for (const t of (p.technologies as string[]).map((x) => x.trim()).filter(Boolean)) {
        const k = t.toLowerCase();
        tech.set(k, { name: tech.get(k)?.name ?? t, count: (tech.get(k)?.count ?? 0) + 1 });
      }
    }
    return {
      projectsByDepartment: [...byDept].map(([department, count]) => ({ department, count })),
      topTechnologies: [...tech.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 10),
      projectsByStatus: byStatus,
      eventResults: events.map((e) => {
        const ep = eventProjects.filter((x) => x.eventId === e.id);
        const ids = new Set(ep.map((x) => x.projectId));
        return { event: e.title, attended: ep.filter((x) => x.attended).length, interested: requests.filter((r) => ids.has(r.projectId)).length };
      }),
      counts: {
        users, pendingCompanies: companies, pendingContactRequests: requests.filter((r) => r.status === 'student_accepted').length,
        pendingChallenges: challenges, pendingProjects: byStatus['pending_approval'] ?? 0,
      },
    };
  }
}
