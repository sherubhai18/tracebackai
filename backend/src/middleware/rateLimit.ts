import type { NextFunction, Request, Response } from 'express';
import type { DataRepository } from '../repositories/types.js';
import { Errors } from '../utils/errors.js';

export function createRateLimitMiddleware(
  repo: DataRepository | null,
  options: {
    operation: string;
    windowSeconds: number;
    maxRequests: number;
    keyByParam?: string;
  }
) {
  return async function rateLimiter(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    if (!repo) {
      next();
      return;
    }

    const userKey = req.user?.id ?? req.ip ?? 'anonymous';
    const paramPart = options.keyByParam ? `:${req.params[options.keyByParam] ?? ''}` : '';
    const bucketKey = `${options.operation}:${userKey}${paramPart}`;

    try {
      const result = await repo.consumeRateLimit(
        bucketKey,
        options.windowSeconds,
        options.maxRequests
      );
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));
      res.setHeader('X-RateLimit-Reset', result.resetAt);

      if (!result.allowed) {
        next(
          Errors.rateLimited(
            `Rate limit exceeded for ${options.operation}. Try again after ${result.resetAt}.`
          )
        );
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
