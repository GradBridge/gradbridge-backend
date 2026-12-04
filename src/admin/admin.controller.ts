import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { ProjectsService } from '../projects/projects.service';
import { AdminService } from './admin.service';
import { ChallengeReviewDto, CompanyDecisionDto, CompanyQueryDto, DoctorInviteDto, UserQueryDto, UserStatusDto } from './admin.dto';

@ApiTags('Admin')
@ApiBearerAuth()
@Controller()
export class AdminController {
  constructor(private readonly svc: AdminService, private readonly projects: ProjectsService) {}

  @Roles('admin') @Get('admin/users')
  users(@Query() q: UserQueryDto) { return this.svc.listUsers(q); }
  @Roles('admin') @Patch('admin/users/:id/status')
  setStatus(@Param('id') id: string, @Body() dto: UserStatusDto, @CurrentUser() u: AuthUser) { return this.svc.setUserStatus(id, dto.status, u); }
  @Roles('admin') @Post('admin/doctors')
  invite(@Body() dto: DoctorInviteDto, @CurrentUser() u: AuthUser) { return this.svc.inviteDoctor(dto, u); }

  @Roles('admin') @Get('admin/companies')
  companies(@Query() q: CompanyQueryDto) { return this.svc.listCompanies(q.status); }
  @Roles('admin') @Post('admin/companies/:id/decision') @HttpCode(200)
  decideCompany(@Param('id') id: string, @Body() dto: CompanyDecisionDto, @CurrentUser() u: AuthUser) { return this.svc.decideCompany(id, dto, u); }

  @Roles('admin') @Get('admin/projects')
  allProjects() { return this.svc.listProjects(); }
  @Roles('admin') @Post('admin/projects/:id/withdraw') @HttpCode(200)
  withdraw(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.projects.withdraw(id, u); }
  @Roles('admin') @Get('admin/audit')
  audit() { return this.svc.listAudit(); }

  @Roles('admin') @Post('challenges/:id/review') @HttpCode(200)
  reviewChallenge(@Param('id') id: string, @Body() dto: ChallengeReviewDto, @CurrentUser() u: AuthUser) { return this.svc.reviewChallenge(id, dto.approve, dto.reason, u); }

  @Roles('admin', 'doctor') @Get('stats')
  stats() { return this.svc.stats(); }
}
