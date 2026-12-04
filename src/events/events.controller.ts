import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { AddEventProjectDto, AttendanceDto, EventInputDto, EventPatchDto } from './events.dto';
import { EventsService } from './events.service';

@ApiTags('Events, job fairs and QR')
@ApiBearerAuth()
@Controller()
export class EventsController {
  constructor(private readonly svc: EventsService) {}

  @Roles('student', 'doctor', 'company', 'admin') @Get('events')
  list(@CurrentUser() u: AuthUser) { return this.svc.list(u); }
  @Roles('student', 'doctor', 'company', 'admin') @Get('events/:id')
  get(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.svc.get(id, u); }
  @Roles('admin') @Post('events')
  create(@Body() dto: EventInputDto, @CurrentUser() u: AuthUser) { return this.svc.create(dto, u); }
  @Roles('admin') @Patch('events/:id')
  update(@Param('id') id: string, @Body() dto: EventPatchDto, @CurrentUser() u: AuthUser) { return this.svc.update(id, dto, u); }
  @Roles('admin') @Post('events/:eventId/projects')
  addProject(@Param('eventId') id: string, @Body() dto: AddEventProjectDto, @CurrentUser() u: AuthUser) { return this.svc.addProject(id, dto, u); }
  @Roles('doctor') @Put('events/:eventId/projects/:projectId/attendance')
  attendance(@Param('eventId') e: string, @Param('projectId') p: string, @Body() dto: AttendanceDto, @CurrentUser() u: AuthUser) { return this.svc.markAttendance(e, p, dto.attended, u); }
  @Roles('company') @Post('events/:eventId/slots/:slotId/reservation')
  reserve(@Param('eventId') e: string, @Param('slotId') s: string, @CurrentUser() u: AuthUser) { return this.svc.reserveSlot(e, s, u); }
  @Roles('company', 'admin') @Delete('events/:eventId/slots/:slotId/reservation') @HttpCode(200)
  release(@Param('eventId') e: string, @Param('slotId') s: string, @CurrentUser() u: AuthUser) { return this.svc.releaseSlot(e, s, u); }
  @Roles('company') @Get('qr/:token')
  qr(@Param('token') token: string) { return this.svc.qrPreview(token); }
}
