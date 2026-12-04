import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsISO8601, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class ContactRequestDto {
  @IsString({ message: 'Please choose a project.' }) @MinLength(1, { message: 'Please choose a project.' }) projectId: string;
  @IsString({ message: 'Please write a short message to the team.' }) @MaxLength(2000, { message: 'The message is too long (2000 characters at most).' }) message: string;
}
export class StudentResponseDto { @IsBoolean({ message: 'Please accept or decline the request.' }) accept: boolean; }
export class ContactDecisionDto {
  @IsBoolean({ message: 'Please approve or decline the request.' }) approve: boolean;
  @IsOptional() @IsString() @MaxLength(2000) reason?: string;
}
export class VerificationDto {
  @IsString({ message: 'Please enter the company name.' }) @MinLength(1, { message: 'Please enter the company name.' }) @MaxLength(160) name: string;
  @IsEmail({}, { message: 'Please enter a valid work e-mail address.' }) workEmail: string;
  @IsString({ message: 'Please enter the commercial registration number.' }) @MinLength(1, { message: 'Please enter the commercial registration number.' }) @MaxLength(80) registrationNumber: string;
  @IsString({ message: 'Please enter the company website.' }) @MinLength(1, { message: 'Please enter the company website.' }) @MaxLength(300) website: string;
  @IsArray({ message: 'Please list the job fairs as a list.' }) @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(160, { each: true }) jobFairs: string[];
}
export class ChallengeDto {
  @IsString({ message: 'Please enter a title.' }) @MinLength(3, { message: 'The title must be at least 3 characters.' }) @MaxLength(160) title: string;
  @IsString({ message: 'Please describe the challenge.' }) @MinLength(10, { message: 'Please describe the challenge in at least 10 characters.' }) @MaxLength(5000) description: string;
  @IsISO8601({}, { message: 'Please enter a valid deadline.' }) deadline: string;
}
export class ProposalDto {
  @IsString({ message: 'Please write your proposal.' }) @MaxLength(5000) text: string;
  @IsOptional() @IsString() projectId?: string;
}
