import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { DEPARTMENTS } from '../common/enums';

export class UserQueryDto {
  @IsOptional() @IsString() @MaxLength(40) role?: string;
  @IsOptional() @IsString() @MaxLength(40) status?: string;
  @IsOptional() @IsString() @MaxLength(200) q?: string;
}
export class CompanyQueryDto {
  @IsOptional() @IsIn(['unverified', 'verified', 'rejected'], { message: 'Status must be unverified, verified or rejected.' }) status?: 'unverified' | 'verified' | 'rejected';
}
export class UserStatusDto {
  @IsIn(['active', 'suspended'], { message: 'Status must be active or suspended.' }) status: 'active' | 'suspended';
}
export class DoctorInviteDto {
  @IsString({ message: 'Please enter the doctor’s name.' }) @MinLength(2, { message: 'Please enter the doctor’s name.' }) @MaxLength(120) name: string;
  @IsEmail({}, { message: 'Please enter a valid e-mail address.' }) email: string;
  @IsIn([...DEPARTMENTS], { message: 'Please choose one of the faculty departments.' }) department: (typeof DEPARTMENTS)[number];
}
export class CompanyDecisionDto {
  @IsBoolean({ message: 'Please verify or reject the company.' }) verify: boolean;
  @IsOptional() @IsString() @MaxLength(2000) reason?: string;
}
export class ChallengeReviewDto {
  @IsBoolean({ message: 'Please approve or reject the challenge.' }) approve: boolean;
  @IsOptional() @IsString() @MaxLength(2000) reason?: string;
}
