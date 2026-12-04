import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { CreateProjectDto, JoinCodeDisabledDto, JoinDecisionDto, JoinTeamDto } from './teams.dto';
import { TeamsService } from './teams.service';

@ApiTags('Teams and membership')
@ApiBearerAuth()
@Controller()
export class TeamsController {
  constructor(private readonly svc: TeamsService) {}

  @Roles('student') @Get('me/workspace')
  workspace(@CurrentUser() u: AuthUser) { return this.svc.workspace(u); }

  @Roles('student') @Post('projects')
  createProject(@Body() dto: CreateProjectDto, @CurrentUser() u: AuthUser) { return this.svc.createProject(dto, u); }

  @Roles('student') @Post('teams/join') @HttpCode(200)
  join(@Body() dto: JoinTeamDto, @CurrentUser() u: AuthUser) { return this.svc.join(dto.code, u); }

  @Roles('student') @Post('teams/leave') @HttpCode(204)
  async leave(@CurrentUser() u: AuthUser) { await this.svc.leave(u); }

  @Get('teams/:teamId')
  getTeam(@Param('teamId') id: string, @CurrentUser() u: AuthUser) { return this.svc.getTeam(id, u); }

  @Roles('student') @Post('teams/:teamId/join-code/renew') @HttpCode(200)
  renew(@Param('teamId') id: string, @CurrentUser() u: AuthUser) { return this.svc.renewCode(id, u); }

  @Roles('student') @Patch('teams/:teamId/join-code')
  disable(@Param('teamId') id: string, @Body() dto: JoinCodeDisabledDto, @CurrentUser() u: AuthUser) { return this.svc.setCodeDisabled(id, dto.disabled, u); }

  @Roles('student') @Post('memberships/:membershipId/decision') @HttpCode(200)
  decide(@Param('membershipId') id: string, @Body() dto: JoinDecisionDto, @CurrentUser() u: AuthUser) { return this.svc.decide(id, dto.accept, u); }

  @Roles('student') @Delete('memberships/:membershipId')
  remove(@Param('membershipId') id: string, @CurrentUser() u: AuthUser) { return this.svc.remove(id, u); }

  @Roles('student') @Post('memberships/:membershipId/make-leader') @HttpCode(200)
  makeLeader(@Param('membershipId') id: string, @CurrentUser() u: AuthUser) { return this.svc.makeLeader(id, u); }

  @Get('supervisors')
  supervisors() { return this.svc.supervisors(); }
}
