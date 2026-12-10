import { useState, type FormEvent } from 'react';
import { KeyRound, LogOut, Save } from 'lucide-react';
import { PortalLayout } from '../../layouts/PortalLayout';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/apiClient';
import { getSupabaseClient } from '../../lib/supabase';
import { Button, Card } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ErrorBanner } from '../../components/ui/Feedback';

export function ProfilePage() {
  const { user, refreshUser, signOut } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/me', {
        method: 'PATCH',
        body: { full_name: fullName.trim() }
      });
      await refreshUser();
      setSuccess('Profile details updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordReset() {
    setError(null);
    setSuccess(null);
    const supabase = await getSupabaseClient();
    if (!supabase || !user?.email) return;
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(user.email, {
      redirectTo: `${window.location.origin}/auth`
    });
    if (resetErr) {
      setError(resetErr.message);
    } else {
      setSuccess('Password reset instructions sent to your email.');
    }
  }

  const initial = (user?.full_name?.trim()[0] || user?.email?.[0] || 'U').toUpperCase();

  return (
    <PortalLayout
      portal="user"
      title="My Profile"
      subtitle="Manage your account details, security settings, and active session."
    >
      <div className="mx-auto max-w-2xl space-y-6">
        {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
        {success && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {success}
          </div>
        )}

        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EAE4FA] pb-5">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#6D3BE8] text-2xl font-bold text-white">
                {initial}
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#241A3A]">{user?.full_name}</h2>
                <p className="text-sm text-[#64748B]">{user?.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={user?.account_status ?? 'active'} />
              <span className="rounded-full bg-[#F7F5FF] px-3 py-1 text-xs font-semibold text-[#6D3BE8]">
                Role: {user?.role}
              </span>
            </div>
          </div>

          <form onSubmit={handleSave} className="mt-5 space-y-4">
            <div>
              <label htmlFor="profileName" className="block text-sm font-medium text-[#241A3A]">
                Full Name
              </label>
              <input
                id="profileName"
                required
                minLength={1}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="profileEmail" className="block text-sm font-medium text-[#241A3A]">
                Email Address (Managed by Supabase Auth)
              </label>
              <input
                id="profileEmail"
                disabled
                value={user?.email ?? ''}
                className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] bg-slate-50 px-3.5 text-sm text-[#64748B]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button type="button" variant="secondary" onClick={handlePasswordReset}>
                <KeyRound className="h-4 w-4" /> Send Password Reset Email
              </Button>
              <Button type="submit" loading={saving}>
                <Save className="h-4 w-4" /> Save Changes
              </Button>
            </div>
          </form>
        </Card>

        <Card className="flex items-center justify-between p-5">
          <div>
            <p className="text-sm font-semibold text-[#241A3A]">Sign out of this device</p>
            <p className="text-xs text-[#64748B]">Clears your Supabase session token locally.</p>
          </div>
          <Button variant="danger" onClick={() => void signOut()}>
            <LogOut className="h-4 w-4" /> Sign Out
          </Button>
        </Card>
      </div>
    </PortalLayout>
  );
}
