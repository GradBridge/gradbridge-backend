import { Injectable } from '@nestjs/common';
import { AccessService, teamInclude } from '../common/access.service';
import { AuthUser } from '../common/auth';
import { fail, invalid } from '../common/errors';
import { iso, isoOpt, toChallengeView } from '../common/mappers';
import { SupportService } from '../common/support.service';
import { parseDate } from '../common/util';
import { PrismaService } from '../prisma/prisma.service';
import { ChallengeDto, ContactRequestDto, ProposalDto, VerificationDto } from './company.dto';

const challengeInclude = { company: true, _count: { select: { proposals: true } } } as const;
const NOT_VERIFIED = 'Your company must be verified by the faculty before you can do this.';

const toCompany = (c: { id: string; name: string; domain: string; workEmail: string; registrationNumber: string; website: string; status: string; jobFairs: unknown; about: string; verifiedAt: Date | null }) => ({
  id: c.id, name: c.name, domain: c.domain, workEmail: c.workEmail, registrationNumber: c.registrationNumber, website: c.website,
  status: c.status, jobFairs: c.jobFairs, about: c.about, ...(c.verifiedAt ? { verifiedAt: iso(c.verifiedAt) } : {}),
});
const toProposal = (p: { id: string; challengeId: string; teamId: string; studentId: string; teamName: string; text: string; projectId: string | null; createdAt: Date }) => ({
  id: p.id, challengeId: p.challengeId, teamId: p.teamId, studentId: p.studentId, teamName: p.teamName, text: p.text,
  ...(p.projectId ? { projectId: p.projectId } : {}), createdAt: iso(p.createdAt),
});

