import { Router } from 'express';
import { z } from 'zod';
import type { AiService } from '../integrations/gemini/client.js';
import { createRateLimitMiddleware } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validateRequest.js';
import type { DataRepository } from '../repositories/types.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

const ChatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().trim().min(1).max(1500)
      })
    )
    .min(1)
    .max(20)
});

export function createAssistantRouter(
  repo: DataRepository | null,
  aiService: AiService
): Router {
  const router = Router();

  router.post(
    '/assistant/chat',
    createRateLimitMiddleware(repo, {
      operation: 'assistant_chat',
      windowSeconds: 3600,
      maxRequests: 30
    }),
    validateBody(ChatRequestSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const body = req.body as z.infer<typeof ChatRequestSchema>;

        const [lostRes, foundRes, matchesRes, claimsRes, recoveriesRes] = await Promise.all([
          repo.listLostReports({ userId: req.user.id, page: 1, limit: 1 }),
          repo.listFoundReports({ userId: req.user.id, page: 1, limit: 1 }),
          repo.listMatches({ participantUserId: req.user.id, page: 1, limit: 1 }),
          repo.listClaims({ claimantUserId: req.user.id, page: 1, limit: 1 }),
          repo.listRecoveries({ participantUserId: req.user.id, page: 1, limit: 1 })
        ]);

        const result = await aiService.chatAssistant({
          userRole: req.user.role,
          userName: req.user.profile.full_name,
          contextSummary: {
            my_lost_reports: lostRes.total,
            my_found_reports: foundRes.total,
            potential_matches: matchesRes.total,
            active_claims: claimsRes.total,
            recoveries: recoveriesRes.total
          },
          messages: body.messages
        });

        sendSuccess(req, res, {
          reply: result.reply,
          model: result.modelName
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
