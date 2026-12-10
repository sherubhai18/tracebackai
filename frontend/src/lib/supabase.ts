import type { SupabaseClient } from '@supabase/supabase-js';
import { frontendEnv, isSupabaseConfigured } from './env';

let cachedClient: SupabaseClient | null = null;
let clientPromise: Promise<SupabaseClient | null> | null = null;

function findAuthTokenRaw(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
        const val = window.localStorage.getItem(key);
        if (val && val !== 'null' && val !== '{}') {
          return val;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function hasLikelySupabaseSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const search = window.location.search;
    const hash = window.location.hash;
    if (
      search.includes('code=') ||
      hash.includes('access_token=') ||
      hash.includes('refresh_token=')
    ) {
      return true;
    }
    return findAuthTokenRaw() !== null;
  } catch {
    return true;
  }
}

export function readStoredAccessToken(): string | null {
  const raw = findAuthTokenRaw();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as {
      access_token?: string;
      expires_at?: number;
      currentSession?: { access_token?: string; expires_at?: number };
    };
    const token = parsed.access_token ?? parsed.currentSession?.access_token;
    const expiresAt = parsed.expires_at ?? parsed.currentSession?.expires_at;
    if (typeof token === 'string' && token.length > 20) {
      if (typeof expiresAt === 'number' && expiresAt <= Math.floor(Date.now() / 1000) + 15) {
        return null;
      }
      return token;
    }
  } catch {
    return null;
  }
  return null;
}

export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (cachedClient) {
    return cachedClient;
  }
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) => {
      if (!cachedClient) {
        cachedClient = createClient(frontendEnv.supabaseUrl, frontendEnv.supabaseAnonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        });
      }
      return cachedClient;
    });
  }
  return clientPromise;
}
