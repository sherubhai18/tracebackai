export type LogLevel = 'info' | 'warn' | 'error';

const REDACT_KEYS = new Set([
  'authorization',
  'token',
  'access_token',
  'password',
  'gemini_api_key',
  'supabase_service_role_key',
  'private_clues',
  'clue_payload',
  'answers',
  'answer',
  'evaluation'
]);

function sanitizeMeta(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeMeta(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACT_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeMeta(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function logEvent(level: LogLevel, message: string, meta: Record<string, unknown> = {}): void {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(sanitizeMeta(meta) as Record<string, unknown>)
  };
  const line = JSON.stringify(payload);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}
