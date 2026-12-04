import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AccessService, ProjectFull, projectInclude } from '../common/access.service';
import { AuthUser, Viewer } from '../common/auth';
import { fail, invalid } from '../common/errors';
import { EvidenceLink, iso, toDefense, toProject, toPublicProject } from '../common/mappers';
import { SupportService } from '../common/support.service';
import { PrismaService } from '../prisma/prisma.service';
import { EvidenceDto, FinalSubmissionDto, ProjectQueryDto, WizardDraftDto, WizardInputDto } from './projects.dto';

const WITHDRAWABLE = ['defended', 'pending_approval', 'published', 'rejected'];

const withIds = (list: EvidenceDto[]): EvidenceLink[] => list.map((e) => ({ id: e.id?.trim() || randomUUID(), kind: e.kind, label: e.label.trim(), url: e.url, allowed: e.allowed }));

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly support: SupportService) {}

  /** Public catalogue: published projects only, then the privacy table for this caller. */
  async list(q: ProjectQueryDto, viewer: Viewer) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 6;
    const rows = await this.prisma.project.findMany({
      where: { status: 'published', ...(q.field ? { field: q.field } : {}), ...(q.readiness ? { readiness: q.readiness } : {}) },
      include: projectInclude,
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    });
    const needle = q.q?.trim().toLowerCase();
    const visible = rows.filter((p) => {
      if (!this.access.canViewProject(p, viewer)) return false;
      if (!needle) return true;
      const hay = [p.name, p.description ?? '', p.problem, p.solution, ...(p.technologies as string[])].join(' ').toLowerCase();
      return hay.includes(needle);
    });
    return { items: visible.slice((page - 1) * pageSize, page * pageSize).map(toPublicProject), total: visible.length, page, pageSize };
  }

  async getPublic(id: string, viewer: Viewer) {
    const p = await this.access.loadProject(id);
    if (!this.access.canViewProject(p, viewer)) fail('FORBIDDEN', 'You do not have access to this project.');
    return toPublicProject(p);
  }

  async record(id: string, user: AuthUser) {
    const p = await this.access.loadProject(id);
    const c = this.access.ctxFor(await this.teamOf(p), user);
    if (!(c.isMember || c.isSupervisor || c.isAdmin)) fail('FORBIDDEN', 'Only the team, its supervising doctor and admins can open the full project record.');
    return toProject(p);
  }

  private async teamOf(p: ProjectFull) {
    const team = await this.prisma.team.findUnique({ where: { id: p.team!.id }, include: { project: { include: { supervisor: true } }, members: { include: { student: true } } } });
    return team!;
  }

  private async leaderCtx(projectId: string, user: AuthUser, what: string) {
    const p = await this.access.loadProject(projectId);
    const c = this.access.ctxFor(await this.teamOf(p), user);
    this.access.requireLeader(c, what);
    return { p, c };
  }
  private async memberCtx(projectId: string, user: AuthUser) {
    const p = await this.access.loadProject(projectId);
    const c = this.access.ctxFor(await this.teamOf(p), user);
    if (!c.isMember) fail('FORBIDDEN', 'Only team members can see this.');
    return { p, c };
  }
  private async reload(id: string) { return toProject(await this.access.loadProject(id)); }

  // ----- wizard -----
  async getDraft(projectId: string, user: AuthUser) {
    const { p } = await this.memberCtx(projectId, user);
    const d = await this.prisma.wizardDraft.findUnique({ where: { projectId } });
    if (!d) return null;
    const x = d.data as Record<string, unknown>;
    return {
      projectId, step: d.step, savedAt: iso(d.savedAt),
      problem: (x.problem as string) ?? p.problem, solution: (x.solution as string) ?? p.solution,
      results: x.results ?? p.results, technologies: x.technologies ?? p.technologies,
      field: x.field ?? p.field, readiness: x.readiness ?? p.readiness, evidence: x.evidence ?? p.evidence,
      privacy: (x.privacy as string | null | undefined) ?? null, consent: (x.consent as boolean) ?? false,
    };
  }

  async saveDraft(projectId: string, dto: WizardDraftDto, user: AuthUser) {
    await this.leaderCtx(projectId, user, 'save the publishing draft');
    const prev = await this.prisma.wizardDraft.findUnique({ where: { projectId } });
    const { step, ...rest } = dto;
    const data: Record<string, unknown> = { ...((prev?.data as Record<string, unknown>) ?? {}) };
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) data[k] = k === 'evidence' ? withIds(v as EvidenceDto[]) : v;
    const savedAt = new Date();
    await this.prisma.wizardDraft.upsert({
      where: { projectId }, create: { projectId, step: step ?? 1, savedAt, data: data as object },
      update: { step: step ?? prev?.step ?? 1, savedAt, data: data as object },
    });
    return (await this.getDraft(projectId, user))!;
  }

  async submitWizard(projectId: string, dto: WizardInputDto, user: AuthUser) {
    const { p } = await this.leaderCtx(projectId, user, 'send the project for publishing');
    if (p.status !== 'defended' && p.status !== 'rejected') {
      fail('INVALID_STATE', 'A project can only be sent for publishing after its defense (or after a rejection). Nothing was changed.');
    }
    if (dto.consent !== true) invalid('consent', 'You must agree to the publishing terms before sending. Nothing was changed.');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.project.update({
        where: { id: projectId },
        data: {
          problem: dto.problem.trim(), solution: dto.solution.trim(), results: dto.results as object[], technologies: dto.technologies.map((t) => t.trim()).filter(Boolean),
          field: dto.field, readiness: dto.readiness, evidence: withIds(dto.evidence) as object[], privacy: dto.privacy,
          status: 'pending_approval', review: { decision: 'pending', consentGiven: true, consentAt: now.toISOString() },
        },
      }),
      this.prisma.wizardDraft.deleteMany({ where: { projectId } }),
    ]);
    await this.support.notify(p.supervisorId, 'review', 'Project waiting for your review', `"${p.name}" was sent for publishing.`, '/doctor/reviews');
    await this.support.audit(user, 'project.publish_requested', p.name);
    return this.reload(projectId);
  }

  async submitFinal(projectId: string, dto: FinalSubmissionDto, user: AuthUser) {
    const { p } = await this.leaderCtx(projectId, user, 'make the final submission');
    if (p.status !== 'in_progress') fail('INVALID_STATE', 'The final submission was already made, or this project is no longer in progress. Nothing was changed.');
    const tasks = await this.prisma.task.findMany({ where: { teamId: p.team!.id }, select: { status: true } });
    if (!tasks.length) fail('INVALID_STATE', 'Add at least one task before the final submission. Nothing was changed.');
    if (tasks.some((t) => t.status !== 'done') && dto.confirmOpenTasks !== true) {
      fail('INVALID_STATE', 'Some tasks are still open. Confirm that you want to submit anyway. Nothing was changed.', { field: 'confirmOpenTasks' });
    }
    await this.prisma.project.update({ where: { id: projectId }, data: { status: 'submitted', finalSubmittedAt: new Date(), finalSummary: dto.summary?.trim() || null } });
    await this.support.notify(p.supervisorId, 'project', 'Final submission received', `"${p.name}" was submitted for defense.`, `/doctor/projects/${p.team!.id}`);
    await this.support.audit(user, 'project.final_submitted', p.name);
    return this.reload(projectId);
  }

  async defense(projectId: string, user: AuthUser) {
    const p = await this.access.loadProject(projectId);
    this.access.requireTeamViewer(this.access.ctxFor(await this.teamOf(p), user));
    const d = await this.prisma.defenseResult.findUnique({ where: { projectId } });
    return d ? toDefense(d) : null;
  }

  async withdraw(projectId: string, user: AuthUser) {
    const p = await this.access.loadProject(projectId);
    const c = this.access.ctxFor(await this.teamOf(p), user);
    if (!(c.isLeader || c.isAdmin)) fail('FORBIDDEN', 'Only the team leader or an admin can withdraw a project.');
    if (!WITHDRAWABLE.includes(p.status)) fail('INVALID_STATE', 'A project can only be withdrawn after its defense, and only once. Nothing was changed.');
    await this.prisma.project.update({ where: { id: projectId }, data: { status: 'withdrawn' } });
    const students = p.team!.members.filter((m) => m.state === 'active').map((m) => m.studentId).filter((id) => id !== user.id);
    await this.support.notify(students, 'project', 'Project withdrawn', `"${p.name}" was withdrawn.`, '/student/dashboard');
    if (p.supervisorId !== user.id) await this.support.notify(p.supervisorId, 'project', 'Project withdrawn', `"${p.name}" was withdrawn.`, `/doctor/projects/${p.team!.id}`);
    await this.support.audit(user, 'project.withdrawn', p.name);
    return this.reload(projectId);
  }

  async setPrivacy(projectId: string, privacy: string, user: AuthUser) {
    await this.leaderCtx(projectId, user, 'change who can see the project');
    await this.prisma.project.update({ where: { id: projectId }, data: { privacy } });
    return this.reload(projectId);
  }

  async setEvidenceVisibility(projectId: string, evidenceId: string, allowed: boolean, user: AuthUser) {
    const { p } = await this.leaderCtx(projectId, user, 'change which links are public');
    const list = p.evidence as unknown as EvidenceLink[];
    if (!list.some((e) => e.id === evidenceId)) fail('NOT_FOUND', 'We could not find that evidence link.');
    await this.prisma.project.update({ where: { id: projectId }, data: { evidence: list.map((e) => (e.id === evidenceId ? { ...e, allowed } : e)) as object[] } });
    return this.reload(projectId);
  }
}
