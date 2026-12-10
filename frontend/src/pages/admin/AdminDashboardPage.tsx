import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  CheckCircle2,
  FileSearch,
  FileText,
  PackagePlus,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Card } from '../../components/ui/Primitives';
import { ErrorBanner, LoadingState } from '../../components/ui/Feedback';

interface AdminDashboardData {
  total_reports: number;
  total_lost_reports: number;
  total_found_reports: number;
  potential_matches: number;
  pending_verifications: number;
  active_recoveries: number;
  recovered_items: number;
  reports_trend: Array<{ date: string; lost: number; found: number }>;
  recent_activities: Array<{
    id: string;
    action: string;
    entity_type: string;
    created_at: string;
    details: Record<string, unknown>;
  }>;
}

export function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AdminDashboardData>('/api/v1/admin/dashboard');
      setData(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useAsyncEffect(load);

  const trend = data?.reports_trend ?? [];
  const maxTrendVal = Math.max(1, ...trend.map((t) => t.lost + t.found));

  return (
    <PortalLayout
      portal="admin"
      title="Admin Dashboard"
      subtitle="Operational overview of reports, AI matches, verifications, and recoveries."
    >
      {error && (
        <div className="mb-5">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      )}

      {loading && !data ? (
        <LoadingState label="Loading platform overview..." />
      ) : (
        <div className="space-y-6">
          {/* 6 KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                label: 'Total Reports',
                value: data?.total_reports ?? 0,
                icon: <FileText className="h-4.5 w-4.5" />,
                tone: 'bg-[#F7F5FF] text-[#6D3BE8]',
                to: '/admin/lost-reports'
              },
              {
                label: 'Lost Reports',
                value: data?.total_lost_reports ?? 0,
                icon: <FileSearch className="h-4.5 w-4.5" />,
                tone: 'bg-[#F7F5FF] text-[#6D3BE8]',
                to: '/admin/lost-reports'
              },
              {
                label: 'Found Reports',
                value: data?.total_found_reports ?? 0,
                icon: <PackagePlus className="h-4.5 w-4.5" />,
                tone: 'bg-[#F7F5FF] text-[#6D3BE8]',
                to: '/admin/found-reports'
              },
              {
                label: 'AI Matches',
                value: data?.potential_matches ?? 0,
                icon: <Sparkles className="h-4.5 w-4.5" />,
                tone: 'bg-[#F7F5FF] text-[#6D3BE8]',
                to: '/admin/matches'
              },
              {
                label: 'Pending Verifications',
                value: data?.pending_verifications ?? 0,
                icon: <ShieldCheck className="h-4.5 w-4.5" />,
                tone: 'bg-amber-50 text-amber-600',
                to: '/admin/verifications'
              },
              {
                label: 'Recovered Items',
                value: data?.recovered_items ?? 0,
                icon: <CheckCircle2 className="h-4.5 w-4.5" />,
                tone: 'bg-emerald-50 text-emerald-600',
                to: '/admin/recoveries'
              }
            ].map((card) => (
              <Link key={card.label} to={card.to}>
                <Card className="p-5 transition-colors hover:border-[#6D3BE8]/40">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-[#64748B]">{card.label}</p>
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${card.tone}`}
                    >
                      {card.icon}
                    </div>
                  </div>
                  <p className="mt-3 text-3xl font-bold tabular-nums text-[#241A3A]">
                    {card.value}
                  </p>
                </Card>
              </Link>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="p-6 lg:col-span-7">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#241A3A]">Reports Trend</h2>
                  <p className="text-xs text-[#64748B]">
                    All persisted reports grouped by submission date
                  </p>
                </div>
                <span className="text-xs font-medium text-[#64748B]">PostgreSQL Live</span>
              </div>

              {trend.length === 0 ? (
                <div className="flex h-48 items-center justify-center text-sm text-[#64748B]">
                  No report submissions recorded yet.
                </div>
              ) : (
                <div className="mt-6 flex h-52 items-end gap-3 border-b border-[#EAE4FA] pb-2">
                  {trend.slice(-10).map((point) => {
                    const total = point.lost + point.found;
                    const heightPct = Math.max(10, Math.round((total / maxTrendVal) * 100));
                    return (
                      <div key={point.date} className="flex flex-1 flex-col items-center gap-2">
                        <span className="text-[11px] font-semibold tabular-nums text-[#241A3A]">
                          {total}
                        </span>
                        <div className="flex w-full max-w-9 flex-1 items-end">
                          <div
                            className="w-full rounded-t-md bg-[#6D3BE8] transition-all hover:bg-[#5B2FD1]"
                            style={{ height: `${heightPct}%` }}
                            title={`${point.date}: ${point.lost} lost, ${point.found} found`}
                          />
                        </div>
                        <span className="text-[10px] tabular-nums text-[#64748B]">
                          {point.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card className="p-6 lg:col-span-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#241A3A]">Recent Activities</h2>
                <Link
                  to="/admin/audit-logs"
                  className="text-xs font-semibold text-[#6D3BE8] hover:underline"
                >
                  Audit Logs →
                </Link>
              </div>
              <div className="mt-4 divide-y divide-[#EAE4FA]">
                {!data || data.recent_activities.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[#64748B]">
                    No administrative or workflow audit events yet.
                  </p>
                ) : (
                  data.recent_activities.map((act) => (
                    <div key={act.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="flex items-start gap-2.5">
                        <Activity className="mt-0.5 h-4 w-4 shrink-0 text-[#6D3BE8]" />
                        <div>
                          <p className="text-xs font-semibold text-[#241A3A]">
                            {act.action.replace(/_/g, ' ')}
                          </p>
                          <p className="text-[11px] text-[#64748B]">{act.entity_type}</p>
                        </div>
                      </div>
                      <span className="text-[11px] tabular-nums text-[#64748B]">
                        {new Date(act.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
    </PortalLayout>
  );
}
