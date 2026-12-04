import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { AppException } from './errors';

const BY_STATUS: Record<number, [string, string]> = {
  400: ['VALIDATION', 'The request could not be understood. Nothing was changed.'],
  401: ['UNAUTHENTICATED', 'Please sign in to continue.'],
  403: ['FORBIDDEN', 'You do not have permission to do this.'],
  404: ['NOT_FOUND', 'We could not find what you asked for.'],
  409: ['CONFLICT', 'This conflicts with the current state. Nothing was changed.'],
  413: ['VALIDATION', 'The request is too large. Nothing was changed.'],
  422: ['VALIDATION', 'Some of the information is not valid. Nothing was changed.'],
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger('Errors');
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    if (e instanceof AppException) return res.status(e.getStatus()).json(e.getResponse());
    if (e instanceof HttpException) {
      const status = e.getStatus();
      const [code, message] = BY_STATUS[status] ?? ['CONFLICT', 'The request could not be completed. Nothing was changed.'];
      return res.status(status).json({ code, message });
    }
    this.log.error(e instanceof Error ? (e.stack ?? e.message) : String(e)); // stack stays in the server log only
    return res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Nothing was changed. Please try again.' });
  }
}
