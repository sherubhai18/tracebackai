import { Router } from 'express';
import { getParam, validateUuidParam } from '../middleware/validateRequest.js';
import type { DataRepository } from '../repositories/types.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export function createNotificationsRouter(repo: DataRepository | null): Router {
  const router = Router();

  router.get('/notifications', async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));

      const { items, total, unreadCount } = await repo.listNotifications(req.user.id, page, limit);
      sendSuccess(
        req,
        res,
        {
          items,
          unread_count: unreadCount
        },
        200,
        {
          page,
          limit,
          total,
          total_pages: Math.max(1, Math.ceil(total / limit))
        }
      );
    } catch (err) {
      next(err);
    }
  });

  router.patch('/notifications/:id/read', validateUuidParam('id'), async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const existing = await repo.getNotificationById(getParam(req, 'id'));
      if (!existing || existing.user_id !== req.user.id) {
        throw Errors.notFound('Notification not found.');
      }

      const updated = await repo.markNotificationRead(existing.id, req.user.id);
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/notifications/read-all', async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const markedCount = await repo.markAllNotificationsRead(req.user.id);
      sendSuccess(req, res, { marked_read_count: markedCount });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
