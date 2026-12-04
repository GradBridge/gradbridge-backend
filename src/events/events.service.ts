import { Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Prisma } from '../generated/prisma/client';
import { AccessService } from '../common/access.service';
import { AuthUser } from '../common/auth';
import { fail, invalid } from '../common/errors';
import { iso } from '../common/mappers';
import { SupportService } from '../common/support.service';
import { parseDate } from '../common/util';
import { PrismaService } from '../prisma/prisma.service';
import { AddEventProjectDto, EventInputDto, EventPatchDto } from './events.dto';

const eventInclude = { slots: true, projects: { orderBy: [{ position: 'asc' }, { projectId: 'asc' }] } } satisfies Prisma.AppEventInclude;
type EventRow = { id: string; type: string; title: string; date: Date; location: string; openToCompanies: boolean; active: boolean;
  slots: Array<{ id: string; time: string; companyId: string | null }>; projects: Array<{ projectId: string; qrToken: string; attended: boolean }> };

@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly support: SupportService) {}

  /**
   * AppEvent for one viewer. PRIVACY: a QR token opens the project preview, so it is a capability. Only an admin, the project's team and its
   * supervising doctor get the real token; everybody else gets an empty string (the shape stays valid).
   */
  private async toEvents(rows: EventRow[], user: AuthUser) {
    const ids = [...new Set(rows.flatMap((e) => e.projects.map((p) => p.projectId)))];
    const projects = !ids.length ? [] : await this.prisma.project.findMany({ where: { id: { in: ids } }, include: { team: { include: { members: true } } } });
    const mayHold = new Set(user.role === 'admin' ? ids : projects.filter((p) =>
      (user.role === 'student' && p.team?.members.some((m) => m.studentId === user.id && m.state === 'active')) ||
      (user.role === 'doctor' && p.supervisorId === user.id && !p.supervisorDeclined)).map((p) => p.id));
    const state = new Map(projects.map((p) => [p.id, p]));
    // Companies do not see projects that were withdrawn, or (job fairs) that are no longer published or were made private since.
    const shownToCompany = (type: string, projectId: string) => { const p = state.get(projectId); return !!p && p.status !== 'withdrawn' && (type !== 'job_fair' || (p.status === 'published' && p.privacy !== 'private')); };
    return rows.map((e) => ({
      id: e.id, type: e.type, title: e.title, date: iso(e.date), location: e.location, openToCompanies: e.openToCompanies, active: e.active,
      slots: [...e.slots].sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id)).map((s) => ({ id: s.id, time: s.time, companyId: s.companyId })),
      projects: e.projects.filter((p) => user.role !== 'company' || shownToCompany(e.type, p.projectId)).map((p) => ({ projectId: p.projectId, qrToken: mayHold.has(p.projectId) ? p.qrToken : '', attended: p.attended })),
    }));
  }
  private async one(id: string, user: AuthUser) {
    return (await this.toEvents([await this.prisma.appEvent.findUniqueOrThrow({ where: { id }, include: eventInclude })], user))[0];
  }
  /** Companies only see events open to companies; a closed one looks like a missing one. */
  private async visible(id: string, user: AuthUser) {
    const e = await this.prisma.appEvent.findUnique({ where: { id }, include: eventInclude });
    if (!e || (user.role === 'company' && !e.openToCompanies)) fail('NOT_FOUND', 'We could not find that event.');
    return e!;
  }

  async list(user: AuthUser) {
    const rows = await this.prisma.appEvent.findMany({ where: user.role === 'company' ? { openToCompanies: true } : {}, include: eventInclude, orderBy: { date: 'asc' } });
    return this.toEvents(rows, user);
  }
  async get(id: string, user: AuthUser) { return (await this.toEvents([await this.visible(id, user)], user))[0]; }

  async create(dto: EventInputDto, user: AuthUser) {
    const date = parseDate(dto.date, 'date');
    const times = [...new Set(dto.slotTimes ?? [])];
    const e = await this.prisma.appEvent.create({
      data: { type: dto.type, title: dto.title.trim(), date, location: dto.location.trim(), openToCompanies: dto.openToCompanies, active: true, slots: { create: times.map((time) => ({ time })) } },
    });
    await this.support.audit(user, 'event.created', e.title);
    return this.one(e.id, user);
  }
  async update(id: string, patch: EventPatchDto, user: AuthUser) {
    const e = await this.prisma.appEvent.findUnique({ where: { id } });
    if (!e) fail('NOT_FOUND', 'We could not find that event.');
    await this.prisma.appEvent.update({
      where: { id },
      data: {
        ...(patch.title !== undefined ? { title: patch.title.trim() } : {}), ...(patch.date !== undefined ? { date: parseDate(patch.date, 'date') } : {}),
        ...(patch.location !== undefined ? { location: patch.location.trim() } : {}), ...(patch.openToCompanies !== undefined ? { openToCompanies: patch.openToCompanies } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
      },
    });
    await this.support.audit(user, 'event.updated', e!.title);
    return this.one(id, user);
  }

  async addProject(eventId: string, dto: AddEventProjectDto, user: AuthUser) {
    const e = await this.prisma.appEvent.findUnique({ where: { id: eventId }, include: eventInclude });
    if (!e) fail('NOT_FOUND', 'We could not find that event.');
    const p = await this.access.loadProject(dto.projectId);
    if (e!.projects.some((x) => x.projectId === p.id)) fail('CONFLICT', 'This project is already in the event. Nothing was changed.');
    if (p.status === 'withdrawn') fail('INVALID_STATE', 'A withdrawn project cannot be added to an event. Nothing was changed.');
    // Job fairs put projects in front of companies, so only published projects whose team did not choose "private".
    if (e!.type === 'job_fair' && (p.status !== 'published' || p.privacy === 'private')) {
      fail('INVALID_STATE', 'Only published projects that are not private can be added to a job fair. Nothing was changed.');
    }
    const position = e!.projects.reduce((m, x) => Math.max(m, (x as { position?: number }).position ?? 0), -1) + 1;
    await this.prisma.eventProject.create({ data: { eventId, projectId: p.id, qrToken: randomBytes(12).toString('base64url'), position } });
    await this.support.notify(p.team!.members.filter((m) => m.state === 'active').map((m) => m.studentId), 'event', 'Your project is in an event', `"${p.name}" was added to "${e!.title}".`, '/student/dashboard');
    if (!p.supervisorDeclined) await this.support.notify(p.supervisorId, 'event', 'A supervised project is in an event', `"${p.name}" was added to "${e!.title}".`, `/doctor/projects/${p.team!.id}`);
    await this.support.audit(user, 'event.project_added', `${e!.title}: ${p.name}`);
    return this.one(eventId, user);
  }

  async markAttendance(eventId: string, projectId: string, attended: boolean, user: AuthUser) {
    const ep = await this.prisma.eventProject.findUnique({ where: { eventId_projectId: { eventId, projectId } } });
    if (!ep) fail('NOT_FOUND', 'We could not find that project in this event.');
    const p = await this.access.loadProject(projectId);
    if (!(p.supervisorId === user.id && !p.supervisorDeclined)) fail('FORBIDDEN', 'Only the supervising doctor of the project can mark attendance.');
    await this.prisma.eventProject.update({ where: { eventId_projectId: { eventId, projectId } }, data: { attended } });
    return this.one(eventId, user);
  }

  async reserveSlot(eventId: string, slotId: string, user: AuthUser) {
    if (user.companyStatus !== 'verified') fail('FORBIDDEN', 'Your company must be verified by the faculty before you can do this.');
    const e = await this.visible(eventId, user);
    const slot = e.slots.find((s) => s.id === slotId);
    if (!slot) fail('NOT_FOUND', 'We could not find that time slot.');
    if (e.date.getTime() < Date.now()) fail('INVALID_STATE', 'This event already took place. Nothing was changed.');
    // One atomic update: if two companies click at once, only one row changes.
    const res = await this.prisma.jobFairSlot.updateMany({ where: { id: slotId, eventId, companyId: null }, data: { companyId: user.companyId } });
    if (res.count === 0) fail('CONFLICT', 'Someone else just reserved this time slot. Please choose another one.');
    return this.one(eventId, user);
  }
  async releaseSlot(eventId: string, slotId: string, user: AuthUser) {
    const e = user.role === 'admin' ? await this.prisma.appEvent.findUnique({ where: { id: eventId }, include: eventInclude }) : await this.visible(eventId, user);
    const slot = e?.slots.find((s) => s.id === slotId);
    if (!e || !slot) fail('NOT_FOUND', 'We could not find that time slot.');
    if (!slot!.companyId) fail('INVALID_STATE', 'This time slot is not reserved. Nothing was changed.');
    if (user.role === 'company' && slot!.companyId !== user.companyId) fail('FORBIDDEN', 'This time slot is reserved by another company.');
    await this.prisma.jobFairSlot.update({ where: { id: slotId }, data: { companyId: null } });
    return this.one(eventId, user);
  }

  /** Limited info only: no code, no report, no contact details. Companies only, for events open to companies. */
  async qrPreview(token: string) {
    const ep = await this.prisma.eventProject.findUnique({ where: { qrToken: token } });
    const e = ep ? await this.prisma.appEvent.findUnique({ where: { id: ep.eventId } }) : null;
    if (!ep || !e || !e.openToCompanies) fail('NOT_FOUND', 'We could not find that QR code.');
    const p = await this.prisma.project.findUniqueOrThrow({ where: { id: ep!.projectId }, include: { team: true, supervisor: true } });
    // A team that withdrew, or (job fair) unpublished or made the project private after it was added, takes its QR preview away.
    if (p.status === 'withdrawn' || (e!.type === 'job_fair' && (p.status !== 'published' || p.privacy === 'private'))) fail('NOT_FOUND', 'We could not find that QR code.');
    return { token, eventTitle: e!.title, sessionActive: e!.active, projectId: p.id, title: p.name, problem: p.problem, teamName: p.team?.name ?? '', doctorName: p.supervisor.name };
  }
}
