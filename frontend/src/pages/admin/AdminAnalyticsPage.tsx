import { useCallback, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Card } from '../../components/ui/Primitives';
import { ErrorBanner, LoadingState } from '../../components/ui/Feedback';

interface AnalyticsData {
  total_reports: number;
  total_lost_reports: number;
  total_found_reports: number;
  potential_matches: number;
  pending_verifications: number;
  recovered_items: number;
  reports_by_category: Array<{ category: string; count: number }>;
  recovery_trend: Array<{ date: string; count: number }>;
  match_outcomes: Array<{ status: string; count: number }>;
  verification_outcomes: Array<{ status: string; count: number }>;
}

export function AdminAnalyticsPage() {
  const [days, setDays] = useState('30');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const from = new Date(Date.now() - Number(days) * 24 * 3600 * 1000).toISOString();
      const to = new Date().toISOString();
      const res = await apiRequest<AnalyticsData>(
        `/api/v1/admin/analytics?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      );
      setData(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useAsyncEffect(loadAnalytics);

  const categories = data?.reports_by_category ?? [];
  const totalCat = Math.max(1, categories.reduce((acc, c) => acc + c.count, 0));
  const recTrend = data?.recovery_trend ?? [];
  const maxRec = Math.max(1, ...recTrend.map((r) => r.count));

  return (
    <PortalLayout
      portal="admin"
      title="Analytics & Reports"
      subtitle="Aggregated platform metrics queried directly from PostgreSQL records."
    >
      <div className="mb-5 flex items-center justify-between">
        <p className="text-xs font-medium text-[#64748B]">
          Showing database records from the last {days} days
        </p>
        <select
          aria-label="Analytics date range"
          value={days}
          onChange={(e) => setDays(e.target.value)}
          className="h-10 rounded-xl border border-[#EAE4FA] bg-white px-3 text-sm"
        >
          <option value="7">Last 7 Days</option>
          <option value="30">Last 30 Days</option>
          <option value="90">Last 90 Days</option>
        </select>
      </div>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={loadAnalytics} />
        </div>
      )}

      {loading && !data ? (
        <LoadingState label="Computing analytics..." />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Reports', value: data?.total_reports ?? 0 },
              { label: 'Matches', value: data?.potential_matches ?? 0 },
              { label: 'Verifications Pending', value: data?.pending_verifications ?? 0 },
              { label: 'Recoveries', value: data?.recovered_items ?? 0 }
            ].map((kpi) => (
              <Card key={kpi.label} className="p-5">
                <p className="text-xs font-medium text-[#64748B]">{kpi.label}</p>
                <p className="mt-2 text-2xl font-bold text-[#241A3A]">{kpi.value}</p>
              </Card>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-6">
              <h2 className="text-base font-semibold text-[#241A3A]">Reports by Category</h2>
              <p className="text-xs text-[#64748B]">Distribution across submitted lost &amp; found items</p>
              <div className="mt-5 space-y-3">
                {categories.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#64748B]">No reports in selected range.</p>
                ) : (
                  categories.map((cat) => {
                    const pct = Math.round((cat.count / totalCat) * 100);
                    return (
                      <div key={cat.category} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium capitalize text-[#241A3A]">
                            {cat.category}
                          </span>
                          <span className="font-semibold text-[#6D3BE8]">
                            {cat.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F7F5FF]">
                          <div
                            className="h-full rounded-full bg-[#6D3BE8]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </Card>

            <Card className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#241A3A]">Recovery Activity</h2>
                  <p className="text-xs text-[#64748B]">Recovery cases recorded by date</p>
                </div>
                <BarChart3 className="h-5 w-5 text-[#6D3BE8]" />
              </div>
              {recTrend.length === 0 ? (
                <div className="flex h-48 items-center justify-center text-xs text-[#64748B]">
                  No recoveries recorded in this date range.
                </div>
              ) : (
                <div className="mt-6 flex h-48 items-end gap-3 border-b border-[#EAE4FA] pb-2">
                  {recTrend.map((r) => {
                    const h = Math.max(12, Math.round((r.count / maxRec) * 100));
                    return (
                      <div key={r.date} className="flex flex-1 flex-col items-center gap-2">
                        <span className="text-xs font-semibold text-[#241A3A]">{r.count}</span>
                        <div className="flex w-full max-w-10 flex-1 items-end">
                          <div
                            className="w-full rounded-t-lg bg-[#6D3BE8]"
                            style={{ height: `${h}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-[#64748B]">{r.date.slice(5)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </PortalLayout>
  );
}
