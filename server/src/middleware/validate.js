import { Errors } from '../utils/errors.js';

export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(
        Errors.badRequest(details[0]?.message || 'Validation failed', 'VALIDATION_ERROR', details)
      );
    }
    req[source] = parsed.data;
    return next();
  };
}
