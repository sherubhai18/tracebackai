import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middleware/validateRequest.js';
import type { DataRepository } from '../repositories/types.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

const UpdateProfileSchema = z
  .object({
    full_name: z.string().trim().min(1).max(120).optional(),
    avatar_path: z.string().trim().min(3).max(300).nullable().optional()
  })
  .strict();

export function createMeRouter(repo: DataRepository | null): Router {
  const router = Router();

  router.get('/me', (req, res, next) => {
    if (!req.user) {
      next(Errors.authRequired());
      return;
    }

    sendSuccess(req, res, {
      id: req.user.id,
      full_name: req.user.profile.full_name,
      email: req.user.email,
      role: req.user.role,
      account_status: req.user.profile.account_status,
      avatar_path: req.user.profile.avatar_path,
      created_at: req.user.profile.created_at
    });
  });

  router.patch('/me', validateBody(UpdateProfileSchema), async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const body = req.body as z.infer<typeof UpdateProfileSchema>;

      if (body.avatar_path && !body.avatar_path.startsWith(`${req.user.id}/`)) {
        throw Errors.forbidden('Avatar path must belong to your own storage directory.');
      }

      const updated = await repo.updateProfileFields(req.user.id, body);
      sendSuccess(req, res, {
        id: updated.id,
        full_name: updated.full_name,
        email: req.user.email,
        role: updated.role === 'admin' ? 'ADMIN' : 'USER',
        account_status: updated.account_status,
        avatar_path: updated.avatar_path,
        updated_at: updated.updated_at
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
