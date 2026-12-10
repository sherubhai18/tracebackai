import { Router } from 'express';
import { z } from 'zod';
import { authorizeRole } from '../middleware/authorizeRole.js';
import { getParam, validateBody, validateUuidParam } from '../middleware/validateRequest.js';
import { RecoveryService } from '../modules/recoveries/recoveryService.js';
import type { DataRepository } from '../repositories/types.js';
import type {
  ClaimStatus,
  MatchStatus,
  RecoveryStatus,
  ReportStatus,
  VerificationEvaluation,
  VerificationStatus
} from '../types/domain.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';
import {
  assertClaimTransition,
  assertMatchTransition,
  assertReportTransition
} from '../utils/stateMachine.js';

const MatchDecisionSchema = z.object({
  decision: z.enum(['accept_for_claim', 'reject_candidate', 'flag_for_review']),
  reason: z.string().trim().min(3).max(500)
});

const ClaimDecisionSchema = z.object({
  decision: z.enum(['approve_for_recovery', 'request_more_information', 'reject_claim']),
  reason: z.string().trim().min(3).max(500),
  handover_location: z.string().trim().min(2).max(240).optional(),
  handover_scheduled_at: z.string().datetime({ offset: true }).optional(),
  handover_notes: z.string().trim().max(500).optional()
});

const AdminReportStatusSchema = z.object({
  status: z.enum(['active', 'match_found', 'claim_pending', 'recovered', 'closed', 'suspended']),
  reason: z.string().trim().min(3).max(500)
});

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

export function createAdminRouter(
  repo: DataRepository | null,
  recoveryService: RecoveryService | null
): Router {
  const router = Router();
  router.use(authorizeRole('ADMIN'));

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

  router.get('/admin/reports/lost', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? (req.query.status as ReportStatus)
          : undefined;
      const category =
        typeof req.query.category === 'string' && req.query.category
          ? req.query.category
          : undefined;
      const search = typeof req.query.q === 'string' && req.query.q ? req.query.q : undefined;

      const { items, total } = await repo.listLostReports({
        page,
        limit,
        status,
        category,
        search
      });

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
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? (req.query.status as ReportStatus)
          : undefined;
      const category =
        typeof req.query.category === 'string' && req.query.category
          ? req.query.category
          : undefined;
      const search = typeof req.query.q === 'string' && req.query.q ? req.query.q : undefined;

      const { items, total } = await repo.listFoundReports({
        page,
        limit,
        status,
        category,
        search
      });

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

  router.get('/admin/matches', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? (req.query.status as MatchStatus)
          : undefined;
      const minScore =
        typeof req.query.min_score === 'string' && req.query.min_score
          ? Number.parseFloat(req.query.min_score)
          : undefined;
      const maxScore =
        typeof req.query.max_score === 'string' && req.query.max_score
          ? Number.parseFloat(req.query.max_score)
          : undefined;

      const { items, total } = await repo.listMatches({
        status,
        minScore: Number.isFinite(minScore) ? minScore : undefined,
        maxScore: Number.isFinite(maxScore) ? maxScore : undefined,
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

        sendSuccess(req, res, {
          match_id: updated.id,
          status: updated.status
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/admin/verifications', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? (req.query.status as VerificationStatus)
          : undefined;

      const { items, total } = await repo.listVerificationSessions({
        status,
        page,
        limit
      });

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
          // Do NOT expose raw private clues in list endpoint!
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
        // Protected review-only evidence provided explicitly for an authorized admin verification decision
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

          const sessions = await repo.getVerificationSessionsByClaimId(claim.id);
          const latest = sessions[0];
          if (latest && latest.status !== 'supported') {
            await repo.updateVerificationSession(latest.id, { status: 'supported' });
          }
        } else if (body.decision === 'request_more_information') {
          nextClaimStatus = 'verification_pending';
          assertClaimTransition(claim.status, nextClaimStatus);

          const sessions = await repo.getVerificationSessionsByClaimId(claim.id);
          const latest = sessions[0];
          if (latest) {
            await repo.updateVerificationSession(latest.id, {
              status: 'more_information_required'
            });
          }
        } else {
          nextClaimStatus = 'rejected';
          assertClaimTransition(claim.status, nextClaimStatus);

          const sessions = await repo.getVerificationSessionsByClaimId(claim.id);
          const latest = sessions[0];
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

        sendSuccess(req, res, {
          claim: updatedClaim,
          recovery
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/admin/recoveries', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? (req.query.status as RecoveryStatus)
          : undefined;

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

  router.get('/admin/users', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));
      const search = typeof req.query.q === 'string' && req.query.q ? req.query.q : undefined;
      const roleRaw = typeof req.query.role === 'string' ? req.query.role.toLowerCase() : undefined;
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

        await repo.ensureProfile(targetAuthUser.id, targetAuthUser.email, targetAuthUser.email.split('@')[0] || 'Admin');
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
      const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined;
      const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined;
      const summary = await repo.getPlatformAnalytics(from, to);
      sendSuccess(req, res, summary);
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/audit-logs', async (req, res, next) => {
    try {
      if (!repo) throw Errors.notConfigured();
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '50'), 10) || 50));
      const action = typeof req.query.action === 'string' && req.query.action ? req.query.action : undefined;
      const entityType =
        typeof req.query.entity_type === 'string' && req.query.entity_type
          ? req.query.entity_type
          : undefined;
      const search = typeof req.query.q === 'string' && req.query.q ? req.query.q : undefined;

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
          return {
            ...log,
            actor_name: actor?.full_name ?? 'System'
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

  return router;
}
