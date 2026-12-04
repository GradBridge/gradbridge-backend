import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { DEPARTMENTS, FIELDS } from '../common/enums';

export class CreateProjectDto {
  @IsString({ message: 'Please enter the project name.' }) @MinLength(3, { message: 'The project name must be at least 3 characters.' }) @MaxLength(140)
  name: string;
  @IsIn([...FIELDS], { message: 'Field must be one of AI, Web, Data or IoT.' }) field: (typeof FIELDS)[number];
  @IsString({ message: 'Please choose a supervising doctor.' }) @MinLength(1, { message: 'Please choose a supervising doctor.' }) supervisorId: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsIn([...DEPARTMENTS], { message: 'Please choose one of the faculty departments.' }) department?: (typeof DEPARTMENTS)[number];
}
export class JoinTeamDto {
  @IsString({ message: 'Please enter the join code.' }) @MinLength(1, { message: 'Please enter the join code.' }) @MaxLength(32) code: string;
}
export class JoinDecisionDto { @IsBoolean({ message: 'Please accept or decline the request.' }) accept: boolean; }
export class JoinCodeDisabledDto { @IsBoolean({ message: 'Please say whether the code is disabled.' }) disabled: boolean; }
