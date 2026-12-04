import { Injectable } from '@nestjs/common';
import { AccessService, TeamFull, teamInclude } from '../common/access.service';
import { AuthUser } from '../common/auth';
import { ACADEMIC_YEAR, DAY_MS, DEPARTMENTS } from '../common/enums';
import { fail, invalid } from '../common/errors';
import { toJoinCode, toProject, toTeamDetail } from '../common/mappers';
import { SupportService } from '../common/support.service';
import { joinCodeExpiry, makeJoinCode } from '../common/util';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProjectDto } from './teams.dto';

@Injectable()
export class TeamsService {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly support: SupportService) {}

  private async uniqueCode(): Promise<string> {
    for (let i = 0; i < 10; i++) {
      const code = makeJoinCode();
      if (!(await this.prisma.team.findUnique({ where: { joinCode: code } }))) return code;
    }
    return fail('CONFLICT', 'We could not create a join code right now. Please try again.');
  }
  private async detail(teamId: string) {
    return toTeamDetail((await this.prisma.team.findUnique({ where: { id: teamId }, include: teamInclude }))!);
  }
  private activeCount(t: TeamFull) { return t.members.filter((m) => m.state === 'active').length; }

  async workspace(user: AuthUser) {
    const rows = await this.prisma.membership.findMany({
      where: { studentId: user.id, state: { in: ['active', 'pending'] } }, include: { team: { include: teamInclude } }, orderBy: { joinedAt: 'desc' },
    });
    const active = rows.find((m) => m.state === 'active');
    if (active) {
      const project = await this.access.loadProject(active.team.projectId);
      return { membership: 'active', isLeader: active.isLeader, team: toTeamDetail(active.team), project: toProject(project) };
    }
    const pending = rows.find((m) => m.state === 'pending');
    if (pending) return { membership: 'pending', isLeader: false, team: null, project: null, pendingTeamName: pending.team.name };
    return { membership: 'none', isLeader: false, team: null, project: null };
  }

  async getTeam(teamId: string, user: AuthUser) {
    const c = await this.access.teamCtx(teamId, user);
    this.access.requireTeamViewer(c);
    return toTeamDetail(c.team);
  }

  async createProject(dto: CreateProjectDto, user: AuthUser) {
    const mine = await this.prisma.membership.findFirst({ where: { studentId: user.id, state: { in: ['active', 'pending'] } } });
    if (mine?.state === 'active') fail('ALREADY_IN_PROJECT', 'You already belong to a project team. Leave it first to start a new one.');
    if (mine) fail('ALREADY_REQUESTED', 'You have a pending request to join a team. Cancel it first to start a new project.');
    const doctor = await this.prisma.user.findFirst({ where: { id: dto.supervisorId, role: 'doctor', status: 'active' } });
    if (!doctor) invalid('supervisorId', 'Please choose one of the available supervising doctors.');
    const department = dto.department ?? user.department;
    if (!department || !(DEPARTMENTS as readonly string[]).includes(department)) invalid('department', 'Please choose your department.');

    const now = new Date();
    const code = await this.uniqueCode();
    const project = await this.prisma.project.create({
      data: {
        name: dto.name.trim(), field: dto.field, department: department!, description: dto.description?.trim() || null,
        status: 'in_progress', privacy: 'private', readiness: 'idea', problem: '', solution: '', results: [], technologies: [], evidence: [],
        supervisorId: dto.supervisorId, academicYear: ACADEMIC_YEAR,
        team: {
          create: {
            name: `${dto.name.trim()} Team`, joinCode: code, joinCodeExpiresAt: joinCodeExpiry(now), maxSize: 5,
            startDate: now, endDate: new Date(now.getTime() + 270 * DAY_MS),
            members: { create: { studentId: user.id, state: 'active', isLeader: true } },
          },
        },
      },
      include: { team: true },
    });
    await this.prisma.supervisionRequest.create({ data: { projectId: project.id, teamId: project.team!.id, doctorId: dto.supervisorId, status: 'pending' } });
    await this.support.notify(dto.supervisorId, 'request', 'New supervision request', `${user.name} asked you to supervise "${project.name}".`, '/doctor/requests');
    return { project: toProject(await this.access.loadProject(project.id)), team: await this.detail(project.team!.id) };
  }

  async join(rawCode: string, user: AuthUser) {
    const team = await this.prisma.team.findUnique({ where: { joinCode: rawCode.trim().toUpperCase() }, include: teamInclude });
    if (!team) fail('CODE_NOT_FOUND', 'We could not find a team with that code. Please check it and try again.');
    const t = team!;
    if (t.joinCodeDisabled) fail('CODE_DISABLED', 'The team leader turned this code off. Ask them for a new one.');
    if (t.joinCodeExpiresAt < new Date()) fail('CODE_EXPIRED', 'This code has expired. Ask the team leader to renew it.');
    const mine = await this.prisma.membership.findMany({ where: { studentId: user.id, state: { in: ['active', 'pending'] } } });
    if (mine.some((m) => m.state === 'active')) fail('ALREADY_IN_PROJECT', 'You already belong to a project team.');
    if (mine.length) fail('ALREADY_REQUESTED', 'You already have a pending request to join a team.');
    if (this.activeCount(t) >= t.maxSize) fail('TEAM_FULL', 'This team is already full.');
    await this.prisma.membership.create({ data: { teamId: t.id, studentId: user.id, state: 'pending', isLeader: false } });
    const leaders = t.members.filter((m) => m.isLeader && m.state === 'active').map((m) => m.studentId);
    await this.support.notify(leaders, 'team', 'New join request', `${user.name} wants to join "${t.name}".`, '/student/team');
    return { teamName: t.name };
  }

  private async membershipCtx(membershipId: string, user: AuthUser, what: string) {
    const m = await this.prisma.membership.findUnique({ where: { id: membershipId }, include: { team: { include: teamInclude } } });
    if (!m) fail('NOT_FOUND', 'We could not find that team member.');
    const c = this.access.ctxFor(m!.team, user);
    this.access.requireLeader(c, what);
    return { m: m!, team: m!.team };
  }

  async decide(membershipId: string, accept: boolean, user: AuthUser) {
    const { m, team } = await this.membershipCtx(membershipId, user, 'answer join requests');
    if (m.state !== 'pending') fail('INVALID_STATE', 'This request was already answered. Nothing was changed.');
    if (accept) {
      if (this.activeCount(team) >= team.maxSize) fail('TEAM_FULL', 'The team is already full. Nothing was changed.');
      if (await this.prisma.membership.findFirst({ where: { studentId: m.studentId, state: 'active' } })) {
        fail('ALREADY_IN_PROJECT', 'This student has already joined another team. Nothing was changed.');
      }
    }
    await this.prisma.membership.update({ where: { id: m.id }, data: { state: accept ? 'active' : 'rejected', ...(accept ? { joinedAt: new Date() } : {}) } });
    await this.support.notify(m.studentId, 'team', accept ? 'You joined a team' : 'Join request declined',
      accept ? `You are now a member of "${team.name}".` : `Your request to join "${team.name}" was declined.`, accept ? '/student/team' : '/student/projects/join');
    return this.detail(team.id);
  }

  async remove(membershipId: string, user: AuthUser) {
    const { m, team } = await this.membershipCtx(membershipId, user, 'remove members');
    if (m.state !== 'active') fail('INVALID_STATE', 'Only active members can be removed. Nothing was changed.');
    if (m.isLeader) fail('INVALID_STATE', 'The leader cannot be removed. Hand over leadership first. Nothing was changed.');
    await this.prisma.$transaction([
      this.prisma.membership.update({ where: { id: m.id }, data: { state: 'removed' } }),
      this.prisma.task.updateMany({ where: { teamId: team.id, assigneeId: m.studentId, status: { not: 'done' } }, data: { assigneeId: null } }),
    ]);
    await this.support.notify(m.studentId, 'team', 'Removed from team', `You were removed from "${team.name}".`, '/student/projects/join');
    return this.detail(team.id);
  }

  async makeLeader(membershipId: string, user: AuthUser) {
    const { m, team } = await this.membershipCtx(membershipId, user, 'hand over leadership');
    if (m.state !== 'active') fail('INVALID_STATE', 'Only an active member can become the leader. Nothing was changed.');
    if (m.isLeader) fail('INVALID_STATE', 'This member is already the leader. Nothing was changed.');
    await this.prisma.$transaction([
      this.prisma.membership.updateMany({ where: { teamId: team.id, isLeader: true }, data: { isLeader: false } }),
      this.prisma.membership.update({ where: { id: m.id }, data: { isLeader: true } }),
    ]);
    await this.support.notify(m.studentId, 'team', 'You are the team leader', `You are now the leader of "${team.name}".`, '/student/team');
    return this.detail(team.id);
  }

  async renewCode(teamId: string, user: AuthUser) {
    const c = await this.access.teamCtx(teamId, user);
    this.access.requireLeader(c, 'renew the join code');
    const t = await this.prisma.team.update({ where: { id: teamId }, data: { joinCode: await this.uniqueCode(), joinCodeExpiresAt: joinCodeExpiry() } });
    return toJoinCode(t);
  }

  async setCodeDisabled(teamId: string, disabled: boolean, user: AuthUser) {
    const c = await this.access.teamCtx(teamId, user);
    this.access.requireLeader(c, 'turn the join code on or off');
    return toJoinCode(await this.prisma.team.update({ where: { id: teamId }, data: { joinCodeDisabled: disabled } }));
  }

  async leave(user: AuthUser) {
    const m = await this.prisma.membership.findFirst({ where: { studentId: user.id, state: { in: ['active', 'pending'] } }, include: { team: { include: teamInclude } } });
    if (!m) fail('NOT_FOUND', 'You are not in a team.');
    if (m!.state === 'active' && m!.isLeader) fail('INVALID_STATE', 'Hand over leadership to another member before you leave. Nothing was changed.');
    await this.prisma.$transaction([
      this.prisma.membership.update({ where: { id: m!.id }, data: { state: 'removed' } }),
      this.prisma.task.updateMany({ where: { teamId: m!.teamId, assigneeId: user.id, status: { not: 'done' } }, data: { assigneeId: null } }),
    ]);
    const leaders = m!.team.members.filter((x) => x.isLeader && x.state === 'active').map((x) => x.studentId);
    await this.support.notify(leaders, 'team', 'A member left', `${user.name} left "${m!.team.name}".`, '/student/team');
  }

  async supervisors() {
    const docs = await this.prisma.user.findMany({ where: { role: 'doctor', status: 'active' }, orderBy: { name: 'asc' } });
    return docs.map((d) => ({ id: d.id, name: d.name, department: d.department ?? '' }));
  }
}
