import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  Plus
} from 'lucide-react';
import { PortalLayout } from '../../layouts/PortalLayout';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/apiClient';
import { Button, Card } from '../../components/ui/Primitives';
import { MatchScorePill, StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorBanner } from '../../components/ui/Feedback';
import type { MatchSummary, NotificationItem } from '../../types/domain';

interface DashboardData {
  stats: {
    my_reports: number;
    lost_reports: number;
    found_reports: number;
    active_lost_reports: number;
    active_found_reports: number;
    potential_matches: number;
    in_verification: number;
    recovered_items: number;
  };
  recent_matches: MatchSummary[];
  recent_notifications: NotificationItem[];
  unread_notifications_count?: number;
}

export function UserDashboardPage() {
  const { user, syncBadges } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardData>('/api/v1/dashboard');
      setData(res.data);
      syncBadges(
        res.data.unread_notifications_count ?? 0,
        res.data.stats.potential_matches ?? 0
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [syncBadges]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const firstName = user?.full_name?.split(' ')[0] ?? 'there';

  return (
    <PortalLayout
      portal="user"
      title={`Welcome back, ${firstName}`}
      subtitle="Track your reports, inspect AI matches, and coordinate safe recoveries."
    >
      {error && (
        <div className="mb-6">
          <ErrorBanner message={error} onRetry={loadDashboard} />
        </div>
      )}

      <div className="space-y-6" aria-busy={loading}>
        {/* 4 Restrained Editorial KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="p-5 hover:border-[#6D3BE8]/35">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#64748B]">My Reports</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F7F5FF] text-[#6D3BE8]">
                <FileText className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-[#241A3A]">
              {loading && !data ? '—' : (data?.stats.my_reports ?? 0)}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              {loading && !data
                ? 'Loading report counts...'
                : `${data?.stats.lost_reports ?? 0} lost · ${data?.stats.found_reports ?? 0} found`}
            </p>
          </Card>

          <Card className="p-5 hover:border-[#6D3BE8]/35">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#64748B]">Potential Matches</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F7F5FF] text-[#6D3BE8]">
                <Layers className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-[#241A3A]">
              {loading && !data ? '—' : (data?.stats.potential_matches ?? 0)}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">Ranked by available signals</p>
          </Card>

          <Card className="p-5 hover:border-[#6D3BE8]/35">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#64748B]">In Verification</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <Clock className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-[#241A3A]">
              {loading && !data ? '—' : (data?.stats.in_verification ?? 0)}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">Active ownership checks</p>
          </Card>

          <Card className="p-5 hover:border-[#6D3BE8]/35">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#64748B]">Recovered Items</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-[#241A3A]">
              {loading && !data ? '—' : (data?.stats.recovered_items ?? 0)}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">Completed handovers</p>
          </Card>
        </div>

        {/* Focused Primary Action Stage */}
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="relative overflow-hidden rounded-2xl bg-[#241A3A] p-7 text-white lg:col-span-8">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#6D3BE8]/30 blur-3xl"
            />
            <div className="relative max-w-xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#EAE4FA]/80">
                TRACEBACK AI Recovery Workflow
              </p>
              <h2 className="mt-2.5 text-2xl font-bold tracking-[-0.025em] text-white">
                Report an item and let structured AI signals trace the match.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#EAE4FA]/80">
                Photographs are stored privately. Gemini extracts visible attributes while keeping
                your verification clues isolated on the server.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  to="/app/report-lost"
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#6D3BE8] px-5 text-sm font-semibold text-white hover:bg-[#5B2FD1]"
                >
                  Report Lost Item <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/app/report-found"
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/5 px-5 text-sm font-semibold text-white hover:bg-white/15"
                >
                  <Plus className="h-4 w-4" /> Report Found Item
                </Link>
              </div>
            </div>
          </div>

          <Card className="flex flex-col justify-between p-6 lg:col-span-4">
            <div>
              <h3 className="text-sm font-semibold text-[#241A3A]">Quick Navigation</h3>
              <p className="mt-1 text-xs text-[#64748B]">Jump to active workflow stages</p>
            </div>
            <div className="mt-4 divide-y divide-[#EAE4FA]">
              {[
                { to: '/app/matches', label: 'Inspect AI Matches' },
                { to: '/app/verification', label: 'Verification Center' },
                { to: '/app/recoveries', label: 'Track Recoveries' }
              ].map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="flex items-center justify-between py-3 text-sm font-medium text-[#241A3A] hover:text-[#6D3BE8]"
                >
                  <span>{item.label}</span>
                  <ArrowRight className="h-4 w-4 text-[#64748B]" />
                </Link>
              ))}
            </div>
          </Card>
        </div>

        {/* Bottom Split: Recent Potential Matches & Recent Activity */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="p-6 lg:col-span-7">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#241A3A]">
                  Recent Potential Matches
                </h3>
                <p className="text-xs text-[#64748B]">
                  Candidates ranked across available item and context signals
                </p>
              </div>
              <Link
                to="/app/matches"
                className="text-xs font-semibold text-[#6D3BE8] hover:underline"
              >
                View all matches →
              </Link>
            </div>

            <div className="mt-4 space-y-3">
              {loading && !data ? (
                <div className="rounded-xl border border-[#EAE4FA] bg-[#FAFAFC] p-6 text-center text-xs text-[#64748B]">
                  Loading candidate matches...
                </div>
              ) : !data || data.recent_matches.length === 0 ? (
                <EmptyState
                  title="No candidate matches yet"
                  description="Submit a lost or found report with a clear description and photo to generate candidate matches."
                />
              ) : (
                data.recent_matches.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#EAE4FA] p-3.5 hover:bg-[#F7F5FF]/45"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#EAE4FA] bg-[#F7F5FF]">
                        {m.found_report_summary?.image_url || m.lost_report_summary?.image_url ? (
                          <img
                            src={
                              m.found_report_summary?.image_url ||
                              m.lost_report_summary?.image_url ||
                              ''
                            }
                            alt={m.lost_report_summary?.item_name ?? 'Matched item'}
                            width={48}
                            height={48}
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-xs text-[#6D3BE8]">
                            Item
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[#241A3A]">
                            {m.lost_report_summary?.item_name ?? 'Item'}
                          </p>
                          <MatchScorePill score={m.score} />
                        </div>
                        <p className="mt-0.5 text-xs text-[#64748B]">
                          Found near {m.found_report_summary?.found_location ?? 'Unknown'}
                        </p>
                      </div>
                    </div>
                    <Link to="/app/matches">
                      <Button size="sm" variant="secondary">
                        Review
                      </Button>
                    </Link>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card className="p-6 lg:col-span-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#241A3A]">Recent Activity</h3>
                <p className="text-xs text-[#64748B]">Persisted alerts &amp; status transitions</p>
              </div>
              <Link
                to="/app/notifications"
                className="text-xs font-semibold text-[#6D3BE8] hover:underline"
              >
                View all notifications →
              </Link>
            </div>

            <div className="mt-4 divide-y divide-[#EAE4FA]">
              {loading && !data ? (
                <div className="py-10 text-center text-xs text-[#64748B]">
                  Loading activity feed...
                </div>
              ) : !data || data.recent_notifications.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#64748B]">
                  No recent activity yet. Updates appear when analysis, matches, or verification
                  progress occur.
                </div>
              ) : (
                data.recent_notifications.map((n) => (
                  <div key={n.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="flex items-start gap-2.5">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F7F5FF] text-[#6D3BE8]">
                        <Bell className="h-3.5 w-3.5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-[#241A3A]">{n.title}</p>
                        <p className="mt-0.5 text-xs text-[#64748B] line-clamp-2">{n.body}</p>
                      </div>
                    </div>
                    {!n.read_at && <StatusBadge status="active" labelOverride="New" />}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </PortalLayout>
  );
}
