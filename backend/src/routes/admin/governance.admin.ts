import type { Router } from 'express';
import { z } from 'zod';
import { getParam, validateBody, validateUuidParam } from '../../middleware/validateRequest.js';
import type { DataRepository } from '../../repositories/types.js';
import { Errors } from '../../utils/errors.js';
import { buildPaginationMeta, optionalQueryString, parsePagination } from '../../utils/pagination.js';
import { sendSuccess } from '../../utils/response.js';

const AdminUpdateUserSchema = z.object({
  account_status: z.enum(['active', 'restricted', 'disabled']).optional(),
  role: z.enum(['user', 'admin']).optional(),
  reason: z.string().trim().min(3).max(500)
});

const ProvisionAdminSchema = z.object({
  email: z.string().trim().email(),
  reason: z.string().trim().min(3).max(500)
});

const UpdateSettingsSchema = z.object({
  platform_display_name: z.string().trim().min(2).max(80).optional(),
  min_candidate_match_score: z.number().min(0).max(100).optional(),
  high_match_threshold: z.number().min(0).max(100).optional(),
  max_verification_attempts: z.number().int().min(1).max(10).optional()
});

/**
 * Registers administrator dashboard, user management, analytics, audit logs, and settings routes.
 */
export function registerAdminGovernanceRoutes(router: Router, repo: DataRepository | null): void {
  router.get('/admin/dashboard', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const [analytics, recentAudit] = await Promise.all([
        repo.getPlatformAnalytics(),
        repo.listAuditLogs({ page: 1, limit: 8 })
      ]);

      sendSuccess(req, res, {
        ...analytics,
        recent_activities: recentAudit.items
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/users', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const { page, limit } = parsePagination(req.query);
      const search = optionalQueryString(req.query.q);
      const roleRaw = optionalQueryString(req.query.role)?.toLowerCase();
      const role = roleRaw === 'user' || roleRaw === 'admin' ? roleRaw : undefined;

      const { items, total, reportCounts } = await repo.listProfiles({
        search,
        role,
        page,
        limit
      });

      sendSuccess(
        req,
        res,
        items.map((p) => ({
          id: p.id,
          full_name: p.full_name,
          email: p.email ?? null,
          role: p.role === 'admin' ? 'ADMIN' : 'USER',
          account_status: p.account_status,
          report_count: reportCounts[p.id] ?? 0,
          created_at: p.created_at
        })),
        200,
        buildPaginationMeta(page, limit, total)
      );
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/admin/users/:id',
    validateUuidParam('id'),
    validateBody(AdminUpdateUserSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const targetId = getParam(req, 'id');
        const body = req.body as z.infer<typeof AdminUpdateUserSchema>;

        if (targetId === req.user.id && body.account_status && body.account_status !== 'active') {
          throw Errors.forbidden('Administrators cannot disable their own active session.');
        }

        const updated = await repo.updateProfileAdmin(targetId, {
          account_status: body.account_status,
          role: body.role
        });

        await repo.createAuditLog({
          actor_user_id: req.user.id,
          action: 'admin_user_updated',
          entity_type: 'profile',
          entity_id: targetId,
          details: {
            account_status: body.account_status,
            role: body.role,
            reason: body.reason
          },
          request_id: req.requestId
        });

        sendSuccess(req, res, {
          id: updated.id,
          full_name: updated.full_name,
          role: updated.role === 'admin' ? 'ADMIN' : 'USER',
          account_status: updated.account_status
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/admin/users/provision-admin',
    validateBody(ProvisionAdminSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const { email, reason } = req.body as z.infer<typeof ProvisionAdminSchema>;
        const targetAuthUser = await repo.findAuthUserByEmail(email);
        if (!targetAuthUser) {
          throw Errors.notFound(
            'No registered account found with that email. Have the user create a standard account first.'
          );
        }

        await repo.ensureProfile(
          targetAuthUser.id,
          targetAuthUser.email,
          targetAuthUser.email.split('@')[0] || 'Admin'
        );
        const updated = await repo.updateProfileAdmin(targetAuthUser.id, { role: 'admin' });

        await repo.createAuditLog({
          actor_user_id: req.user.id,
          action: 'admin_role_provisioned',
          entity_type: 'profile',
          entity_id: updated.id,
          details: { reason },
          request_id: req.requestId
        });

        sendSuccess(req, res, {
          id: updated.id,
          full_name: updated.full_name,
          email: targetAuthUser.email,
          role: 'ADMIN'
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/admin/analytics', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const from = optionalQueryString(req.query.from);
      const to = optionalQueryString(req.query.to);
      const summary = await repo.getPlatformAnalytics(from, to);
      sendSuccess(req, res, summary);
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/audit-logs', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const { page, limit } = parsePagination(req.query, 50);
      const action = optionalQueryString(req.query.action);
      const entityType = optionalQueryString(req.query.entity_type);
      const search = optionalQueryString(req.query.q);

      const { items, total } = await repo.listAuditLogs({
        action,
        entityType,
        search,
        page,
        limit
      });

      const enriched = await Promise.all(
        items.map(async (log) => {
          const actor = log.actor_user_id ? await repo.getProfileById(log.actor_user_id) : null;
          return { ...log, actor_name: actor?.full_name ?? 'System' };
        })
      );

      sendSuccess(req, res, enriched, 200, buildPaginationMeta(page, limit, total));
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/settings', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const settings = await repo.getPlatformSettings();
      sendSuccess(req, res, settings);
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/admin/settings',
    validateBody(UpdateSettingsSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const body = req.body as z.infer<typeof UpdateSettingsSchema>;
        const updated = await repo.updatePlatformSettings(body, req.user.id);

        await repo.createAuditLog({
          actor_user_id: req.user.id,
          action: 'admin_settings_updated',
          entity_type: 'platform_settings',
          details: body,
          request_id: req.requestId
        });

        sendSuccess(req, res, updated);
      } catch (err) {
        next(err);
      }
    }
  );
}
