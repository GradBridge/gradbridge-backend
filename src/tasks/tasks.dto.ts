import { IsIn, IsISO8601, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { PHASES, TASK_STATUSES } from '../common/enums';

const DATE_MSG = 'Please enter a valid date.';

export class TaskInputDto {
  @IsIn([...PHASES], { message: 'Please choose a project phase.' }) phase: (typeof PHASES)[number];
  @IsString({ message: 'Please enter a task title.' }) @MinLength(1, { message: 'Please enter a task title.' }) @MaxLength(160) title: string;
  @IsOptional() @IsString() @MaxLength(3000) description?: string;
  @IsOptional() @IsISO8601({}, { message: DATE_MSG }) startDate?: string;
  @IsISO8601({}, { message: 'Please enter a due date.' }) dueDate: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() assigneeId?: string | null;
}

export class TaskPatchDto {
  @IsOptional() @IsString() @MinLength(1, { message: 'The task title cannot be empty.' }) @MaxLength(160) title?: string;
  @IsOptional() @IsString() @MaxLength(3000) description?: string;
  @IsOptional() @IsIn([...PHASES], { message: 'Please choose a project phase.' }) phase?: (typeof PHASES)[number];
  @IsOptional() @IsISO8601({}, { message: DATE_MSG }) dueDate?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() assigneeId?: string | null;
  @IsOptional() @IsIn([...TASK_STATUSES], { message: 'Status must be todo, in_progress or done.' }) status?: (typeof TASK_STATUSES)[number];
  @IsOptional() @IsString() @MaxLength(3000) completionNote?: string;
}
