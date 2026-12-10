import type { Request, Response } from 'express';
import type { PaginationMeta } from '../types/api.js';

export function getRequestId(req: Request): string {
  return (req.headers['x-request-id'] as string | undefined) || req.requestId || 'req_unknown';
}

export function sendSuccess<T>(
  req: Request,
  res: Response,
  data: T,
  statusCode = 200,
  meta?: Partial<PaginationMeta>
): void {
  res.status(statusCode).json({
    success: true,
    data,
    meta: {
      ...meta,
      request_id: getRequestId(req)
    }
  });
}

export function sendError(
  req: Request,
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  details: Array<{ field?: string; issue: string }> = []
): void {
  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      details
    },
    meta: {
      request_id: getRequestId(req)
    }
  });
}
