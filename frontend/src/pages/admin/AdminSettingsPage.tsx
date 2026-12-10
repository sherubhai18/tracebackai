import { useCallback, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Button, Card } from '../../components/ui/Primitives';
import { ErrorBanner, LoadingState } from '../../components/ui/Feedback';

interface SettingsData {
  platform_display_name: string;
  min_candidate_match_score: number;
  high_match_threshold: number;
  max_verification_attempts: number;
}

export function AdminSettingsPage() {
  const [settings, setSettings] = useState<SettingsData>({
    platform_display_name: 'TRACEBACK AI',
    min_candidate_match_score: 40,
    high_match_threshold: 80,
    max_verification_attempts: 3
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<SettingsData>('/api/v1/admin/settings');
      setSettings(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load platform settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useAsyncEffect(load);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await apiRequest<SettingsData>('/api/v1/admin/settings', {
        method: 'PATCH',
        body: {
          platform_display_name: settings.platform_display_name,
          min_candidate_match_score: Number(settings.min_candidate_match_score),
          high_match_threshold: Number(settings.high_match_threshold),
          max_verification_attempts: Number(settings.max_verification_attempts)
        }
      });
      setSettings(res.data);
      setSavedMsg('Matching and verification settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <PortalLayout
      portal="admin"
      title="Platform Settings"
      subtitle="Configure matching thresholds and verification safety limits."
    >
      <div className="mx-auto max-w-2xl">
        {error && (
          <div className="mb-4">
            <ErrorBanner message={error} onRetry={load} />
          </div>
        )}
        {savedMsg && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {savedMsg}
          </div>
        )}

        {loading ? (
          <LoadingState label="Loading settings..." />
        ) : (
          <Card className="p-6">
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label htmlFor="dispName" className="block text-sm font-medium text-[#241A3A]">
                  Platform Display Name
                </label>
                <input
                  id="dispName"
                  required
                  value={settings.platform_display_name}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, platform_display_name: e.target.value }))
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="minScore" className="block text-sm font-medium text-[#241A3A]">
                    Min Candidate Match Score (0–100)
                  </label>
                  <input
                    id="minScore"
                    type="number"
                    min={0}
                    max={100}
                    value={settings.min_candidate_match_score}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        min_candidate_match_score: Number(e.target.value)
                      }))
                    }
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="highScore" className="block text-sm font-medium text-[#241A3A]">
                    High Match Threshold (0–100)
                  </label>
                  <input
                    id="highScore"
                    type="number"
                    min={0}
                    max={100}
                    value={settings.high_match_threshold}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        high_match_threshold: Number(e.target.value)
                      }))
                    }
                    className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="maxAttempts" className="block text-sm font-medium text-[#241A3A]">
                  Max Verification Attempts per Claim
                </label>
                <input
                  id="maxAttempts"
                  type="number"
                  min={1}
                  max={10}
                  value={settings.max_verification_attempts}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      max_verification_attempts: Number(e.target.value)
                    }))
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#EAE4FA] px-3.5 text-sm"
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" loading={saving}>
                  <Save className="h-4 w-4" /> Save Settings
                </Button>
              </div>
            </form>
          </Card>
        )}
      </div>
    </PortalLayout>
  );
}
