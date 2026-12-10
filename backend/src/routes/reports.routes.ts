import { Router } from 'express';
import { z } from 'zod';
import { createIdempotencyMiddleware } from '../middleware/idempotency.js';
import { createRateLimitMiddleware } from '../middleware/rateLimit.js';
import { getParam, validateBody, validateUuidParam } from '../middleware/validateRequest.js';
import { AnalysisService, sanitizeReportForViewer } from '../modules/ai-analysis/analysisService.js';
import type { DataRepository } from '../repositories/types.js';
import type { AnalysisStatus } from '../types/domain.js';
import { Errors } from '../utils/errors.js';
import { buildPaginationMeta } from '../utils/pagination.js';
import { sendSuccess } from '../utils/response.js';
import { assertReportTransition } from '../utils/stateMachine.js';
import {
  CreateFoundReportSchema,
  CreateLostReportSchema,
  parseReportListQuery,
  UpdateFoundReportSchema,
  UpdateLostReportSchema
} from './reports.schemas.js';

function formatAnalysisResponse(reportId: string, result: { analysis: { status: AnalysisStatus }; matchesGenerated: number }) {
  return {
    report_id: reportId,
    analysis_status: result.analysis.status,
    matches_generated: result.matchesGenerated,
    analysis: result.analysis,
    message:
      result.analysis.status === 'completed'
        ? 'AI analysis completed successfully.'
        : 'AI provider was unavailable; deterministic matching ran and analysis can be retried.'
  };
}

function assertReportOwnerOrAdmin(
  report: { user_id: string } | null,
  actor: { id: string; role: string },
  notFoundMessage: string
): void {
  if (!report || (report.user_id !== actor.id && actor.role !== 'ADMIN')) {
    throw Errors.notFound(notFoundMessage);
  }
}

/**
 * Registers user and owner-scoped endpoints for lost and found item reports.
 */
