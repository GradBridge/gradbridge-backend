import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from './auth';

type NoteType = 'project' | 'team' | 'request' | 'report' | 'review' | 'event' | 'system';

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService) {}

  async notify(userIds: string | string[], type: NoteType, title: string, body: string, link: string) {
    const ids = [...new Set(Array.isArray(userIds) ? userIds : [userIds])];
    if (!ids.length) return;
    await this.prisma.notification.createMany({ data: ids.map((userId) => ({ userId, type, title, body, link })) });
  }

  async audit(actor: Pick<AuthUser, 'id' | 'name'>, action: string, target: string) {
    await this.prisma.auditEntry.create({ data: { actorId: actor.id, actorName: actor.name, action, target } });
  }
}
