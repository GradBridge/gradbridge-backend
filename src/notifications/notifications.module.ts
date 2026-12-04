import { Body, Controller, Get, Header, HttpCode, Injectable, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { AuthUser, CurrentUser } from '../common/auth';
import { fail } from '../common/errors';
import { toNotification } from '../common/mappers';
import { PrismaService } from '../prisma/prisma.service';

export class ReadDto { @IsBoolean({ message: 'Please say whether the notification is read.' }) read: boolean; }

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}
  async list(u: AuthUser) { return (await this.prisma.notification.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'desc' }, take: 200 })).map(toNotification); }
  unread(u: AuthUser) { return this.prisma.notification.count({ where: { userId: u.id, read: false } }); }
  async mark(id: string, read: boolean, u: AuthUser) {
    const n = await this.prisma.notification.findFirst({ where: { id, userId: u.id } }); // someone else's notification looks like a missing one
    if (!n) fail('NOT_FOUND', 'We could not find that notification.');
    return toNotification(await this.prisma.notification.update({ where: { id }, data: { read } }));
  }
  async readAll(u: AuthUser) { return { updated: (await this.prisma.notification.updateMany({ where: { userId: u.id, read: false }, data: { read: true } })).count }; }
}

@ApiTags('Notifications') @ApiBearerAuth() @Controller('notifications')
export class NotificationsController {
  constructor(private readonly svc: NotificationsService) {}
  @Get() list(@CurrentUser() u: AuthUser) { return this.svc.list(u); }
  @Get('unread-count') @Header('Content-Type', 'application/json') unread(@CurrentUser() u: AuthUser) { return this.svc.unread(u).then(String); }
  @Post('read-all') @HttpCode(200) readAll(@CurrentUser() u: AuthUser) { return this.svc.readAll(u); }
  @Patch(':id') mark(@Param('id') id: string, @Body() dto: ReadDto, @CurrentUser() u: AuthUser) { return this.svc.mark(id, dto.read, u); }
}

@Module({ controllers: [NotificationsController], providers: [NotificationsService] })
export class NotificationsModule {}
