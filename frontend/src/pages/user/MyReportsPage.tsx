import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Plus, RefreshCw, Sparkles } from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Button, Card, buttonClasses } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorBanner, LoadingState, Modal, Pagination } from '../../components/ui/Feedback';
import type { ReportSummary } from '../../types/domain';

export function MyReportsPage() {
  const [tab, setTab] = useState<'lost' | 'found'>('lost');
  const [items, setItems] = useState<ReportSummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReportSummary | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '10' });
      if (statusFilter) qs.set('status', statusFilter);
      const res = await apiRequest<ReportSummary[]>(`/api/v1/reports/${tab}?${qs.toString()}`);
      setItems(res.data);
      setTotalPages(res.meta?.total_pages ?? 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch reports.');
    } finally {
      setLoading(false);
    }
  }, [tab, page, statusFilter]);

  useAsyncEffect(loadReports);

  async function handleRetryAnalysis(reportId: string) {
    setBusyId(reportId);
    try {
      await apiRequest(`/api/v1/reports/${tab}/${reportId}/analyze`, { method: 'POST' });
      await loadReports();
      setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to retry AI analysis.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCloseReport(reportId: string) {
    setBusyId(reportId);
    try {
      await apiRequest(`/api/v1/reports/${tab}/${reportId}/close`, { method: 'POST' });
      await loadReports();
      setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to close report.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PortalLayout
      portal="user"
      title="My Reports"
      subtitle="Manage your submitted lost and found item reports and inspect Gemini attribute extractions."
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex rounded-xl border border-[#EAE4FA] bg-white p-1">
          {(['lost', 'found'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTab(t);
                setPage(1);
              }}
              className={`rounded-lg px-4 py-2 text-sm font-medium capitalize transition-colors cursor-pointer ${
                tab === t
                  ? 'bg-[#6D3BE8] text-white'
                  : 'text-[#64748B] hover:text-[#241A3A]'
              }`}
            >
              {t} Reports
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[#EAE4FA] bg-white px-3 text-sm text-[#241A3A]"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="match_found">Match Found</option>
            <option value="claim_pending">Claim Pending</option>
            <option value="recovered">Recovered</option>
            <option value="closed">Closed</option>
          </select>

          <Link
            to={tab === 'lost' ? '/app/report-lost' : '/app/report-found'}
            className={buttonClasses('primary', 'sm')}
          >
            <Plus className="h-4 w-4" /> Report {tab === 'lost' ? 'Lost' : 'Found'}
          </Link>
        </div>
      </div>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={loadReports} />
        </div>
      )}

      {loading ? (
        <LoadingState label={`Loading your ${tab} reports...`} />
      ) : items.length === 0 ? (
        <EmptyState
          title={`No ${tab} reports found`}
          description={`You have not submitted any ${tab} item reports matching the current filter.`}
          action={
            <Link
              to={tab === 'lost' ? '/app/report-lost' : '/app/report-found'}
              className={buttonClasses('primary', 'md')}
            >
              Report {tab === 'lost' ? 'Lost' : 'Found'} Item
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.id} className="p-4 sm:p-5">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-4">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#EAE4FA] bg-[#F7F5FF]">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.item_name ?? item.category}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-[#64748B]">
                        No preview
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-[#241A3A]">
                        {item.item_name || `${item.category} (Found)`}
                      </h2>
                      <StatusBadge status={item.status} />
                      <StatusBadge status={item.analysis_status} />
                    </div>
                    <p className="mt-1 text-xs text-[#64748B]">
                      <span className="capitalize">{item.category}</span>
                      {item.brand ? ` · ${item.brand}` : ''}
                      {item.colour ? ` · ${item.colour}` : ''} ·{' '}
                      {item.last_seen_location ?? item.found_location}
                    </p>
                    <p className="mt-1 text-xs text-[#64748B]">
                      Reported {new Date(item.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {item.analysis_status !== 'completed' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyId === item.id}
                      onClick={() => handleRetryAnalysis(item.id)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Retry AI Analysis
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => setSelected(item)}>
                    <Eye className="h-3.5 w-3.5" /> Details
                  </Button>
                </div>
              </div>
            </Card>
          ))}
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.item_name || `${selected?.category ?? 'Item'} Report`}
        subtitle="Inspect submitted details and validated Gemini attribute extraction"
      >
        {selected && (
          <div className="space-y-4">
            {selected.image_url && (
              <img
                src={selected.image_url}
                alt={selected.item_name ?? selected.category}
                className="h-56 w-full rounded-xl border border-[#EAE4FA] bg-slate-50 object-contain"
              />
            )}
            <div className="grid gap-3 rounded-xl border border-[#EAE4FA] p-4 text-sm sm:grid-cols-2">
              <div>
                <span className="text-xs text-[#64748B]">Category</span>
                <p className="font-medium capitalize text-[#241A3A]">{selected.category}</p>
              </div>
              <div>
                <span className="text-xs text-[#64748B]">Brand / Colour</span>
                <p className="font-medium text-[#241A3A]">
                  {selected.brand || 'Unspecified'} · {selected.colour || 'Unspecified'}
                </p>
              </div>
              <div>
                <span className="text-xs text-[#64748B]">Location</span>
                <p className="font-medium text-[#241A3A]">
                  {selected.last_seen_location ?? selected.found_location}
                </p>
              </div>
              <div>
                <span className="text-xs text-[#64748B]">Report Status</span>
                <div className="mt-1">
                  <StatusBadge status={selected.status} />
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Description
              </h3>
              <p className="mt-1 text-sm text-[#241A3A]">{selected.description}</p>
            </div>

            <div className="rounded-xl border border-[#EAE4FA] bg-[#F7F5FF] p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#6D3BE8]">
                  <Sparkles className="h-4 w-4" />
                  Gemini Extracted Attributes
                </span>
                <StatusBadge status={selected.analysis_status} />
              </div>
              {selected.analysis_summary &&
              Object.keys(selected.analysis_summary.extracted_attributes).length > 0 ? (
                <pre className="mt-2 overflow-x-auto text-xs text-[#241A3A] whitespace-pre-wrap">
                  {JSON.stringify(selected.analysis_summary.extracted_attributes, null, 2)}
                </pre>
              ) : (
                <p className="mt-2 text-xs text-[#64748B]">
                  Analysis output is not available yet. You can run or retry analysis below.
                </p>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[#EAE4FA] pt-4">
              <Button
                variant="secondary"
                loading={busyId === selected.id}
                onClick={() => handleRetryAnalysis(selected.id)}
              >
                <RefreshCw className="h-4 w-4" /> Re-run AI Analysis
              </Button>
              {selected.status !== 'closed' && selected.status !== 'recovered' && (
                <Button
                  variant="danger"
                  loading={busyId === selected.id}
                  onClick={() => handleCloseReport(selected.id)}
                >
                  Close Report
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </PortalLayout>
  );
}
