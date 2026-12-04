import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { BodyDto, QuestionDto } from './communication.dto';
import { CommunicationService } from './communication.service';

@ApiTags('Chat and Q&A')
@ApiBearerAuth()
@Controller()
export class CommunicationController {
  constructor(private readonly svc: CommunicationService) {}

  @Get('teams/:teamId/chat')
  listChat(@Param('teamId') id: string, @CurrentUser() u: AuthUser) { return this.svc.listChat(id, u); }

  @Roles('student', 'doctor') @Post('teams/:teamId/chat')
  sendChat(@Param('teamId') id: string, @Body() dto: BodyDto, @CurrentUser() u: AuthUser) { return this.svc.sendChat(id, dto.body, u); }

  @Get('teams/:teamId/questions')
  listQuestions(@Param('teamId') id: string, @CurrentUser() u: AuthUser) { return this.svc.listQuestions(id, u); }

  @Roles('student') @Post('teams/:teamId/questions')
  ask(@Param('teamId') id: string, @Body() dto: QuestionDto, @CurrentUser() u: AuthUser) { return this.svc.ask(id, dto, u); }

  @Roles('student', 'doctor') @Post('questions/:questionId/answers') @HttpCode(201)
  answer(@Param('questionId') id: string, @Body() dto: BodyDto, @CurrentUser() u: AuthUser) { return this.svc.answer(id, dto.body, u); }
}
