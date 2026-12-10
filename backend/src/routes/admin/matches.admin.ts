import type { Router } from 'express';
import { z } from 'zod';
import { getParam, validateBody, validateUuidParam } from '../../middleware/validateRequest.js';
import type { DataRepository } from '../../repositories/types.js';
import type { MatchStatus } from '../../types/domain.js';
import { Errors } from '../../utils/errors.js';
import { buildPaginationMeta, optionalQueryString, parsePagination } from '../../utils/pagination.js';
import { sendSuccess } from '../../utils/response.js';
import { assertMatchTransition } from '../../utils/stateMachine.js';

const MatchDecisionSchema = z.object({
  decision: z.enum(['accept_for_claim', 'reject_candidate', 'flag_for_review']),
  reason: z.string().trim().min(3).max(500)
});

/**
 * Registers administrator candidate-match inspection and decision routes.
 */
export function registerAdminMatchesRoutes(router: Router, repo: DataRepository | null): void {
  router.get('/admin/matches', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const { page, limit } = parsePagination(req.query);
      const status = optionalQueryString(req.query.status) as MatchStatus | undefined;
      const minScoreRaw = optionalQueryString(req.query.min_score);
      const maxScoreRaw = optionalQueryString(req.query.max_score);
      const minScore = minScoreRaw ? Number.parseFloat(minScoreRaw) : undefined;
      const maxScore = maxScoreRaw ? Number.parseFloat(maxScoreRaw) : undefined;

      const { items, total } = await repo.listMatches({
        status,
        minScore: minScore !== undefined && Number.isFinite(minScore) ? minScore : undefined,
        maxScore: maxScore !== undefined && Number.isFinite(maxScore) ? maxScore : undefined,
        page,
        limit,
        sortBy: 'score',
        sortOrder: 'desc'
      });

      const enriched = await Promise.all(
        items.map(async (m) => {
          const [lost, found] = await Promise.all([
            repo.getLostReportById(m.lost_report_id),
            repo.getFoundReportById(m.found_report_id)
          ]);
          const [lostUrl, foundUrl] = await Promise.all([
            lost ? repo.createSignedReadUrl(lost.image_path, 300) : Promise.resolve(null),
            found ? repo.createSignedReadUrl(found.image_path, 300) : Promise.resolve(null)
          ]);
          return {
            ...m,
            score: Number(m.score),
            lost_report_summary: lost
              ? {
                  id: lost.id,
                  item_name: lost.item_name,
                  category: lost.category,
                  last_seen_location: lost.last_seen_location,
                  last_seen_at: lost.last_seen_at,
                  image_url: lostUrl
                }
              : null,
            found_report_summary: found
              ? {
                  id: found.id,
                  item_name: found.item_name ?? found.category,
                  category: found.category,
                  found_location: found.found_location,
                  found_at: found.found_at,
                  image_url: foundUrl
                }
              : null
          };
        })
      );

      sendSuccess(req, res, enriched, 200, buildPaginationMeta(page, limit, total));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/admin/matches/:id/decision',
    validateUuidParam('id'),
    validateBody(MatchDecisionSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const match = await repo.getMatchById(getParam(req, 'id'));
        if (!match) throw Errors.notFound('Match not found.');

        const body = req.body as z.infer<typeof MatchDecisionSchema>;
        const nextStatus: MatchStatus =
          body.decision === 'accept_for_claim'
            ? 'accepted'
            : body.decision === 'reject_candidate'
              ? 'rejected'
              : 'reviewing';

        assertMatchTransition(match.status, nextStatus);
        const updated = await repo.updateMatch(match.id, {
          status: nextStatus,
          reviewed_by: req.user.id,
          reviewed_at: new Date().toISOString(),
          review_reason: body.reason
        });

        await repo.createAuditLog({
          actor_user_id: req.user.id,
          action: 'match_reviewed',
          entity_type: 'match',
          entity_id: match.id,
          details: { decision: body.decision, status: nextStatus, reason: body.reason },
          request_id: req.requestId
        });

        sendSuccess(req, res, { match_id: updated.id, status: updated.status });
      } catch (err) {
        next(err);
      }
    }
  );
}
