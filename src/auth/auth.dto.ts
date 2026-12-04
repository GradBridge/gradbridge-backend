import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { DEPARTMENTS } from '../common/enums';

export class RequestOtpDto {
  @IsEmail({}, { message: 'Please enter a valid e-mail address.' })
  email: string;
}

export class VerifyOtpDto {
  @IsEmail({}, { message: 'Please enter a valid e-mail address.' })
  email: string;

  @IsString({ message: 'Please enter the 6-digit code.' })
  @MinLength(1, { message: 'Please enter the 6-digit code.' })
  @MaxLength(12, { message: 'Please enter the 6-digit code.' })
  code: string;
}

/** `role` is accepted here only; only student and company can self-register. */
export class RegisterDto {
  @IsIn(['student', 'company'], { message: 'Only students and companies can register. Doctors and admins are invited.' })
  role: 'student' | 'company';

  @IsString({ message: 'Please enter your name.' }) @MinLength(2, { message: 'Please enter your name.' }) @MaxLength(120)
  name: string;

  @IsEmail({}, { message: 'Please enter a valid e-mail address.' })
  email: string;

  @IsOptional() @IsIn([...DEPARTMENTS], { message: 'Please choose one of the faculty departments.' })
  department?: (typeof DEPARTMENTS)[number];

  @IsOptional() @IsString() @MaxLength(160)
  companyName?: string;

  @IsOptional() @IsEmail({}, { message: 'Please enter a valid work e-mail address.' })
  workEmail?: string;

  @IsOptional() @IsString() @MaxLength(80)
  registrationNumber?: string;

  @IsOptional() @IsString() @MaxLength(300)
  website?: string;
}
