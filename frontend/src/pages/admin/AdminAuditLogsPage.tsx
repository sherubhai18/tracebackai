import { useCallback, useState } from 'react';
import { ScrollText, Search } from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Card } from '../../components/ui/Primitives';
import { EmptyState, ErrorBanner, LoadingState, Pagination } from '../../components/ui/Feedback';

interface AuditLogItem {
  id: string;
  actor_user_id: string | null;
  actor_name: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '25' });
      if (search.trim()) qs.set('q', search.trim());
      if (actionFilter) qs.set('action', actionFilter);
      const res = await apiRequest<AuditLogItem[]>(`/api/v1/admin/audit-logs?${qs.toString()}`);
      setLogs(res.data);
      setTotalPages(res.meta?.total_pages ?? 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [page, search, actionFilter]);

  useAsyncEffect(loadLogs);

  return (
    <PortalLayout
      portal="admin"
      title="Audit Logs"
      subtitle="Append-only security and workflow audit history across the platform."
    >
      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-12">
          <div className="relative sm:col-span-8">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              aria-label="Search audit logs by action or entity type"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by action or entity type..."
              className="h-10 w-full rounded-xl border border-[#EAE4FA] pl-10 pr-3 text-sm"
            />
          </div>
          <select
            aria-label="Filter by action"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[#EAE4FA] bg-white px-3 text-sm sm:col-span-4"
          >
            <option value="">All Actions</option>
            <option value="lost_report_created">Lost Report Created</option>
            <option value="found_report_created">Found Report Created</option>
            <option value="match_reviewed">Match Reviewed</option>
            <option value="claim_created">Claim Created</option>
            <option value="verification_session_completed">Verification Completed</option>
            <option value="claim_reviewed">Claim Reviewed</option>
            <option value="recovery_transition">Recovery Transition</option>
            <option value="admin_role_provisioned">Admin Provisioned</option>
          </select>
        </div>
      </Card>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={loadLogs} />
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading audit trail..." />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="h-6 w-6" />}
          title="No audit events found"
          description="Sensitive decisions and workflow transitions are recorded here automatically."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EAE4FA] bg-[#F7F5FF]/70 text-xs font-semibold text-[#64748B]">
                <tr>
                  <th scope="col" className="px-4 py-3.5">Timestamp</th>
                  <th scope="col" className="px-4 py-3.5">Actor</th>
                  <th scope="col" className="px-4 py-3.5">Action</th>
                  <th scope="col" className="px-4 py-3.5">Entity</th>
                  <th scope="col" className="px-4 py-3.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4FA]">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F7F5FF]/35">
                    <td className="px-4 py-3.5 text-xs text-[#64748B] whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-[#241A3A]">
                      {log.actor_name}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="rounded-lg bg-[#F7F5FF] px-2 py-0.5 text-xs font-semibold text-[#6D3BE8]">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#64748B]">
                      {log.entity_type}
                      {log.entity_id ? ` · ${log.entity_id.slice(0, 8)}` : ''}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#64748B] max-w-xs truncate">
                      {JSON.stringify(log.details)}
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
    </PortalLayout>
  );
}
