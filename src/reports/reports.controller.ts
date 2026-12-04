import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { WeeklyReportDto } from './reports.dto';
import { ReportsService } from './reports.service';

@ApiTags('Weekly reports and participation')
@ApiBearerAuth()
@Controller('teams/:teamId')
export class ReportsController {
  constructor(private readonly svc: ReportsService) {}

  @Get('weekly-reports')
  list(@Param('teamId') id: string, @CurrentUser() u: AuthUser) { return this.svc.list(id, u); }

  @Roles('student') @Post('weekly-reports')
  send(@Param('teamId') id: string, @Body() dto: WeeklyReportDto, @CurrentUser() u: AuthUser) { return this.svc.send(id, dto, u); }

  @Get('participation')
  participation(@Param('teamId') id: string, @CurrentUser() u: AuthUser) { return this.svc.participation(id, u); }
}
