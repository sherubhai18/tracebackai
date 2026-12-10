import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getSupabaseClient } from '../../lib/supabase';
import { BrandLogo, Button } from '../../components/ui/Primitives';
import { ErrorBanner } from '../../components/ui/Feedback';
import { AuthEditorialPanel } from '../../components/domain/AuthEditorialPanel';

export function AdminLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { user, backendConfigured, error: authError, clearError, refreshUser, signOut } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user?.role === 'ADMIN') {
      navigate('/admin', { replace: true });
    }
  }, [user, navigate]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    clearError();

    const supabase = await getSupabaseClient();
    if (!supabase) {
      setErrorMsg('Supabase configuration is missing.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await refreshUser();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main id="main-content" className="grid min-h-screen bg-white lg:grid-cols-12">
      <div className="flex flex-col justify-between px-6 py-10 sm:px-12 lg:col-span-6 lg:px-16">
        <div className="flex items-center justify-between">
          <Link to="/">
            <BrandLogo subtitle="Admin Portal" />
          </Link>
          <Link
            to="/auth"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#241A3A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Member sign in
          </Link>
        </div>

        <div className="mx-auto my-12 w-full max-w-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6D3BE8]">
            Restricted Administrative Access
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-[-0.03em] text-[#241A3A]">
            Platform Admin Sign In
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
            Sign in with your provisioned administrator email and password. Google authentication is
            disabled for admin accounts.
          </p>

          {user && user.role !== 'ADMIN' && (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
              <p>
                Signed in as <strong>{user.email}</strong> (role: <code>USER</code>). This account
                does not have Platform Admin privileges.
              </p>
              <div className="flex gap-2">
                <Link to="/app" className="font-semibold text-[#6D3BE8] hover:underline">
                  Open Member Portal
                </Link>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="font-semibold text-red-700 hover:underline cursor-pointer"
                >
                  Sign out to switch account
                </button>
              </div>
            </div>
          )}

          {!backendConfigured && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <strong>Configuration required:</strong> Add <code>VITE_API_BASE_URL</code> (your
                deployed backend URL) in Vercel Environment Variables and redeploy.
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

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label htmlFor="adminEmail" className="block text-xs font-semibold text-[#241A3A]">
                Administrator Email
              </label>
              <input
                id="adminEmail"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@traceback.ai"
                className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm text-[#241A3A] focus:border-[#6D3BE8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="adminPassword" className="block text-xs font-semibold text-[#241A3A]">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="adminPassword"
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

            <div className="pt-1">
              <Button type="submit" className="w-full" size="lg" loading={submitting}>
                Sign In to Admin Portal
              </Button>
            </div>
          </form>
        </div>

        <p className="text-xs text-[#64748B]">
          Admin access requires a server-provisioned profile and password authentication.
        </p>
      </div>

      <AuthEditorialPanel
        eyebrow="TRACEBACK AI · Governance & Review"
        headlineTop="Human review for uncertain claims"
        headlineBottom="and audited handovers."
        description="Administrative review decisions protect private claimant clues while recording verifiable transitions across every claim and recovery."
        bullets={[
          'Email & password only — OAuth sign-in is disabled for Admin accounts.',
          'All administrative reviews and transitions write append-only audit logs.'
        ]}
        footerText="TRACEBACK AI Platform Administration"
      />
    </main>
  );
}
