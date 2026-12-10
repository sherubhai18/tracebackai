import { Router } from 'express';
import { z } from 'zod';
import { createRateLimitMiddleware } from '../middleware/rateLimit.js';
import { getParam, validateBody, validateUuidParam } from '../middleware/validateRequest.js';
import {
  VerificationService,
  sanitizeVerificationSessionForClaimant
} from '../modules/verification/verificationService.js';
import type { DataRepository } from '../repositories/types.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

const SubmitAnswerSchema = z.object({
  question_id: z.string().trim().min(1).max(40),
  answer: z.string().trim().min(2).max(1000)
});

export function createVerificationRouter(
  repo: DataRepository | null,
  verificationService: VerificationService | null
): Router {
  const router = Router();

  router.post(
    '/claims/:id/verification-sessions',
    validateUuidParam('id'),
    createRateLimitMiddleware(repo, {
      operation: 'start_verification',
      windowSeconds: 3600,
      maxRequests: 10
    }),
    async (req, res, next) => {
      try {
        if (!req.user || !repo || !verificationService) throw Errors.authRequired();
        const session = await verificationService.startSession(
          getParam(req, 'id'),
          req.user.id,
          req.requestId
        );

        const sanitized = sanitizeVerificationSessionForClaimant(session);
        const firstQuestion = sanitized.questions[0] ?? null;

        sendSuccess(
          req,
          res,
          {
            session_id: session.id,
            status: session.status,
            question: firstQuestion,
            current_question: 1,
            total_questions: sanitized.total_questions,
            session: sanitized
          },
          201
        );
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/verification/:sessionId', validateUuidParam('sessionId'), async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const session = await repo.getVerificationSessionById(getParam(req, 'sessionId'));
      if (!session) throw Errors.notFound('Verification session not found.');

      const claim = await repo.getClaimById(session.claim_id);
      if (!claim) throw Errors.notFound('Verification session not found.');

      const isAdmin = req.user.role === 'ADMIN';
      if (!isAdmin && claim.claimant_user_id !== req.user.id) {
        throw Errors.notFound('Verification session not found.');
      }

      const match = await repo.getMatchById(claim.match_id);
      const [lostReport, foundReport] = match
        ? await Promise.all([
            repo.getLostReportById(match.lost_report_id),
            repo.getFoundReportById(match.found_report_id)
          ])
        : [null, null];

      const imageUrl = foundReport
        ? await repo.createSignedReadUrl(foundReport.image_path, 300)
        : lostReport
          ? await repo.createSignedReadUrl(lostReport.image_path, 300)
          : null;

      sendSuccess(req, res, {
        ...sanitizeVerificationSessionForClaimant(session),
        claim_status: claim.status,
        review_reason: claim.review_reason,
        item_context: lostReport
          ? {
              item_name: lostReport.item_name,
              category: lostReport.category,
              match_score: match ? Number(match.score) : null,
              found_location: foundReport?.found_location ?? null,
              found_at: foundReport?.found_at ?? null,
              image_url: imageUrl
            }
          : null
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/verification/:sessionId/answers',
    validateUuidParam('sessionId'),
    createRateLimitMiddleware(repo, {
      operation: 'verification_answer',
      windowSeconds: 3600,
      maxRequests: 10,
      keyByParam: 'sessionId'
    }),
    validateBody(SubmitAnswerSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !verificationService) throw Errors.authRequired();
        const { question_id, answer } = req.body as z.infer<typeof SubmitAnswerSchema>;
        const updated = await verificationService.submitAnswer(
          getParam(req, 'sessionId'),
          req.user.id,
          question_id,
          answer
        );

        const nextQuestionAvailable = updated.answers.length < updated.questions.length;
        const nextUnanswered =
          updated.questions.find(
            (q) => !updated.answers.some((a) => a.question_id === q.question_id)
          ) ?? null;

        sendSuccess(req, res, {
          session_id: updated.id,
          answer_received: true,
          next_question_available: nextQuestionAvailable,
          next_question: nextUnanswered
            ? { question_id: nextUnanswered.question_id, text: nextUnanswered.text }
            : null,
          status: updated.status,
          session: sanitizeVerificationSessionForClaimant(updated)
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/verification/:sessionId/complete',
    validateUuidParam('sessionId'),
    async (req, res, next) => {
      try {
        if (!req.user || !verificationService) throw Errors.authRequired();
        const result = await verificationService.completeSession(
          getParam(req, 'sessionId'),
          req.user.id,
          req.requestId
        );

        const sanitized = sanitizeVerificationSessionForClaimant(result.session);
        sendSuccess(req, res, {
          session_id: result.session.id,
          status: result.session.status,
          claim_status: result.claimStatus,
          message: sanitized.user_summary,
          session: sanitized
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
