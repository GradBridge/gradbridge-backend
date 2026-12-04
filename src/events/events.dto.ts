import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsISO8601, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export class EventInputDto {
  @IsIn(['defense', 'job_fair'], { message: 'Event type must be defense or job_fair.' }) type: 'defense' | 'job_fair';
  @IsString({ message: 'Please enter a title.' }) @MinLength(3, { message: 'The title must be at least 3 characters.' }) @MaxLength(160) title: string;
  @IsISO8601({}, { message: 'Please enter a valid date.' }) date: string;
  @IsString({ message: 'Please enter the location.' }) @MinLength(1, { message: 'Please enter the location.' }) @MaxLength(200) location: string;
  @IsBoolean({ message: 'Please say whether companies may attend.' }) openToCompanies: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(40) @Matches(TIME, { each: true, message: 'Slot times must look like 10:00.' }) slotTimes?: string[];
}
export class EventPatchDto {
  @IsOptional() @IsString() @MinLength(3, { message: 'The title must be at least 3 characters.' }) @MaxLength(160) title?: string;
  @IsOptional() @IsISO8601({}, { message: 'Please enter a valid date.' }) date?: string;
  @IsOptional() @IsString() @MinLength(1, { message: 'Please enter the location.' }) @MaxLength(200) location?: string;
  @IsOptional() @IsBoolean() openToCompanies?: boolean;
  @IsOptional() @IsBoolean() active?: boolean;
}
export class AddEventProjectDto {
  @IsString({ message: 'Please choose a project.' }) @MinLength(1, { message: 'Please choose a project.' }) projectId: string;
}
export class AttendanceDto {
  @IsBoolean({ message: 'Please say whether the team attended.' }) attended: boolean;
}
