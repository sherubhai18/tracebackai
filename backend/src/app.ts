import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import * as helmetModule from 'helmet';
import { createCorsOptions } from './config/cors.js';
import { loadConfig, type AppConfig } from './config/env.js';
import { GeminiAiService, type AiService } from './integrations/gemini/client.js';
import { SupabaseRepository } from './integrations/supabase/supabaseRepository.js';
import { createAuthenticateMiddleware } from './middleware/authenticate.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestContext } from './middleware/requestContext.js';
import { AnalysisService } from './modules/ai-analysis/analysisService.js';
import { MatchingService } from './modules/matching/matchingService.js';
import { RecoveryService } from './modules/recoveries/recoveryService.js';
import { VerificationService } from './modules/verification/verificationService.js';
import type { DataRepository } from './repositories/types.js';
import { createAdminRouter } from './routes/admin.routes.js';
import { createAssistantRouter } from './routes/assistant.routes.js';
import { createClaimsRouter } from './routes/claims.routes.js';
import { createUserDashboardRouter } from './routes/dashboard.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createMatchesRouter } from './routes/matches.routes.js';
import { createMeRouter } from './routes/me.routes.js';
import { createMediaRouter } from './routes/media.routes.js';
import { createNotificationsRouter } from './routes/notifications.routes.js';
import { createRecoveriesRouter } from './routes/recoveries.routes.js';
import { createReportsRouter } from './routes/reports.routes.js';
import { createVerificationRouter } from './routes/verification.routes.js';
import { sendError } from './utils/response.js';

export interface AppDependencies {
  repo?: DataRepository | null;
  aiService?: AiService | null;
}

export function createApp(config: AppConfig, deps: AppDependencies = {}): Express {
  const app = express();

  const repo: DataRepository | null =
    deps.repo !== undefined
      ? deps.repo
      : config.supabaseUrl && config.supabaseServiceRoleKey
        ? new SupabaseRepository(
            config.supabaseUrl,
            config.supabaseServiceRoleKey,
            config.storageBucket
          )
        : null;

  const aiService: AiService =
    deps.aiService !== undefined && deps.aiService !== null
      ? deps.aiService
      : new GeminiAiService({
          apiKey: config.geminiApiKey,
          model: config.geminiModel
        });

  const matchingService = repo ? new MatchingService(repo) : null;
  const analysisService = repo && matchingService ? new AnalysisService(repo, aiService, matchingService) : null;
  const verificationService = repo ? new VerificationService(repo, aiService) : null;
  const recoveryService = repo ? new RecoveryService(repo) : null;

  const helmetMiddleware =
    typeof (helmetModule as { default?: unknown }).default === 'function'
      ? (helmetModule as unknown as { default: typeof helmetModule.default }).default
      : (helmetModule as unknown as typeof helmetModule.default);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(requestContext);
  app.use(
    helmetMiddleware({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: config.serveStaticFrontend
        ? false
        : {
            directives: {
              defaultSrc: ["'none'"],
              frameAncestors: ["'none'"]
            }
          }
    })
  );
  app.use(cors(createCorsOptions(config.frontendOrigins, config.nodeEnv)));
  app.use(express.json({ limit: '1mb' }));

  // Public health check
  app.use(createHealthRouter(config));

  // Protected API v1 routes
  const api = express.Router();
  api.use(createAuthenticateMiddleware(repo));
  api.use(createMeRouter(repo));
  api.use(createUserDashboardRouter(repo));
  api.use(createMediaRouter(repo));
  api.use(createReportsRouter(repo, analysisService));
  api.use(createMatchesRouter(repo, matchingService));
  api.use(createClaimsRouter(repo));
  api.use(createVerificationRouter(repo, verificationService));
  api.use(createRecoveriesRouter(repo, recoveryService));
  api.use(createNotificationsRouter(repo));
  api.use(createAssistantRouter(repo, aiService));
  api.use(createAdminRouter(repo, recoveryService));

  app.use('/api/v1', api);

  // Optional static SPA hosting when deployed as a unified Cloud Run container
  if (config.serveStaticFrontend && config.staticFrontendDir) {
    const resolvedStaticDir = path.resolve(config.staticFrontendDir);
    if (fs.existsSync(resolvedStaticDir)) {
      app.use(
        express.static(resolvedStaticDir, {
          maxAge: '1y',
          immutable: true,
          setHeaders(res, filePath) {
            if (filePath.endsWith('.html') || filePath.endsWith('robots.txt')) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          }
        })
      );
      app.get(/^(?!\/api\/v1|\/health).*/, (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(resolvedStaticDir, 'index.html'));
      });
    }
  }

  app.use((req, res) => {
    sendError(req, res, 404, 'RESOURCE_NOT_FOUND', `Route ${req.method} ${req.path} not found.`);
  });

  app.use(errorHandler);

  return app;
}

const defaultApp: Express = createApp(loadConfig());
export default defaultApp;
