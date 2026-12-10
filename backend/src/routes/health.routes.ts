import { Router } from 'express';
import type { AppConfig } from '../config/env.js';

export function createHealthRouter(config: AppConfig): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        status: 'ok',
        service: 'traceback-ai-api',
        environment: config.nodeEnv,
        integrations: {
          supabase_configured: Boolean(config.supabaseUrl && config.supabaseServiceRoleKey),
          gemini_configured: Boolean(config.geminiApiKey)
        },
        timestamp: new Date().toISOString()
      }
    });
  });

  return router;
}
