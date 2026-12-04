import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import { EVIDENCE_KINDS, FIELDS, PRIVACY_LEVELS, READINESS } from '../common/enums';

export class ProjectQueryDto {
  @IsOptional() @IsString() @MaxLength(200) q?: string;
  @IsOptional() @IsIn([...FIELDS], { message: 'Field must be one of AI, Web, Data or IoT.' }) field?: (typeof FIELDS)[number];
  @IsOptional() @IsIn([...READINESS], { message: 'Readiness must be idea, prototype or ready_to_try.' }) readiness?: (typeof READINESS)[number];
  @IsOptional() @Type(() => Number) @IsInt({ message: 'Page must be a whole number.' }) @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt({ message: 'Page size must be a whole number.' }) @Min(1) @Max(50) pageSize?: number;
}

export class ResultMetricDto {
  @IsString() @MaxLength(120) label: string;
  @IsString() @MaxLength(120) value: string;
}

export class EvidenceDto {
  @IsOptional() @IsString() @MaxLength(80) id?: string;
  @IsIn([...EVIDENCE_KINDS], { message: 'Evidence kind must be github, report or slides.' }) kind: 'github' | 'report' | 'slides';
  @IsString() @MinLength(1, { message: 'Please give each link a label.' }) @MaxLength(120) label: string;
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'Evidence links must be full http(s) addresses.' }) url: string;
  @IsBoolean() allowed: boolean;
}

export class WizardDraftDto {
  @IsOptional() @IsIn([1, 2, 3, 4], { message: 'Step must be 1, 2, 3 or 4.' }) step?: 1 | 2 | 3 | 4;
  @IsOptional() @IsString() @MaxLength(5000) problem?: string;
  @IsOptional() @IsString() @MaxLength(5000) solution?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ResultMetricDto) results?: ResultMetricDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) technologies?: string[];
  @IsOptional() @IsIn([...FIELDS]) field?: (typeof FIELDS)[number];
  @IsOptional() @IsIn([...READINESS]) readiness?: (typeof READINESS)[number];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => EvidenceDto) evidence?: EvidenceDto[];
  @IsOptional() @IsIn([...PRIVACY_LEVELS, null]) privacy?: (typeof PRIVACY_LEVELS)[number] | null;
  @IsOptional() @IsBoolean() consent?: boolean;
}

export class WizardInputDto {
  @IsString() @MinLength(1, { message: 'Please describe the problem.' }) @MaxLength(5000) problem: string;
  @IsString() @MinLength(1, { message: 'Please describe the solution.' }) @MaxLength(5000) solution: string;
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ResultMetricDto) results: ResultMetricDto[];
  @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) technologies: string[];
  @IsIn([...FIELDS], { message: 'Field must be one of AI, Web, Data or IoT.' }) field: (typeof FIELDS)[number];
  @IsIn([...READINESS], { message: 'Readiness must be idea, prototype or ready_to_try.' }) readiness: (typeof READINESS)[number];
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => EvidenceDto) evidence: EvidenceDto[];
  @IsIn([...PRIVACY_LEVELS], { message: 'Please choose who can see the project.' }) privacy: (typeof PRIVACY_LEVELS)[number];
  @IsBoolean({ message: 'Consent is required to publish.' }) consent: boolean;
}

export class FinalSubmissionDto {
  @IsOptional() @IsString() @MaxLength(5000) summary?: string;
  @IsOptional() @IsBoolean() confirmOpenTasks?: boolean;
}
export class PrivacyDto {
  @IsIn([...PRIVACY_LEVELS], { message: 'Privacy must be public, college_only, companies_after_approval or private.' }) privacy: (typeof PRIVACY_LEVELS)[number];
}
export class EvidenceVisibilityDto {
  @IsBoolean({ message: 'Please say whether the link may be shown publicly.' }) allowed: boolean;
}
