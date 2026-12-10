import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { logEvent } from './utils/logger.js';

const config = loadConfig();
const app = createApp(config);

if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
  logEvent('warn', 'Supabase server credentials are not configured; API routes will return 503 until configured.');
}
if (!config.geminiApiKey) {
  logEvent('warn', 'GEMINI_API_KEY is not configured; AI image analysis calls will report AI_PROVIDER_UNAVAILABLE.');
}

if (!process.env.VERCEL) {
  const server = app.listen(config.port, '0.0.0.0', () => {
    logEvent('info', 'TRACEBACK AI backend listening', {
      port: config.port,
      nodeEnv: config.nodeEnv,
      supabaseConfigured: Boolean(config.supabaseUrl && config.supabaseServiceRoleKey),
      geminiConfigured: Boolean(config.geminiApiKey)
    });
  });

  process.on('SIGTERM', () => {
    logEvent('info', 'SIGTERM received, shutting down gracefully');
    server.close(() => process.exit(0));
  });
}

export default app;
