import { IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

export class SupervisionDecisionDto {
  @IsBoolean({ message: 'Please accept or decline the request.' }) accept: boolean;
  @IsOptional() @IsString() @MaxLength(2000) reason?: string;
}
export class RequestSupervisorDto {
  @IsString({ message: 'Please choose a supervising doctor.' }) @MinLength(1, { message: 'Please choose a supervising doctor.' }) doctorId: string;
}
export class MeetingDto {
  @IsInt({ message: 'Please choose a day of the week.' }) @Min(0, { message: 'Please choose a day of the week.' }) @Max(6, { message: 'Please choose a day of the week.' }) day: number;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Please enter the time as HH:MM, for example 11:00.' }) time: string;
  @IsString({ message: 'Please enter the meeting location.' }) @MinLength(1, { message: 'Please enter the meeting location.' }) @MaxLength(200) location: string;
  @IsBoolean({ message: 'Please say whether the meeting repeats weekly.' }) repeatWeekly: boolean;
  @IsIn(['scheduled', 'not_set'], { message: 'Reminder must be scheduled or not_set.' }) reminder: 'scheduled' | 'not_set';
}
export class ReviewDecisionDto {
  @IsIn(['approved', 'rejected'], { message: 'Decision must be approved or rejected.' }) decision: 'approved' | 'rejected';
  @IsOptional() @IsString() @MaxLength(3000) reason?: string;
}
export class DefenseDto {
  @IsIn(['passed', 'passed_with_notes', 'failed'], { message: 'Result must be passed, passed_with_notes or failed.' }) result: 'passed' | 'passed_with_notes' | 'failed';
  @IsString({ message: 'Please add notes about the defense.' }) @MaxLength(5000) notes: string;
  @IsOptional() @IsISO8601({}, { message: 'Please enter a valid defense date.' }) date?: string;
}
