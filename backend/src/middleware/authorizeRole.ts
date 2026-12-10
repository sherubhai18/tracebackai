import type { NextFunction, Request, Response } from 'express';
import type { ApiRole } from '../types/domain.js';
import { Errors } from '../utils/errors.js';

export function authorizeRole(...allowedRoles: ApiRole[]) {
  return function roleGuard(req: Request, _res: Response, next: NextFunction): void {
    if (!req.user) {
      next(Errors.authRequired());
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(Errors.forbidden('Administrator privileges are required for this action.'));
      return;
    }

    next();
  };
}
