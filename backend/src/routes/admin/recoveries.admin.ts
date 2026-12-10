import type { Router } from 'express';
import { z } from 'zod';
import { getParam, validateBody, validateUuidParam } from '../../middleware/validateRequest.js';
import type { RecoveryService } from '../../modules/recoveries/recoveryService.js';
import type { DataRepository } from '../../repositories/types.js';
import type { RecoveryStatus } from '../../types/domain.js';
import { Errors } from '../../utils/errors.js';
import { buildPaginationMeta, optionalQueryString, parsePagination } from '../../utils/pagination.js';
import { sendSuccess } from '../../utils/response.js';

const AdminRecoveryTransitionSchema = z.object({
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

/**
 * Registers administrator recovery coordination and handover state transition routes.
 */
export function registerAdminRecoveriesRoutes(
  router: Router,
  repo: DataRepository | null,
  recoveryService: RecoveryService | null
): void {
  router.get('/admin/recoveries', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const { page, limit } = parsePagination(req.query);
      const status = optionalQueryString(req.query.status) as RecoveryStatus | undefined;

      const { items, total } = await repo.listRecoveries({ status, page, limit });
      const enriched = await Promise.all(
        items.map(async (r) => {
          const claim = await repo.getClaimById(r.claim_id);
          const match = claim ? await repo.getMatchById(claim.match_id) : null;
          const [lost, found, claimantProfile] = await Promise.all([
            match ? repo.getLostReportById(match.lost_report_id) : Promise.resolve(null),
            match ? repo.getFoundReportById(match.found_report_id) : Promise.resolve(null),
            claim ? repo.getProfileById(claim.claimant_user_id) : Promise.resolve(null)
          ]);
          const finderProfile = found ? await repo.getProfileById(found.user_id) : null;
          const imageUrl = found
            ? await repo.createSignedReadUrl(found.image_path, 300)
            : lost
              ? await repo.createSignedReadUrl(lost.image_path, 300)
              : null;

          return {
            ...r,
            item_name: lost?.item_name ?? found?.item_name ?? 'Item',
            image_url: imageUrl,
            claimant_name: claimantProfile?.full_name ?? 'Claimant',
            finder_name: finderProfile?.full_name ?? 'Finder'
          };
        })
      );

      sendSuccess(req, res, enriched, 200, buildPaginationMeta(page, limit, total));
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/admin/recoveries/:id/transitions',
    validateUuidParam('id'),
    validateBody(AdminRecoveryTransitionSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !recoveryService) throw Errors.authRequired();
        const body = req.body as z.infer<typeof AdminRecoveryTransitionSchema>;
        const updated = await recoveryService.transitionRecovery({
          recoveryId: getParam(req, 'id'),
          actorUserId: req.user.id,
          actorIsAdmin: true,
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
}
