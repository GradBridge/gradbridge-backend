import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { DefenseDto, MeetingDto, RequestSupervisorDto, ReviewDecisionDto, SupervisionDecisionDto } from './doctor.dto';
import { DoctorService } from './doctor.service';

@ApiTags('Doctor: supervision, progress, meetings, reviews, defense')
@ApiBearerAuth()
@Controller()
export class DoctorController {
  constructor(private readonly svc: DoctorService) {}

  @Roles('doctor') @Get('doctor/supervision-requests')
  requests(@CurrentUser() u: AuthUser) { return this.svc.listRequests(u); }

  @Roles('doctor') @Post('supervision-requests/:requestId/decision') @HttpCode(200)
  decide(@Param('requestId') id: string, @Body() dto: SupervisionDecisionDto, @CurrentUser() u: AuthUser) { return this.svc.decideRequest(id, dto, u); }

  @Roles('student') @Post('projects/:projectId/supervision-requests')
  requestSupervisor(@Param('projectId') id: string, @Body() dto: RequestSupervisorDto, @CurrentUser() u: AuthUser) { return this.svc.requestSupervisor(id, dto.doctorId, u); }

  @Roles('doctor', 'admin') @Get('doctor/teams')
  teams(@CurrentUser() u: AuthUser) { return this.svc.listSummaries(u); }

  @Get('teams/:teamId/summary')
  summary(@Param('teamId') id: string, @CurrentUser() u: AuthUser) { return this.svc.teamSummary(id, u); }

  @Roles('student', 'doctor', 'admin') @Get('meetings')
  meetings(@Query('teamId') teamId: string | undefined, @CurrentUser() u: AuthUser) { return this.svc.listMeetings(u, teamId || undefined); }

  @Roles('doctor') @Put('teams/:teamId/meeting')
  saveMeeting(@Param('teamId') id: string, @Body() dto: MeetingDto, @CurrentUser() u: AuthUser) { return this.svc.saveMeeting(id, dto, u); }

  @Roles('doctor', 'admin') @Get('reviews')
  reviews(@CurrentUser() u: AuthUser) { return this.svc.listReviews(u); }

  @Roles('doctor') @Post('projects/:projectId/review') @HttpCode(200)
  review(@Param('projectId') id: string, @Body() dto: ReviewDecisionDto, @CurrentUser() u: AuthUser) { return this.svc.decideReview(id, dto, u); }

  @Roles('doctor', 'admin') @Post('projects/:projectId/defense')
  defense(@Param('projectId') id: string, @Body() dto: DefenseDto, @CurrentUser() u: AuthUser) { return this.svc.recordDefense(id, dto, u); }

  @Roles('student', 'doctor', 'admin') @Get('defense-results')
  defenses(@CurrentUser() u: AuthUser) { return this.svc.listDefenses(u); }

  @Roles('doctor') @Get('doctor/weekly-reports')
  doctorReports(@CurrentUser() u: AuthUser) { return this.svc.listDoctorReports(u); }

  @Roles('doctor') @Post('weekly-reports/:reportId/read') @HttpCode(204)
  async markRead(@Param('reportId') id: string, @CurrentUser() u: AuthUser) { await this.svc.markRead(id, u); }
}
