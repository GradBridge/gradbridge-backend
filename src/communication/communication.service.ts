import { Injectable } from '@nestjs/common';
import { AccessService } from '../common/access.service';
import { AuthUser } from '../common/auth';
import { fail, invalid } from '../common/errors';
import { toChat, toQuestion } from '../common/mappers';
import { SupportService } from '../common/support.service';
import { PrismaService } from '../prisma/prisma.service';
import { QuestionDto } from './communication.dto';

@Injectable()
export class CommunicationService {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly support: SupportService) {}

  async listChat(teamId: string, user: AuthUser) {
    this.access.requireTeamViewer(await this.access.teamCtx(teamId, user));
    return (await this.prisma.chatMessage.findMany({ where: { teamId }, orderBy: { sentAt: 'asc' } })).map(toChat);
  }

  async sendChat(teamId: string, body: string, user: AuthUser) {
    const c = await this.access.teamCtx(teamId, user);
    if (!(c.isMember || c.isSupervisor)) fail('FORBIDDEN', 'Only the team and its supervising doctor can post in the team chat.');
    const text = body.trim();
    if (!text) invalid('body', 'Please write a message.');
    const m = await this.prisma.chatMessage.create({ data: { teamId, authorId: user.id, authorName: user.name, body: text } });
    return toChat(m);
  }

  async listQuestions(teamId: string, user: AuthUser) {
    this.access.requireTeamViewer(await this.access.teamCtx(teamId, user));
    const rows = await this.prisma.question.findMany({ where: { teamId }, include: { answers: true }, orderBy: { createdAt: 'desc' } });
    return rows.map(toQuestion);
  }

  async ask(teamId: string, dto: QuestionDto, user: AuthUser) {
    const c = await this.access.teamCtx(teamId, user);
    if (!c.isMember) fail('FORBIDDEN', 'Only students on this team can ask a question.');
    const title = dto.title.trim();
    const body = dto.body.trim();
    if (!title) invalid('title', 'Please give your question a title.');
    if (!body) invalid('body', 'Please describe your question.');
    const q = await this.prisma.question.create({ data: { teamId, authorId: user.id, authorName: user.name, title, body }, include: { answers: true } });
    await this.support.notify(c.team.project.supervisorId, 'team', 'New question from a team', `"${c.team.name}" asked: ${title}`, `/doctor/projects/${c.team.id}`);
    return toQuestion(q);
  }

  async answer(questionId: string, body: string, user: AuthUser) {
    const q = await this.prisma.question.findUnique({ where: { id: questionId } });
    if (!q) fail('NOT_FOUND', 'We could not find that question.');
    const c = await this.access.teamCtx(q!.teamId, user);
    if (!(c.isMember || c.isSupervisor)) fail('FORBIDDEN', 'Only the team and its supervising doctor can answer questions.');
    const text = body.trim();
    if (!text) invalid('body', 'Please write an answer.');
    await this.prisma.$transaction([
      this.prisma.answer.create({ data: { questionId, authorId: user.id, authorName: user.name, body: text } }),
      ...(c.isSupervisor ? [this.prisma.question.update({ where: { id: questionId }, data: { status: 'answered' } })] : []),
    ]);
    if (c.isSupervisor) await this.support.notify(q!.authorId, 'team', 'Your question was answered', `Your doctor answered: ${q!.title}`, '/student/qa');
    return toQuestion((await this.prisma.question.findUnique({ where: { id: questionId }, include: { answers: true } }))!);
  }
}
