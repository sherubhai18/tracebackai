import { Router } from 'express';
import { z } from 'zod';
import { createIdempotencyMiddleware } from '../middleware/idempotency.js';
import { createRateLimitMiddleware } from '../middleware/rateLimit.js';
import { getParam, validateBody, validateUuidParam } from '../middleware/validateRequest.js';
import type { DataRepository } from '../repositories/types.js';
import type { ClaimStatus } from '../types/domain.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';
import { assertClaimTransition, assertMatchTransition } from '../utils/stateMachine.js';

const CreateClaimSchema = z.object({
  submitted_note: z.string().trim().max(600).nullable().optional()
});

export function createClaimsRouter(repo: DataRepository | null): Router {
  const router = Router();

  router.post(
    '/matches/:id/claims',
    validateUuidParam('id'),
    createRateLimitMiddleware(repo, {
      operation: 'create_claim',
      windowSeconds: 3600,
      maxRequests: 5
    }),
    validateBody(CreateClaimSchema),
    createIdempotencyMiddleware(repo, 'create_claim'),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const matchId = getParam(req, 'id');
        const match = await repo.getMatchById(matchId);
        if (!match) throw Errors.notFound('Match not found.');

        const [lostReport, foundReport] = await Promise.all([
          repo.getLostReportById(match.lost_report_id),
          repo.getFoundReportById(match.found_report_id)
        ]);
        if (!lostReport || !foundReport) throw Errors.notFound('Match reports not found.');

        // Only the lost-item owner is authorized to claim against their lost report's match
        if (lostReport.user_id !== req.user.id) {
          throw Errors.forbidden('Only the owner of the lost-item report may submit a claim.');
        }

        const existingActive = await repo.getActiveClaimForUserAndMatch(match.id, req.user.id);
        if (existingActive) {
          throw Errors.duplicateClaim();
        }

        if (!['detected', 'reviewing', 'accepted'].includes(match.status)) {
          throw Errors.invalidTransition(
            `Claims cannot be submitted while match status is '${match.status}'.`
          );
        }

        const body = req.body as z.infer<typeof CreateClaimSchema>;
        const claim = await repo.createClaim({
          match_id: match.id,
          claimant_user_id: req.user.id,
          submitted_note: body.submitted_note ?? null
        });

        assertMatchTransition(match.status, 'claim_in_progress');
        await repo.updateMatch(match.id, { status: 'claim_in_progress' });

        if (lostReport.status === 'active' || lostReport.status === 'match_found') {
          await repo.updateLostReport(lostReport.id, { status: 'claim_pending' });
        }
        if (foundReport.status === 'active' || foundReport.status === 'match_found') {
          await repo.updateFoundReport(foundReport.id, { status: 'claim_pending' });
        }

        await Promise.all([
          repo.createNotification({
            user_id: req.user.id,
            type: 'claim_update',
            title: 'Ownership Claim Created',
            body: `Your claim for "${lostReport.item_name}" has been opened. Complete ownership verification to proceed.`,
            related_entity_type: 'claim',
            related_entity_id: claim.id
          }),
          repo.createNotification({
            user_id: foundReport.user_id,
            type: 'claim_update',
            title: 'Claim Initiated on Matched Item',
            body: `An owner has started an ownership verification claim for a found-item match. No personal details have been shared.`,
            related_entity_type: 'match',
            related_entity_id: match.id
          })
        ]);

        await repo.createAuditLog({
          actor_user_id: req.user.id,
          action: 'claim_created',
          entity_type: 'claim',
          entity_id: claim.id,
          details: { match_id: match.id },
          request_id: req.requestId
        });

        sendSuccess(req, res, claim, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/claims', async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? (req.query.status as ClaimStatus)
          : undefined;

      const isAdmin = req.user.role === 'ADMIN';
      const { items, total } = await repo.listClaims({
        claimantUserId: isAdmin ? undefined : req.user.id,
        status,
        page,
        limit
      });

      const enriched = await Promise.all(
        items.map(async (claim) => {
          const [match, sessions, recovery] = await Promise.all([
            repo.getMatchById(claim.match_id),
            repo.getVerificationSessionsByClaimId(claim.id),
            repo.getRecoveryByClaimId(claim.id)
          ]);
          const lostReport = match ? await repo.getLostReportById(match.lost_report_id) : null;
          const foundReport = match ? await repo.getFoundReportById(match.found_report_id) : null;
          const imageUrl = foundReport
            ? await repo.createSignedReadUrl(foundReport.image_path, 300)
            : lostReport
              ? await repo.createSignedReadUrl(lostReport.image_path, 300)
              : null;
          const latestSession = sessions[0] ?? null;

          return {
            ...claim,
            match_score: match ? Number(match.score) : null,
            item_summary: lostReport
              ? {
                  item_name: lostReport.item_name,
                  category: lostReport.category,
                  found_location: foundReport?.found_location ?? null,
                  found_at: foundReport?.found_at ?? null,
                  image_url: imageUrl
                }
              : null,
            latest_verification: latestSession
              ? {
                  id: latestSession.id,
                  status: latestSession.status,
                  answered_count: latestSession.answers.length,
                  total_questions: latestSession.questions.length,
                  attempt_number: latestSession.attempt_number
                }
              : null,
            recovery_id: recovery?.id ?? null
          };
        })
      );

      sendSuccess(req, res, enriched, 200, {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit))
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/claims/:id', validateUuidParam('id'), async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const claim = await repo.getClaimById(getParam(req, 'id'));
      if (!claim) throw Errors.notFound('Claim not found.');

      const isAdmin = req.user.role === 'ADMIN';
      if (!isAdmin && claim.claimant_user_id !== req.user.id) {
        throw Errors.notFound('Claim not found.');
      }

      const [sessions, match, recovery] = await Promise.all([
        repo.getVerificationSessionsByClaimId(claim.id),
        repo.getMatchById(claim.match_id),
        repo.getRecoveryByClaimId(claim.id)
      ]);

      sendSuccess(req, res, {
        ...claim,
        match_score: match ? Number(match.score) : null,
        recovery_id: recovery?.id ?? null,
        verification_sessions: sessions.map((s) => ({
          id: s.id,
          status: s.status,
          attempt_number: s.attempt_number,
          answered_count: s.answers.length,
          total_questions: s.questions.length,
          started_at: s.started_at,
          completed_at: s.completed_at
        }))
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/claims/:id/withdraw', validateUuidParam('id'), async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const claim = await repo.getClaimById(getParam(req, 'id'));
      if (!claim || claim.claimant_user_id !== req.user.id) {
        throw Errors.notFound('Claim not found.');
      }

      assertClaimTransition(claim.status, 'withdrawn');
      const updated = await repo.updateClaim(claim.id, { status: 'withdrawn' });

      await repo.createAuditLog({
        actor_user_id: req.user.id,
        action: 'claim_withdrawn',
        entity_type: 'claim',
        entity_id: claim.id,
        request_id: req.requestId
      });

      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
