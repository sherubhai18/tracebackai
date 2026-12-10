import type { NextFunction, Request, Response } from 'express';
import type { DataRepository } from '../repositories/types.js';
import type { AuthenticatedUser } from '../types/api.js';
import { Errors } from '../utils/errors.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function createAuthenticateMiddleware(repo: DataRepository | null) {
  return async function authenticate(
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    if (!repo) {
      next(Errors.notConfigured('Supabase backend credentials are not configured.'));
      return;
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next(Errors.authRequired('Missing or malformed Authorization header.'));
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      next(Errors.authRequired('Access token is required.'));
      return;
    }

    try {
      const verified = await repo.verifyAccessToken(token);
      if (!verified) {
        next(Errors.authRequired('Invalid or expired access token.'));
        return;
      }

      const profile = await repo.ensureProfile(
        verified.userId,
        verified.email,
        verified.email.split('@')[0] || 'User'
      );

      if (profile.account_status === 'disabled') {
        next(Errors.forbidden('This account has been disabled by an administrator.'));
        return;
      }

      if (profile.role === 'admin' && verified.authMethod === 'google') {
        void repo
          .createAuditLog({
            actor_user_id: profile.id,
            action: 'admin_oauth_login_blocked',
            entity_type: 'profile',
            entity_id: profile.id,
            details: { provider: 'google' },
            request_id: req.requestId
          })
          .catch(() => {});
        next(
          Errors.forbidden(
            'Platform administrators must sign in with email and password. Google authentication is restricted to member accounts.'
          )
        );
        return;
      }

      req.user = {
        id: profile.id,
        email: verified.email,
        role: profile.role === 'admin' ? 'ADMIN' : 'USER',
        dbRole: profile.role,
        profile
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}
