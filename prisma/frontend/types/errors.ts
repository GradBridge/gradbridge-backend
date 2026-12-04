/** Same error shape for mock and real HTTP (task 7.2 normalises Axios errors into this). */
export type ErrorCode =
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'UNAUTHENTICATED'
  | 'VALIDATION'
  | 'CONFLICT'
  | 'CODE_NOT_FOUND'
  | 'CODE_EXPIRED'
  | 'CODE_DISABLED'
  | 'TEAM_FULL'
  | 'ALREADY_IN_PROJECT'
  | 'ALREADY_REQUESTED'
  | 'INVALID_STATE'
  | 'OTP_INVALID'
  | 'OTP_LOCKED'
  | 'NETWORK';

export class AppError extends Error {
  code: ErrorCode;
  status: number;
  details?: Record<string, unknown>;
  constructor(code: ErrorCode, message: string, status = 400, details?: Record<string, unknown>) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}
export const isAppError = (e: unknown): e is AppError => e instanceof AppError;
