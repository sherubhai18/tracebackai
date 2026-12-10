import { useCallback, useState } from 'react';
import { Eye, Search, Sparkles } from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Button, Card } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorBanner, LoadingState, Modal, Pagination } from '../../components/ui/Feedback';
import type { ReportStatus, ReportSummary } from '../../types/domain';

export function AdminReportsPage({ reportType }: { reportType: 'lost' | 'found' }) {
  const [items, setItems] = useState<ReportSummary[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReportSummary | null>(null);
  const [nextStatus, setNextStatus] = useState<ReportStatus>('active');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '15' });
      if (search.trim()) qs.set('q', search.trim());
      if (category) qs.set('category', category);
      if (status) qs.set('status', status);
      const res = await apiRequest<ReportSummary[]>(
        `/api/v1/admin/reports/${reportType}?${qs.toString()}`
      );
      setItems(res.data);
      setTotalPages(res.meta?.total_pages ?? 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  }, [reportType, page, search, category, status]);

  useAsyncEffect(loadReports);

  async function handleStatusUpdate() {
    if (!selected || reason.trim().length < 3) {
      setError('Please enter an audit reason (at least 3 characters).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/reports/${reportType}/${selected.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus, reason: reason.trim() }
      });
      setSelected(null);
      setReason('');
      await loadReports();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update report status.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <PortalLayout
      portal="admin"
      title={reportType === 'lost' ? 'Lost Reports' : 'Found Reports'}
      subtitle={`All ${reportType} item reports submitted by platform users.`}
    >
      <Card className="mb-5 p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              aria-label="Search reports by item, brand, description, or location"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by item, brand, description, or location..."
              className="h-10 w-full rounded-xl border border-[#EAE4FA] pl-10 pr-3 text-sm focus:border-[#6D3BE8] focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[#EAE4FA] bg-white px-3 text-sm md:col-span-3"
          >
            <option value="">All Categories</option>
            <option value="electronics">Electronics</option>
            <option value="laptop">Laptop</option>
            <option value="phone">Phone</option>
            <option value="headphones">Headphones</option>
            <option value="bag">Bag</option>
            <option value="wallet">Wallet</option>
            <option value="keys">Keys</option>
            <option value="other">Other</option>
          </select>
          <select
            aria-label="Filter status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[#EAE4FA] bg-white px-3 text-sm md:col-span-3"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="match_found">Match Found</option>
            <option value="claim_pending">Claim Pending</option>
            <option value="recovered">Recovered</option>
            <option value="closed">Closed</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
      </Card>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={loadReports} />
        </div>
      )}

      {loading ? (
        <LoadingState label={`Loading ${reportType} reports...`} />
      ) : items.length === 0 ? (
        <EmptyState
          title={`No ${reportType} reports match these filters`}
          description="Try clearing the search query or filters."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EAE4FA] bg-[#F7F5FF]/70 text-xs font-semibold text-[#64748B]">
                <tr>
                  <th scope="col" className="px-4 py-3.5">#</th>
                  <th scope="col" className="px-4 py-3.5">Item Details</th>
                  <th scope="col" className="px-4 py-3.5">
                    {reportType === 'lost' ? 'Reported By' : 'Found By'}
                  </th>
                  <th scope="col" className="px-4 py-3.5">Location</th>
                  <th scope="col" className="px-4 py-3.5">Date</th>
                  <th scope="col" className="px-4 py-3.5">Status</th>
                  <th scope="col" className="px-4 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4FA]">
                {items.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F7F5FF]/35">
                    <td className="px-4 py-3.5 font-mono text-xs text-[#64748B]">
                      {reportType === 'lost' ? 'LR' : 'FR'}-{r.id.slice(0, 6).toUpperCase()}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[#EAE4FA] bg-[#F7F5FF]">
                          {r.image_url && (
                            <img
                              src={r.image_url}
                              alt={r.item_name ?? r.category}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <div>
                          <p className="font-semibold text-[#241A3A]">
                            {r.item_name ?? r.category}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            {[r.brand, r.colour].filter(Boolean).join(' · ') || r.category}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#241A3A]">
                      {r.reporter_name ?? r.finder_name ?? 'User'}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#64748B]">
                      {r.last_seen_location ?? r.found_location}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#64748B]">
                      {new Date(r.last_seen_at ?? r.found_at ?? r.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSelected(r);
                          setNextStatus(r.status);
                          setReason('');
                        }}
                      >
                        <Eye className="h-3.5 w-3.5" /> Inspect
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-4">
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          </div>
        </Card>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Inspect ${reportType === 'lost' ? 'Lost' : 'Found'} Report`}
        subtitle="Review submitted evidence, Gemini analysis, and apply authorized status transitions"
      >
        {selected && (
          <div className="space-y-4">
            {selected.image_url && (
              <img
                src={selected.image_url}
                alt={selected.item_name ?? selected.category}
                className="h-52 w-full rounded-xl border border-[#EAE4FA] bg-slate-50 object-contain"
              />
            )}
            <div className="rounded-xl border border-[#EAE4FA] p-4 text-sm">
              <p className="font-semibold text-[#241A3A]">{selected.item_name ?? selected.category}</p>
              <p className="mt-1 text-xs text-[#64748B]">{selected.description}</p>
              {selected.custody_notes && (
                <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                  <strong>Custody notes:</strong> {selected.custody_notes}
                </p>
              )}
            </div>

            {selected.analysis_summary && (
              <div className="rounded-xl border border-[#EAE4FA] bg-[#F7F5FF] p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-[#6D3BE8]">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4" /> AI Analysis
                  </span>
                  <StatusBadge status={selected.analysis_status} />
                </div>
                <pre className="mt-2 overflow-x-auto text-xs text-[#241A3A] whitespace-pre-wrap">
                  {JSON.stringify(selected.analysis_summary.extracted_attributes, null, 2)}
                </pre>
              </div>
            )}

            <div className="rounded-xl border border-[#EAE4FA] p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Update Report Status (Audited)
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  aria-label="New status"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as ReportStatus)}
                  className="h-10 rounded-xl border border-[#EAE4FA] bg-white px-3 text-sm"
                >
                  <option value="active">Active</option>
                  <option value="match_found">Match Found</option>
                  <option value="claim_pending">Claim Pending</option>
                  <option value="recovered">Recovered</option>
                  <option value="closed">Closed</option>
                  <option value="suspended">Suspended (Flagged)</option>
                </select>
                <input
                  type="text"
                  aria-label="Audit reason for report status change"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Audit reason (required)..."
                  className="h-10 rounded-xl border border-[#EAE4FA] px-3 text-sm"
                />
              </div>
              <div className="flex justify-end">
                <Button loading={saving} onClick={handleStatusUpdate}>
                  Save Status Transition
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </PortalLayout>
  );
}
