import { Router } from 'express';
import { z } from 'zod';
import { createIdempotencyMiddleware } from '../middleware/idempotency.js';
import { getParam, validateBody, validateUuidParam } from '../middleware/validateRequest.js';
import { RecoveryService } from '../modules/recoveries/recoveryService.js';
import type { DataRepository } from '../repositories/types.js';
import type { RecoveryStatus } from '../types/domain.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

const TransitionRecoverySchema = z.object({
  next_status: z.enum([
    'pending',
    'arranged',
    'handed_over',
    'recovered',
    'disputed',
    'closed',
    'cancelled'
  ]),
  reason: z.string().trim().min(3).max(500),
  handover_location: z.string().trim().min(2).max(240).optional(),
  handover_scheduled_at: z.string().datetime({ offset: true }).optional(),
  handover_notes: z.string().trim().max(500).optional()
});

const ConfirmHandoverSchema = z.object({
  action: z.enum(['mark_handed_over', 'confirm_received']),
  reason: z.string().trim().min(3).max(500).default('Handover confirmed by participant.')
});

export function createRecoveriesRouter(
  repo: DataRepository | null,
  recoveryService: RecoveryService | null
): Router {
  const router = Router();

  async function enrichRecovery(
    r: Awaited<ReturnType<DataRepository['listRecoveries']>>['items'][number],
    viewerUserId: string
  ) {
    if (!repo) return r;
    const claim = await repo.getClaimById(r.claim_id);
    const match = claim ? await repo.getMatchById(claim.match_id) : null;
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

    const isClaimant = claim?.claimant_user_id === viewerUserId;
    const isFinder = foundReport?.user_id === viewerUserId;

    return {
      ...r,
      participant_role: isClaimant ? 'claimant' : isFinder ? 'finder' : 'admin',
      item_summary: lostReport
        ? {
            item_name: lostReport.item_name,
            category: lostReport.category,
            brand: lostReport.brand,
            colour: lostReport.colour,
            image_url: imageUrl,
            found_location: foundReport?.found_location ?? null
          }
        : null,
      match_score: match ? Number(match.score) : null
    };
  }

  router.get('/recoveries', async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? (req.query.status as RecoveryStatus)
          : undefined;

      const isAdmin = req.user.role === 'ADMIN';
      const { items, total } = await repo.listRecoveries({
        participantUserId: isAdmin ? undefined : req.user.id,
        status,
        page,
        limit
      });

      const enriched = await Promise.all(items.map((r) => enrichRecovery(r, req.user!.id)));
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

  router.get('/recoveries/:id', validateUuidParam('id'), async (req, res, next) => {
    try {
      if (!req.user || !repo || !recoveryService) throw Errors.authRequired();
      const recovery = await repo.getRecoveryById(getParam(req, 'id'));
      if (!recovery) throw Errors.notFound('Recovery case not found.');

      const participants = await recoveryService.getParticipants(recovery);
      const isAdmin = req.user.role === 'ADMIN';
      const isParticipant =
        participants.claimantUserId === req.user.id || participants.finderUserId === req.user.id;

      if (!isAdmin && !isParticipant) {
        throw Errors.notFound('Recovery case not found.');
      }

      const enriched = await enrichRecovery(recovery, req.user.id);
      sendSuccess(req, res, enriched);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/recoveries/:id/transitions',
    validateUuidParam('id'),
    validateBody(TransitionRecoverySchema),
    createIdempotencyMiddleware(repo, 'recovery_transition'),
    async (req, res, next) => {
      try {
        if (!req.user || !recoveryService) throw Errors.authRequired();
        const body = req.body as z.infer<typeof TransitionRecoverySchema>;
        const updated = await recoveryService.transitionRecovery({
          recoveryId: getParam(req, 'id'),
          actorUserId: req.user.id,
          actorIsAdmin: req.user.role === 'ADMIN',
          nextStatus: body.next_status,
          reason: body.reason,
          handoverLocation: body.handover_location,
          handoverScheduledAt: body.handover_scheduled_at,
          handoverNotes: body.handover_notes,
          requestId: req.requestId
        });

        sendSuccess(req, res, {
          recovery_id: updated.id,
          status: updated.status,
          recovery: updated
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/recoveries/:id/confirm-handover',
    validateUuidParam('id'),
    validateBody(ConfirmHandoverSchema),
    createIdempotencyMiddleware(repo, 'recovery_confirm_handover'),
    async (req, res, next) => {
      try {
        if (!req.user || !recoveryService) throw Errors.authRequired();
        const body = req.body as z.infer<typeof ConfirmHandoverSchema>;
        const nextStatus: RecoveryStatus =
          body.action === 'mark_handed_over' ? 'handed_over' : 'recovered';

        const updated = await recoveryService.transitionRecovery({
          recoveryId: getParam(req, 'id'),
          actorUserId: req.user.id,
          actorIsAdmin: req.user.role === 'ADMIN',
          nextStatus,
          reason: body.reason,
          requestId: req.requestId
        });

        sendSuccess(req, res, {
          recovery_id: updated.id,
          status: updated.status,
          recovery: updated
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
