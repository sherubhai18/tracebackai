import type { Router } from 'express';
import { z } from 'zod';
import { getParam, validateBody, validateUuidParam } from '../../middleware/validateRequest.js';
import type { DataRepository } from '../../repositories/types.js';
import type { ReportStatus } from '../../types/domain.js';
import { Errors } from '../../utils/errors.js';
import { buildPaginationMeta, optionalQueryString, parsePagination } from '../../utils/pagination.js';
import { sendSuccess } from '../../utils/response.js';
import { assertReportTransition } from '../../utils/stateMachine.js';

const AdminReportStatusSchema = z.object({
  status: z.enum(['active', 'match_found', 'claim_pending', 'recovered', 'closed', 'suspended']),
  reason: z.string().trim().min(3).max(500)
});

/**
 * Registers administrator lost and found report inspection and moderation routes.
 */
export function registerAdminReportsRoutes(router: Router, repo: DataRepository | null): void {
  router.get('/admin/reports/lost', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const { page, limit } = parsePagination(req.query);
      const status = optionalQueryString(req.query.status) as ReportStatus | undefined;
      const category = optionalQueryString(req.query.category);
      const search = optionalQueryString(req.query.q);

      const { items, total } = await repo.listLostReports({ page, limit, status, category, search });
      const enriched = await Promise.all(
        items.map(async (r) => {
          const [imageUrl, profile, analysis] = await Promise.all([
            repo.createSignedReadUrl(r.image_path, 300),
            repo.getProfileById(r.user_id),
            repo.getLatestAnalysis('lost', r.id)
          ]);
          return {
            ...r,
            image_url: imageUrl,
            reporter_name: profile?.full_name ?? 'User',
            analysis_summary: analysis
          };
        })
      );

      sendSuccess(req, res, enriched, 200, buildPaginationMeta(page, limit, total));
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/admin/reports/lost/:id/status',
    validateUuidParam('id'),
    validateBody(AdminReportStatusSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const report = await repo.getLostReportById(getParam(req, 'id'));
        if (!report) throw Errors.notFound('Lost report not found.');
        const body = req.body as z.infer<typeof AdminReportStatusSchema>;

        assertReportTransition(report.status, body.status);
        const updated = await repo.updateLostReport(report.id, { status: body.status });

        await repo.createAuditLog({
          actor_user_id: req.user.id,
          action: 'admin_lost_report_status_updated',
          entity_type: 'lost_report',
          entity_id: report.id,
          details: { previous: report.status, next: body.status, reason: body.reason },
          request_id: req.requestId
        });

        sendSuccess(req, res, updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/admin/reports/found', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const { page, limit } = parsePagination(req.query);
      const status = optionalQueryString(req.query.status) as ReportStatus | undefined;
      const category = optionalQueryString(req.query.category);
      const search = optionalQueryString(req.query.q);

      const { items, total } = await repo.listFoundReports({ page, limit, status, category, search });
      const enriched = await Promise.all(
        items.map(async (r) => {
          const [imageUrl, profile, analysis] = await Promise.all([
            repo.createSignedReadUrl(r.image_path, 300),
            repo.getProfileById(r.user_id),
            repo.getLatestAnalysis('found', r.id)
          ]);
          return {
            ...r,
            image_url: imageUrl,
            finder_name: profile?.full_name ?? 'User',
            analysis_summary: analysis
          };
        })
      );

      sendSuccess(req, res, enriched, 200, buildPaginationMeta(page, limit, total));
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/admin/reports/found/:id/status',
    validateUuidParam('id'),
    validateBody(AdminReportStatusSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const report = await repo.getFoundReportById(getParam(req, 'id'));
        if (!report) throw Errors.notFound('Found report not found.');
        const body = req.body as z.infer<typeof AdminReportStatusSchema>;

        assertReportTransition(report.status, body.status);
        const updated = await repo.updateFoundReport(report.id, { status: body.status });

        await repo.createAuditLog({
          actor_user_id: req.user.id,
          action: 'admin_found_report_status_updated',
          entity_type: 'found_report',
          entity_id: report.id,
          details: { previous: report.status, next: body.status, reason: body.reason },
          request_id: req.requestId
        });

        sendSuccess(req, res, updated);
      } catch (err) {
        next(err);
      }
    }
  );
}
