import 'dotenv/config';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  supabaseUrl: string | null;
  supabaseServiceRoleKey: string | null;
  geminiApiKey: string | null;
  geminiModel: string;
  frontendOrigins: string[];
  storageBucket: string;
  serveStaticFrontend: boolean;
  staticFrontendDir: string | null;
}

function parseOrigins(raw: string | undefined): string[] {
  if (!raw) {
    return ['http://localhost:5173', 'http://127.0.0.1:5173'];
  }
  return raw
    .split(',')
    .map((origin) =>
      origin
        .trim()
        .replace(/^["']|["']$/g, '')
        .replace(/\/+$/, '')
    )
    .filter((origin) => origin.length > 0 && origin !== '*');
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const portRaw = process.env.PORT ?? '8080';
  const port = Number.parseInt(portRaw, 10);

  return {
    port: Number.isFinite(port) && port > 0 ? port : 8080,
    nodeEnv: process.env.NODE_ENV ?? 'development',
    supabaseUrl: process.env.SUPABASE_URL?.trim() || null,
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null,
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || null,
    geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-flash-latest',
    frontendOrigins: parseOrigins(process.env.FRONTEND_ORIGIN ?? process.env.FRONTEND_ORIGINS),
    storageBucket: process.env.STORAGE_BUCKET?.trim() || 'item-photos',
    serveStaticFrontend: process.env.SERVE_STATIC_FRONTEND === 'true',
    staticFrontendDir: process.env.STATIC_FRONTEND_DIR?.trim() || null,
    ...overrides
  };
}
