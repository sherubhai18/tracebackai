import type { CorsOptions } from 'cors';

export function createCorsOptions(allowedOrigins: string[], nodeEnv: string): CorsOptions {
  return {
    origin(origin, callback) {
      // Allow non-browser / same-origin / health check calls that have no Origin header
      if (!origin) {
        callback(null, true);
        return;
      }

      if (allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      // In local development, also allow Vite localhost variants
      if (
        nodeEnv !== 'production' &&
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ) {
        callback(null, true);
        return;
      }

      callback(new Error(`Origin ${origin} is not permitted by CORS policy`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id'],
    maxAge: 600
  };
}
