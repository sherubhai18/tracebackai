export const frontendEnv = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '',
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '',
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || ''
};

export function isSupabaseConfigured(): boolean {
  return Boolean(
    frontendEnv.supabaseUrl &&
      frontendEnv.supabaseAnonKey &&
      !frontendEnv.supabaseUrl.includes('your-project-ref') &&
      !frontendEnv.supabaseAnonKey.includes('your-supabase-anon')
  );
}
