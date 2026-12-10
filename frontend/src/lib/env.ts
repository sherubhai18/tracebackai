const env = import.meta.env as Record<string, string | undefined>;

function firstDefined(...keys: string[]): string {
  for (const key of keys) {
    const val = env[key]?.trim();
    if (val) return val;
  }
  return '';
}

export const frontendEnv = {
  supabaseUrl: firstDefined('VITE_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL'),
  supabaseAnonKey: firstDefined(
    'VITE_SUPABASE_ANON_KEY',
    'VITE_SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY'
  ),
  apiBaseUrl: firstDefined('VITE_API_BASE_URL', 'NEXT_PUBLIC_API_BASE_URL')
};

export function isSupabaseConfigured(): boolean {
  return Boolean(
    frontendEnv.supabaseUrl &&
      frontendEnv.supabaseAnonKey &&
      !frontendEnv.supabaseUrl.includes('your-project-ref') &&
      !frontendEnv.supabaseAnonKey.includes('your-supabase-anon')
  );
}

export function isBackendConfigured(hostname?: string): boolean {
  if (frontendEnv.apiBaseUrl) {
    return true;
  }
  const host = hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
  if (host.endsWith('.vercel.app')) {
    return false;
  }
  return true;
}
