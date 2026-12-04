import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { ChallengeDto, ContactDecisionDto, ContactRequestDto, ProposalDto, StudentResponseDto, VerificationDto } from './company.dto';
import { CompanyService } from './company.service';

@ApiTags('Company: interest, saved projects, verification, challenges, proposals')
@ApiBearerAuth()
@Controller()
export class CompanyController {
  constructor(private readonly svc: CompanyService) {}

  @Roles('company', 'student', 'admin') @Get('contact-requests')
  listRequests(@CurrentUser() u: AuthUser) { return this.svc.listContactRequests(u); }
  @Roles('company') @Post('contact-requests')
  createRequest(@Body() dto: ContactRequestDto, @CurrentUser() u: AuthUser) { return this.svc.createContactRequest(dto, u); }
  @Roles('student') @Post('contact-requests/:id/student-response') @HttpCode(200)
  respond(@Param('id') id: string, @Body() dto: StudentResponseDto, @CurrentUser() u: AuthUser) { return this.svc.respondContactRequest(id, dto.accept, u); }
  @Roles('admin') @Post('contact-requests/:id/decision') @HttpCode(200)
  decide(@Param('id') id: string, @Body() dto: ContactDecisionDto, @CurrentUser() u: AuthUser) { return this.svc.decideContactRequest(id, dto.approve, u); }

  @Roles('company') @Get('company/saved-projects')
  saved(@CurrentUser() u: AuthUser) { return this.svc.listSaved(u); }
  @Roles('company') @Put('company/saved-projects/:projectId')
  toggle(@Param('projectId') id: string, @CurrentUser() u: AuthUser) { return this.svc.toggleSaved(id, u); }

  @Roles('company') @Get('company/verification')
  verification(@CurrentUser() u: AuthUser) { return this.svc.getVerification(u); }
  @Roles('company') @Put('company/verification')
  submitVerification(@Body() dto: VerificationDto, @CurrentUser() u: AuthUser) { return this.svc.submitVerification(dto, u); }

  @Roles('company', 'admin') @Get('company/challenges')
  myChallenges(@CurrentUser() u: AuthUser) { return this.svc.listMyChallenges(u); }
  @Roles('company') @Post('challenges')
  createChallenge(@Body() dto: ChallengeDto, @CurrentUser() u: AuthUser) { return this.svc.createChallenge(dto, u); }
  @Roles('company', 'admin') @Post('challenges/:id/close') @HttpCode(200)
  close(@Param('id') id: string, @CurrentUser() u: AuthUser) { return this.svc.closeChallenge(id, u); }

  @Roles('student') @Post('challenges/:challengeId/proposals')
  submitProposal(@Param('challengeId') id: string, @Body() dto: ProposalDto, @CurrentUser() u: AuthUser) { return this.svc.submitProposal(id, dto, u); }
  @Roles('company', 'admin') @Get('challenges/:challengeId/proposals')
  proposals(@Param('challengeId') id: string, @CurrentUser() u: AuthUser) { return this.svc.listProposals(id, u); }
  @Roles('student') @Get('student/proposals')
  myProposals(@CurrentUser() u: AuthUser) { return this.svc.listMyProposals(u); }
}
