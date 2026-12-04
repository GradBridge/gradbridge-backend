import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { TaskInputDto, TaskPatchDto } from './tasks.dto';
import { TasksService } from './tasks.service';

@ApiTags('Tasks')
@ApiBearerAuth()
@Controller()
export class TasksController {
  constructor(private readonly svc: TasksService) {}

  @Get('teams/:teamId/tasks')
  list(@Param('teamId') id: string, @CurrentUser() u: AuthUser) { return this.svc.list(id, u); }

  @Roles('student') @Post('teams/:teamId/tasks')
  create(@Param('teamId') id: string, @Body() dto: TaskInputDto, @CurrentUser() u: AuthUser) { return this.svc.create(id, dto, u); }

  @Roles('student') @Patch('tasks/:taskId')
  update(@Param('taskId') id: string, @Body() dto: TaskPatchDto, @CurrentUser() u: AuthUser) { return this.svc.update(id, dto, u); }

  @Roles('student') @Delete('tasks/:taskId') @HttpCode(204)
  async remove(@Param('taskId') id: string, @CurrentUser() u: AuthUser) { await this.svc.remove(id, u); }
}
