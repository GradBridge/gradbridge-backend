import { ValidationError, ValidationPipe } from '@nestjs/common';
import { AppException } from './common/errors';

function firstError(errors: ValidationError[], parent = ''): { field: string; message: string } | null {
  for (const e of errors) {
    const field = parent ? `${parent}.${e.property}` : e.property;
    if (e.constraints) return { field, message: Object.values(e.constraints)[0] };
    if (e.children?.length) { const c = firstError(e.children, field); if (c) return c; }
  }
  return null;
}

export const makeValidationPipe = () => new ValidationPipe({
  whitelist: true, // unknown keys (including any `role` in a body that should not carry one) are dropped
  transform: true,
  exceptionFactory: (errors) => {
    const f = firstError(errors);
    return new AppException('VALIDATION', f ? `${f.message} Nothing was changed.` : 'Some of the information is not valid. Nothing was changed.', f ? { field: f.field } : undefined);
  },
});
