import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DataRepository } from '../repositories/types.js';
import { Errors } from '../utils/errors.js';

export function hashPayload(payload: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(payload ?? {})).digest('hex');
}

export function createIdempotencyMiddleware(repo: DataRepository | null, operation: string) {
  return async function idempotencyGuard(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    if (!repo || !req.user) {
      next();
      return;
    }

    const rawKey = req.headers['idempotency-key'];
    if (typeof rawKey !== 'string' || rawKey.trim().length === 0) {
      next();
      return;
    }

    const key = rawKey.trim();
    if (key.length > 128) {
      next(
        Errors.validation('Idempotency-Key header is too long.', [
          { field: 'Idempotency-Key', issue: 'Maximum 128 characters.' }
        ])
      );
      return;
    }

    const requestHash = hashPayload({ path: req.originalUrl, body: req.body });
    const existing = await repo.getIdempotencyRecord(req.user.id, operation, key);
    if (existing) {
      if (existing.request_hash !== requestHash) {
        next(
          Errors.validation(
            'Idempotency-Key cannot be reused with a different request payload.',
            [{ field: 'Idempotency-Key', issue: 'Payload mismatch for existing key.' }]
          )
        );
        return;
      }
      res.status(existing.status_code).json(existing.response_body);
      return;
    }

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        void repo
          .saveIdempotencyRecord({
            user_id: req.user!.id,
            operation,
            idempotency_key: key,
            request_hash: requestHash,
            status_code: res.statusCode,
            response_body: body
          })
          .catch(() => {
            // Non-fatal if idempotency persistence fails post-response
          });
      }
      return originalJson(body);
    }) as Response['json'];

    next();
  };
}
