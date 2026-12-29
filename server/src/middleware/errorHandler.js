import { logger } from '../config/logger.js';
import { env } from '../config/env.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  // Handle duplicate key errors from MongoDB
  if (err && err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    return res.status(409).json({
      error: {
        code: 'DUPLICATE_KEY',
        message: `A record with this ${field} already exists`,
      },
    });
  }

  // Handle Mongoose CastError (invalid ObjectId)
  if (err && err.name === 'CastError') {
    return res.status(400).json({
      error: {
        code: 'INVALID_ID',
        message: 'Invalid identifier format',
      },
    });
  }

  // Handle Multer errors
  if (err && err.name === 'MulterError') {
    return res.status(400).json({
      error: {
        code: 'UPLOAD_ERROR',
        message: err.message,
      },
    });
  }

  const statusCode = err?.statusCode || 500;
  const code = err?.code || 'INTERNAL_ERROR';
  const isOperational = Boolean(err?.isOperational) && statusCode < 500;

  if (statusCode >= 500) {
    logger.error(
      { err: err?.message, stack: err?.stack, path: req.originalUrl, method: req.method },
      'Unhandled server error'
    );
  }

  return res.status(statusCode).json({
    error: {
      code,
      message: isOperational || !env.isProd ? err?.message || 'Unexpected error' : 'Internal server error',
      ...(err?.details ? { details: err.details } : {}),
    },
  });
}
