import { ArrayMaxSize, IsArray, IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';

export class WeeklyReportDto {
  @IsOptional() @IsISO8601({}, { message: 'Please enter a valid date for the week.' }) weekOf?: string;
  @IsArray({ message: 'Please list what the team completed.' }) @ArrayMaxSize(50) @IsString({ each: true }) @MaxLength(500, { each: true }) completed: string[];
  @IsString({ message: 'Please describe the plan for next week.' }) @MaxLength(3000) next: string;
  @IsOptional() @IsString() @MaxLength(3000) blockers?: string;
}
