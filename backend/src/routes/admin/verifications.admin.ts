import type { Router } from 'express';
import { z } from 'zod';
import { getParam, validateBody, validateUuidParam } from '../../middleware/validateRequest.js';
import type { DataRepository } from '../../repositories/types.js';
import type { ClaimStatus, VerificationEvaluation, VerificationStatus } from '../../types/domain.js';
import { Errors } from '../../utils/errors.js';
import { buildPaginationMeta, optionalQueryString, parsePagination } from '../../utils/pagination.js';
import { sendSuccess } from '../../utils/response.js';
import { assertClaimTransition } from '../../utils/stateMachine.js';

const ClaimDecisionSchema = z.object({
  decision: z.enum(['approve_for_recovery', 'request_more_information', 'reject_claim']),
  reason: z.string().trim().min(3).max(500),
  handover_location: z.string().trim().min(2).max(240).optional(),
  handover_scheduled_at: z.string().datetime({ offset: true }).optional(),
  handover_notes: z.string().trim().max(500).optional()
});

/**
 * Registers administrator ownership-verification session inspection and claim decision routes.
 */
export function registerAdminVerificationsRoutes(router: Router, repo: DataRepository | null): void {
  router.get('/admin/verifications', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const { page, limit } = parsePagination(req.query);
      const status = optionalQueryString(req.query.status) as VerificationStatus | undefined;

      const { items, total } = await repo.listVerificationSessions({ status, page, limit });
      const enriched = await Promise.all(
        items.map(async (session) => {
          const claim = await repo.getClaimById(session.claim_id);
          const match = claim ? await repo.getMatchById(claim.match_id) : null;
          const [claimant, lost, found] = await Promise.all([
            claim ? repo.getProfileById(claim.claimant_user_id) : Promise.resolve(null),
            match ? repo.getLostReportById(match.lost_report_id) : Promise.resolve(null),
            match ? repo.getFoundReportById(match.found_report_id) : Promise.resolve(null)
          ]);
          const imageUrl = found
            ? await repo.createSignedReadUrl(found.image_path, 300)
            : lost
              ? await repo.createSignedReadUrl(lost.image_path, 300)
              : null;

          const evalObj = session.evaluation as Partial<VerificationEvaluation>;
          return {
            id: session.id,
            claim_id: session.claim_id,
            claim_status: claim?.status ?? null,
            status: session.status,
            attempt_number: session.attempt_number,
            answered_count: session.answers.length,
            total_questions: session.questions.length,
            item_name: lost?.item_name ?? found?.item_name ?? 'Item',
            image_url: imageUrl,
            claimant_name: claimant?.full_name ?? 'User',
            match_score: match ? Number(match.score) : null,
            ai_assessment: evalObj?.confidence_band
              ? {
                  recommendation: evalObj.outcome_recommendation,
                  confidence_band: evalObj.confidence_band,
                  consistency_summary: evalObj.consistency_summary,
                  conflicts_detected: evalObj.conflicts_detected ?? []
                }
              : null,
            started_at: session.started_at,
            completed_at: session.completed_at
          };
        })
      );

      sendSuccess(req, res, enriched, 200, buildPaginationMeta(page, limit, total));
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/verifications/:sessionId', validateUuidParam('sessionId'), async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const session = await repo.getVerificationSessionById(getParam(req, 'sessionId'));
      if (!session) throw Errors.notFound('Verification session not found.');

      const claim = await repo.getClaimById(session.claim_id);
      if (!claim) throw Errors.notFound('Associated claim not found.');

      const match = await repo.getMatchById(claim.match_id);
      const [claimant, lost, found, privateClues] = await Promise.all([
        repo.getProfileById(claim.claimant_user_id),
        match ? repo.getLostReportById(match.lost_report_id) : Promise.resolve(null),
        match ? repo.getFoundReportById(match.found_report_id) : Promise.resolve(null),
        match ? repo.getPrivateClues(match.lost_report_id) : Promise.resolve(null)
      ]);

      const [lostUrl, foundUrl] = await Promise.all([
        lost ? repo.createSignedReadUrl(lost.image_path, 300) : Promise.resolve(null),
        found ? repo.createSignedReadUrl(found.image_path, 300) : Promise.resolve(null)
      ]);

      await repo.createAuditLog({
        actor_user_id: req.user.id,
        action: 'admin_verification_evidence_inspected',
        entity_type: 'verification_session',
        entity_id: session.id,
        details: { claim_id: claim.id },
        request_id: req.requestId
      });

      sendSuccess(req, res, {
        id: session.id,
        claim_id: claim.id,
        claim_status: claim.status,
        review_reason: claim.review_reason,
        status: session.status,
        attempt_number: session.attempt_number,
        questions: session.questions,
        answers: session.answers,
        evaluation: session.evaluation,
        claimant_name: claimant?.full_name ?? 'User',
        match_score: match ? Number(match.score) : null,
        lost_item: lost ? { ...lost, image_url: lostUrl } : null,
        found_item: found ? { ...found, image_url: foundUrl } : null,
        protected_clue_summary: privateClues
          ? {
              has_distinctive_marks: Boolean(privateClues.clue_payload.distinctive_marks),
              clue_payload: privateClues.clue_payload
            }
          : null,
        started_at: session.started_at,
        completed_at: session.completed_at
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/admin/claims/:id/decision',
    validateUuidParam('id'),
    validateBody(ClaimDecisionSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const claim = await repo.getClaimById(getParam(req, 'id'));
        if (!claim) throw Errors.notFound('Claim not found.');

        const body = req.body as z.infer<typeof ClaimDecisionSchema>;
        const now = new Date().toISOString();

        let nextClaimStatus: ClaimStatus;
        let recovery = await repo.getRecoveryByClaimId(claim.id);

        if (body.decision === 'approve_for_recovery') {
          nextClaimStatus = 'recovery_in_progress';
          assertClaimTransition(claim.status, nextClaimStatus);

          if (!recovery) {
            recovery = await repo.createRecovery({
              claim_id: claim.id,
              coordinator_user_id: req.user.id,
              handover_location: body.handover_location ?? 'Campus Lost & Found Desk',
              handover_scheduled_at: body.handover_scheduled_at ?? null,
              handover_notes: body.handover_notes ?? body.reason
            });
          }

          const latest = (await repo.getVerificationSessionsByClaimId(claim.id))[0];
          if (latest && latest.status !== 'supported') {
            await repo.updateVerificationSession(latest.id, { status: 'supported' });
          }
        } else if (body.decision === 'request_more_information') {
          nextClaimStatus = 'verification_pending';
          assertClaimTransition(claim.status, nextClaimStatus);

          const latest = (await repo.getVerificationSessionsByClaimId(claim.id))[0];
          if (latest) {
            await repo.updateVerificationSession(latest.id, { status: 'more_information_required' });
          }
        } else {
          nextClaimStatus = 'rejected';
          assertClaimTransition(claim.status, nextClaimStatus);

          const latest = (await repo.getVerificationSessionsByClaimId(claim.id))[0];
          if (latest && latest.status !== 'unsuccessful') {
            await repo.updateVerificationSession(latest.id, { status: 'unsuccessful' });
          }

          const match = await repo.getMatchById(claim.match_id);
          if (match && match.status === 'claim_in_progress') {
            await repo.updateMatch(match.id, { status: 'accepted' });
          }
        }

        const updatedClaim = await repo.updateClaim(claim.id, {
          status: nextClaimStatus,
          review_reason: body.reason,
          reviewed_by: req.user.id,
          reviewed_at: now
        });

        await repo.createNotification({
          user_id: claim.claimant_user_id,
          type: 'claim_update',
          title:
            body.decision === 'approve_for_recovery'
              ? 'Claim Approved — Recovery Initiated'
              : body.decision === 'request_more_information'
                ? 'Additional Verification Information Requested'
                : 'Claim Decision Recorded',
          body:
            body.decision === 'approve_for_recovery'
              ? `An administrator approved your claim for recovery coordination. Note: ${body.reason}`
              : `Decision: ${body.decision.replace(/_/g, ' ')}. Reason: ${body.reason}`,
          related_entity_type: recovery ? 'recovery' : 'claim',
          related_entity_id: recovery ? recovery.id : claim.id
        });

        await repo.createAuditLog({
          actor_user_id: req.user.id,
          action: 'claim_reviewed',
          entity_type: 'claim',
          entity_id: claim.id,
          details: {
            decision: body.decision,
            next_claim_status: nextClaimStatus,
            reason: body.reason,
            recovery_id: recovery?.id ?? null
          },
          request_id: req.requestId
        });

        sendSuccess(req, res, { claim: updatedClaim, recovery });
      } catch (err) {
        next(err);
      }
    }
  );
}
