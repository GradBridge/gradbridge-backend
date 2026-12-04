import { Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import { AuthUser } from '../common/auth';
import { invalid } from '../common/errors';
import { toReport } from '../common/mappers';
import { SupportService } from '../common/support.service';
import { parseDate, startOfWeekUtc } from '../common/util';
import { PrismaService } from '../prisma/prisma.service';
import { WeeklyReportDto } from './reports.dto';

/** Splits 100 across scores with the largest-remainder method, so the result always sums to exactly 100. */
export function percentages(scores: number[]): number[] {
  const n = scores.length;
  if (!n) return [];
  const total = scores.reduce((a, b) => a + b, 0);
  const raw = scores.map((s) => (total === 0 ? 100 / n : (s / total) * 100));
  const base = raw.map(Math.floor);
  let left = 100 - base.reduce((a, b) => a + b, 0);
  raw.map((r, i) => ({ i, rem: r - base[i] })).sort((a, b) => b.rem - a.rem || a.i - b.i).forEach(({ i }) => { if (left-- > 0) base[i]++; });
  return base;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly support: SupportService) {}

  async list(teamId: string, user: AuthUser) {
    const c = await this.access.teamCtx(teamId, user);
    this.access.requireTeamViewer(c);
    if (c.isSupervisor) await this.prisma.weeklyReport.updateMany({ where: { teamId, readByDoctor: false }, data: { readByDoctor: true } });
    const rows = await this.prisma.weeklyReport.findMany({ where: { teamId }, orderBy: { sentAt: 'desc' } });
    return rows.map(toReport);
  }

  async send(teamId: string, dto: WeeklyReportDto, user: AuthUser) {
    const c = await this.access.teamCtx(teamId, user);
    this.access.requireLeader(c, 'send the weekly report');
    const completed = dto.completed.map((s) => s.trim()).filter(Boolean);
    if (!completed.length) invalid('completed', 'Please list at least one thing the team completed this week.');
    const next = dto.next.trim();
    if (!next) invalid('next', 'Please describe the plan for next week.');
    const weekOf = dto.weekOf ? parseDate(dto.weekOf, 'weekOf') : startOfWeekUtc();
    const r = await this.prisma.weeklyReport.create({ data: { teamId, authorId: user.id, weekOf, completed, next, blockers: dto.blockers?.trim() ?? '' } });
    await this.support.notify(c.team.project.supervisorId, 'report', 'New weekly report', `"${c.team.name}" sent a weekly report.`, '/doctor/reports');
    return toReport(r);
  }

  async participation(teamId: string, user: AuthUser) {
    const c = await this.access.teamCtx(teamId, user);
    this.access.requireTeamViewer(c);
    const members = c.team.members.filter((m) => m.state === 'active');
    const [tasks, reports, messages] = await Promise.all([
      this.prisma.task.findMany({ where: { teamId, status: 'done' }, select: { assigneeId: true } }),
      this.prisma.weeklyReport.findMany({ where: { teamId }, select: { authorId: true } }),
      this.prisma.chatMessage.findMany({ where: { teamId }, select: { authorId: true } }),
    ]);
    const count = (list: Array<{ assigneeId?: string | null; authorId?: string }>, id: string) => list.filter((x) => (x.assigneeId ?? x.authorId) === id).length;
    const rows = members.map((m) => ({
      studentId: m.studentId, name: m.student.name,
      tasksDone: count(tasks, m.studentId), explainedSubmissions: count(reports, m.studentId), messages: count(messages, m.studentId),
    }));
    const pct = percentages(rows.map((r) => 4 * r.tasksDone + 2 * r.explainedSubmissions + r.messages));
    return rows.map((r, i) => ({ studentId: r.studentId, name: r.name, percent: pct[i], tasksDone: r.tasksDone, explainedSubmissions: r.explainedSubmissions, messages: r.messages }));
  }
}
