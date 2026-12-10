import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { Errors } from '../utils/errors.js';

export function getParam(req: Request, name: string): string {
  const val = req.params[name];
  if (Array.isArray(val)) return val[0] ?? '';
  return val ?? '';
}

export function validateBody<T>(schema: ZodType<T>) {
  return function bodyValidator(req: Request, _res: Response, next: NextFunction): void {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        issue: issue.message
      }));
      next(Errors.validation('Please check the submitted fields.', details));
      return;
    }
    req.body = result.data;
    next();
  };
}

export function validateUuidParam(paramName: string) {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  return function uuidValidator(req: Request, _res: Response, next: NextFunction): void {
    const raw = req.params[paramName];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (!value || !uuidRegex.test(value)) {
      next(
        Errors.validation(`Invalid identifier format for '${paramName}'.`, [
          { field: paramName, issue: 'Must be a valid UUID.' }
        ])
      );
      return;
    }
    next();
  };
}