@Injectable()
export class CompanyService {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly support: SupportService) {}

  private requireVerified(user: AuthUser) {
    if (user.companyStatus !== 'verified') fail('FORBIDDEN', NOT_VERIFIED);
  }
  private async myCompany(user: AuthUser) {
    const c = user.companyId ? await this.prisma.company.findUnique({ where: { id: user.companyId } }) : null;
    return c ?? fail('NOT_FOUND', 'We could not find your company.');
  }
  private async adminIds() {
    return (await this.prisma.user.findMany({ where: { role: 'admin', status: 'active' }, select: { id: true } })).map((u) => u.id);
  }
  private async leaderIds(teamId: string) {
    return (await this.prisma.membership.findMany({ where: { teamId, isLeader: true, state: 'active' } })).map((m) => m.studentId);
  }

  // ----- contact requests (interest) -----
  private async view(rows: Array<{ id: string; companyId: string; projectId: string; message: string; status: string; createdAt: Date; studentRespondedAt: Date | null; decidedAt: Date | null }>) {
    const [projects, companies] = await Promise.all([
      this.prisma.project.findMany({ where: { id: { in: rows.map((r) => r.projectId) } }, include: { team: true } }),
      this.prisma.company.findMany({ where: { id: { in: rows.map((r) => r.companyId) } } }),
    ]);
    const pm = new Map(projects.map((p) => [p.id, p])), cm = new Map(companies.map((c) => [c.id, c]));
    return rows.map((r) => ({
      id: r.id, companyId: r.companyId, projectId: r.projectId, message: r.message, status: r.status, createdAt: iso(r.createdAt),
      ...(r.studentRespondedAt ? { studentRespondedAt: iso(r.studentRespondedAt) } : {}), ...(r.decidedAt ? { decidedAt: iso(r.decidedAt) } : {}),
      projectName: pm.get(r.projectId)?.name ?? '', companyName: cm.get(r.companyId)?.name ?? '', companyVerified: cm.get(r.companyId)?.status === 'verified',
      teamName: pm.get(r.projectId)?.team?.name ?? '',
    }));
  }

  async listContactRequests(user: AuthUser) {
    let where: object = {};
    if (user.role === 'company') where = { companyId: user.companyId ?? '-' };
    else if (user.role === 'student') {
      const m = await this.prisma.membership.findFirst({ where: { studentId: user.id, state: 'active' }, include: { team: true } });
      where = { projectId: m?.team.projectId ?? '-' };
    }
    return this.view(await this.prisma.contactRequest.findMany({ where, orderBy: { createdAt: 'desc' } }));
  }

  async createContactRequest(dto: ContactRequestDto, user: AuthUser) {
    this.requireVerified(user);
    const p = await this.access.loadProject(dto.projectId);
    if (!this.access.canViewProject(p, user)) fail('FORBIDDEN', 'You do not have access to this project.');
    const message = dto.message.trim();
    // the message is optional: the frontend dialog says so (an empty string is stored as "")
    if (await this.prisma.contactRequest.findFirst({
        // a declined request does not block a new one (same rule as the frontend mock)
        where: { companyId: user.companyId!, projectId: p.id, status: { in: ['pending', 'student_accepted', 'approved'] } },
      })) {
      fail('ALREADY_REQUESTED', 'You already sent an interest request for this project. Nothing was changed.');
    }
    const r = await this.prisma.contactRequest.create({ data: { companyId: user.companyId!, projectId: p.id, message, status: 'pending' } });
    await this.support.notify(await this.leaderIds(p.team!.id), 'request', 'A company is interested in your project', `${(await this.myCompany(user)).name} sent an interest request for "${p.name}".`, '/student/dashboard');
    return (await this.view([r]))[0];
  }

  async respondContactRequest(id: string, accept: boolean, user: AuthUser) {
    const r = await this.prisma.contactRequest.findUnique({ where: { id } });
    if (!r) fail('NOT_FOUND', 'We could not find that request.');
    const team = await this.prisma.team.findUniqueOrThrow({ where: { projectId: r!.projectId }, include: teamInclude });
    this.access.requireLeader(this.access.ctxFor(team, user), 'answer a company request');
    if (r!.status !== 'pending') fail('INVALID_STATE', 'This request was already answered. Nothing was changed.');
    const u = await this.prisma.contactRequest.update({ where: { id }, data: { status: accept ? 'student_accepted' : 'student_declined', studentRespondedAt: new Date() } });
    if (accept) await this.support.notify(await this.adminIds(), 'request', 'Interest request waiting for approval', `"${team.project.name}" accepted a company request.`, '/admin/requests');
    else await this.support.notify((await this.prisma.user.findMany({ where: { companyId: r!.companyId, role: 'company' }, select: { id: true } })).map((x) => x.id), 'request', 'Interest request declined', `The team of "${team.project.name}" declined your request.`, '/company/requests');
    return (await this.view([u]))[0];
  }

  async decideContactRequest(id: string, approve: boolean, user: AuthUser) {
    const r = await this.prisma.contactRequest.findUnique({ where: { id } });
    if (!r) fail('NOT_FOUND', 'We could not find that request.');
    if (r!.status !== 'student_accepted') fail('INVALID_STATE', 'Only a request the team has accepted can be approved or declined. Nothing was changed.');
    const u = await this.prisma.contactRequest.update({ where: { id }, data: { status: approve ? 'approved' : 'declined', decidedAt: new Date() } });
    const project = await this.prisma.project.findUniqueOrThrow({ where: { id: r!.projectId }, include: { team: true } });
    await this.support.notify((await this.prisma.user.findMany({ where: { companyId: r!.companyId, role: 'company' }, select: { id: true } })).map((x) => x.id), 'request',
      approve ? 'Interest request approved' : 'Interest request declined', approve ? `Your request for "${project.name}" was approved by the faculty.` : `Your request for "${project.name}" was declined by the faculty.`, '/company/requests');
    await this.support.audit(user, approve ? 'contact_request.approved' : 'contact_request.declined', project.name);
    return (await this.view([u]))[0];
  }

  // ----- saved projects -----
  async listSaved(user: AuthUser) {
    const rows = await this.prisma.savedProject.findMany({ where: { companyId: user.companyId ?? '-' } });
    const projects = await this.prisma.project.findMany({ where: { id: { in: rows.map((r) => r.projectId) } }, include: { team: { include: { members: { include: { student: true } } } }, supervisor: true } });
    const visible = new Set(projects.filter((p) => this.access.canViewProject(p, user)).map((p) => p.id)); // privacy may have changed since saving
    return rows.map((r) => r.projectId).filter((id) => visible.has(id));
  }
  async toggleSaved(projectId: string, user: AuthUser) {
    const p = await this.access.loadProject(projectId);
    const key = { companyId_projectId: { companyId: user.companyId!, projectId } };
    if (await this.prisma.savedProject.findUnique({ where: key })) {
      await this.prisma.savedProject.delete({ where: key });
      return { saved: false };
    }
    if (!this.access.canViewProject(p, user)) fail('FORBIDDEN', 'You do not have access to this project.');
    await this.prisma.savedProject.create({ data: { companyId: user.companyId!, projectId } });
    return { saved: true };
  }

  // ----- verification -----
  async getVerification(user: AuthUser) {
    const c = await this.myCompany(user);
    return { company: toCompany(c), canShowInterest: c.status === 'verified' };
  }
  async submitVerification(dto: VerificationDto, user: AuthUser) {
    const c = await this.myCompany(user);
    const name = dto.name.trim(), workEmail = dto.workEmail.trim().toLowerCase(), registrationNumber = dto.registrationNumber.trim();
    // A verified company keeps its status when it edits harmless fields; changing the identity details sends it back to the admin.
    const identityChanged = name !== c.name || workEmail !== c.workEmail || registrationNumber !== c.registrationNumber;
    const status = c.status === 'verified' && !identityChanged ? 'verified' : 'unverified';
    const u = await this.prisma.company.update({
      where: { id: c.id },
      data: { name, workEmail, registrationNumber, website: dto.website.trim(), jobFairs: dto.jobFairs.map((j) => j.trim()).filter(Boolean), domain: workEmail.split('@')[1] ?? c.domain, status, ...(status === 'unverified' ? { verifiedAt: null } : {}) },
    });
    if (status === 'unverified') await this.support.notify(await this.adminIds(), 'request', 'Company waiting for verification', `${name} sent its details for verification.`, '/admin/companies');
    return toCompany(u);
  }

  // ----- challenges -----
  async listMyChallenges(user: AuthUser) {
    const rows = await this.prisma.challenge.findMany({ where: user.role === 'company' ? { companyId: user.companyId ?? '-' } : {}, include: challengeInclude, orderBy: { createdAt: 'desc' } });
    return rows.map(toChallengeView);
  }
  async createChallenge(dto: ChallengeDto, user: AuthUser) {
    this.requireVerified(user);
    const deadline = parseDate(dto.deadline, 'deadline');
    if (deadline.getTime() <= Date.now()) invalid('deadline', 'The deadline must be in the future.');
    const c = await this.prisma.challenge.create({ data: { companyId: user.companyId!, title: dto.title.trim(), description: dto.description.trim(), deadline, status: 'pending_review' }, include: challengeInclude });
    return toChallengeView(c);
  }
  async closeChallenge(id: string, user: AuthUser) {
    const c = await this.prisma.challenge.findUnique({ where: { id } });
    if (!c) fail('NOT_FOUND', 'We could not find that challenge.');
    if (user.role === 'company' && c!.companyId !== user.companyId) fail('FORBIDDEN', 'This challenge belongs to another company.');
    if (c!.status !== 'published') fail('INVALID_STATE', 'Only a published challenge can be closed. Nothing was changed.');
    return toChallengeView(await this.prisma.challenge.update({ where: { id }, data: { status: 'closed' }, include: challengeInclude }));
  }

  // ----- proposals -----
  async submitProposal(challengeId: string, dto: ProposalDto, user: AuthUser) {
    const c = await this.prisma.challenge.findUnique({ where: { id: challengeId } });
    if (!c || c.status === 'pending_review' || c.status === 'rejected') fail('NOT_FOUND', 'We could not find that challenge.'); // pending and rejected stay hidden
    const m = await this.prisma.membership.findFirst({ where: { studentId: user.id, state: 'active', isLeader: true }, include: { team: true } });
    if (!m) fail('FORBIDDEN', 'Only a team leader can send a proposal.');
    if (c!.status === 'closed' || c!.deadline.getTime() < Date.now()) fail('INVALID_STATE', 'This challenge is closed. Nothing was changed.');
    const text = dto.text.trim();
    if (!text) invalid('text', 'Please write your proposal.');
    if (dto.projectId && dto.projectId !== m!.team.projectId) invalid('projectId', 'You can only attach your own team’s project.');
    if (await this.prisma.proposal.findFirst({ where: { challengeId, teamId: m!.teamId } })) fail('ALREADY_REQUESTED', 'Your team already sent a proposal for this challenge. Nothing was changed.');
    const p = await this.prisma.proposal.create({ data: { challengeId, teamId: m!.teamId, studentId: user.id, teamName: m!.team.name, text, projectId: dto.projectId ?? null } });
    await this.support.notify((await this.prisma.user.findMany({ where: { companyId: c!.companyId, role: 'company' }, select: { id: true } })).map((x) => x.id), 'request', 'New proposal for your challenge', `"${m!.team.name}" sent a proposal for "${c!.title}".`, '/company/challenges');
    return toProposal(p);
  }
  async listProposals(challengeId: string, user: AuthUser) {
    const c = await this.prisma.challenge.findUnique({ where: { id: challengeId } });
    if (!c) fail('NOT_FOUND', 'We could not find that challenge.');
    if (user.role === 'company' && c!.companyId !== user.companyId) fail('FORBIDDEN', 'Only the company that owns this challenge can see its proposals.');
    return (await this.prisma.proposal.findMany({ where: { challengeId }, orderBy: { createdAt: 'desc' } })).map(toProposal);
  }
  async listMyProposals(user: AuthUser) {
    const m = await this.prisma.membership.findFirst({ where: { studentId: user.id, state: 'active' } });
    if (!m) return [];
    const rows = await this.prisma.proposal.findMany({ where: { teamId: m.teamId }, include: { challenge: true }, orderBy: { createdAt: 'desc' } });
    return rows.map((p) => ({ ...toProposal(p), challengeTitle: p.challenge.title }));
  }
}
