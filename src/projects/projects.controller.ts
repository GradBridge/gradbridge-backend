import { Body, Controller, Get, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthUser, CurrentUser, OptionalAuth, Roles, Viewer } from '../common/auth';
import { sendJson } from '../common/http';
import { EvidenceVisibilityDto, FinalSubmissionDto, PrivacyDto, ProjectQueryDto, WizardDraftDto, WizardInputDto } from './projects.dto';
import { ProjectsService } from './projects.service';

@ApiTags('Projects and publishing')
@ApiBearerAuth()
@Controller('projects')
export class ProjectsController {
  constructor(private readonly svc: ProjectsService) {}

  @OptionalAuth() @Get()
  @ApiOperation({ summary: 'Public catalogue (published projects the caller may see), paginated' })
  list(@Query() q: ProjectQueryDto, @CurrentUser() v: Viewer) { return this.svc.list(q, v); }

  @OptionalAuth() @Get(':id')
  @ApiOperation({ summary: 'One project, public shape (403 when privacy hides it)' })
  get(@Param('id') id: string, @CurrentUser() v: Viewer) { return this.svc.getPublic(id, v); }

  @Get(':id/record')
  @ApiOperation({ summary: 'Full record: team, supervising doctor and admin only' })
  record(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.svc.record(id, u); }

  @Roles('student') @Get(':projectId/wizard-draft')
  async getDraft(@Param('projectId') id: string, @CurrentUser() u: AuthUser, @Res() res: Response) { sendJson(res, await this.svc.getDraft(id, u)); }

  @Roles('student') @Put(':projectId/wizard-draft')
  saveDraft(@Param('projectId') id: string, @Body() dto: WizardDraftDto, @CurrentUser() u: AuthUser) { return this.svc.saveDraft(id, dto, u); }

  @Roles('student') @Post(':projectId/publish-request')
  submitWizard(@Param('projectId') id: string, @Body() dto: WizardInputDto, @CurrentUser() u: AuthUser) { return this.svc.submitWizard(id, dto, u); }

  @Roles('student') @Post(':projectId/final-submission')
  submitFinal(@Param('projectId') id: string, @Body() dto: FinalSubmissionDto, @CurrentUser() u: AuthUser) { return this.svc.submitFinal(id, dto, u); }

  @Get(':projectId/defense')
  async defense(@Param('projectId') id: string, @CurrentUser() u: AuthUser, @Res() res: Response) { sendJson(res, await this.svc.defense(id, u)); }

  @Roles('student', 'admin') @Post(':projectId/withdraw')
  withdraw(@Param('projectId') id: string, @CurrentUser() u: AuthUser) { return this.svc.withdraw(id, u); }

  @Roles('student') @Patch(':projectId/privacy')
  setPrivacy(@Param('projectId') id: string, @Body() dto: PrivacyDto, @CurrentUser() u: AuthUser) { return this.svc.setPrivacy(id, dto.privacy, u); }

  @Roles('student') @Patch(':projectId/evidence/:evidenceId')
  setEvidence(@Param('projectId') id: string, @Param('evidenceId') evId: string, @Body() dto: EvidenceVisibilityDto, @CurrentUser() u: AuthUser) {
    return this.svc.setEvidenceVisibility(id, evId, dto.allowed, u);
  }
}
