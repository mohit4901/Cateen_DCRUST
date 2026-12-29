export class AppError extends Error {
  constructor(message, statusCode = 400, code = 'BAD_REQUEST', details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
  }
}

export const Errors = {
  badRequest: (msg = 'Bad request', code = 'BAD_REQUEST', details = null) =>
    new AppError(msg, 400, code, details),
  unauthorized: (msg = 'Authentication required', code = 'UNAUTHORIZED') =>
    new AppError(msg, 401, code),
  forbidden: (msg = 'Access denied', code = 'FORBIDDEN') =>
    new AppError(msg, 403, code),
  notFound: (msg = 'Resource not found', code = 'NOT_FOUND') =>
    new AppError(msg, 404, code),
  conflict: (msg = 'Conflict', code = 'CONFLICT', details = null) =>
    new AppError(msg, 409, code, details),
  unprocessable: (msg = 'Unprocessable entity', code = 'UNPROCESSABLE', details = null) =>
    new AppError(msg, 422, code, details),
  tooMany: (msg = 'Too many requests', code = 'RATE_LIMITED') =>
    new AppError(msg, 429, code),
  serviceUnavailable: (msg = 'Service unavailable', code = 'SERVICE_UNAVAILABLE', details = null) =>
    new AppError(msg, 503, code, details),
};
