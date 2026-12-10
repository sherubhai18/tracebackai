import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { createRateLimitMiddleware } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validateRequest.js';
import type { DataRepository } from '../repositories/types.js';
import { Errors } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/pjpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/heic': 'heic',
  'image/heif': 'heif'
};

const UploadAuthSchema = z.object({
  report_type: z.enum(['lost', 'found']),
  mime_type: z.string().trim().toLowerCase(),
  file_size: z.number().int().positive(),
  file_name: z.string().trim().min(1).max(200).optional()
});

const ConfirmUploadSchema = z.object({
  object_path: z.string().trim().min(5).max(300)
});

export function createMediaRouter(repo: DataRepository | null): Router {
  const router = Router();

  router.post(
    '/media/upload-authorizations',
    createRateLimitMiddleware(repo, {
      operation: 'media_upload_auth',
      windowSeconds: 3600,
      maxRequests: 30
    }),
    validateBody(UploadAuthSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const body = req.body as z.infer<typeof UploadAuthSchema>;

        if (body.file_size > MAX_FILE_SIZE_BYTES) {
          throw Errors.fileTooLarge();
        }

        const ext = ALLOWED_MIME_TO_EXT[body.mime_type];
        if (!ext) {
          throw Errors.unsupportedFileType();
        }

        const reportDraftId = crypto.randomUUID();
        const objectId = crypto.randomUUID();
        const objectPath = `${req.user.id}/${body.report_type}/${reportDraftId}/${objectId}.${ext}`;

        const signed = await repo.createSignedUploadUrl(objectPath);

        sendSuccess(
          req,
          res,
          {
            object_path: signed.path,
            signed_url: signed.signedUrl,
            token: signed.token,
            bucket: 'item-photos',
            max_file_size: MAX_FILE_SIZE_BYTES,
            allowed_mime_types: Object.keys(ALLOWED_MIME_TO_EXT)
          },
          201
        );
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/media/confirm-upload',
    validateBody(ConfirmUploadSchema),
    async (req, res, next) => {
      try {
        if (!req.user || !repo) throw Errors.authRequired();
        const { object_path } = req.body as z.infer<typeof ConfirmUploadSchema>;

        if (!object_path.startsWith(`${req.user.id}/`)) {
          throw Errors.forbidden('You can only confirm uploads within your own storage prefix.');
        }

        const exists = await repo.objectExists(object_path);
        if (!exists) {
          throw Errors.validation('Uploaded file was not found in private storage.', [
            { field: 'object_path', issue: 'File must be uploaded before confirmation.' }
          ]);
        }

        const signedReadUrl = await repo.createSignedReadUrl(object_path, 300);

        sendSuccess(req, res, {
          confirmed: true,
          object_path,
          preview_url: signedReadUrl
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/media/:id/access', async (req, res, next) => {
    try {
      if (!req.user || !repo) throw Errors.authRequired();
      const reportId = req.params.id;
      if (!reportId || reportId.length < 10) {
        throw Errors.validation('Invalid report ID.');
      }

      const [lost, found] = await Promise.all([
        repo.getLostReportById(reportId),
        repo.getFoundReportById(reportId)
      ]);
      const report = lost ?? found;
      if (!report) throw Errors.notFound('Report image not found.');

      const isAdmin = req.user.role === 'ADMIN';
      const isOwner = report.user_id === req.user.id;
      let isMatchParticipant = false;

      if (!isAdmin && !isOwner) {
        const { items: matches } = await repo.listMatches({
          participantUserId: req.user.id,
          page: 1,
          limit: 100
        });
        isMatchParticipant = matches.some(
          (m) => m.lost_report_id === report.id || m.found_report_id === report.id
        );
      }

      if (!isAdmin && !isOwner && !isMatchParticipant) {
        throw Errors.notFound('Report image not found.');
      }

      const signedUrl = await repo.createSignedReadUrl(report.image_path, 300);
      if (!signedUrl) throw Errors.storageUnavailable('Could not issue signed media URL.');

      sendSuccess(req, res, {
        report_id: report.id,
        signed_url: signedUrl,
        expires_in_seconds: 300
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
