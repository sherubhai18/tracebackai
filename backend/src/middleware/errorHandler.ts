import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/errors.js';
import { logEvent } from '../utils/logger.js';
import { sendError } from '../utils/response.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    sendError(req, res, err.statusCode, err.code, err.message, err.details);
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    sendError(req, res, 400, 'VALIDATION_ERROR', 'Malformed JSON request body.');
    return;
  }

  if (err instanceof Error && err.message.includes('CORS policy')) {
    sendError(req, res, 403, 'FORBIDDEN', 'Origin is not permitted.');
    return;
  }

  logEvent('error', 'Unhandled server error', {
    request_id: req.requestId,
    path: req.path,
    method: req.method,
    error_name: err instanceof Error ? err.name : 'UnknownError',
    error_message: err instanceof Error ? err.message : 'Unknown'
  });

  sendError(req, res, 500, 'INTERNAL_ERROR', 'An unexpected server error occurred.');
}
