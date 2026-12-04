import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, Viewer } from './auth';
import { fail } from './errors';

export const projectInclude = { team: { include: { members: { include: { student: true } } } }, supervisor: true } satisfies Prisma.ProjectInclude;
export type ProjectFull = Prisma.ProjectGetPayload<{ include: typeof projectInclude }>;
export const teamInclude = { project: { include: { supervisor: true } }, members: { include: { student: true } } } satisfies Prisma.TeamInclude;
export type TeamFull = Prisma.TeamGetPayload<{ include: typeof teamInclude }>;

export interface TeamCtx {
  team: TeamFull;
  isMember: boolean; isLeader: boolean; isSupervisor: boolean; isAdmin: boolean;
}

@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  async loadProject(id: string): Promise<ProjectFull> {
    const p = await this.prisma.project.findUnique({ where: { id }, include: projectInclude });
    if (!p) fail('NOT_FOUND', 'We could not find that project.');
    return p!;
  }

  /** Section 1.3 of the contract, in the order written there. */
  canViewProject(p: ProjectFull, v: Viewer): boolean {
    if (v?.role === 'admin') return true;
    if (v?.role === 'student' && p.team?.members.some((m) => m.studentId === v.id && m.state === 'active')) return true;
    if (v?.role === 'doctor' && p.supervisorId === v.id && !p.supervisorDeclined) return true;
    if (p.status !== 'published') return false;
    const student = v?.role === 'student';
    const doctor = v?.role === 'doctor';
    const verifiedCompany = v?.role === 'company' && v.companyStatus === 'verified';
    switch (p.privacy) {
      case 'public': return true;
      case 'college_only': return student || doctor;
      case 'companies_after_approval': return student || doctor || verifiedCompany;
      default: return false; // private
    }
  }

  async teamCtx(teamId: string, user: AuthUser): Promise<TeamCtx> {
    const team = await this.prisma.team.findUnique({ where: { id: teamId }, include: teamInclude });
    if (!team) fail('NOT_FOUND', 'We could not find that team.');
    return this.ctxFor(team!, user);
  }

  ctxFor(team: TeamFull, user: AuthUser): TeamCtx {
    const me = user.role === 'student' ? team.members.find((m) => m.studentId === user.id && m.state === 'active') : undefined;
    return {
      team, isMember: !!me, isLeader: !!me?.isLeader,
      isSupervisor: user.role === 'doctor' && team.project.supervisorId === user.id && !team.project.supervisorDeclined,
      isAdmin: user.role === 'admin',
    };
  }

  /** Team members, the supervising doctor and admins. */
  requireTeamViewer(c: TeamCtx): void {
    if (!(c.isMember || c.isSupervisor || c.isAdmin)) fail('FORBIDDEN', 'Only the team, its supervising doctor and admins can see this.');
  }
  requireLeader(c: TeamCtx, what = 'do this'): void {
    if (!c.isLeader) fail('FORBIDDEN', `Only the team leader can ${what}.`);
  }
}
