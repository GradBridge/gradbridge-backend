import { Injectable } from '@nestjs/common';
import { AccessService, TeamFull, teamInclude } from '../common/access.service';
import { AuthUser } from '../common/auth';
import { DAY_MS } from '../common/enums';
import { fail, invalid } from '../common/errors';
import { iso, toDefense, toProject, toReport } from '../common/mappers';
import { SupportService } from '../common/support.service';
import { parseDate } from '../common/util';
import { PrismaService } from '../prisma/prisma.service';
import { DefenseDto, MeetingDto, ReviewDecisionDto, SupervisionDecisionDto } from './doctor.dto';

type Review = { decision?: string; reason?: string; consentAt?: string; consentGiven?: boolean; decidedAt?: string; decidedById?: string };
const toRequest = (r: { id: string; projectId: string; teamId: string; doctorId: string; status: string; createdAt: Date }) =>
  ({ id: r.id, projectId: r.projectId, teamId: r.teamId, doctorId: r.doctorId, status: r.status, createdAt: iso(r.createdAt) });
const toMeeting = (m: { id: string; teamId: string; doctorId: string; day: number; time: string; location: string; repeatWeekly: boolean; reminder: string }) =>
  ({ id: m.id, teamId: m.teamId, doctorId: m.doctorId, day: m.day, time: m.time, location: m.location, repeatWeekly: m.repeatWeekly, reminder: m.reminder });

