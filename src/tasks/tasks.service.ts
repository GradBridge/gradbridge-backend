import { Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import { AuthUser } from '../common/auth';
import { fail, invalid } from '../common/errors';
import { toTask } from '../common/mappers';
import { SupportService } from '../common/support.service';
import { isAfterDue, parseDate } from '../common/util';
import { PrismaService } from '../prisma/prisma.service';
import { TaskInputDto, TaskPatchDto } from './tasks.dto';

const startOfToday = () => { const n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())); };

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly support: SupportService) {}

  async list(teamId: string, user: AuthUser) {
    const c = await this.access.teamCtx(teamId, user);
    this.access.requireTeamViewer(c);
    const rows = await this.prisma.task.findMany({ where: { teamId }, orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }] });
    return rows.map(toTask);
  }

  private async checkAssignee(teamId: string, assigneeId: string | null | undefined) {
    if (!assigneeId) return;
    const m = await this.prisma.membership.findFirst({ where: { teamId, studentId: assigneeId, state: 'active' } });
    if (!m) invalid('assigneeId', 'Tasks can only be assigned to active members of the team.');
  }

  async create(teamId: string, dto: TaskInputDto, user: AuthUser) {
    const c = await this.access.teamCtx(teamId, user);
    this.access.requireLeader(c, 'add tasks');
    if (c.team.project.status !== 'in_progress') fail('INVALID_STATE', 'Tasks can only be added while the project is in progress. Nothing was changed.');
    const start = dto.startDate ? parseDate(dto.startDate, 'startDate') : startOfToday();
    const due = parseDate(dto.dueDate, 'dueDate');
    if (due < start) invalid('dueDate', 'The due date must be on or after the start date.');
    await this.checkAssignee(teamId, dto.assigneeId);
    const t = await this.prisma.task.create({
      data: { teamId, phase: dto.phase, title: dto.title.trim(), description: dto.description?.trim() ?? '', startDate: start, dueDate: due, assigneeId: dto.assigneeId ?? null },
    });
    if (t.assigneeId && t.assigneeId !== user.id) await this.support.notify(t.assigneeId, 'project', 'New task for you', `"${t.title}" was assigned to you.`, '/student/tasks');
    return toTask(t);
  }

  async update(taskId: string, patch: TaskPatchDto, user: AuthUser) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) fail('NOT_FOUND', 'We could not find that task.');
    const t = task!;
    const c = await this.access.teamCtx(t.teamId, user);
    const isAssignee = c.isMember && t.assigneeId === user.id;
    if (!c.isLeader && !isAssignee) fail('FORBIDDEN', 'Only the team leader or the person the task is assigned to can change it.');
    const leaderOnly = ['title', 'description', 'phase', 'dueDate', 'assigneeId'] as const;
    if (!c.isLeader && leaderOnly.some((k) => patch[k] !== undefined)) fail('FORBIDDEN', 'You can update the status and completion note of your task. Only the team leader can change the rest.');

    const data: Record<string, unknown> = {};
    if (patch.title !== undefined) data.title = patch.title.trim();
    if (patch.description !== undefined) data.description = patch.description.trim();
    if (patch.phase !== undefined) data.phase = patch.phase;
    let due = t.dueDate;
    if (patch.dueDate !== undefined) {
      due = parseDate(patch.dueDate, 'dueDate');
      if (due < t.startDate) invalid('dueDate', 'The due date must be on or after the start date.');
      data.dueDate = due;
    }
    if (patch.assigneeId !== undefined) { await this.checkAssignee(t.teamId, patch.assigneeId); data.assigneeId = patch.assigneeId; }

    const next = patch.status ?? t.status;
    const note = (patch.completionNote ?? t.completionNote ?? '').trim();
    if (next === 'done') {
      if (!note) invalid('completionNote', 'Please add a short note about what was done before marking the task as done.');
      const completedAt = t.status === 'done' && t.completedAt ? t.completedAt : new Date();
      Object.assign(data, { completionNote: note, completedAt, isLate: isAfterDue(completedAt, due) });
    } else {
      if (t.status === 'done') Object.assign(data, { completedAt: null, isLate: false, completionNote: null });
      else if (patch.completionNote !== undefined) data.completionNote = patch.completionNote.trim() || null;
    }
    data.status = next;
    return toTask(await this.prisma.task.update({ where: { id: taskId }, data }));
  }

  async remove(taskId: string, user: AuthUser) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) fail('NOT_FOUND', 'We could not find that task.');
    const c = await this.access.teamCtx(task!.teamId, user);
    this.access.requireLeader(c, 'delete tasks');
    await this.prisma.task.delete({ where: { id: taskId } });
  }
}
