import { Router } from 'express';
import { getParam, validateUuidParam } from '../middleware/validateRequest.js';
import { MatchingService } from '../modules/matching/matchingService.js';
import type { DataRepository } from '../repositories/types.js';
import type { MatchRecord, MatchStatus } from '../types/domain.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export async function enrichMatchForParticipant(
  repo: DataRepository,
  match: MatchRecord,
  viewerUserId: string,
  viewerIsAdmin: boolean
) {
  const [lostReport, foundReport, existingClaims] = await Promise.all([
    repo.getLostReportById(match.lost_report_id),
    repo.getFoundReportById(match.found_report_id),
    repo.listClaims({ matchId: match.id, page: 1, limit: 10 })
  ]);

  if (!lostReport || !foundReport) {
    return null;
  }

  const [lostImgUrl, foundImgUrl] = await Promise.all([
    repo.createSignedReadUrl(lostReport.image_path, 300),
    repo.createSignedReadUrl(foundReport.image_path, 300)
  ]);

  const isLostOwner = lostReport.user_id === viewerUserId;
  const isFoundOwner = foundReport.user_id === viewerUserId;
  const callerClaim = existingClaims.items.find((c) => c.claimant_user_id === viewerUserId) ?? null;

  return {
    id: match.id,
    score: Number(match.score),
    score_breakdown: match.score_breakdown,
    matching_attributes: match.matching_attributes,
    conflicting_attributes: match.conflicting_attributes,
    explanation: match.explanation,
    algorithm_version: match.algorithm_version,
    status: match.status,
    caller_role_in_match: isLostOwner ? 'lost_owner' : isFoundOwner ? 'finder' : 'admin',
    can_claim:
      isLostOwner &&
      !callerClaim &&
      ['detected', 'reviewing', 'accepted'].includes(match.status),
    existing_claim_id: callerClaim?.id ?? null,
    existing_claim_status: callerClaim?.status ?? null,
    lost_report_summary: {
      id: lostReport.id,
      item_name: lostReport.item_name,
      category: lostReport.category,
      brand: lostReport.brand,
      colour: lostReport.colour,
      description: isLostOwner || viewerIsAdmin ? lostReport.description : `${lostReport.item_name} (${lostReport.colour ?? 'unspecified colour'})`,
      last_seen_location: lostReport.last_seen_location,
      last_seen_at: lostReport.last_seen_at,
      image_url: lostImgUrl,
      status: lostReport.status
    },
    found_report_summary: {
      id: foundReport.id,
      item_name: foundReport.item_name ?? foundReport.category,
      category: foundReport.category,
      brand: foundReport.brand,
      colour: foundReport.colour,
      description: foundReport.description,
      found_location: foundReport.found_location,
      found_at: foundReport.found_at,
      image_url: foundImgUrl,
      status: foundReport.status,
      // Only expose custody notes to finder or admin
      ...(isFoundOwner || viewerIsAdmin ? { custody_notes: foundReport.custody_notes } : {})
    },
    created_at: match.created_at,
    updated_at: match.updated_at
  };
}

export function createMatchesRouter(
  repo: DataRepository | null,
  matchingService: MatchingService | null
): Router {
  const router = Router();

  router.get('/matches', async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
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

      const { items, total } = await repo.listMatches({
        participantUserId: req.user.id,
        status,
        minScore: Number.isFinite(minScore) ? minScore : undefined,
        page,
        limit,
        sortBy: typeof req.query.sort_by === 'string' ? req.query.sort_by : 'score',
        sortOrder: req.query.sort_order === 'asc' ? 'asc' : 'desc'
      });

      const enriched = (
        await Promise.all(
          items.map((m) =>
            enrichMatchForParticipant(repo, m, req.user!.id, req.user!.role === 'ADMIN')
          )
        )
      ).filter(Boolean);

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

  router.get('/matches/:id', validateUuidParam('id'), async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const match = await repo.getMatchById(getParam(req, 'id'));
      if (!match) throw Errors.notFound('Match not found.');

      const [lostReport, foundReport] = await Promise.all([
        repo.getLostReportById(match.lost_report_id),
        repo.getFoundReportById(match.found_report_id)
      ]);
      if (!lostReport || !foundReport) throw Errors.notFound('Match not found.');

      const isAdmin = req.user.role === 'ADMIN';
      const isParticipant =
        lostReport.user_id === req.user.id || foundReport.user_id === req.user.id;
      if (!isAdmin && !isParticipant) {
        throw Errors.notFound('Match not found.');
      }

      const enriched = await enrichMatchForParticipant(repo, match, req.user.id, isAdmin);
      sendSuccess(req, res, enriched);
    } catch (err) {
      next(err);
    }
  });

  router.post('/matches/:id/recheck', validateUuidParam('id'), async (req, res, next) => {
    try {
      if (!req.user || !repo || !matchingService) throw Errors.authRequired();
      const match = await repo.getMatchById(getParam(req, 'id'));
      if (!match) throw Errors.notFound('Match not found.');

      const lostReport = await repo.getLostReportById(match.lost_report_id);
      const foundReport = await repo.getFoundReportById(match.found_report_id);
      if (!lostReport || !foundReport) throw Errors.notFound('Match not found.');

      const isAdmin = req.user.role === 'ADMIN';
      const isParticipant =
        lostReport.user_id === req.user.id || foundReport.user_id === req.user.id;
      if (!isAdmin && !isParticipant) {
        throw Errors.notFound('Match not found.');
      }

      await matchingService.findCandidateMatches('lost', lostReport.id);
      const updated = await repo.getMatchById(match.id);
      const enriched = updated
        ? await enrichMatchForParticipant(repo, updated, req.user.id, isAdmin)
        : null;
      sendSuccess(req, res, enriched);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