@Injectable()
export class DoctorService {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly support: SupportService) {}

  // ----- helpers -----
  /** Teams a doctor supervises (not declined). Admin: every team. */
  private async teamsFor(user: AuthUser, acceptedOnly = false): Promise<TeamFull[]> {
    if (user.role === 'admin') return this.prisma.team.findMany({ include: teamInclude, orderBy: { name: 'asc' } });
    const teams = await this.prisma.team.findMany({ where: { project: { supervisorId: user.id, supervisorDeclined: false } }, include: teamInclude, orderBy: { name: 'asc' } });
    if (!acceptedOnly) return teams;
    const accepted = new Set((await this.prisma.supervisionRequest.findMany({ where: { doctorId: user.id, status: 'accepted' } })).map((r) => r.projectId));
    return teams.filter((t) => accepted.has(t.projectId));
  }
  private leaderName(t: TeamFull) { return t.members.find((m) => m.isLeader && m.state === 'active')?.student.name ?? ''; }

  // ----- supervision requests -----
  async listRequests(user: AuthUser) {
    const rows = await this.prisma.supervisionRequest.findMany({ where: { doctorId: user.id }, orderBy: { createdAt: 'desc' } });
    const teams = await this.prisma.team.findMany({ where: { id: { in: rows.map((r) => r.teamId) } }, include: teamInclude });
    const byTeam = new Map(teams.map((t) => [t.id, t]));
    return rows.flatMap((r) => {
      const t = byTeam.get(r.teamId);
      if (!t) return [];
      return [{ ...toRequest(r), projectName: t.project.name, teamName: t.name, leaderName: this.leaderName(t), field: t.project.field, ...(t.project.description ? { description: t.project.description } : {}) }];
    });
  }

  async decideRequest(requestId: string, dto: SupervisionDecisionDto, user: AuthUser) {
    const r = await this.prisma.supervisionRequest.findUnique({ where: { id: requestId } });
    if (!r) fail('NOT_FOUND', 'We could not find that supervision request.');
    if (r!.doctorId !== user.id) fail('FORBIDDEN', 'This request was sent to another doctor.');
    if (r!.status !== 'pending') fail('INVALID_STATE', 'This request was already answered. Nothing was changed.');
    const reason = dto.reason?.trim() ?? '';
    if (!dto.accept && !reason) invalid('reason', 'Please give the team a reason for declining.');
    const project = await this.prisma.project.findUniqueOrThrow({ where: { id: r!.projectId } });
    const ops = [this.prisma.supervisionRequest.update({ where: { id: requestId }, data: { status: dto.accept ? 'accepted' : 'declined', reason: dto.accept ? null : reason } })];
    if (dto.accept) ops.push(this.prisma.project.update({ where: { id: project.id }, data: { supervisorId: user.id, supervisorDeclined: false } }) as never);
    else if (project.supervisorId === user.id) ops.push(this.prisma.project.update({ where: { id: project.id }, data: { supervisorDeclined: true } }) as never);
    const [updated] = await this.prisma.$transaction(ops);
    const leaders = (await this.prisma.membership.findMany({ where: { teamId: r!.teamId, isLeader: true, state: 'active' } })).map((m) => m.studentId);
    await this.support.notify(leaders, 'request', dto.accept ? 'Supervision accepted' : 'Supervision declined',
      dto.accept ? `${user.name} will supervise "${project.name}".` : `${user.name} declined to supervise "${project.name}": ${reason}`, '/student/dashboard');
    return toRequest(updated);
  }

  async requestSupervisor(projectId: string, doctorId: string, user: AuthUser) {
    const p = await this.access.loadProject(projectId);
    const c = this.access.ctxFor(await this.prisma.team.findUniqueOrThrow({ where: { id: p.team!.id }, include: teamInclude }), user);
    this.access.requireLeader(c, 'ask a doctor to supervise');
    const doctor = await this.prisma.user.findFirst({ where: { id: doctorId, role: 'doctor', status: 'active' } });
    if (!doctor) invalid('doctorId', 'Please choose one of the available supervising doctors.');
    const existing = await this.prisma.supervisionRequest.findMany({ where: { projectId } });
    if (existing.some((x) => x.status === 'pending')) fail('ALREADY_REQUESTED', 'A supervision request is already waiting for an answer. Nothing was changed.');
    if (existing.some((x) => x.status === 'accepted') && !p.supervisorDeclined) fail('INVALID_STATE', 'This project already has a supervisor. Nothing was changed.');
    const r = await this.prisma.supervisionRequest.create({ data: { projectId, teamId: p.team!.id, doctorId, status: 'pending' } });
    await this.support.notify(doctorId, 'request', 'New supervision request', `${user.name} asked you to supervise "${p.name}".`, '/doctor/requests');
    return toRequest(r);
  }

  // ----- progress tracking -----
  async summaries(teams: TeamFull[]) {
    if (!teams.length) return [];
    const ids = teams.map((t) => t.id);
    const [tasks, reports] = await Promise.all([
      this.prisma.task.findMany({ where: { teamId: { in: ids } } }),
      this.prisma.weeklyReport.findMany({ where: { teamId: { in: ids } } }),
    ]);
    const now = Date.now();
    return teams.map((t) => {
      const ts = tasks.filter((x) => x.teamId === t.id);
      const rs = reports.filter((x) => x.teamId === t.id);
      const done = ts.filter((x) => x.status === 'done').length;
      const open = ts.filter((x) => x.status !== 'done').sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
      const overdue = open.filter((x) => x.dueDate.getTime() + (x.dueDate.getUTCHours() + x.dueDate.getUTCMinutes() === 0 ? DAY_MS : 0) <= now).length;
      const last = rs.reduce<Date | null>((m, r) => (!m || r.sentAt > m ? r.sentAt : m), null);
      return {
        teamId: t.id, teamName: t.name, projectId: t.projectId, projectName: t.project.name, projectStatus: t.project.status,
        supervisorId: t.project.supervisorId, supervisorName: t.project.supervisor.name,
        memberCount: t.members.filter((m) => m.state === 'active').length,
        progress: ts.length ? Math.round((done / ts.length) * 100) : 0,
        health: overdue === 0 ? 'on_track' : overdue <= 2 ? 'at_risk' : 'late',
        overdue,
        currentPhase: open[0]?.phase ?? ts[ts.length - 1]?.phase ?? 'Proposal',
        lastReportAt: last ? iso(last) : null,
        unreadReports: rs.filter((r) => !r.readByDoctor).length,
      };
    });
  }
  async listSummaries(user: AuthUser) { return this.summaries(await this.teamsFor(user, true)); }
  async teamSummary(teamId: string, user: AuthUser) {
    const c = await this.access.teamCtx(teamId, user);
    this.access.requireTeamViewer(c);
    return (await this.summaries([c.team]))[0];
  }

  async listDoctorReports(user: AuthUser) {
    const teams = await this.teamsFor(user);
    const byTeam = new Map(teams.map((t) => [t.id, t]));
    const rows = await this.prisma.weeklyReport.findMany({ where: { teamId: { in: teams.map((t) => t.id) } }, orderBy: { sentAt: 'desc' } });
    return rows.map((r) => ({ ...toReport(r), teamName: byTeam.get(r.teamId)!.name, projectName: byTeam.get(r.teamId)!.project.name }));
  }
  async markRead(reportId: string, user: AuthUser) {
    const r = await this.prisma.weeklyReport.findUnique({ where: { id: reportId } });
    if (!r) fail('NOT_FOUND', 'We could not find that report.');
    const c = await this.access.teamCtx(r!.teamId, user);
    if (!c.isSupervisor) fail('FORBIDDEN', 'Only the supervising doctor can mark a report as read.');
    await this.prisma.weeklyReport.update({ where: { id: reportId }, data: { readByDoctor: true } });
  }

  // ----- meetings -----
  async listMeetings(user: AuthUser, teamId?: string) {
    let teams: TeamFull[];
    if (teamId) {
      const c = await this.access.teamCtx(teamId, user);
      this.access.requireTeamViewer(c);
      teams = [c.team];
    } else if (user.role === 'student') {
      const m = await this.prisma.membership.findFirst({ where: { studentId: user.id, state: 'active' }, include: { team: { include: teamInclude } } });
      teams = m ? [m.team] : [];
    } else teams = await this.teamsFor(user);
    const byTeam = new Map(teams.map((t) => [t.id, t]));
    const rows = await this.prisma.meeting.findMany({ where: { teamId: { in: teams.map((t) => t.id) } } });
    return rows.map((m) => ({ ...toMeeting(m), teamName: byTeam.get(m.teamId)!.name, projectName: byTeam.get(m.teamId)!.project.name }));
  }
  async saveMeeting(teamId: string, dto: MeetingDto, user: AuthUser) {
    const c = await this.access.teamCtx(teamId, user);
    if (!c.isSupervisor) fail('FORBIDDEN', 'Only the supervising doctor can set the weekly meeting.');
    const data = { doctorId: user.id, day: dto.day, time: dto.time, location: dto.location.trim(), repeatWeekly: dto.repeatWeekly, reminder: dto.reminder };
    const m = await this.prisma.meeting.upsert({ where: { teamId }, create: { teamId, ...data }, update: data });
    await this.support.notify(c.team.members.filter((x) => x.state === 'active').map((x) => x.studentId), 'team', 'Meeting time set',
      `${user.name} set the meeting for "${c.team.name}".`, '/student/dashboard');
    return toMeeting(m);
  }

  // ----- project reviews -----
  async listReviews(user: AuthUser) {
    const teams = await this.teamsFor(user);
    const items = teams.map((t) => ({ t, p: t.project, rv: t.project.review as Review | null }))
      .filter((x) => x.rv && ['pending_approval', 'published', 'rejected'].includes(x.p.status));
    items.sort((a, b) => Number(b.rv!.decision === 'pending') - Number(a.rv!.decision === 'pending') || (b.rv!.consentAt ?? '').localeCompare(a.rv!.consentAt ?? ''));
    return items.map(({ t, p, rv }) => ({
      projectId: p.id, projectName: p.name, teamName: t.name, field: p.field, department: p.department, status: p.status,
      ...(rv!.consentAt ? { submittedAt: rv!.consentAt } : {}), reviewDecision: rv!.decision ?? 'pending', ...(rv!.reason ? { reason: rv!.reason } : {}),
    }));
  }
  async decideReview(projectId: string, dto: ReviewDecisionDto, user: AuthUser) {
    const p = await this.access.loadProject(projectId);
    const c = this.access.ctxFor(await this.prisma.team.findUniqueOrThrow({ where: { id: p.team!.id }, include: teamInclude }), user);
    if (!c.isSupervisor) fail('FORBIDDEN', 'Only the supervising doctor can review a project.');
    if (p.status !== 'pending_approval') fail('INVALID_STATE', 'Only a project that is waiting for approval can be reviewed. Nothing was changed.');
    const reason = dto.reason?.trim() ?? '';
    if (dto.decision === 'rejected' && reason.length < 10) invalid('reason', 'Please explain the rejection in at least 10 characters so the team knows what to fix.');
    const now = new Date();
    const prev = (p.review as Review | null) ?? {};
    const review = { ...prev, decision: dto.decision, ...(dto.decision === 'rejected' ? { reason } : { reason: undefined }), decidedAt: now.toISOString(), decidedById: user.id };
    await this.prisma.project.update({
      where: { id: projectId },
      data: { status: dto.decision === 'approved' ? 'published' : 'rejected', ...(dto.decision === 'approved' ? { publishedAt: now } : {}), review: JSON.parse(JSON.stringify(review)) },
    });
    await this.support.notify(p.team!.members.filter((m) => m.state === 'active').map((m) => m.studentId), 'review',
      dto.decision === 'approved' ? 'Your project was published' : 'Your project needs changes',
      dto.decision === 'approved' ? `"${p.name}" is now published.` : `"${p.name}" was not approved: ${reason}`, '/student/dashboard');
    await this.support.audit(user, dto.decision === 'approved' ? 'project.published' : 'project.rejected', p.name);
    return toProject(await this.access.loadProject(projectId));
  }

  // ----- defense -----
  async recordDefense(projectId: string, dto: DefenseDto, user: AuthUser) {
    const p = await this.access.loadProject(projectId);
    const c = this.access.ctxFor(await this.prisma.team.findUniqueOrThrow({ where: { id: p.team!.id }, include: teamInclude }), user);
    if (!(c.isSupervisor || c.isAdmin)) fail('FORBIDDEN', 'Only the supervising doctor or an admin can record a defense result.');
    if (p.status !== 'submitted') fail('INVALID_STATE', 'A defense can only be recorded after the final submission, and only once. Nothing was changed.');
    const notes = dto.notes.trim();
    if (!notes) invalid('notes', 'Please add notes about the defense.');
    const date = dto.date ? parseDate(dto.date, 'date') : new Date();
    const [res] = await this.prisma.$transaction([
      this.prisma.defenseResult.create({ data: { projectId, date, result: dto.result, notes, recordedById: user.id } }),
      this.prisma.project.update({ where: { id: projectId }, data: { status: 'defended', defendedAt: date } }),
    ]);
    await this.support.notify(p.team!.members.filter((m) => m.state === 'active').map((m) => m.studentId), 'project', 'Defense result recorded',
      `The defense result for "${p.name}" is ready. You can now prepare it for publishing.`, '/student/dashboard');
    await this.support.audit(user, 'project.defense_recorded', p.name);
    return toDefense(res);
  }

  async listDefenses(user: AuthUser) {
    let teams: TeamFull[];
    if (user.role === 'student') {
      const m = await this.prisma.membership.findFirst({ where: { studentId: user.id, state: 'active' }, include: { team: { include: teamInclude } } });
      teams = m ? [m.team] : [];
    } else teams = await this.teamsFor(user);
    const byProject = new Map(teams.map((t) => [t.projectId, t]));
    const rows = await this.prisma.defenseResult.findMany({ where: { projectId: { in: [...byProject.keys()] } }, orderBy: { date: 'desc' } });
    return rows.map((d) => ({ ...toDefense(d), projectName: byProject.get(d.projectId)!.project.name, teamName: byProject.get(d.projectId)!.name }));
  }
}
