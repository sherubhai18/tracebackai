import { Router } from 'express';
import type { DataRepository } from '../repositories/types.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';
import { enrichMatchForParticipant } from './matches.routes.js';

export function createUserDashboardRouter(repo: DataRepository | null): Router {
  const router = Router();

  router.get('/dashboard', async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const userId = req.user.id;

      const [lostRes, foundRes, matchesRes, claimsRes, recoveriesRes, notificationsRes] =
        await Promise.all([
          repo.listLostReports({ userId, page: 1, limit: 100 }),
          repo.listFoundReports({ userId, page: 1, limit: 100 }),
          repo.listMatches({ participantUserId: userId, page: 1, limit: 20, sortBy: 'score', sortOrder: 'desc' }),
          repo.listClaims({ claimantUserId: userId, page: 1, limit: 100 }),
          repo.listRecoveries({ participantUserId: userId, page: 1, limit: 100 }),
          repo.listNotifications(userId, 1, 8)
        ]);

      const activeLostCount = lostRes.items.filter((r) =>
        ['active', 'match_found', 'claim_pending'].includes(r.status)
      ).length;
      const activeFoundCount = foundRes.items.filter((r) =>
        ['active', 'match_found', 'claim_pending'].includes(r.status)
      ).length;
      const potentialMatchesCount = matchesRes.items.filter((m) =>
        ['detected', 'reviewing', 'accepted', 'claim_in_progress'].includes(m.status)
      ).length;
      const inVerificationCount = claimsRes.items.filter((c) =>
        ['submitted', 'verification_pending', 'review_required', 'verification_supported'].includes(
          c.status
        )
      ).length;
      const recoveredCount = recoveriesRes.items.filter((r) =>
        ['recovered', 'closed'].includes(r.status)
      ).length;

      const recentMatches = (
        await Promise.all(
          matchesRes.items
            .slice(0, 4)
            .map((m) => enrichMatchForParticipant(repo, m, userId, req.user!.role === 'ADMIN'))
        )
      ).filter(Boolean);

      sendSuccess(req, res, {
        stats: {
          my_reports: lostRes.total + foundRes.total,
          lost_reports: lostRes.total,
          found_reports: foundRes.total,
          active_lost_reports: activeLostCount,
          active_found_reports: activeFoundCount,
          potential_matches: potentialMatchesCount,
          in_verification: inVerificationCount,
          recovered_items: recoveredCount
        },
        recent_matches: recentMatches,
        recent_notifications: notificationsRes.items,
        unread_notifications_count: notificationsRes.unreadCount
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
