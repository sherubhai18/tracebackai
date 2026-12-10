import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getSupabaseClient } from '../../lib/supabase';
import { BrandLogo, Button } from '../../components/ui/Primitives';
import { ErrorBanner } from '../../components/ui/Feedback';

type AuthMode = 'login' | 'register' | 'forgot';

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function AuthPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const modeParam = searchParams.get('mode');
  const [mode, setMode] = useState<AuthMode>(modeParam === 'register' ? 'register' : 'login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const { user, configured, backendConfigured, error: authError, clearError, refreshUser } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (modeParam === 'register' && mode !== 'register') {
      setMode('register');
    } else if (modeParam !== 'register' && mode === 'register') {
      setMode('login');
    }
  }, [modeParam]);

  useEffect(() => {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const oauthError =
      searchParams.get('error_description') ||
      hashParams.get('error_description') ||
      searchParams.get('error') ||
      hashParams.get('error');

    if (oauthError) {
      setErrorMsg(oauthError.replace(/\+/g, ' '));
      window.history.replaceState(null, '', window.location.pathname + (modeParam === 'register' ? '?mode=register' : ''));
    }
  }, [searchParams, modeParam]);

  useEffect(() => {
    if (user) {
      navigate(user.role === 'ADMIN' ? '/admin' : '/app', { replace: true });
    }
  }, [user, navigate]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
    clearError();
    if (next === 'register') {
      setSearchParams({ mode: 'register' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  async function handleGoogleAuth() {
    setErrorMsg(null);
    setInfoMsg(null);
    clearError();

    const supabase = await getSupabaseClient();
    if (!supabase) {
      setErrorMsg(
        'Supabase environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) are not configured yet.'
      );
      return;
    }

    setGoogleSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth`,
          queryParams: {
            prompt: 'select_account'
          }
        }
      });
      if (error) throw error;
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (rawMsg.toLowerCase().includes('provider is not enabled')) {
        setErrorMsg(
          'Google sign-in is not enabled in Supabase yet. Enable Google under Supabase Dashboard → Authentication → Providers → Google.'
        );
      } else {
        setErrorMsg(rawMsg);
      }
      setGoogleSubmitting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    clearError();

    const supabase = await getSupabaseClient();
    if (!supabase) {
      setErrorMsg(
        'Supabase environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) are not configured yet.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await refreshUser();
      } else if (mode === 'register') {
        if (fullName.trim().length < 2) {
          throw new Error('Please enter your full name (at least 2 characters).');
        }
        if (password.length < 8) {
          throw new Error('Password must be at least 8 characters long.');
        }
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: `${window.location.origin}/auth`
          }
        });
        if (error) throw error;
        if (data.session) {
          await refreshUser();
        } else {
          setInfoMsg(
            'Account created. Please check your inbox to confirm your email address before signing in.'
          );
          switchMode('login');
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth`
        });
        if (error) throw error;
        setInfoMsg('Password recovery instructions have been sent if an account exists for that email.');
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Authentication failed.';
      if (rawMsg.toLowerCase().includes('failed to fetch')) {
        setErrorMsg(
          'Cannot reach Supabase Auth from the browser. Your current network/DNS may be blocking *.supabase.co — try enabling Chrome Secure DNS (1.1.1.1 / Google) or switching networks.'
        );
      } else {
        setErrorMsg(rawMsg);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-12">
      {/* Left Form Canvas */}
      <div className="flex flex-col justify-between px-6 py-10 sm:px-12 lg:col-span-6 lg:px-16">
        <div className="flex items-center justify-between">
          <Link to="/">
            <BrandLogo />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#241A3A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to overview
          </Link>
        </div>

        <div className="mx-auto my-10 w-full max-w-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6D3BE8]">
            {mode === 'login'
              ? 'Member Access'
              : mode === 'register'
                ? 'Member Registration'
                : 'Account Recovery'}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-[-0.03em] text-[#241A3A]">
            {mode === 'login'
              ? 'Welcome back.'
              : mode === 'register'
                ? 'Create member account.'
                : 'Reset password.'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
            {mode === 'login'
              ? 'Sign in with Google or email to manage reports, matches, and recoveries.'
              : mode === 'register'
                ? 'Sign up with Google or email to report lost or found belongings.'
                : 'Enter your registered email address to receive recovery instructions.'}
          </p>

          {(!configured || !backendConfigured) && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <strong>Configuration required:</strong>{' '}
                {!configured ? (
                  <>
                    Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>
                  </>
                ) : (
                  <>
                    Add <code>VITE_API_BASE_URL</code> (your deployed backend URL)
                  </>
                )}{' '}
                to <code>frontend/.env</code> locally or in your hosting provider&apos;s Environment
                Variables (then redeploy).
              </div>
            </div>
          )}

          {(errorMsg || authError) && (
            <div className="mt-5">
              <ErrorBanner
                message={(errorMsg || authError)!}
                onDismiss={() => {
                  setErrorMsg(null);
                  clearError();
                }}
              />
            </div>
          )}

          {infoMsg && (
            <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {infoMsg}
            </div>
          )}

          {/* Google Auth for Members ONLY (Sign In & Sign Up) */}
          {mode !== 'forgot' && (
            <div className="mt-6">
              <button
                type="button"
                disabled={googleSubmitting || submitting}
                onClick={handleGoogleAuth}
                className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-[#EAE4FA] bg-white px-4 text-sm font-medium text-[#241A3A] transition-colors hover:border-[#6D3BE8]/40 hover:bg-[#F7F5FF]/60 disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer"
              >
                <GoogleMark />
                <span>
                  {googleSubmitting
                    ? 'Redirecting to Google...'
                    : mode === 'register'
                      ? 'Sign up with Google'
                      : 'Sign in with Google'}
                </span>
              </button>
              <p className="mt-1.5 text-center text-[11px] text-[#64748B]">
                Google authentication is available for member accounts only.
              </p>

              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center" aria-hidden="true">
                  <div className="w-full border-t border-[#EAE4FA]" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-3 text-[#64748B]">or continue with email</span>
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="fullName" className="block text-xs font-semibold text-[#241A3A]">
                  Full Name
                </label>
                <input
                  id="fullName"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Javid M."
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm text-[#241A3A] placeholder:text-[#64748B]/60 focus:border-[#6D3BE8] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-xs font-semibold text-[#241A3A]">
                Email Address
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm text-[#241A3A] placeholder:text-[#64748B]/60 focus:border-[#6D3BE8] focus:outline-none"
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="password" className="block text-xs font-semibold text-[#241A3A]">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-medium text-[#6D3BE8] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative mt-1.5">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-11 w-full rounded-xl border border-[#EAE4FA] pl-3.5 pr-11 text-sm text-[#241A3A] focus:border-[#6D3BE8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#64748B] hover:text-[#241A3A] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <div className="pt-1">
              <Button type="submit" className="w-full" size="lg" loading={submitting}>
                {mode === 'login' ? (
                  'Sign In'
                ) : mode === 'register' ? (
                  'Create Account'
                ) : (
                  <>
                    <KeyRound className="h-4 w-4" /> Send Recovery Link
                  </>
                )}
              </Button>
            </div>
          </form>

          <div className="mt-6 space-y-2.5 border-t border-[#EAE4FA] pt-5 text-center text-sm text-[#64748B]">
            <div>
              {mode === 'login' ? (
                <>
                  New to TRACEBACK AI?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="font-semibold text-[#6D3BE8] hover:underline cursor-pointer"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-[#6D3BE8] hover:underline cursor-pointer"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
            <div className="text-xs">
              Platform Administrator?{' '}
              <Link to="/admin/login" className="font-semibold text-[#241A3A] hover:text-[#6D3BE8]">
                Admin Sign In →
              </Link>
            </div>
          </div>
        </div>

        <p className="text-xs text-[#64748B]">
          Role-verified via Supabase Auth &amp; Row Level Security.
        </p>
      </div>

      {/* Right Editorial Showcase Panel */}
      <div className="hidden flex-col justify-between bg-[#241A3A] p-14 text-white lg:col-span-6 lg:flex">
        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#EAE4FA]/75">
          Explainable Recovery Architecture
        </div>

        <div className="max-w-md space-y-8">
          <h2 className="text-3xl font-bold leading-[1.18] tracking-[-0.03em] text-white">
            Fewer false leads.
            <br />
            Verified ownership before handover.
          </h2>
          <p className="text-sm leading-relaxed text-[#EAE4FA]/80">
            TRACEBACK AI separates visible item attributes from confidential ownership evidence—so
            candidates are transparent while private clues remain strictly protected.
          </p>

          <div className="space-y-4 border-t border-white/15 pt-6 text-sm text-[#EAE4FA]/90">
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#EAE4FA]" />
              <span>Private verification clues never leave the server evaluation boundary.</span>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#EAE4FA]" />
              <span>Every disputed or uncertain claim routes to human admin review.</span>
            </div>
          </div>
        </div>

        <div className="text-xs text-[#EAE4FA]/55">
          TRACEBACK AI · White is the canvas, purple is the identity.
        </div>
      </div>
    </main>
  );
}