export function createReportsRouter(
  repo: DataRepository | null,
  analysisService: AnalysisService | null
): Router {
  const router = Router();
  const reportRateLimit = createRateLimitMiddleware(repo, {
    operation: 'create_report',
    windowSeconds: 3600,
    maxRequests: 10
  });
  const analyzeRateLimit = createRateLimitMiddleware(repo, {
    operation: 'analyze_report',
    windowSeconds: 3600,
    maxRequests: 5,
    keyByParam: 'id'
  });

  // --- LOST REPORTS ---

  router.post(
    '/reports/lost',
    reportRateLimit,
    validateBody(CreateLostReportSchema),
    createIdempotencyMiddleware(repo, 'create_lost_report'),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const body = req.body as z.infer<typeof CreateLostReportSchema>;

        if (!body.image_path.startsWith(`${req.user.id}/lost/`)) {
          throw Errors.forbidden('Image path must belong to your own lost-report upload directory.');
        }

        const exists = await repo.objectExists(body.image_path);
        if (!exists) {
          throw Errors.validation('Uploaded photograph was not found in private storage.', [
            { field: 'image_path', issue: 'Upload must complete before submitting the report.' }
          ]);
        }

        const report = await repo.createLostReport({
          user_id: req.user.id,
          item_name: body.item_name,
          category: body.category.toLowerCase(),
          brand: body.brand ?? null,
          colour: body.colour ?? null,
          description: body.description,
          visible_characteristics: body.visible_characteristics ?? null,
          last_seen_location: body.last_seen_location,
          last_seen_lat: body.location?.latitude ?? null,
          last_seen_lng: body.location?.longitude ?? null,
          last_seen_at: body.last_seen_at,
          image_path: body.image_path
        });

        if (body.private_clues && Object.keys(body.private_clues).length > 0) {
          await repo.upsertPrivateClues(report.id, body.private_clues);
        }

        await repo.createAuditLog({
          actor_user_id: req.user.id,
          action: 'lost_report_created',
          entity_type: 'lost_report',
          entity_id: report.id,
          details: { category: report.category, has_private_clues: Boolean(body.private_clues) },
          request_id: req.requestId
        });

        let latestStatus = report.analysis_status;
        let matchesGenerated = 0;
        if (analysisService) {
          const outcome = await analysisService.analyzeReport('lost', report.id, req.user.id);
          latestStatus = outcome.analysis.status;
          matchesGenerated = outcome.matchesGenerated;
        }

        const refreshed = (await repo.getLostReportById(report.id)) ?? report;
        const signedUrl = await repo.createSignedReadUrl(refreshed.image_path, 300);

        sendSuccess(
          req,
          res,
          {
            ...refreshed,
            image_url: signedUrl,
            analysis_status: latestStatus,
            matches_generated: matchesGenerated
          },
          201
        );
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/reports/lost', async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const opts = parseReportListQuery(req.query as Record<string, unknown>);
      const { items, total } = await repo.listLostReports({ ...opts, userId: req.user.id });

      const enriched = await Promise.all(
        items.map(async (r) => {
          const [signedUrl, analysis] = await Promise.all([
            repo.createSignedReadUrl(r.image_path, 300),
            repo.getLatestAnalysis('lost', r.id)
          ]);
          return sanitizeReportForViewer(r, signedUrl, analysis);
        })
      );

      sendSuccess(req, res, enriched, 200, buildPaginationMeta(opts.page, opts.limit, total));
    } catch (err) {
      next(err);
    }
  });

  router.get('/reports/lost/:id', validateUuidParam('id'), async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const report = await repo.getLostReportById(getParam(req, 'id'));
      assertReportOwnerOrAdmin(report, req.user, 'Lost report not found.');

      const [signedUrl, analysis] = await Promise.all([
        repo.createSignedReadUrl(report!.image_path, 300),
        repo.getLatestAnalysis('lost', report!.id)
      ]);
      sendSuccess(req, res, sanitizeReportForViewer(report!, signedUrl, analysis));
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/reports/lost/:id',
    validateUuidParam('id'),
    validateBody(UpdateLostReportSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const report = await repo.getLostReportById(getParam(req, 'id'));
        assertReportOwnerOrAdmin(report, req.user, 'Lost report not found.');

        const body = req.body as z.infer<typeof UpdateLostReportSchema>;
        const { private_clues, ...reportFields } = body;

        const updated =
          Object.keys(reportFields).length > 0
            ? await repo.updateLostReport(report!.id, reportFields)
            : report!;

        if (private_clues && Object.keys(private_clues).length > 0) {
          await repo.upsertPrivateClues(report!.id, private_clues);
        }

        const [signedUrl, analysis] = await Promise.all([
          repo.createSignedReadUrl(updated.image_path, 300),
          repo.getLatestAnalysis('lost', updated.id)
        ]);
        sendSuccess(req, res, sanitizeReportForViewer(updated, signedUrl, analysis));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/reports/lost/:id/analyze',
    validateUuidParam('id'),
    analyzeRateLimit,
    async (req, res, next) => {
      try {
        if (!req.user || !repo || !analysisService) throw Errors.authRequired();
        const report = await repo.getLostReportById(getParam(req, 'id'));
        assertReportOwnerOrAdmin(report, req.user, 'Lost report not found.');

        const result = await analysisService.analyzeReport('lost', report!.id, req.user.id);
        sendSuccess(req, res, formatAnalysisResponse(report!.id, result), 202);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/reports/lost/:id/close', validateUuidParam('id'), async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const report = await repo.getLostReportById(getParam(req, 'id'));
      assertReportOwnerOrAdmin(report, req.user, 'Lost report not found.');

      assertReportTransition(report!.status, 'closed');
      const updated = await repo.updateLostReport(report!.id, { status: 'closed' });

      await repo.createAuditLog({
        actor_user_id: req.user.id,
        action: 'lost_report_closed',
        entity_type: 'lost_report',
        entity_id: report!.id,
        request_id: req.requestId
      });
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  // --- FOUND REPORTS ---

  router.post(
    '/reports/found',
    reportRateLimit,
    validateBody(CreateFoundReportSchema),
    createIdempotencyMiddleware(repo, 'create_found_report'),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const body = req.body as z.infer<typeof CreateFoundReportSchema>;

        if (!body.image_path.startsWith(`${req.user.id}/found/`)) {
          throw Errors.forbidden('Image path must belong to your own found-report upload directory.');
        }

        const exists = await repo.objectExists(body.image_path);
        if (!exists) {
          throw Errors.validation('Uploaded photograph was not found in private storage.', [
            { field: 'image_path', issue: 'Upload must complete before submitting the report.' }
          ]);
        }

        const report = await repo.createFoundReport({
          user_id: req.user.id,
          item_name: body.item_name ?? null,
          category: body.category.toLowerCase(),
          brand: body.brand ?? null,
          colour: body.colour ?? null,
          description: body.description,
          visible_characteristics: body.visible_characteristics ?? null,
          found_location: body.found_location,
          found_lat: body.location?.latitude ?? null,
          found_lng: body.location?.longitude ?? null,
          found_at: body.found_at,
          image_path: body.image_path,
          custody_notes: body.custody_notes ?? null
        });

        await repo.createAuditLog({
          actor_user_id: req.user.id,
          action: 'found_report_created',
          entity_type: 'found_report',
          entity_id: report.id,
          details: { category: report.category },
          request_id: req.requestId
        });

        let latestStatus = report.analysis_status;
        let matchesGenerated = 0;
        if (analysisService) {
          const outcome = await analysisService.analyzeReport('found', report.id, req.user.id);
          latestStatus = outcome.analysis.status;
          matchesGenerated = outcome.matchesGenerated;
        }

        const refreshed = (await repo.getFoundReportById(report.id)) ?? report;
        const signedUrl = await repo.createSignedReadUrl(refreshed.image_path, 300);

        sendSuccess(
          req,
          res,
          {
            ...refreshed,
            image_url: signedUrl,
            analysis_status: latestStatus,
            matches_generated: matchesGenerated
          },
          201
        );
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/reports/found', async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const opts = parseReportListQuery(req.query as Record<string, unknown>);
      const { items, total } = await repo.listFoundReports({ ...opts, userId: req.user.id });

      const enriched = await Promise.all(
        items.map(async (r) => {
          const [signedUrl, analysis] = await Promise.all([
            repo.createSignedReadUrl(r.image_path, 300),
            repo.getLatestAnalysis('found', r.id)
          ]);
          return sanitizeReportForViewer(r, signedUrl, analysis);
        })
      );

      sendSuccess(req, res, enriched, 200, buildPaginationMeta(opts.page, opts.limit, total));
    } catch (err) {
      next(err);
    }
  });

  router.get('/reports/found/:id', validateUuidParam('id'), async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const report = await repo.getFoundReportById(getParam(req, 'id'));
      assertReportOwnerOrAdmin(report, req.user, 'Found report not found.');

      const [signedUrl, analysis] = await Promise.all([
        repo.createSignedReadUrl(report!.image_path, 300),
        repo.getLatestAnalysis('found', report!.id)
      ]);
      sendSuccess(req, res, sanitizeReportForViewer(report!, signedUrl, analysis));
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/reports/found/:id',
    validateUuidParam('id'),
    validateBody(UpdateFoundReportSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const report = await repo.getFoundReportById(getParam(req, 'id'));
        assertReportOwnerOrAdmin(report, req.user, 'Found report not found.');

        const body = req.body as z.infer<typeof UpdateFoundReportSchema>;
        const updated =
          Object.keys(body).length > 0 ? await repo.updateFoundReport(report!.id, body) : report!;

        const [signedUrl, analysis] = await Promise.all([
          repo.createSignedReadUrl(updated.image_path, 300),
          repo.getLatestAnalysis('found', updated.id)
        ]);
        sendSuccess(req, res, sanitizeReportForViewer(updated, signedUrl, analysis));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/reports/found/:id/analyze',
    validateUuidParam('id'),
    analyzeRateLimit,
    async (req, res, next) => {
      try {
        if (!req.user || !repo || !analysisService) throw Errors.authRequired();
        const report = await repo.getFoundReportById(getParam(req, 'id'));
        assertReportOwnerOrAdmin(report, req.user, 'Found report not found.');

        const result = await analysisService.analyzeReport('found', report!.id, req.user.id);
        sendSuccess(req, res, formatAnalysisResponse(report!.id, result), 202);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/reports/found/:id/close', validateUuidParam('id'), async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const report = await repo.getFoundReportById(getParam(req, 'id'));
      assertReportOwnerOrAdmin(report, req.user, 'Found report not found.');

      assertReportTransition(report!.status, 'closed');
      const updated = await repo.updateFoundReport(report!.id, { status: 'closed' });

      await repo.createAuditLog({
        actor_user_id: req.user.id,
        action: 'found_report_closed',
        entity_type: 'found_report',
        entity_id: report!.id,
        request_id: req.requestId
      });
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
