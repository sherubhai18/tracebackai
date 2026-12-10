import { createPublicKey, verify as cryptoVerify, type JsonWebKey, type KeyObject } from 'node:crypto';

export type VerifiedAuthMethod = 'password' | 'google' | 'other';

export interface VerifiedJwtClaims {
  userId: string;
  email: string;
  authMethod: VerifiedAuthMethod;
}

interface JwtPayload {
  sub?: string;
  email?: string;
  exp?: number;
  nbf?: number;
  iss?: string;
  amr?: Array<{ method?: string; provider?: string }>;
  app_metadata?: { provider?: string };
}

/**
 * Resolves the authentication provider/method from decoded Supabase JWT claims.
 */
export function resolveAuthMethodFromClaims(payload: {
  amr?: Array<{ method?: string; provider?: string }>;
  app_metadata?: { provider?: string };
}): VerifiedAuthMethod {
  const amr = payload.amr ?? [];
  const hasGoogleAmr = amr.some(
    (entry) =>
      entry.provider === 'google' ||
      (entry.method === 'oauth' && payload.app_metadata?.provider === 'google')
  );
  const hasPasswordAmr = amr.some((entry) => entry.method === 'password');

  if (hasGoogleAmr && !hasPasswordAmr) {
    return 'google';
  }
  if (!hasPasswordAmr && payload.app_metadata?.provider === 'google') {
    return 'google';
  }
  return 'password';
}

/**
 * Verifies Supabase asymmetric JWTs (ES256/RS256) locally using cached JWKS public keys
 * to eliminate unnecessary remote auth round-trips on hot paths.
 */
export class JwksVerifier {
  private readonly supabaseUrl: string;
  private jwksCache: { keys: Map<string, { alg: string; key: KeyObject }>; expiresAt: number } | null = null;
  private jwksFetchPromise: Promise<Map<string, { alg: string; key: KeyObject }>> | null = null;

  constructor(supabaseUrl: string) {
    this.supabaseUrl = supabaseUrl.replace(/\/+$/, '');
  }

  private async getJwksKeys(
    forceRefresh = false
  ): Promise<Map<string, { alg: string; key: KeyObject }>> {
    const now = Date.now();
    if (!forceRefresh && this.jwksCache && this.jwksCache.expiresAt > now) {
      return this.jwksCache.keys;
    }
    if (!forceRefresh && this.jwksFetchPromise) {
      return this.jwksFetchPromise;
    }

    this.jwksFetchPromise = (async () => {
      try {
        const res = await fetch(`${this.supabaseUrl}/auth/v1/.well-known/jwks.json`, {
          headers: { Accept: 'application/json' }
        });
        if (!res.ok) {
          return this.jwksCache?.keys ?? new Map();
        }
        const body = (await res.json()) as {
          keys?: Array<JsonWebKey & { kid?: string; alg?: string }>;
        };
        const map = new Map<string, { alg: string; key: KeyObject }>();
        for (const jwk of body.keys ?? []) {
          if (!jwk.kid) continue;
          try {
            const key = createPublicKey({ key: jwk, format: 'jwk' });
            map.set(jwk.kid, { alg: jwk.alg ?? 'ES256', key });
          } catch {
            // Skip malformed JWK entry
          }
        }
        this.jwksCache = { keys: map, expiresAt: Date.now() + 10 * 60 * 1000 };
        return map;
      } catch {
        return this.jwksCache?.keys ?? new Map();
      } finally {
        this.jwksFetchPromise = null;
      }
    })();

    return this.jwksFetchPromise;
  }

  /**
   * Verifies a bearer JWT locally when an ES256/RS256 kid matches cached/fetched JWKS.
   * Returns `'unhandled'` when the token requires remote Supabase `auth.getUser` fallback,
   * `'invalid'` when the signature/claims fail verification, or verified claims on success.
   */
  async verifyToken(
    token: string
  ): Promise<{ status: 'verified'; claims: VerifiedJwtClaims } | { status: 'invalid' | 'unhandled' }> {
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
      return { status: 'unhandled' };
    }

    try {
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
        alg?: string;
        kid?: string;
      };
      if (!header.kid || (header.alg !== 'ES256' && header.alg !== 'RS256')) {
        return { status: 'unhandled' };
      }

      let keys = await this.getJwksKeys(false);
      let entry = keys.get(header.kid);
      if (!entry) {
        keys = await this.getJwksKeys(true);
        entry = keys.get(header.kid);
      }
      if (!entry) {
        return { status: 'unhandled' };
      }

      const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
      const signature = Buffer.from(parts[2], 'base64url');
      const validSig =
        header.alg === 'ES256'
          ? cryptoVerify(
              'sha256',
              signingInput,
              { key: entry.key, dsaEncoding: 'ieee-p1363' },
              signature
            )
          : cryptoVerify('sha256', signingInput, entry.key, signature);

      if (!validSig) {
        return { status: 'invalid' };
      }

      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as JwtPayload;
      const nowSec = Math.floor(Date.now() / 1000);
      if (!payload.sub || typeof payload.exp !== 'number' || payload.exp <= nowSec) {
        return { status: 'invalid' };
      }
      if (typeof payload.nbf === 'number' && payload.nbf > nowSec) {
        return { status: 'invalid' };
      }
      if (payload.iss && payload.iss !== `${this.supabaseUrl}/auth/v1`) {
        return { status: 'invalid' };
      }

      return {
        status: 'verified',
        claims: {
          userId: payload.sub,
          email: payload.email ?? '',
          authMethod: resolveAuthMethodFromClaims(payload)
        }
      };
    } catch {
      return { status: 'unhandled' };
    }
  }
}
