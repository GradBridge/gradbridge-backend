import { HttpException } from '@nestjs/common';

export type ErrorCode =
  | 'NOT_FOUND' | 'FORBIDDEN' | 'UNAUTHENTICATED' | 'VALIDATION' | 'CONFLICT' | 'CODE_NOT_FOUND'
  | 'CODE_EXPIRED' | 'CODE_DISABLED' | 'TEAM_FULL' | 'ALREADY_IN_PROJECT' | 'ALREADY_REQUESTED'
  | 'INVALID_STATE' | 'OTP_INVALID' | 'OTP_LOCKED';

const STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION: 422, CONFLICT: 409, INVALID_STATE: 409,
  CODE_NOT_FOUND: 404, CODE_EXPIRED: 409, CODE_DISABLED: 409, TEAM_FULL: 409, ALREADY_IN_PROJECT: 409,
  ALREADY_REQUESTED: 409, OTP_INVALID: 401, OTP_LOCKED: 429,
};

export const ERROR_CODES = Object.keys(STATUS) as ErrorCode[];

export class AppException extends HttpException {
  constructor(public readonly code: ErrorCode, message: string, public readonly details?: Record<string, unknown>) {
    super({ code, message, ...(details ? { details } : {}) }, STATUS[code]);
  }
}

export const fail = (code: ErrorCode, message: string, details?: Record<string, unknown>): never => {
  throw new AppException(code, message, details);
};
export const invalid = (field: string, message: string): never => fail('VALIDATION', message, { field });
